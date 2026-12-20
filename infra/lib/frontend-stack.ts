import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';
import { resourceName, type StageConfig } from './config';

export interface FrontendStackProps extends StackProps {
  config: StageConfig;
  httpApi: apigwv2.IHttpApi;
  /** Built SPA (apps/web/dist). Run `npm run build -w @ouroboros/web` before deploying. */
  webDistPath: string;
}

/**
 * One origin for the browser (ADR-010): CloudFront serves the SPA from a private S3 bucket and
 * forwards /api/* to API Gateway uncached. No CORS needed in production.
 */
export class FrontendStack extends Stack {
  readonly siteUrl: string;

  constructor(scope: Construct, id: string, props: FrontendStackProps) {
    super(scope, id, props);
    const { stage } = props.config;

    const bucket = new s3.Bucket(this, 'Site', {
      bucketName: `${resourceName(stage, 'web')}-${this.account}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    // SPA routing without errorResponses (those would also rewrite API 404s into index.html).
    const spaRewrite = new cloudfront.Function(this, 'SpaRewrite', {
      functionName: resourceName(stage, 'spa-rewrite'),
      runtime: cloudfront.FunctionRuntime.JS_2_0,
      code: cloudfront.FunctionCode.fromInline(
        "function handler(event) { var r = event.request; if (r.uri.indexOf('.') === -1) { r.uri = '/index.html'; } return r; }",
      ),
    });

    const apiDomain = `${props.httpApi.apiId}.execute-api.${this.region}.amazonaws.com`;
    const distribution = new cloudfront.Distribution(this, 'Cdn', {
      comment: resourceName(stage, 'web'),
      defaultRootObject: 'index.html',
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200, // includes India edge locations
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        functionAssociations: [
          { function: spaRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST },
        ],
      },
      additionalBehaviors: {
        '/api/*': {
          origin: new origins.HttpOrigin(apiDomain),
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
        },
      },
    });

    new s3deploy.BucketDeployment(this, 'Deploy', {
      sources: [s3deploy.Source.asset(props.webDistPath)],
      destinationBucket: bucket,
      distribution,
      distributionPaths: ['/*'],
    });

    this.siteUrl = `https://${distribution.distributionDomainName}`;
    new CfnOutput(this, 'SiteUrl', { value: this.siteUrl });
  }
}
