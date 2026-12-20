import * as path from 'node:path';
import { Aws, CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as destinations from 'aws-cdk-lib/aws-lambda-destinations';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as scheduler from 'aws-cdk-lib/aws-scheduler';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';
import { resourceName, type StageConfig } from './config';
import { Observability } from './observability';

const REPO_ROOT = path.join(__dirname, '..', '..');
const HANDLERS_DIR = path.join(REPO_ROOT, 'services', 'functions', 'src', 'handlers');

export interface BackendStackProps extends StackProps {
  config: StageConfig;
  table: dynamodb.ITableV2;
  /** Optional email for CloudWatch alarm notifications. */
  opsEmail?: string | undefined;
}

/**
 * The event-driven backend (ARCHITECTURE §2, §5):
 *   API → DynamoDB + EventBridge Scheduler (one-time schedule per trip)
 *   Scheduler → evaluator → (reschedules itself) + ConnectionRiskChanged on the bus
 *   bus rule → notifier → SNS email
 * Failures of async invocations land in one DLQ.
 */
export class BackendStack extends Stack {
  readonly apiUrl: string;
  readonly httpApi: apigwv2.HttpApi;
  private readonly logGroups = new Map<string, logs.LogGroup>();

  constructor(scope: Construct, id: string, props: BackendStackProps) {
    super(scope, id, props);
    const { stage, allowedOrigins, appUrl } = props.config;
    const { table } = props;

    // ---------- shared resources ----------
    const dlq = new sqs.Queue(this, 'Dlq', {
      queueName: resourceName(stage, 'dlq'),
      retentionPeriod: Duration.days(4),
      enforceSSL: true,
    });

    const topic = new sns.Topic(this, 'TripAlerts', {
      topicName: resourceName(stage, 'trip-alerts'),
      displayName: 'Ouroboros',
    });

    const bus = new events.EventBus(this, 'Bus', { eventBusName: resourceName(stage, 'events') });

    const scheduleGroup = new scheduler.CfnScheduleGroup(this, 'ScheduleGroup', {
      name: resourceName(stage, 'trips'),
    });
    const scheduleArnPattern = `arn:${Aws.PARTITION}:scheduler:${this.region}:${this.account}:schedule/${scheduleGroup.name}/*`;

    // The evaluator's ARN is built from its fixed name so it can be passed to itself (no cycle).
    const evaluatorName = resourceName(stage, 'evaluator');
    const evaluatorArn = `arn:${Aws.PARTITION}:lambda:${this.region}:${this.account}:function:${evaluatorName}`;

    const schedulerRole = new iam.Role(this, 'SchedulerRole', {
      roleName: resourceName(stage, 'scheduler'),
      assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com', {
        conditions: { StringEquals: { 'aws:SourceAccount': this.account } },
      }),
    });
    dlq.grantSendMessages(schedulerRole);

    const schedulingEnv = {
      SCHEDULE_GROUP: scheduleGroup.name!,
      SCHEDULER_ROLE_ARN: schedulerRole.roleArn,
      EVALUATOR_ARN: evaluatorArn,
      DLQ_ARN: dlq.queueArn,
    };
    const baseEnv = { STAGE: stage, TABLE_NAME: table.tableName };

    // ---------- functions ----------
    const evaluatorFn = this.nodeFunction('EvaluatorFunction', {
      name: evaluatorName,
      entry: path.join(HANDLERS_DIR, 'evaluator.ts'),
      timeout: Duration.seconds(20),
      environment: {
        ...baseEnv,
        ...schedulingEnv,
        EVENT_BUS_NAME: bus.eventBusName,
        POWERTOOLS_SERVICE_NAME: 'ouroboros-evaluator',
      },
      onFailure: dlq,
    });

    const notifierFn = this.nodeFunction('NotifierFunction', {
      name: resourceName(stage, 'notifier'),
      entry: path.join(HANDLERS_DIR, 'notifier.ts'),
      timeout: Duration.seconds(10),
      environment: {
        ...baseEnv,
        TOPIC_ARN: topic.topicArn,
        APP_URL: appUrl,
        POWERTOOLS_SERVICE_NAME: 'ouroboros-notifier',
      },
      onFailure: dlq,
    });

    const apiFn = this.nodeFunction('ApiFunction', {
      name: resourceName(stage, 'api'),
      entry: path.join(HANDLERS_DIR, 'api.ts'),
      // Replay controls run the evaluator synchronously.
      timeout: Duration.seconds(20),
      environment: {
        ...baseEnv,
        ...schedulingEnv,
        TOPIC_ARN: topic.topicArn,
        POWERTOOLS_SERVICE_NAME: 'ouroboros-api',
      },
    });

    // ---------- permissions (least privilege) ----------
    for (const fn of [apiFn, evaluatorFn, notifierFn]) table.grantReadWriteData(fn);
    evaluatorFn.grantInvoke(schedulerRole);
    evaluatorFn.grantInvoke(apiFn);
    bus.grantPutEventsTo(evaluatorFn);
    topic.grantPublish(notifierFn);

    for (const fn of [apiFn, evaluatorFn]) {
      fn.addToRolePolicy(
        new iam.PolicyStatement({
          actions: [
            'scheduler:CreateSchedule',
            'scheduler:DeleteSchedule',
            'scheduler:GetSchedule',
          ],
          resources: [scheduleArnPattern],
        }),
      );
      schedulerRole.grantPassRole(fn.grantPrincipal);
    }
    // ListSchedules can't be scoped to a resource.
    apiFn.addToRolePolicy(
      new iam.PolicyStatement({ actions: ['scheduler:ListSchedules'], resources: ['*'] }),
    );
    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: [
          'sns:Subscribe',
          'sns:Unsubscribe',
          'sns:GetSubscriptionAttributes',
          'sns:SetSubscriptionAttributes',
          'sns:ListSubscriptionsByTopic',
        ],
        resources: [topic.topicArn, `${topic.topicArn}:*`],
      }),
    );

    // ---------- events: evaluator → bus → notifier ----------
    new events.Rule(this, 'RiskChangedRule', {
      ruleName: resourceName(stage, 'risk-changed'),
      eventBus: bus,
      eventPattern: { source: ['ouroboros.evaluator'], detailType: ['ConnectionRiskChanged'] },
      targets: [new targets.LambdaFunction(notifierFn, { deadLetterQueue: dlq, retryAttempts: 2 })],
    });

    // ---------- safety net: reconciler every 5 minutes ----------
    const reconcilerFn = this.nodeFunction('ReconcilerFunction', {
      name: resourceName(stage, 'reconciler'),
      entry: path.join(HANDLERS_DIR, 'reconciler.ts'),
      timeout: Duration.seconds(30),
      environment: {
        ...baseEnv,
        EVALUATOR_ARN: evaluatorArn,
        POWERTOOLS_SERVICE_NAME: 'ouroboros-reconciler',
      },
    });
    table.grantReadData(reconcilerFn);
    evaluatorFn.grantInvoke(reconcilerFn);
    new events.Rule(this, 'ReconcileRule', {
      ruleName: resourceName(stage, 'reconcile'),
      schedule: events.Schedule.rate(Duration.minutes(5)),
      targets: [new targets.LambdaFunction(reconcilerFn)],
    });

    // ---------- HTTP API ----------
    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: resourceName(stage, 'http'),
      corsPreflight: {
        allowOrigins: allowedOrigins,
        allowMethods: [
          apigwv2.CorsHttpMethod.GET,
          apigwv2.CorsHttpMethod.POST,
          apigwv2.CorsHttpMethod.DELETE,
          apigwv2.CorsHttpMethod.OPTIONS,
        ],
        allowHeaders: ['content-type', 'x-edit-token'],
        maxAge: Duration.hours(1),
      },
    });

    // Stage-wide throttling (ARCHITECTURE.md §7): 20 burst / 10 steady rps.
    const defaultStage = this.httpApi.defaultStage?.node.defaultChild as
      apigwv2.CfnStage | undefined;
    if (defaultStage) {
      defaultStage.defaultRouteSettings = { throttlingBurstLimit: 20, throttlingRateLimit: 10 };
    }

    const integration = new HttpLambdaIntegration('ApiIntegration', apiFn);
    const { GET, POST, DELETE } = apigwv2.HttpMethod;
    const routes: [string, apigwv2.HttpMethod[]][] = [
      ['/api/health', [GET]],
      ['/api/catalog/trains', [GET]],
      ['/api/catalog/trains/{trainNo}', [GET]],
      ['/api/scenarios', [GET]],
      ['/api/trips', [POST]],
      ['/api/trips/{tripId}', [GET, DELETE]],
      ['/api/trips/{tripId}/subscribers', [POST]],
      ['/api/trips/{tripId}/replay', [POST]],
      ['/api/trips/{tripId}/evaluate', [POST]],
    ];
    for (const [routePath, methods] of routes) {
      this.httpApi.addRoutes({ path: routePath, methods, integration });
    }

    new Observability(this, 'Observability', {
      stage,
      functions: {
        api: apiFn,
        evaluator: evaluatorFn,
        notifier: notifierFn,
        reconciler: reconcilerFn,
      },
      evaluatorLogGroup: this.logGroups.get('EvaluatorFunction')!,
      notifierLogGroup: this.logGroups.get('NotifierFunction')!,
      reconcilerLogGroup: this.logGroups.get('ReconcilerFunction')!,
      dlq,
      httpApi: this.httpApi,
      opsEmail: props.opsEmail,
    });

    this.apiUrl = this.httpApi.apiEndpoint;
    new CfnOutput(this, 'ApiUrl', { value: this.httpApi.apiEndpoint });
    new CfnOutput(this, 'TopicArn', { value: topic.topicArn });
    new CfnOutput(this, 'DlqUrl', { value: dlq.queueUrl });
  }

  /** Shared defaults for every Lambda: Node 24, Graviton, ESM bundle, X-Ray, 2-week logs. */
  private nodeFunction(
    id: string,
    opts: {
      name: string;
      entry: string;
      timeout: Duration;
      environment: Record<string, string>;
      /** For async-invoked functions: 2 retries, then the failed event goes to this queue. */
      onFailure?: sqs.IQueue;
    },
  ): nodejs.NodejsFunction {
    const logGroup = new logs.LogGroup(this, `${id}Logs`, {
      logGroupName: `/aws/lambda/${opts.name}`,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });
    this.logGroups.set(id, logGroup);

    return new nodejs.NodejsFunction(this, id, {
      functionName: opts.name,
      entry: opts.entry,
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_24_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: opts.timeout,
      tracing: lambda.Tracing.ACTIVE,
      logGroup,
      projectRoot: REPO_ROOT,
      depsLockFilePath: path.join(REPO_ROOT, 'package-lock.json'),
      ...(opts.onFailure
        ? { retryAttempts: 2, onFailure: new destinations.SqsDestination(opts.onFailure) }
        : {}),
      environment: {
        NODE_OPTIONS: '--enable-source-maps',
        POWERTOOLS_LOG_LEVEL: 'INFO',
        ...opts.environment,
      },
      bundling: {
        format: nodejs.OutputFormat.ESM,
        target: 'node24',
        minify: true,
        sourceMap: true,
        sourcesContent: false,
        mainFields: ['module', 'main'],
        // Lets CommonJS dependencies call require() inside the ESM bundle.
        banner:
          "import { createRequire } from 'module'; const require = createRequire(import.meta.url);",
      },
    });
  }
}
