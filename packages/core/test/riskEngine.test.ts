import { describe, expect, it } from 'vitest';
import { assess, stateFromP } from '../src/riskEngine.js';
import { minutesBetween } from '../src/math.js';
import { baseInput, ist, obs1, obs2, TRIP } from './fixtures.js';
import type { TransferProfile } from '../src/types.js';

const P12 = { platform: '12' };

describe('assess()', () => {
  it('1: both on time, fresh reports, platform known → ON_TRACK', () => {
    const a = assess(baseInput({ leg1Obs: [obs1('11:55', 0)], leg2Obs: [obs2('11:55', 0, P12)] }));
    expect(a.state).toBe('ON_TRACK');
    expect(a.pConnect).toBeGreaterThanOrEqual(0.99);
    expect(a.walkMin).toBe(15);
  });

  it('2: leg 1 +60 fresh, platform known → slack 15, ON_TRACK', () => {
    const a = assess(baseInput({ leg1Obs: [obs1('12:00', 60)], leg2Obs: [obs2('12:00', 0, P12)] }));
    expect(a.slackMin).toBe(15);
    expect(a.state).toBe('ON_TRACK');
  });

  it('3: leg 1 +72 fresh → slack ≈ 3, WATCH', () => {
    const a = assess(baseInput({ leg1Obs: [obs1('12:00', 72)], leg2Obs: [obs2('12:00', 0, P12)] }));
    expect(a.slackMin).toBe(3);
    expect(a.state).toBe('WATCH');
    expect(a.pConnect).toBeGreaterThanOrEqual(0.6);
    expect(a.pConnect).toBeLessThan(0.85);
  });

  it('4: leg 1 +80 fresh → slack ≈ −5, LIKELY_MISSED', () => {
    const a = assess(baseInput({ leg1Obs: [obs1('12:00', 80)], leg2Obs: [obs2('12:00', 0, P12)] }));
    expect(a.slackMin).toBe(-5);
    expect(a.state).toBe('LIKELY_MISSED');
  });

  it('5: as #3 but the report is 60 min old → lower p, AT_RISK', () => {
    const fresh = assess(
      baseInput({ leg1Obs: [obs1('12:00', 72)], leg2Obs: [obs2('12:00', 0, P12)] }),
    );
    const stale = assess(
      baseInput({ leg1Obs: [obs1('11:00', 72)], leg2Obs: [obs2('12:00', 0, P12)] }),
    );
    expect(stale.pConnect).toBeLessThan(fresh.pConnect);
    expect(stale.state).toBe('AT_RISK');
    expect(stale.staleness.leg1Min).toBe(60);
  });

  it('6: property: p never increases as staleness grows 0 → 90', () => {
    let last = Infinity;
    for (let age = 0; age <= 90; age += 5) {
      const at = new Date(ist('12:00').getTime() - age * 60_000);
      const hhmm = at.toISOString();
      const a = assess(
        baseInput({
          leg1Obs: [{ ...obs1('12:00', 72), at: hhmm }],
          leg2Obs: [obs2('12:00', 0, P12)],
        }),
      );
      expect(a.pConnect).toBeLessThanOrEqual(last);
      last = a.pConnect;
    }
  });

  it('7: visibility 40 m adds ≈ 0.25 × R1 to ETA1', () => {
    const input = { leg1Obs: [obs1('12:00', 0)], leg2Obs: [obs2('12:00', 0, P12)] };
    const clear = assess(baseInput(input));
    const fog = assess(baseInput({ ...input, visibilityM: 40 }));
    const R1 = minutesBetween(ist('12:00'), clear.eta1);
    expect(R1).toBeGreaterThan(60);
    expect(fog.fogLevel).toBe(3);
    expect(minutesBetween(clear.eta1, fog.eta1)).toBeCloseTo(0.25 * R1, 0);
    expect(fog.sigmaMin).toBeGreaterThan(clear.sigmaMin);
  });

  it('8: unknown visibility → fogLevel 1', () => {
    expect(assess(baseInput({ visibilityM: null })).fogLevel).toBe(1);
  });

  it('9: leg 1 +80, leg 2 +70 reported 5 min ago → fresh good news', () => {
    const a = assess(
      baseInput({ leg1Obs: [obs1('12:00', 80)], leg2Obs: [obs2('11:55', 70, P12)] }),
    );
    expect(['ON_TRACK', 'WATCH']).toContain(a.state);
    expect(a.reasons.join(' ')).toContain('also 70 min late');
  });

  it('10: as #9 but the leg-2 report is 45 min old → ignored', () => {
    const a = assess(
      baseInput({ leg1Obs: [obs1('12:00', 80)], leg2Obs: [obs2('11:15', 70, P12)] }),
    );
    expect(a.state).toBe('LIKELY_MISSED');
    expect(a.etd2).toBe(TRIP.legs[1].schedDep);
  });

  it('11: unknown platform adds 5 min walk and lowers p', () => {
    const known = assess(
      baseInput({ leg1Obs: [obs1('12:00', 72)], leg2Obs: [obs2('12:00', 0, P12)] }),
    );
    const unknown = assess(
      baseInput({ leg1Obs: [obs1('12:00', 72)], leg2Obs: [obs2('12:00', 0)] }),
    );
    expect(unknown.walkMin - known.walkMin).toBe(5);
    expect(unknown.pConnect).toBeLessThan(known.pConnect);
    expect(unknown.reasons.join(' ')).toContain('platform not announced yet');
  });

  it('12: property: LIGHT ≥ LUGGAGE ≥ EXTRA_TIME in p', () => {
    for (const delay of [40, 60, 70, 75, 80]) {
      const p = (profile: TransferProfile) =>
        assess(
          baseInput({
            trip: { ...TRIP, profile },
            leg1Obs: [obs1('12:00', delay)],
            leg2Obs: [obs2('12:00', 0, P12)],
          }),
        ).pConnect;
      expect(p('LIGHT')).toBeGreaterThanOrEqual(p('LUGGAGE'));
      expect(p('LUGGAGE')).toBeGreaterThanOrEqual(p('EXTRA_TIME'));
    }
  });

  it('13: leg 1 ARRIVED at NDLS with time to walk → p ≥ 0.95', () => {
    const a = assess(
      baseInput({
        now: ist('14:50'),
        leg1Obs: [obs1('14:48', 68, { event: 'ARRIVED', stationCode: 'NDLS' })],
        leg2Obs: [obs2('14:30', 0)],
      }),
    );
    expect(a.pConnect).toBeGreaterThanOrEqual(0.95);
    expect(a.state).toBe('ON_TRACK');
    expect(a.sigmaMin).toBeLessThanOrEqual(1);
  });

  it('14: leg 2 DEPARTED, leg 1 not arrived → MISSED, p = 0', () => {
    const a = assess(
      baseInput({
        now: ist('15:12'),
        leg1Obs: [obs1('15:00', 90)],
        leg2Obs: [obs2('15:10', 0, { event: 'DEPARTED' })],
      }),
    );
    expect(a.state).toBe('MISSED');
    expect(a.pConnect).toBe(0);
  });

  it('15: leg 1 arrived 14:50, leg 2 departed 15:12 → CONNECTED, p = 1', () => {
    const a = assess(
      baseInput({
        now: ist('15:15'),
        leg1Obs: [obs1('14:50', 70, { event: 'ARRIVED', stationCode: 'NDLS' })],
        leg2Obs: [obs2('15:12', 2, { event: 'DEPARTED' })],
      }),
    );
    expect(a.state).toBe('CONNECTED');
    expect(a.pConnect).toBe(1);
  });

  it('16: observations from the future are ignored', () => {
    const base = { leg1Obs: [obs1('11:50', 30)], leg2Obs: [obs2('11:50', 0)] };
    const without = assess(baseInput(base));
    const withFuture = assess(
      baseInput({
        leg1Obs: [...base.leg1Obs, obs1('12:30', 90)],
        leg2Obs: [...base.leg2Obs, obs2('12:30', 0, { event: 'DEPARTED' })],
      }),
    );
    expect(withFuture).toEqual(without);
  });

  it('17: no observations before leg-1 departure → stale null, on time, ON_TRACK', () => {
    const a = assess(baseInput({ now: ist('09:30') }));
    expect(a.staleness).toEqual({ leg1Min: null, leg2Min: null });
    expect(a.eta1).toBe(TRIP.legs[0].schedArr);
    expect(a.state).toBe('ON_TRACK');
  });

  it('18: no observations, now = sched dep + 40 → stale1 = 40, wider σ', () => {
    const fresh = assess(baseInput({ now: ist('10:40'), leg1Obs: [obs1('10:40', 0)] }));
    const silent = assess(baseInput({ now: ist('10:40') }));
    expect(silent.staleness.leg1Min).toBe(40);
    expect(silent.sigmaMin).toBeGreaterThan(fresh.sigmaMin);
  });

  it('19: data quiet when stale > 30 and ETA1 within 60 min', () => {
    const quiet = assess(baseInput({ now: ist('13:00'), leg1Obs: [obs1('12:25', 5)] }));
    expect(quiet.staleness.leg1Min).toBe(35);
    expect(minutesBetween(ist('13:00'), quiet.eta1)).toBe(45);
    expect(quiet.dataQuiet).toBe(true);
    expect(quiet.reasons.join(' ')).toContain('No update from the first train for 35 min');
    const recent = assess(baseInput({ now: ist('13:00'), leg1Obs: [obs1('12:40', 5)] }));
    expect(recent.dataQuiet).toBe(false);
  });

  it('20: purity: deep-equal output for the same input; inputs not mutated', () => {
    const leg1Obs = Object.freeze(
      [obs1('11:30', 40), obs1('11:00', 20)].map((o) => Object.freeze(o)),
    );
    const leg2Obs = Object.freeze([obs2('11:45', 10, P12)].map((o) => Object.freeze(o)));
    const input = Object.freeze(baseInput({ leg1Obs, leg2Obs, visibilityM: 150 }));
    const a = assess(input);
    const b = assess(input);
    expect(a).toEqual(b);
    expect(leg1Obs[0]?.at).toBe(obs1('11:30', 40).at);
    expect(a.reasons.length).toBeGreaterThan(0);
    expect(a.reasons.length).toBeLessThanOrEqual(4);
    expect(a.reasons.join(' ')).toContain('Thick fog ahead (~150 m)');
  });

  it('maps p to states at the thresholds', () => {
    expect(stateFromP(0.85)).toBe('ON_TRACK');
    expect(stateFromP(0.6)).toBe('WATCH');
    expect(stateFromP(0.3)).toBe('AT_RISK');
    expect(stateFromP(0.29)).toBe('LIKELY_MISSED');
  });
});
