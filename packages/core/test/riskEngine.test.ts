import { describe, expect, it } from 'vitest';
import { minutesBetween } from '../src/math.js';
import { assess, type AssessInput } from '../src/riskEngine.js';
import type { Observation } from '../src/types.js';
import { ist, istIso, makeTrip, obs } from './fixtures.js';

const baseInput = (overrides: Partial<AssessInput> = {}): AssessInput => ({
  trip: makeTrip('LUGGAGE'),
  leg1Obs: [obs('12046', '11:55', 0)],
  leg2Obs: [obs('12418', '11:55', 0, { stationCode: 'NDLS', platform: '12' })],
  visibilityM: 20_000,
  stationWalkBaseMin: 15,
  now: ist('12:00'),
  ...overrides,
});

describe('assess (riskEngine)', () => {
  it('1. both on time, fresh reports, platform known → ON_TRACK, p ≥ 0.99', () => {
    const a = assess(baseInput());
    expect(a.state).toBe('ON_TRACK');
    expect(a.pConnect).toBeGreaterThanOrEqual(0.99);
    expect(a.walkMin).toBe(15);
  });

  it('2. leg 1 +60 fresh, platform known → slack 15, ON_TRACK', () => {
    const a = assess(baseInput({ leg1Obs: [obs('12046', '11:55', 60)] }));
    expect(a.slackMin).toBe(15);
    expect(a.state).toBe('ON_TRACK');
  });

  it('3. leg 1 +72 fresh, platform known → slack 3, WATCH (0.60–0.85)', () => {
    const a = assess(baseInput({ leg1Obs: [obs('12046', '11:55', 72)] }));
    expect(a.slackMin).toBe(3);
    expect(a.state).toBe('WATCH');
    expect(a.pConnect).toBeGreaterThanOrEqual(0.6);
    expect(a.pConnect).toBeLessThan(0.85);
  });

  it('4. leg 1 +80 fresh, platform known → slack -5, LIKELY_MISSED', () => {
    const a = assess(baseInput({ leg1Obs: [obs('12046', '11:55', 80)] }));
    expect(a.slackMin).toBe(-5);
    expect(a.state).toBe('LIKELY_MISSED');
  });

  it('5. as #3 but report 60 min old → lower p and wider sigma', () => {
    const fresh = assess(baseInput({ leg1Obs: [obs('12046', '11:55', 72)] }));
    const stale = assess(baseInput({ leg1Obs: [obs('12046', '11:00', 72)] }));
    expect(stale.sigmaMin).toBeGreaterThan(fresh.sigmaMin);
    expect(stale.pConnect).toBeLessThan(fresh.pConnect);
    expect(['WATCH', 'AT_RISK']).toContain(stale.state);
  });

  it('6. property: increasing staleness 0 → 90 min never increases pConnect', () => {
    let prevP = 1;
    const now = ist('12:00');
    for (let staleMin = 0; staleMin <= 90; staleMin += 15) {
      const reportAt = new Date(now.getTime() - staleMin * 60_000).toISOString();
      const a = assess(
        baseInput({
          leg1Obs: [obs('12046', '11:55', 72, { at: reportAt })],
          now,
        }),
      );
      expect(a.pConnect).toBeLessThanOrEqual(prevP);
      prevP = a.pConnect;
    }
  });

  it('7. dense fog (40 m) with R1 > 60 adds ≈ 0.25 × R1 to ETA1', () => {
    const clear = assess(baseInput({ visibilityM: 20_000 }));
    const dense = assess(baseInput({ visibilityM: 40 }));
    const r1 = minutesBetween(ist('12:00'), clear.eta1);
    const diff = minutesBetween(clear.eta1, dense.eta1);
    expect(dense.fogLevel).toBe(3);
    expect(diff).toBeCloseTo(0.25 * r1, 0);
  });

  it('8. visibility null → fogLevel 1 (conservative)', () => {
    const a = assess(baseInput({ visibilityM: null }));
    expect(a.fogLevel).toBe(1);
  });

  it('9. leg 1 +80, leg 2 +70 reported 5 min ago → fresh good news gives ON_TRACK/WATCH', () => {
    const a = assess(
      baseInput({
        leg1Obs: [obs('12046', '11:55', 80)],
        leg2Obs: [obs('12418', '11:55', 70, { stationCode: 'NDLS', platform: '12' })],
      }),
    );
    expect(['ON_TRACK', 'WATCH']).toContain(a.state);
  });

  it('10. as #9 but leg-2 report 45 min old → ignored, LIKELY_MISSED', () => {
    const a = assess(
      baseInput({
        leg1Obs: [obs('12046', '11:55', 80)],
        leg2Obs: [obs('12418', '11:15', 70, { stationCode: 'NDLS', platform: '12' })],
      }),
    );
    expect(a.state).toBe('LIKELY_MISSED');
  });

  it('11. platform unknown adds 5 min walk and lowers pConnect', () => {
    const known = assess(
      baseInput({
        leg1Obs: [obs('12046', '11:55', 72)],
        leg2Obs: [obs('12418', '11:55', 0, { stationCode: 'NDLS', platform: '12' })],
      }),
    );
    const unknown = assess(
      baseInput({
        leg1Obs: [obs('12046', '11:55', 72)],
        leg2Obs: [obs('12418', '11:55', 0, { stationCode: 'NDLS' })],
      }),
    );
    expect(unknown.walkMin - known.walkMin).toBe(5);
    expect(unknown.pConnect).toBeLessThan(known.pConnect);
  });

  it('12. property: LIGHT ≥ LUGGAGE ≥ EXTRA_TIME in pConnect', () => {
    const leg1Obs = [obs('12046', '11:55', 70)];
    const light = assess(baseInput({ trip: makeTrip('LIGHT'), leg1Obs }));
    const luggage = assess(baseInput({ trip: makeTrip('LUGGAGE'), leg1Obs }));
    const extra = assess(baseInput({ trip: makeTrip('EXTRA_TIME'), leg1Obs }));
    expect(light.pConnect).toBeGreaterThanOrEqual(luggage.pConnect);
    expect(luggage.pConnect).toBeGreaterThanOrEqual(extra.pConnect);
  });

  it('13. leg 1 ARRIVED at NDLS with time to walk → p ≥ 0.95', () => {
    const a = assess(
      baseInput({
        now: ist('14:40'),
        leg1Obs: [obs('12046', '14:40', 60, { stationCode: 'NDLS', event: 'ARRIVED' })],
      }),
    );
    expect(a.pConnect).toBeGreaterThanOrEqual(0.95);
    expect(a.state).toBe('ON_TRACK');
  });

  it('14. leg 2 DEPARTED, leg 1 not arrived → MISSED, p = 0', () => {
    const a = assess(
      baseInput({
        now: ist('15:15'),
        leg1Obs: [obs('12046', '15:00', 85)],
        leg2Obs: [obs('12418', '15:10', 0, { stationCode: 'NDLS', event: 'DEPARTED' })],
      }),
    );
    expect(a.state).toBe('MISSED');
    expect(a.pConnect).toBe(0);
  });

  it('15. leg 1 arrived 14:50, leg 2 departed 15:12 → CONNECTED, p = 1', () => {
    const a = assess(
      baseInput({
        now: ist('15:15'),
        leg1Obs: [obs('12046', '14:50', 70, { stationCode: 'NDLS', event: 'ARRIVED' })],
        leg2Obs: [obs('12418', '15:12', 2, { stationCode: 'NDLS', event: 'DEPARTED' })],
      }),
    );
    expect(a.state).toBe('CONNECTED');
    expect(a.pConnect).toBe(1);
  });

  it('16. ignores observations with at > now', () => {
    const withoutFuture = assess(baseInput());
    const withFuture = assess(
      baseInput({
        leg1Obs: [obs('12046', '11:55', 0), obs('12046', '12:30', 95)],
      }),
    );
    expect(withFuture).toEqual(withoutFuture);
  });

  it('17. no observations before leg-1 departure → stale null, d1 = 0, ON_TRACK', () => {
    const a = assess(baseInput({ now: ist('09:30'), leg1Obs: [], leg2Obs: [] }));
    expect(a.staleness.leg1Min).toBeNull();
    expect(a.staleness.leg2Min).toBeNull();
    expect(a.state).toBe('ON_TRACK');
  });

  it('18. no observations 40 min after sched dep → stale1 = 40, wider sigma', () => {
    const fresh = assess(
      baseInput({ now: ist('10:40'), leg1Obs: [obs('12046', '10:39', 0)], leg2Obs: [] }),
    );
    const silent = assess(baseInput({ now: ist('10:40'), leg1Obs: [], leg2Obs: [] }));
    expect(silent.staleness.leg1Min).toBe(40);
    expect(silent.sigmaMin).toBeGreaterThan(fresh.sigmaMin);
  });

  it('19. dataQuiet is true when stale1 > 30 and ETA1 ≤ 60 min; false when stale1 ≤ 30', () => {
    // now = 13:00, schedArr = 13:40 (ETA1 in 40 min)
    const quiet = assess(
      baseInput({
        now: ist('13:00'),
        leg1Obs: [obs('12046', '12:25', 0)], // stale 35 min
      }),
    );
    const notQuiet = assess(
      baseInput({
        now: ist('13:00'),
        leg1Obs: [obs('12046', '12:40', 0)], // stale 20 min
      }),
    );
    expect(quiet.dataQuiet).toBe(true);
    expect(notQuiet.dataQuiet).toBe(false);
    expect(quiet.reasons.some((r) => r.includes('No update'))).toBe(true);
  });

  it('20. purity: deep-equal on repeated calls and does not mutate frozen input arrays', () => {
    const leg1Obs = Object.freeze([
      Object.freeze(obs('12046', '11:55', 45)),
      Object.freeze(obs('12046', '11:00', 20)),
    ]) as Observation[];
    const leg2Obs = Object.freeze([
      Object.freeze(obs('12418', '11:50', 0, { stationCode: 'NDLS', platform: '12' })),
    ]) as Observation[];
    const input = baseInput({ leg1Obs, leg2Obs });
    const first = assess(input);
    const second = assess(input);
    expect(second).toEqual(first);
    expect(first.evaluatedAt).toBe(istIso('12:00'));
  });
});
