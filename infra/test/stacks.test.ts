import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { describe, expect, it } from 'vitest';
import { BackendStack } from '../lib/backend-stack';
import { getStageConfig } from '../lib/config';
import { DataStack } from '../lib/data-stack';
import { FrontendStack } from '../lib/frontend-stack';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';

function synth(stage = 'dev') {
  // Skip esbuild bundling in unit tests: we assert on infrastructure, not on bundles.
  const app = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
  const config = getStageConfig(stage);
  const env = { region: 'ap-south-1' };
  const data = new DataStack(app, 'Data', { env, config });
  const backend = new BackendStack(app, 'Backend', { env, config, table: data.table });
  return { data: Template.fromStack(data), backend: Template.fromStack(backend) };
}

describe('DataStack', () => {
  it('creates the single table with TTL, PITR and the sparse GSI1', () => {
    const { data } = synth();
    data.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
      TableName: 'ouroboros-dev-main',
      BillingMode: 'PAY_PER_REQUEST',
      TimeToLiveSpecification: { AttributeName: 'expiresAt', Enabled: true },
      KeySchema: [
        { AttributeName: 'PK', KeyType: 'HASH' },
        { AttributeName: 'SK', KeyType: 'RANGE' },
      ],
      GlobalSecondaryIndexes: [
        Match.objectLike({
          IndexName: 'GSI1',
          KeySchema: [
            { AttributeName: 'GSI1PK', KeyType: 'HASH' },
            { AttributeName: 'GSI1SK', KeyType: 'RANGE' },
          ],
        }),
      ],
      Replicas: [
        Match.objectLike({
          PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
        }),
      ],
    });
  });

  it('retains data only in the demo stage', () => {
    expect(JSON.stringify(synth('dev').data.toJSON())).toContain('"DeletionPolicy":"Delete"');
    expect(JSON.stringify(synth('demo').data.toJSON())).toContain('"DeletionPolicy":"Retain"');
  });
});

describe('BackendStack', () => {
  it('runs the api Lambda on Node 24, arm64, with X-Ray and stage env', () => {
    const { backend } = synth();
    backend.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'ouroboros-dev-api',
      Runtime: 'nodejs24.x',
      Architectures: ['arm64'],
      TracingConfig: { Mode: 'Active' },
      Environment: {
        Variables: Match.objectLike({ STAGE: 'dev', POWERTOOLS_SERVICE_NAME: 'ouroboros-api' }),
      },
    });
  });

  it('exposes GET /api/health on an HTTP API with throttling and restricted CORS', () => {
    const { backend } = synth();
    backend.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: 'GET /api/health' });
    backend.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
      DefaultRouteSettings: { ThrottlingBurstLimit: 20, ThrottlingRateLimit: 10 },
    });
    backend.hasResourceProperties('AWS::ApiGatewayV2::Api', {
      CorsConfiguration: Match.objectLike({ AllowOrigins: ['http://localhost:5173'] }),
    });
  });

  it('creates the event-driven pipeline: scheduler group, bus rule to notifier, topic, DLQ', () => {
    const { backend } = synth();
    backend.hasResourceProperties('AWS::Scheduler::ScheduleGroup', { Name: 'ouroboros-dev-trips' });
    backend.hasResourceProperties('AWS::Events::EventBus', { Name: 'ouroboros-dev-events' });
    backend.hasResourceProperties('AWS::Events::Rule', {
      EventPattern: { source: ['ouroboros.evaluator'], 'detail-type': ['ConnectionRiskChanged'] },
    });
    backend.hasResourceProperties('AWS::SNS::Topic', { TopicName: 'ouroboros-dev-trip-alerts' });
    backend.hasResourceProperties('AWS::SQS::Queue', { QueueName: 'ouroboros-dev-dlq' });
    for (const name of ['api', 'evaluator', 'notifier']) {
      backend.hasResourceProperties('AWS::Lambda::Function', {
        FunctionName: `ouroboros-dev-${name}`,
      });
    }
  });

  it('exposes every trip route under /api', () => {
    const { backend } = synth();
    for (const key of [
      'POST /api/trips',
      'GET /api/trips/{tripId}',
      'DELETE /api/trips/{tripId}',
      'POST /api/trips/{tripId}/replay',
      'GET /api/scenarios',
    ]) {
      backend.hasResourceProperties('AWS::ApiGatewayV2::Route', { RouteKey: key });
    }
  });

  it('lets only the scheduler service assume the scheduler role', () => {
    const { backend } = synth();
    backend.hasResourceProperties('AWS::IAM::Role', {
      RoleName: 'ouroboros-dev-scheduler',
      AssumeRolePolicyDocument: Match.objectLike({
        Statement: [Match.objectLike({ Principal: { Service: 'scheduler.amazonaws.com' } })],
      }),
    });
  });

  it('runs the reconciler every 5 minutes and alarms on errors and the DLQ', () => {
    const { backend } = synth();
    backend.hasResourceProperties('AWS::Lambda::Function', {
      FunctionName: 'ouroboros-dev-reconciler',
    });
    backend.hasResourceProperties('AWS::Events::Rule', { ScheduleExpression: 'rate(5 minutes)' });
    backend.hasResourceProperties('AWS::CloudWatch::Alarm', {
      AlarmName: 'ouroboros-dev-dlq-not-empty',
    });
    backend.resourceCountIs('AWS::CloudWatch::Alarm', 5); // 4 functions + DLQ
    backend.hasResourceProperties('AWS::CloudWatch::Dashboard', {
      DashboardName: 'Ouroboros-dev',
    });
    backend.resourceCountIs('AWS::Logs::MetricFilter', 3);
  });

  it('never grants wildcard actions', () => {
    const { backend } = synth();
    const policies = backend.findResources('AWS::IAM::Policy');
    const actions = JSON.stringify(policies);
    expect(actions).not.toContain('"Action":"*"');
  });
});

describe('FrontendStack', () => {
  it('serves the SPA privately via CloudFront and proxies /api/* uncached', () => {
    const app = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
    const config = getStageConfig('dev');
    const env = { region: 'ap-south-1', account: '111111111111' };
    const data = new DataStack(app, 'D', { env, config });
    const backend = new BackendStack(app, 'B', { env, config, table: data.table });
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'web-dist-'));
    fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html>');
    const web = Template.fromStack(
      new FrontendStack(app, 'F', { env, config, httpApi: backend.httpApi, webDistPath: dist }),
    );
    web.hasResourceProperties('AWS::S3::Bucket', {
      PublicAccessBlockConfiguration: Match.objectLike({ BlockPublicAcls: true }),
    });
    web.hasResourceProperties('AWS::CloudFront::Distribution', {
      DistributionConfig: Match.objectLike({
        CacheBehaviors: [
          Match.objectLike({
            PathPattern: '/api/*',
            CachePolicyId: '4135ea2d-6df8-44a3-9df3-4b5a84be39ad', // CachingDisabled
          }),
        ],
      }),
    });
  });
});
