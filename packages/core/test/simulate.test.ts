import { describe, expect, it } from 'vitest';
import { simulate } from '../src/simulate.js';
import { minutesBetween } from '../src/math.js';
import { ist, obs1, obs2, TRIP } from './fixtures.js';

const observations = [
  obs1('10:05', 5, { stationCode: 'CDG' }),
  obs1('12:00', 80),
  obs2('15:10', 0, { event: 'DEPARTED' }),
];

describe('simulate', () => {
  it('steps by stepMin and stops when the trip is finished', () => {
    const steps = simulate({
      trip: TRIP,
      observations,
      visibilityAt: () => 20_000,
      stationWalkBaseMin: 15,
      start: ist('09:50'),
      end: ist('18:00'),
      stepMin: 10,
    });
    expect(minutesBetween(steps[0]?.at ?? '', steps[1]?.at ?? '')).toBe(10);
    expect(steps.at(-1)?.assessment.state).toBe('MISSED');
    const kinds = steps.filter((s) => s.decision.send).map((s) => s.decision.kind);
    expect(kinds).toContain('LIKELY_MISSED');
    expect(kinds.at(-1)).toBe('MISSED');
  });

  it('uses production cadence when stepMin is omitted and respects `end`', () => {
    const steps = simulate({
      trip: TRIP,
      observations,
      visibilityAt: () => 20_000,
      stationWalkBaseMin: 15,
      start: ist('09:50'),
      end: ist('11:00'),
    });
    expect(steps.length).toBeGreaterThan(1);
    expect(Date.parse(steps.at(-1)?.at ?? '')).toBeLessThanOrEqual(ist('11:00').getTime());
    // ETA ~13:40 at 09:50 → far away → 15-min cadence
    expect(minutesBetween(steps[0]?.at ?? '', steps[1]?.at ?? '')).toBe(15);
  });
});
