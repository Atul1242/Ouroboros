import {
  GetSubscriptionAttributesCommand,
  ListSubscriptionsByTopicCommand,
  PublishCommand,
  SetSubscriptionAttributesCommand,
  SNSClient,
  SubscribeCommand,
  UnsubscribeCommand,
} from '@aws-sdk/client-sns';
import { cfg } from '../env.js';
import { isLocal, localSendEmail } from '../local/runtime.js';

const sns = new SNSClient({});

/** SNS allows up to 150 filter values per policy; keep the most recent trips. */
const MAX_TRIPS_PER_SUBSCRIPTION = 100;

/**
 * One SNS subscription per email address, shared by all of that person's trips.
 * Its filter policy lists the trip IDs it should receive, so:
 * - a NEW email gets AWS's one-time confirmation email;
 * - an email that's already CONFIRMED just has the new trip added, with no second confirmation.
 */
export async function subscribeEmail(tripId: string, email: string): Promise<string> {
  if (isLocal()) return `arn:local:email:${email}`; // local outbox needs no confirmation
  const existing = await findConfirmedSubscription(email);
  if (existing) {
    await updateTripFilter(existing, (ids) => [...ids.filter((id) => id !== tripId), tripId]);
    return existing;
  }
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

async function findConfirmedSubscription(email: string): Promise<string | undefined> {
  const wanted = email.trim().toLowerCase();
  let nextToken: string | undefined;
  do {
    const page = await sns.send(
      new ListSubscriptionsByTopicCommand({ TopicArn: cfg('TOPIC_ARN'), NextToken: nextToken }),
    );
    const match = page.Subscriptions?.find(
      (s) =>
        s.Protocol === 'email' &&
        s.Endpoint?.toLowerCase() === wanted &&
        s.SubscriptionArn?.startsWith('arn:'), // pending ones show "PendingConfirmation"
    );
    if (match?.SubscriptionArn) return match.SubscriptionArn;
    nextToken = page.NextToken;
  } while (nextToken);
  return undefined;
}

async function updateTripFilter(
  subscriptionArn: string,
  change: (tripIds: string[]) => string[],
): Promise<string[]> {
  const attrs = await sns.send(
    new GetSubscriptionAttributesCommand({ SubscriptionArn: subscriptionArn }),
  );
  const policy = JSON.parse(attrs.Attributes?.FilterPolicy ?? '{}') as { tripId?: string[] };
  const tripIds = change(policy.tripId ?? []).slice(-MAX_TRIPS_PER_SUBSCRIPTION);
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
