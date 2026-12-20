import { describe, expect, it } from 'vitest';
import { isTripFinished, nextCheckDelayMin } from '../src/cadence.js';
import { addMinutes, toIso } from '../src/math.js';
import { ist, LEG2, mkAssessment, TRIP } from './fixtures.js';

const NOW = ist('12:00');
const etaIn = (m: number) => toIso(addMinutes(NOW, m));

describe('nextCheckDelayMin', () => {
  it('scales with time to ETA1 and clamps to 2..15', () => {
    expect(nextCheckDelayMin(mkAssessment('ON_TRACK', 0.95, { eta1: etaIn(120) }), NOW)).toBe(15);
    expect(nextCheckDelayMin(mkAssessment('ON_TRACK', 0.95, { eta1: etaIn(30) }), NOW)).toBe(5);
    expect(nextCheckDelayMin(mkAssessment('ON_TRACK', 0.95, { eta1: etaIn(6) }), NOW)).toBe(2);
  });

  it('halves in thick fog', () => {
    const a = mkAssessment('ON_TRACK', 0.95, { eta1: etaIn(60), fogLevel: 2 });
    expect(nextCheckDelayMin(a, NOW)).toBe(5);
  });

  it('caps at 3 min when AT_RISK or worse', () => {
    expect(nextCheckDelayMin(mkAssessment('AT_RISK', 0.5, { eta1: etaIn(120) }), NOW)).toBe(3);
    expect(nextCheckDelayMin(mkAssessment('LIKELY_MISSED', 0.1, { eta1: etaIn(120) }), NOW)).toBe(
      3,
    );
  });

  it('stops for terminal states', () => {
    expect(nextCheckDelayMin(mkAssessment('MISSED', 0), NOW)).toBeNull();
    expect(nextCheckDelayMin(mkAssessment('CONNECTED', 1), NOW)).toBeNull();
  });

  it('rounds up to whole minutes', () => {
    expect(nextCheckDelayMin(mkAssessment('ON_TRACK', 0.95, { eta1: etaIn(40) }), NOW)).toBe(7);
  });
});

describe('isTripFinished', () => {
  it('is true for terminal states', () => {
    expect(isTripFinished(mkAssessment('MISSED', 0), TRIP, NOW)).toBe(true);
    expect(isTripFinished(mkAssessment('CONNECTED', 1), TRIP, NOW)).toBe(true);
  });

  it('is true only after leg-2 sched dep + 120 min', () => {
    const a = mkAssessment('WATCH', 0.7);
    expect(isTripFinished(a, TRIP, addMinutes(LEG2.schedDep, 120))).toBe(false);
    expect(isTripFinished(a, TRIP, addMinutes(LEG2.schedDep, 121))).toBe(true);
  });
});
