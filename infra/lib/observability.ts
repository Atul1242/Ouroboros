import { Duration } from 'aws-cdk-lib';
import type * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import type * as lambda from 'aws-cdk-lib/aws-lambda';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import type * as sqs from 'aws-cdk-lib/aws-sqs';
import { Construct } from 'constructs';
import { resourceName } from './config';

export interface ObservabilityProps {
  stage: string;
  functions: Record<string, lambda.Function>;
  evaluatorLogGroup: logs.ILogGroup;
  notifierLogGroup: logs.ILogGroup;
  reconcilerLogGroup: logs.ILogGroup;
  dlq: sqs.IQueue;
  httpApi: apigwv2.IHttpApi;
  /** Optional: email the team on alarms (`-c opsEmail=...`). */
  opsEmail?: string | undefined;
}

const NAMESPACE = 'Ouroboros';

/**
 * ARCHITECTURE §10: alarms on any Lambda error and on the DLQ, an ops topic, business metrics
 * derived from the structured logs (no code changes, no EMF cost), and one dashboard.
 */
export class Observability extends Construct {
  readonly opsTopic: sns.Topic;

  constructor(scope: Construct, id: string, props: ObservabilityProps) {
    super(scope, id);
    const { stage } = props;

    this.opsTopic = new sns.Topic(this, 'OpsTopic', { topicName: resourceName(stage, 'ops') });
    if (props.opsEmail) this.opsTopic.addSubscription(new subs.EmailSubscription(props.opsEmail));
    const notify = new cwActions.SnsAction(this.opsTopic);

    // Business metrics from log lines the handlers already write.
    const logMetric = (
      name: string,
      logGroup: logs.ILogGroup,
      pattern: logs.IFilterPattern,
    ): cloudwatch.Metric => {
      new logs.MetricFilter(this, `${name}Filter`, {
        logGroup,
        metricNamespace: NAMESPACE,
        metricName: name,
        filterPattern: pattern,
        metricValue: '1',
        dimensions: undefined,
      });
      return new cloudwatch.Metric({
        namespace: NAMESPACE,
        metricName: name,
        statistic: 'Sum',
        period: Duration.minutes(5),
      });
    };
    const evaluations = logMetric(
      'EvaluationsRun',
      props.evaluatorLogGroup,
      logs.FilterPattern.stringValue('$.message', '=', 'evaluated'),
    );
    const alertsSent = logMetric(
      'AlertsSent',
      props.notifierLogGroup,
      logs.FilterPattern.stringValue('$.message', '=', 'alert sent'),
    );
    const recovered = logMetric(
      'SchedulesRecovered',
      props.reconcilerLogGroup,
      logs.FilterPattern.stringValue('$.message', '=', 'schedule recovered'),
    );

    // Alarms: any Lambda error in 5 minutes, anything in the DLQ.
    const errorWidgets: cloudwatch.IMetric[] = [];
    for (const [name, fn] of Object.entries(props.functions)) {
      const errors = fn.metricErrors({ period: Duration.minutes(5), statistic: 'Sum' });
      errorWidgets.push(errors.with({ label: name }));
      new cloudwatch.Alarm(this, `${name}Errors`, {
        alarmName: resourceName(stage, `${name}-errors`),
        metric: errors,
        threshold: 0,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }).addAlarmAction(notify);
    }
    const dlqDepth = props.dlq.metricApproximateNumberOfMessagesVisible({
      period: Duration.minutes(5),
      statistic: 'Maximum',
    });
    new cloudwatch.Alarm(this, 'DlqNotEmpty', {
      alarmName: resourceName(stage, 'dlq-not-empty'),
      metric: dlqDepth,
      threshold: 0,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    }).addAlarmAction(notify);

    const fns = Object.entries(props.functions);
    new cloudwatch.Dashboard(this, 'Dashboard', {
      dashboardName: `Ouroboros-${stage}`,
      widgets: [
        [
          new cloudwatch.GraphWidget({
            title: 'Evaluations and alerts',
            left: [
              evaluations.with({ label: 'Evaluations' }),
              alertsSent.with({ label: 'Alerts sent' }),
            ],
            right: [recovered.with({ label: 'Schedules recovered' })],
            width: 12,
          }),
          new cloudwatch.GraphWidget({
            title: 'Lambda errors',
            left: errorWidgets,
            width: 12,
          }),
        ],
        [
          new cloudwatch.GraphWidget({
            title: 'Lambda invocations',
            left: fns.map(([name, fn]) =>
              fn.metricInvocations({ period: Duration.minutes(5) }).with({ label: name }),
            ),
            width: 8,
          }),
          new cloudwatch.GraphWidget({
            title: 'Lambda duration p90 (ms)',
            left: fns.map(([name, fn]) =>
              fn
                .metricDuration({ period: Duration.minutes(5), statistic: 'p90' })
                .with({ label: name }),
            ),
            width: 8,
          }),
          new cloudwatch.GraphWidget({
            title: 'API and DLQ',
            left: [
              props.httpApi
                .metricServerError({ period: Duration.minutes(5) })
                .with({ label: 'API 5xx' }),
              props.httpApi
                .metricClientError({ period: Duration.minutes(5) })
                .with({ label: 'API 4xx' }),
            ],
            right: [dlqDepth.with({ label: 'DLQ messages' })],
            width: 8,
          }),
        ],
      ],
    });
  }
}
