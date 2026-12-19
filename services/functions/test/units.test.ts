import { ConnectionRiskChangedDetailSchema } from '@ouroboros/contracts';
import { virtualNow, type Assessment, type TripClock } from '@ouroboros/core';
import { describe, expect, it } from 'vitest';
import { ttlAfterJourney, wxPk } from '../src/adapters/keys.js';
import { nextScheduleTime } from '../src/adapters/scheduler.js';
import { hashToken, maskEmail, newToken, verifyEditToken } from '../src/adapters/tokens.js';
import { allResolvedTrains, istToIso, resolveLeg } from '../src/catalog.js';
import { formatIst, renderEmail } from '../src/email/render.js';
import { applyReplayAction } from '../src/replayClock.js';
import { assess, decideAlert, findAlternatives, stateVersion } from '../src/stubs/engine.js';

type Replay = Extract<TripClock, { mode: 'REPLAY' }>;
const replay: Replay = {
  mode: 'REPLAY',
  scenarioId: 'fog-classic',
  simEpoch: '2026-12-22T04:20:00.000Z',
  startedAt: '2026-12-19T10:00:00.000Z',
  speed: 10,
  offsetMin: 0,
};

describe('tokens', () => {
  it('verifies only the matching edit token', () => {
    const t = newToken();
    expect(t.length).toBeGreaterThanOrEqual(22);
    expect(verifyEditToken(t, hashToken(t))).toBe(true);
    expect(verifyEditToken('nope', hashToken(t))).toBe(false);
    expect(verifyEditToken(undefined, hashToken(t))).toBe(false);
  });
  it('masks emails', () => {
    expect(maskEmail('atul@gmail.com')).toBe('a***@gmail.com');
  });
});

describe('keys', () => {
  it('TTL is 7 days after the journey date (IST midnight)', () => {
    expect(ttlAfterJourney('2026-12-22')).toBe(Date.parse('2026-12-28T18:30:00Z') / 1000);
  });
  it('weather cells round to 0.25°', () => {
    expect(wxPk(28.6427, 77.2196)).toBe('WX#28.75#77.25');
  });
});

describe('nextScheduleTime', () => {
  it('rounds up to a whole minute, at least 1 minute ahead', () => {
    const now = new Date('2026-12-19T10:00:20.000Z');
    expect(nextScheduleTime(now, 0).toISOString()).toBe('2026-12-19T10:02:00.000Z');
    expect(nextScheduleTime(now, 5).toISOString()).toBe('2026-12-19T10:06:00.000Z');
  });
});

describe('replay clock actions', () => {
  const at = (iso: string) => new Date(iso);
  it('step adds virtual minutes', () => {
    const c = applyReplayAction(replay, { action: 'step', value: 5 }, at('2026-12-19T10:00:00Z'));
    expect(virtualNow(c, at('2026-12-19T10:00:00Z')).toISOString()).toBe(
      '2026-12-22T04:25:00.000Z',
    );
  });
  it('pause freezes and resume continues without a jump', () => {
    const paused = applyReplayAction(replay, { action: 'pause' }, at('2026-12-19T10:01:00Z'));
    expect(virtualNow(paused, at('2026-12-19T10:30:00Z')).toISOString()).toBe(
      '2026-12-22T04:30:00.000Z',
    );
    const resumed = applyReplayAction(paused, { action: 'resume' }, at('2026-12-19T10:30:00Z'));
    expect(resumed.pausedAt).toBeUndefined();
    expect(virtualNow(resumed, at('2026-12-19T10:31:00Z')).toISOString()).toBe(
      '2026-12-22T04:40:00.000Z',
    );
  });
  it('speed change keeps the current virtual time', () => {
    const now = at('2026-12-19T10:02:00Z');
    const before = virtualNow(replay, now).toISOString();
    const faster = applyReplayAction(replay, { action: 'speed', value: 30 }, now);
    expect(virtualNow(faster, now).toISOString()).toBe(before);
    expect(virtualNow(faster, at('2026-12-19T10:03:00Z')).getTime() - Date.parse(before)).toBe(
      30 * 60_000,
    );
  });
});

describe('stub catalog', () => {
  it('converts IST times to UTC, with day rollover', () => {
    expect(istToIso('2026-12-22', '13:40', 0)).toBe('2026-12-22T08:10:00.000Z');
    expect(istToIso('2026-12-22', '00:40', 1)).toBe('2026-12-22T19:10:00.000Z');
  });
  it('resolves legs only in travel order', () => {
    expect(resolveLeg('99101', 'CDG', 'NDLS', '2026-12-22', 1)?.schedArr).toBe(
      '2026-12-22T08:10:00.000Z',
    );
    expect(resolveLeg('99101', 'NDLS', 'CDG', '2026-12-22', 1)).toBeUndefined();
    expect(resolveLeg('00000', 'CDG', 'NDLS', '2026-12-22', 1)).toBeUndefined();
  });
});

describe('stub engine', () => {
  const leg1 = resolveLeg('99101', 'CDG', 'NDLS', '2026-12-22', 1)!;
  const leg2 = resolveLeg('99201', 'NDLS', 'PRYJ', '2026-12-22', 2)!;
  const trip = {
    tripId: 'T1',
    legs: [leg1, leg2] as const,
    interchange: 'NDLS',
    profile: 'LUGGAGE' as const,
  };
  const at = (iso: string) =>
    assess({
      trip: { ...trip, legs: [leg1, leg2] },
      leg1Obs: [],
      leg2Obs: [],
      visibilityM: null,
      stationWalkBaseMin: undefined,
      now: new Date(iso),
    });

  it('tells the fog-classic story from the clock', () => {
    expect(at('2026-12-22T04:40:00Z').state).toBe('ON_TRACK'); // 10:10 IST
    expect(at('2026-12-22T07:30:00Z').state).not.toBe('ON_TRACK'); // 13:00 IST
    expect(at('2026-12-22T09:45:00Z').state).toBe('MISSED'); // 15:15 IST
  });

  it('alerts AT_RISK only once confirmed, and never twice', () => {
    const a = (state: Assessment['state'], p: number) => ({
      ...at('2026-12-22T07:30:00Z'),
      state,
      pConnect: p,
    });
    const base = {
      tripId: 'T1',
      scheduledTransferAt: leg2.schedDep,
      now: new Date('2026-12-22T07:30:00Z'),
    };
    expect(
      decideAlert({ ...base, history: [a('WATCH', 0.7), a('AT_RISK', 0.5)], sent: [] }).send,
    ).toBe(false);
    const d = decideAlert({
      ...base,
      history: [a('WATCH', 0.7), a('AT_RISK', 0.5), a('AT_RISK', 0.45)],
      sent: [],
    });
    expect(d).toMatchObject({ send: true, kind: 'AT_RISK', dedupeKey: 'T1#AT_RISK#2' });
    expect(
      decideAlert({
        ...base,
        history: [a('AT_RISK', 0.5), a('AT_RISK', 0.4)],
        sent: [{ kind: 'AT_RISK', sentAt: '', stateVersion: 2 }],
      }).send,
    ).toBe(false);
    expect(stateVersion([a('WATCH', 0.7), a('AT_RISK', 0.5), a('AT_RISK', 0.45)])).toBe(2);
  });

  it('finds later trains from the interchange, sorted by arrival', () => {
    const alts = findAlternatives({
      trains: allResolvedTrains('2026-12-22'),
      from: 'NDLS',
      to: 'PRYJ',
      earliestDep: '2026-12-22T10:30:00.000Z', // 16:00 IST
      excludeTrainNo: '99201',
      latestDelayMin: () => null,
      sigmaMin: 6,
    });
    expect(alts.map((x) => x.trainNo)).toEqual(['99203', '99205', '99207']);
    expect(alts[0]!.pConnect).toBeGreaterThan(0.9);
  });
});

describe('email', () => {
  it('renders a calm, IST-timed AT_RISK email with next options', () => {
    const assessment: Assessment = {
      tripId: 'T1',
      evaluatedAt: '2026-12-22T07:30:00.000Z',
      state: 'AT_RISK',
      pConnect: 0.42,
      eta1: '2026-12-22T09:24:00.000Z',
      etd2: '2026-12-22T09:40:00.000Z',
      walkMin: 15,
      slackMin: 1,
      sigmaMin: 9.8,
      staleness: { leg1Min: 12, leg2Min: null },
      fogLevel: 2,
      dataQuiet: false,
      reasons: ['First train is 74 min late.'],
    };
    const detail = ConnectionRiskChangedDetailSchema.parse({
      version: '1',
      tripId: 'T1',
      kind: 'AT_RISK',
      dedupeKey: 'T1#AT_RISK#2',
      mode: 'REPLAY',
      assessment,
      alternatives: [
        {
          trainNo: '99203',
          name: 'Mail',
          dep: '2026-12-22T10:55:00.000Z',
          arr: '2026-12-22T18:25:00.000Z',
          delayMin: null,
          pConnect: 0.91,
        },
      ],
    });
    const { subject, body } = renderEmail(
      detail,
      { interchange: 'NDLS', leg1TrainNo: '99101', leg2TrainNo: '99201' },
      { tripUrl: 'http://x/trip/T1?t=v' },
    );
    expect(subject).toBe('⚠ At risk: your 15:10 connection at NDLS');
    expect(body).toContain('42% chance');
    expect(body).toContain('Expected arrival 14:54');
    expect(body).toContain('99203  dep 16:25  (91% chance)');
    expect(body).toContain('Fog Replay (simulated)');
    expect(formatIst('2026-12-22T09:40:00.000Z')).toBe('15:10');
  });
});
