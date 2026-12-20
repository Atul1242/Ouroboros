import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import type {
  AlertKind,
  Assessment,
  Leg,
  TransferProfile,
  TripClock,
  TripStatus,
} from '@ouroboros/core';
import { cfg } from '../env.js';
import { memRepo } from '../local/memoryRepo.js';
import { isLocal } from '../local/runtime.js';
import {
  ACTIVE,
  META,
  alertSk,
  evalSk,
  hourSk,
  legSk,
  tripPk,
  ttlAfterJourney,
  wxPk,
} from './keys.js';

// LOCAL MODE: DYNAMODB_ENDPOINT (e.g. DynamoDB Local) if set, else the in-memory table.
const endpoint = process.env.DYNAMODB_ENDPOINT;
const memory = () => isLocal() && !endpoint;

const doc = DynamoDBDocumentClient.from(new DynamoDBClient(endpoint ? { endpoint } : {}), {
  marshallOptions: { removeUndefinedValues: true },
});

export interface Subscriber {
  emailMasked: string;
  subscriptionArn: string;
  /** Cached once true (a confirmation never reverts), so views stop asking SNS. */
  confirmed?: boolean;
}

export interface TripMeta {
  tripId: string;
  journeyDate: string;
  interchange: string;
  profile: TransferProfile;
  clock: TripClock;
  status: TripStatus;
  nextCheckAt: string;
  scheduleSeq: number;
  createdAt: string;
  editTokenHash: string;
  /** Read-only capability; stored as-is so emails can link to the trip (ARCHITECTURE §9). */
  viewToken: string;
  subscribers: Subscriber[];
}

export interface LegRecord extends Leg {
  trainName: string;
}

export interface AlertRecord {
  dedupeKey: string;
  kind: AlertKind;
  stateVersion: number;
  status: 'CLAIMED' | 'SENT';
  claimedAt: string;
  sentAt?: string;
  snsMessageId?: string;
  summary: string;
}

export interface TripBundle {
  meta: TripMeta;
  legs: [LegRecord, LegRecord];
  /** Oldest → newest. */
  evaluations: Assessment[];
  /** Oldest → newest. */
  alerts: AlertRecord[];
}

const table = () => cfg('TABLE_NAME');

export async function createTrip(meta: TripMeta, legs: [LegRecord, LegRecord]): Promise<void> {
  if (memory()) return memRepo.createTrip(meta, legs);
  const expiresAt = ttlAfterJourney(meta.journeyDate);
  const pk = tripPk(meta.tripId);
  await doc.send(
    new TransactWriteCommand({
      TransactItems: [
        {
          Put: {
            TableName: table(),
            Item: {
              PK: pk,
              SK: META,
              type: 'TRIP',
              ...meta,
              GSI1PK: ACTIVE,
              GSI1SK: meta.nextCheckAt,
              expiresAt,
            },
            ConditionExpression: 'attribute_not_exists(PK)',
          },
        },
        ...legs.map((leg) => ({
          Put: {
            TableName: table(),
            Item: { PK: pk, SK: legSk(leg.seq), type: 'LEG', ...leg, expiresAt },
            ConditionExpression: 'attribute_not_exists(PK)',
          },
        })),
      ],
    }),
  );
}

/** One Query returns the whole trip: META, LEG#1/2, every EVAL#, every ALERT#. */
export async function getTripBundle(tripId: string): Promise<TripBundle | undefined> {
  if (memory()) return memRepo.getTripBundle(tripId);
  const items: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const res = await doc.send(
      new QueryCommand({
        TableName: table(),
        KeyConditionExpression: 'PK = :pk',
        ExpressionAttributeValues: { ':pk': tripPk(tripId) },
        ExclusiveStartKey: startKey,
      }),
    );
    items.push(...((res.Items ?? []) as Record<string, unknown>[]));
    startKey = res.LastEvaluatedKey;
  } while (startKey);

  const meta = items.find((i) => i.SK === META) as unknown as TripMeta | undefined;
  const leg1 = items.find((i) => i.SK === legSk(1)) as unknown as LegRecord | undefined;
  const leg2 = items.find((i) => i.SK === legSk(2)) as unknown as LegRecord | undefined;
  if (!meta || !leg1 || !leg2) return undefined;

  const evaluations = items
    .filter((i) => String(i.SK).startsWith('EVAL#'))
    .sort((a, b) => String(a.SK).localeCompare(String(b.SK)))
    .map((i) => i.assessment as Assessment);
  const alerts = items
    .filter((i) => String(i.SK).startsWith('ALERT#'))
    .map((i) => i as unknown as AlertRecord)
    .sort((a, b) => a.claimedAt.localeCompare(b.claimedAt));

  return { meta, legs: [leg1, leg2], evaluations, alerts };
}

export async function putEvaluation(
  tripId: string,
  journeyDate: string,
  assessment: Assessment,
): Promise<void> {
  if (memory()) return memRepo.putEvaluation(tripId, assessment);
  await doc.send(
    new PutCommand({
      TableName: table(),
      Item: {
        PK: tripPk(tripId),
        SK: evalSk(assessment.evaluatedAt),
        type: 'EVAL',
        assessment,
        expiresAt: ttlAfterJourney(journeyDate),
      },
    }),
  );
}

/** Exactly-once alerts: returns false if this dedupeKey was already claimed. */
export async function tryClaimAlert(
  tripId: string,
  journeyDate: string,
  alert: Omit<AlertRecord, 'status' | 'claimedAt'>,
  now: Date,
): Promise<boolean> {
  if (memory()) return memRepo.tryClaimAlert(tripId, alert, now);
  try {
    await doc.send(
      new PutCommand({
        TableName: table(),
        Item: {
          PK: tripPk(tripId),
          SK: alertSk(alert.dedupeKey),
          type: 'ALERT',
          ...alert,
          status: 'CLAIMED',
          claimedAt: now.toISOString(),
          expiresAt: ttlAfterJourney(journeyDate),
        },
        ConditionExpression: 'attribute_not_exists(PK)',
      }),
    );
    return true;
  } catch (error) {
    if ((error as { name?: string }).name === 'ConditionalCheckFailedException') return false;
    throw error;
  }
}

/** Undo a claim when sending failed, so the retried event can send it. */
export async function releaseAlert(tripId: string, dedupeKey: string): Promise<void> {
  if (memory()) return memRepo.releaseAlert(tripId, dedupeKey);
  await doc.send(
    new DeleteCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: alertSk(dedupeKey) },
      ConditionExpression: '#s = :claimed',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: { ':claimed': 'CLAIMED' },
    }),
  );
}

export async function markAlertSent(
  tripId: string,
  dedupeKey: string,
  snsMessageId: string,
  sentAt: Date,
): Promise<void> {
  if (memory()) return memRepo.markAlertSent(tripId, dedupeKey, snsMessageId, sentAt);
  await doc.send(
    new UpdateCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: alertSk(dedupeKey) },
      UpdateExpression: 'SET #s = :sent, sentAt = :at, snsMessageId = :mid',
      ExpressionAttributeNames: { '#s': 'status' },
      ExpressionAttributeValues: {
        ':sent': 'SENT',
        ':at': sentAt.toISOString(),
        ':mid': snsMessageId,
      },
    }),
  );
}

export async function updateClock(tripId: string, clock: TripClock): Promise<void> {
  if (memory()) return memRepo.updateClock(tripId, clock);
  await doc.send(
    new UpdateCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: META },
      UpdateExpression: 'SET clock = :c',
      ExpressionAttributeValues: { ':c': clock },
    }),
  );
}

export async function updateSchedule(
  tripId: string,
  nextCheckAt: string,
  scheduleSeq: number,
): Promise<void> {
  if (memory()) return memRepo.updateSchedule(tripId, nextCheckAt, scheduleSeq);
  await doc.send(
    new UpdateCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: META },
      UpdateExpression: 'SET nextCheckAt = :n, GSI1SK = :n, scheduleSeq = :s',
      ConditionExpression: '#st = :active',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: { ':n': nextCheckAt, ':s': scheduleSeq, ':active': 'ACTIVE' },
    }),
  );
}

export async function addSubscriber(tripId: string, subscriber: Subscriber): Promise<void> {
  if (memory()) return memRepo.addSubscriber(tripId, subscriber);
  await doc.send(
    new UpdateCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: META },
      UpdateExpression: 'SET subscribers = list_append(subscribers, :s)',
      ExpressionAttributeValues: { ':s': [subscriber] },
    }),
  );
}

export async function markSubscriberConfirmed(tripId: string, index: number): Promise<void> {
  if (memory()) return memRepo.markSubscriberConfirmed(tripId, index);
  await doc.send(
    new UpdateCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: META },
      UpdateExpression: `SET subscribers[${Math.trunc(index)}].confirmed = :t`,
      ExpressionAttributeValues: { ':t': true },
    }),
  );
}

/** Ends monitoring and drops the trip out of the sparse ACTIVE index. */
export async function finishTrip(tripId: string, status: Exclude<TripStatus, 'ACTIVE'>) {
  if (memory()) return memRepo.finishTrip(tripId, status);
  await doc.send(
    new UpdateCommand({
      TableName: table(),
      Key: { PK: tripPk(tripId), SK: META },
      UpdateExpression: 'SET #st = :s REMOVE GSI1PK, GSI1SK',
      ExpressionAttributeNames: { '#st': 'status' },
      ExpressionAttributeValues: { ':s': status },
    }),
  );
}

// ---------- weather cache (WX#cell / HOUR#yyyy-mm-ddThh) ----------
export interface CachedVisibility {
  /** Hourly visibility in metres, keyed by UTC hour "yyyy-mm-ddThh". */
  hours: Record<string, number>;
  fetchedAt: string;
}

export async function getWeather(lat: number, lon: number): Promise<CachedVisibility | undefined> {
  if (memory()) return memRepo.getWeather(wxPk(lat, lon));
  const res = await doc.send(
    new GetCommand({ TableName: table(), Key: { PK: wxPk(lat, lon), SK: hourSk('latest') } }),
  );
  return res.Item ? (res.Item.value as CachedVisibility) : undefined;
}

export async function putWeather(lat: number, lon: number, value: CachedVisibility): Promise<void> {
  if (memory()) return memRepo.putWeather(wxPk(lat, lon), value);
  await doc.send(
    new PutCommand({
      TableName: table(),
      Item: {
        PK: wxPk(lat, lon),
        SK: hourSk('latest'),
        type: 'WX',
        value,
        expiresAt: Math.floor(Date.now() / 1000) + 6 * 3600,
      },
    }),
  );
}

// ---------- reconciler: ACTIVE trips whose next check is overdue (sparse GSI1) ----------
export interface OverdueTrip {
  tripId: string;
  nextCheckAt: string;
  clock: TripClock;
}

export async function listOverdueActive(beforeIso: string): Promise<OverdueTrip[]> {
  if (memory()) return memRepo.listOverdueActive(beforeIso);
  const out: OverdueTrip[] = [];
  let startKey: Record<string, unknown> | undefined;
  do {
    const res = await doc.send(
      new QueryCommand({
        TableName: table(),
        IndexName: 'GSI1',
        KeyConditionExpression: 'GSI1PK = :a AND GSI1SK <= :t',
        ExpressionAttributeValues: { ':a': ACTIVE, ':t': beforeIso },
        ExclusiveStartKey: startKey,
      }),
    );
    for (const i of res.Items ?? []) {
      out.push({
        tripId: String(i.tripId),
        nextCheckAt: String(i.nextCheckAt),
        clock: i.clock as TripClock,
      });
    }
    startKey = res.LastEvaluatedKey;
  } while (startKey);
  return out;
}
