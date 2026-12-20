import type { TripViewResponse } from '@ouroboros/contracts';
import { vi } from 'vitest';

export const AT_RISK_VIEW: TripViewResponse = {
  tripId: 'trip-123',
  journeyDate: '2026-12-22',
  mode: 'REPLAY',
  scenarioId: 'fog-classic',
  status: 'ACTIVE',
  profile: 'LUGGAGE',
  interchange: 'NDLS',
  legs: [
    {
      seq: 1,
      trainNo: '99101',
      trainName: 'Chandigarh–New Delhi Fog Express (illustrative)',
      from: 'CDG',
      to: 'NDLS',
      schedDep: '2026-12-22T04:30:00.000Z',
      schedArr: '2026-12-22T08:10:00.000Z',
      lastDelayMin: 74,
      lastReportAt: '2026-12-22T08:00:00.000Z',
      platform: null,
    },
    {
      seq: 2,
      trainNo: '99201',
      trainName: 'New Delhi–Prayagraj Express (illustrative)',
      from: 'NDLS',
      to: 'PRYJ',
      schedDep: '2026-12-22T09:40:00.000Z',
      schedArr: '2026-12-22T17:15:00.000Z',
      lastDelayMin: null,
      lastReportAt: null,
      platform: null,
    },
  ],
  virtualNow: '2026-12-22T08:12:00.000Z',
  assessment: {
    tripId: 'trip-123',
    evaluatedAt: '2026-12-22T08:12:00.000Z',
    state: 'AT_RISK',
    pConnect: 0.42,
    eta1: '2026-12-22T09:24:00.000Z',
    etd2: '2026-12-22T09:40:00.000Z',
    walkMin: 15,
    slackMin: 1,
    sigmaMin: 14,
    staleness: { leg1Min: 12, leg2Min: null },
    fogLevel: 3,
    dataQuiet: false,
    reasons: ['First train is 74 min late and fog is thick ahead.'],
  },
  alerts: [
    {
      kind: 'AT_RISK',
      sentAt: '2026-12-22T09:01:00.000Z',
      channel: 'EMAIL',
      summary: 'Your connection at New Delhi may be missed.',
    },
  ],
  alternatives: [
    {
      trainNo: '99203',
      name: 'New Delhi–Prayagraj Mail (illustrative)',
      dep: '2026-12-22T10:55:00.000Z',
      arr: '2026-12-22T18:25:00.000Z',
      delayMin: null,
      pConnect: 0.91,
    },
  ],
  subscribers: [{ email: 'a***@gmail.com', confirmed: false }],
  replay: { speed: 10, paused: false },
};

type Routes = Record<string, unknown>;

/** Replaces global fetch: the first route whose key is a prefix of the URL answers 200 with its body. */
export function mockFetch(routes: Routes) {
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    const key = Object.keys(routes)
      .sort((a, b) => b.length - a.length)
      .find((k) => url.startsWith(k));
    if (key === undefined) {
      return {
        ok: false,
        status: 404,
        json: async () => ({ type: 'about:blank', title: 'Not found', status: 404 }),
      } as Response;
    }
    return { ok: true, status: 200, json: async () => routes[key] } as Response;
  });
  vi.stubGlobal('fetch', fn);
  return fn;
}
