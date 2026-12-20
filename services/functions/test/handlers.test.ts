import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { LambdaClient } from '@aws-sdk/client-lambda';
import { CreateScheduleCommand, SchedulerClient } from '@aws-sdk/client-scheduler';
import {
  ListSubscriptionsByTopicCommand,
  PublishCommand,
  SetSubscriptionAttributesCommand,
  SNSClient,
  SubscribeCommand,
} from '@aws-sdk/client-sns';
import {
  DynamoDBDocumentClient,
  PutCommand,
  QueryCommand,
  TransactWriteCommand,
  UpdateCommand,
} from '@aws-sdk/lib-dynamodb';
import {
  CreateTripResponseSchema,
  ProblemDetailsSchema,
  TripViewResponseSchema,
} from '@ouroboros/contracts';
import type { APIGatewayProxyEventV2, EventBridgeEvent } from 'aws-lambda';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../src/adapters/tokens.js';
import { resolveLeg } from '../src/catalog.js';
import { resetEnvForTests } from '../src/env.js';
import { handler as api } from '../src/handlers/api.js';
import { handler as evaluator } from '../src/handlers/evaluator.js';
import { handler as notifier } from '../src/handlers/notifier.js';
import { assess } from '@ouroboros/core';

Object.assign(process.env, {
  STAGE: 'test',
  TABLE_NAME: 'tbl',
  TOPIC_ARN: 'arn:aws:sns:ap-south-1:000000000000:alerts',
  SCHEDULE_GROUP: 'grp',
  SCHEDULER_ROLE_ARN: 'arn:aws:iam::000000000000:role/sched',
  EVALUATOR_ARN: 'arn:aws:lambda:ap-south-1:000000000000:function:eval',
  DLQ_ARN: 'arn:aws:sqs:ap-south-1:000000000000:dlq',
  EVENT_BUS_NAME: 'bus',
  APP_URL: 'https://app.test',
});
resetEnvForTests();

// Tests never call the real internet: the weather lookup sees an offline network (→ null visibility).
vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline in tests')));

const ddb = mockClient(DynamoDBDocumentClient);
const sns = mockClient(SNSClient);
const sched = mockClient(SchedulerClient);
const eb = mockClient(EventBridgeClient);
mockClient(LambdaClient);

beforeEach(() => {
  ddb.reset();
  sns.reset();
  sched.reset();
  eb.reset();
});

function httpEvent(
  routeKey: string,
  init: Partial<APIGatewayProxyEventV2> = {},
): APIGatewayProxyEventV2 {
  const [method = 'GET', rawPath = '/'] = routeKey.split(' ');
  return {
    version: '2.0',
    routeKey,
    rawPath,
    rawQueryString: '',
    headers: {},
    isBase64Encoded: false,
    requestContext: {
      accountId: '0',
      apiId: 'a',
      domainName: 'd',
      domainPrefix: 'd',
      http: { method, path: rawPath, protocol: 'HTTP/1.1', sourceIp: '127.0.0.1', userAgent: 't' },
      requestId: 'r',
      routeKey,
      stage: '$default',
      time: '',
      timeEpoch: 0,
    },
    ...init,
  };
}

const leg1 = resolveLeg('99101', 'CDG', 'NDLS', '2026-12-22', 1)!;
const leg2 = resolveLeg('99201', 'NDLS', 'PRYJ', '2026-12-22', 2)!;
const EDIT = 'edit-token';
const VIEW = 'view-token';

function bundleItems(extra: Record<string, unknown>[] = [], seq = 3) {
  return [
    {
      PK: 'TRIP#T1',
      SK: 'META',
      tripId: 'T1',
      journeyDate: '2026-12-22',
      interchange: 'NDLS',
      profile: 'LUGGAGE',
      clock: {
        mode: 'REPLAY',
        scenarioId: 'fog-classic',
        simEpoch: '2026-12-22T07:30:00.000Z',
        startedAt: new Date().toISOString(),
        speed: 10,
        offsetMin: 0,
      },
      status: 'ACTIVE',
      nextCheckAt: '2026-12-19T10:00:00.000Z',
      scheduleSeq: seq,
      createdAt: '2026-12-19T09:00:00.000Z',
      editTokenHash: hashToken(EDIT),
      viewToken: VIEW,
      subscribers: [],
    },
    { PK: 'TRIP#T1', SK: 'LEG#1', ...leg1 },
    { PK: 'TRIP#T1', SK: 'LEG#2', ...leg2 },
    ...extra,
  ];
}

const createBody = {
  journeyDate: '2026-12-22',
  legs: [
    { trainNo: '99101', from: 'CDG', to: 'NDLS' },
    { trainNo: '99201', from: 'NDLS', to: 'PRYJ' },
  ],
  emails: ['someone@example.com'],
  mode: 'REPLAY',
  scenarioId: 'fog-classic',
};

describe('POST /api/trips', () => {
  it('creates the trip, subscribes the email and schedules the first check', async () => {
    ddb.on(TransactWriteCommand).resolves({});
    sns.on(SubscribeCommand).resolves({ SubscriptionArn: 'arn:aws:sns:x:y:z:sub-1' });
    sched.on(CreateScheduleCommand).resolves({});

    const res = await api(httpEvent('POST /api/trips', { body: JSON.stringify(createBody) }));
    expect(res.statusCode).toBe(201);
    const body = CreateTripResponseSchema.parse(JSON.parse(res.body ?? ''));

    const sub = sns.commandCalls(SubscribeCommand)[0]!.args[0].input;
    expect(JSON.parse(sub.Attributes!.FilterPolicy!)).toEqual({ tripId: [body.tripId] });
    const schedule = sched.commandCalls(CreateScheduleCommand)[0]!.args[0].input;
    expect(schedule.Name).toBe(`trip-${body.tripId}-1`);
    expect(schedule.ActionAfterCompletion).toBe('DELETE');
    expect(JSON.parse(schedule.Target!.Input!)).toEqual({ tripId: body.tripId, seq: 1 });

    const items = ddb.commandCalls(TransactWriteCommand)[0]!.args[0].input.TransactItems!;
    const meta = items[0]!.Put!.Item!;
    expect(meta.editTokenHash).toBe(hashToken(body.editToken));
    expect(meta.subscribers).toEqual([
      { emailMasked: 's***@example.com', subscriptionArn: 'arn:aws:sns:x:y:z:sub-1' },
    ]);
  });

  it('never enrols an already-confirmed email without a new confirmation', async () => {
    ddb.on(TransactWriteCommand).resolves({});
    sched.on(CreateScheduleCommand).resolves({});
    sns.on(SubscribeCommand).resolves({ SubscriptionArn: 'arn:aws:sns:x:y:z:sub-2' });
    sns.on(ListSubscriptionsByTopicCommand).resolves({
      Subscriptions: [
        { Protocol: 'email', Endpoint: 'someone@example.com', SubscriptionArn: 'arn:old' },
      ],
    });
    const res = await api(httpEvent('POST /api/trips', { body: JSON.stringify(createBody) }));
    expect(res.statusCode).toBe(201);
    expect(sns.commandCalls(SubscribeCommand)).toHaveLength(1);
    expect(sns.commandCalls(SetSubscriptionAttributesCommand)).toHaveLength(0);
  });

  it('rejects legs in the wrong order with field errors', async () => {
    const bad = {
      ...createBody,
      legs: [
        { trainNo: '99101', from: 'NDLS', to: 'CDG' },
        { trainNo: '99201', from: 'CDG', to: 'PRYJ' },
      ],
    };
    const res = await api(httpEvent('POST /api/trips', { body: JSON.stringify(bad) }));
    expect(res.statusCode).toBe(400);
    expect(ProblemDetailsSchema.parse(JSON.parse(res.body ?? '')).errors?.length).toBeGreaterThan(
      0,
    );
  });

  it('rejects invalid JSON', async () => {
    const res = await api(httpEvent('POST /api/trips', { body: '{nope' }));
    expect(res.statusCode).toBe(400);
  });
});

describe('GET /api/trips/{tripId}', () => {
  it('returns a contract-valid view with the view token', async () => {
    ddb.on(QueryCommand).resolves({ Items: bundleItems() });
    const res = await api(
      httpEvent('GET /api/trips/{tripId}', {
        pathParameters: { tripId: 'T1' },
        queryStringParameters: { t: VIEW },
      }),
    );
    expect(res.statusCode).toBe(200);
    const view = TripViewResponseSchema.parse(JSON.parse(res.body ?? ''));
    expect(view.mode).toBe('REPLAY');
    expect(view.assessment).toBeNull();
  });

  it('refuses a wrong token with 403', async () => {
    ddb.on(QueryCommand).resolves({ Items: bundleItems() });
    const res = await api(
      httpEvent('GET /api/trips/{tripId}', {
        pathParameters: { tripId: 'T1' },
        queryStringParameters: { t: 'wrong' },
      }),
    );
    expect(res.statusCode).toBe(403);
  });

  it('returns 404 for an unknown trip', async () => {
    ddb.on(QueryCommand).resolves({ Items: [] });
    const res = await api(
      httpEvent('GET /api/trips/{tripId}', { pathParameters: { tripId: 'nope' } }),
    );
    expect(res.statusCode).toBe(404);
  });
});

describe('evaluator', () => {
  it('evaluates, then schedules the next run of the current chain', async () => {
    ddb.on(QueryCommand).resolves({ Items: bundleItems() });
    ddb.on(PutCommand).resolves({});
    ddb.on(UpdateCommand).resolves({});
    sched.on(CreateScheduleCommand).resolves({});
    eb.on(PutEventsCommand).resolves({ FailedEntryCount: 0 });

    const res = await evaluator({ tripId: 'T1', seq: 3 });
    expect(res.status).toBe('scheduled');
    expect(sched.commandCalls(CreateScheduleCommand)[0]!.args[0].input.Name).toBe('trip-T1-4');
    expect(ddb.commandCalls(PutCommand)[0]!.args[0].input.Item!.SK).toMatch(/^EVAL#/);
  });

  it('never emails alerts for LIVE trips (no live feed in v1)', async () => {
    const items = bundleItems([], 3);
    (items[0] as Record<string, unknown>).clock = { mode: 'LIVE' };
    ddb.on(QueryCommand).resolves({ Items: items });
    ddb.on(PutCommand).resolves({});
    ddb.on(UpdateCommand).resolves({});
    sched.on(CreateScheduleCommand).resolves({});
    await evaluator({ tripId: 'T1', seq: 3 });
    expect(eb.commandCalls(PutEventsCommand)).toHaveLength(0);
  });

  it('does not fork the chain for stale or API-triggered runs', async () => {
    ddb.on(QueryCommand).resolves({ Items: bundleItems() });
    ddb.on(PutCommand).resolves({});
    eb.on(PutEventsCommand).resolves({ FailedEntryCount: 0 });
    expect((await evaluator({ tripId: 'T1', seq: 2 })).status).toBe('evaluated');
    expect((await evaluator({ tripId: 'T1', source: 'api' })).status).toBe('evaluated');
    expect(sched.commandCalls(CreateScheduleCommand)).toHaveLength(0);
  });
});

describe('notifier', () => {
  const now = new Date('2026-12-22T07:30:00.000Z');
  const assessment = assess({
    trip: { tripId: 'T1', legs: [leg1, leg2], interchange: 'NDLS', profile: 'LUGGAGE' },
    leg1Obs: [],
    leg2Obs: [],
    visibilityM: null,
    stationWalkBaseMin: undefined,
    now,
  });
  const event = {
    detail: {
      version: '1',
      tripId: 'T1',
      kind: 'AT_RISK',
      dedupeKey: 'T1#AT_RISK#2',
      mode: 'REPLAY',
      assessment,
      alternatives: [],
    },
  } as unknown as EventBridgeEvent<'ConnectionRiskChanged', unknown>;

  it('sends once via SNS with the trip filter attribute', async () => {
    ddb.on(QueryCommand).resolves({ Items: bundleItems() });
    ddb.on(PutCommand).resolves({});
    ddb.on(UpdateCommand).resolves({});
    sns.on(PublishCommand).resolves({ MessageId: 'm-1' });
    expect((await notifier(event)).status).toBe('sent');
    const pub = sns.commandCalls(PublishCommand)[0]!.args[0].input;
    expect(pub.MessageAttributes?.tripId?.StringValue).toBe('T1');
    expect(pub.Message).toContain(`https://app.test/trip/T1?t=${VIEW}`);
  });

  it('suppresses a duplicate event (alert already claimed)', async () => {
    ddb.on(QueryCommand).resolves({ Items: bundleItems() });
    ddb
      .on(PutCommand)
      .rejects(Object.assign(new Error('exists'), { name: 'ConditionalCheckFailedException' }));
    expect((await notifier(event)).status).toBe('duplicate');
    expect(sns.commandCalls(PublishCommand)).toHaveLength(0);
  });
});
