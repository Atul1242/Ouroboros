import * as path from 'node:path';
import { CfnOutput, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';
import { resourceName, type StageConfig } from './config';

const REPO_ROOT = path.join(__dirname, '..', '..');
const HANDLERS_DIR = path.join(REPO_ROOT, 'services', 'functions', 'src', 'handlers');

export interface BackendStackProps extends StackProps {
  config: StageConfig;
  table: dynamodb.ITableV2;
}

/**
 * Phase 0: api Lambda + HTTP API with GET /api/health.
 * Phase 2 adds: evaluator, notifier, reconciler, Scheduler group + role, event bus + rule, SNS, DLQ.
 */
export class BackendStack extends Stack {
  readonly apiUrl: string;

  constructor(scope: Construct, id: string, props: BackendStackProps) {
    super(scope, id, props);
    const { stage, allowedOrigins } = props.config;

    const apiFn = this.nodeFunction('ApiFunction', {
      name: resourceName(stage, 'api'),
      entry: path.join(HANDLERS_DIR, 'api.ts'),
      timeout: Duration.seconds(10),
      environment: {
        STAGE: stage,
        TABLE_NAME: props.table.tableName,
        POWERTOOLS_SERVICE_NAME: 'ouroboros-api',
      },
    });
    props.table.grantReadWriteData(apiFn);

    const httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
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
    const defaultStage = httpApi.defaultStage?.node.defaultChild as apigwv2.CfnStage | undefined;
    if (defaultStage) {
      defaultStage.defaultRouteSettings = { throttlingBurstLimit: 20, throttlingRateLimit: 10 };
    }

    const apiIntegration = new HttpLambdaIntegration('ApiIntegration', apiFn);
    httpApi.addRoutes({
      path: '/api/health',
      methods: [apigwv2.HttpMethod.GET],
      integration: apiIntegration,
    });

    this.apiUrl = httpApi.apiEndpoint;
    new CfnOutput(this, 'ApiUrl', { value: httpApi.apiEndpoint });
  }

  /** Shared defaults for every Lambda: Node 24, Graviton, ESM bundle, X-Ray, 2-week logs. */
  private nodeFunction(
    id: string,
    opts: {
      name: string;
      entry: string;
      timeout: Duration;
      environment: Record<string, string>;
    },
  ): nodejs.NodejsFunction {
    const logGroup = new logs.LogGroup(this, `${id}Logs`, {
      logGroupName: `/aws/lambda/${opts.name}`,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });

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
