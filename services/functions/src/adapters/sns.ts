import {
  GetSubscriptionAttributesCommand,
  PublishCommand,
  SetSubscriptionAttributesCommand,
  SNSClient,
  SubscribeCommand,
  UnsubscribeCommand,
} from '@aws-sdk/client-sns';
import { cfg } from '../env.js';
import { isLocal, localSendEmail } from '../local/runtime.js';

const sns = new SNSClient({});

export async function subscribeEmail(tripId: string, email: string): Promise<string> {
  if (isLocal()) return `arn:local:email:${email}`; // local outbox needs no confirmation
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

/** Stops alerts for one trip; drops the subscription only when no trips are left on it. */
export async function detachTrip(subscriptionArn: string, tripId: string): Promise<void> {
  if (isLocal()) return;
  if (!subscriptionArn.startsWith('arn:')) return;
  try {
    const remaining = await updateTripFilter(subscriptionArn, (ids) =>
      ids.filter((id) => id !== tripId),
    );
    if (remaining.length === 0) {
      await sns.send(new UnsubscribeCommand({ SubscriptionArn: subscriptionArn }));
    }
  } catch {
    // Pending subscriptions can't be changed; they expire on their own after 3 days.
  }
}

export async function isConfirmed(subscriptionArn: string): Promise<boolean> {
  if (isLocal()) return true;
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
  if (isLocal()) return localSendEmail(tripId, subject, body);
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

async function updateTripFilter(
  subscriptionArn: string,
  change: (tripIds: string[]) => string[],
): Promise<string[]> {
  const attrs = await sns.send(
    new GetSubscriptionAttributesCommand({ SubscriptionArn: subscriptionArn }),
  );
  const policy = JSON.parse(attrs.Attributes?.FilterPolicy ?? '{}') as { tripId?: string[] };
  const tripIds = change(policy.tripId ?? []);
  if (tripIds.length > 0) {
    await sns.send(
      new SetSubscriptionAttributesCommand({
        SubscriptionArn: subscriptionArn,
        AttributeName: 'FilterPolicy',
        AttributeValue: JSON.stringify({ tripId: tripIds }),
      }),
    );
  }
  return tripIds;
}
