import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { DynamoDBDocumentClient, QueryCommand } from '@aws-sdk/lib-dynamodb';
import { mockClient } from 'aws-sdk-client-mock';
import { beforeEach, describe, expect, it } from 'vitest';
import { minOver, parseHourly, pickPoints } from '../src/adapters/openMeteo.js';
import { resetEnvForTests } from '../src/env.js';
import { handler as reconciler } from '../src/handlers/reconciler.js';
import { routePoints } from '../src/replayData.js';

Object.assign(process.env, {
  TABLE_NAME: 'tbl',
  EVALUATOR_ARN: 'arn:aws:lambda:ap-south-1:000000000000:function:eval',
});
resetEnvForTests();

const ddb = mockClient(DynamoDBDocumentClient);
const lambda = mockClient(LambdaClient);
beforeEach(() => {
  ddb.reset();
  lambda.reset();
});

describe('Open-Meteo parsing', () => {
  const body = {
    hourly: {
      time: ['2026-12-22T04:00', '2026-12-22T05:00', '2026-12-22T06:00', '2026-12-22T07:00'],
      visibility: [800, 150, null, 4000],
    },
  };

  it('keeps numeric hours and skips nulls', () => {
    expect(parseHourly(body)).toEqual({
      '2026-12-22T04': 800,
      '2026-12-22T05': 150,
      '2026-12-22T07': 4000,
    });
  });

  it('survives malformed bodies', () => {
    expect(parseHourly({})).toEqual({});
    expect(parseHourly({ hourly: { time: 'x', visibility: 3 } })).toEqual({});
  });

  it('takes the minimum across points within the window', () => {
    const a = parseHourly(body);
    const b = { '2026-12-22T06': 90 };
    expect(minOver([a, b], new Date('2026-12-22T04:30:00Z'), 3)).toBe(90);
    expect(minOver([a], new Date('2026-12-22T06:10:00Z'), 0)).toBeNull();
  });

  it('picks evenly spaced route points and keeps the interchange', () => {
    const pts = Array.from({ length: 6 }, (_, i) => ({ lat: i, lon: i }));
    expect(pickPoints(pts, 4).map((p) => p.lat)).toEqual([0, 2, 3, 5]);
    expect(pickPoints(pts.slice(0, 2), 4)).toHaveLength(2);
  });

  it('builds route points for leg 1 from the timetable and station list', () => {
    const pts = routePoints('99101', 'CDG', 'NDLS');
    expect(pts.length).toBeGreaterThanOrEqual(2);
    expect(routePoints('99101', 'NDLS', 'CDG')).toEqual([]);
  });
});

describe('reconciler', () => {
  it('restarts overdue active trips and skips paused replays', async () => {
    ddb.on(QueryCommand).resolves({
      Items: [
        { tripId: 'A', nextCheckAt: '2026-12-20T00:00:00Z', clock: { mode: 'LIVE' } },
        {
          tripId: 'B',
          nextCheckAt: '2026-12-20T00:00:00Z',
          clock: { mode: 'REPLAY', pausedAt: '2026-12-20T00:00:00Z' },
        },
      ],
    });
    lambda.on(InvokeCommand).resolves({ StatusCode: 202 });

    const res = await reconciler();
    expect(res).toEqual({ checked: 2, recovered: 1 });
    const calls = lambda.commandCalls(InvokeCommand);
    expect(calls).toHaveLength(1);
    const input = calls[0]!.args[0].input;
    expect(input.InvocationType).toBe('Event');
    expect(JSON.parse(Buffer.from(input.Payload as Uint8Array).toString())).toEqual({
      tripId: 'A',
      source: 'api-restart',
    });
    const q = ddb.commandCalls(QueryCommand)[0]!.args[0].input;
    expect(q.IndexName).toBe('GSI1');
  });
});
