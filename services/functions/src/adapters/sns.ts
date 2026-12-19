import {
  GetSubscriptionAttributesCommand,
  PublishCommand,
  SNSClient,
  SubscribeCommand,
  UnsubscribeCommand,
} from '@aws-sdk/client-sns';
import { cfg } from '../env.js';

const sns = new SNSClient({});

/**
 * Subscribes an email to the shared alerts topic, filtered to this trip only.
 * AWS sends the recipient a confirmation email; nothing is delivered until they click it.
 */
export async function subscribeEmail(tripId: string, email: string): Promise<string> {
  const res = await sns.send(
    new SubscribeCommand({
      TopicArn: cfg('TOPIC_ARN'),
      Protocol: 'email',
      Endpoint: email,
      ReturnSubscriptionArn: true,
      Attributes: {
        FilterPolicyScope: 'MessageAttributes',
        FilterPolicy: JSON.stringify({ tripId: [tripId] }),
      },
    }),
  );
  return res.SubscriptionArn ?? 'pending confirmation';
}

export async function isConfirmed(subscriptionArn: string): Promise<boolean> {
  if (!subscriptionArn.startsWith('arn:')) return false;
  try {
    const res = await sns.send(
      new GetSubscriptionAttributesCommand({ SubscriptionArn: subscriptionArn }),
    );
    return res.Attributes?.PendingConfirmation === 'false';
  } catch {
    return false;
  }
}

/** Subject must be ≤ 100 chars and single-line (SNS email rule). */
export async function publishAlert(tripId: string, subject: string, body: string): Promise<string> {
  const res = await sns.send(
    new PublishCommand({
      TopicArn: cfg('TOPIC_ARN'),
      Subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 100),
      Message: body,
      MessageAttributes: { tripId: { DataType: 'String', StringValue: tripId } },
    }),
  );
  return res.MessageId ?? 'unknown';
}

export async function unsubscribe(subscriptionArn: string): Promise<void> {
  if (!subscriptionArn.startsWith('arn:')) return;
  try {
    await sns.send(new UnsubscribeCommand({ SubscriptionArn: subscriptionArn }));
  } catch {
    // Pending subscriptions can't be unsubscribed; they expire on their own after 3 days.
  }
}
