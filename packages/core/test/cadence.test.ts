import { describe, expect, it } from 'vitest';
import { isTripFinished, nextCheckDelayMin } from '../src/cadence.js';
import type { Assessment } from '../src/types.js';
import { ist, istIso, makeTrip } from './fixtures.js';

function makeA(overrides: Partial<Assessment> = {}): Assessment {
  return {
    tripId: 'trip-1',
    evaluatedAt: istIso('12:00'),
    state: 'ON_TRACK',
    pConnect: 0.9,
    eta1: istIso('14:00'),
    etd2: istIso('15:10'),
    walkMin: 15,
    slackMin: 55,
    sigmaMin: 5,
    staleness: { leg1Min: 5, leg2Min: 5 },
    fogLevel: 0,
    dataQuiet: false,
    reasons: [],
    ...overrides,
  };
}

describe('nextCheckDelayMin', () => {
  it('caps clear ON_TRACK cadence at 15 min when ETA is 120 min away', () => {
    expect(nextCheckDelayMin(makeA({ eta1: istIso('14:00') }), ist('12:00'))).toBe(15);
  });

  it('scales by m / 6 within bounds', () => {
    expect(nextCheckDelayMin(makeA({ eta1: istIso('12:30') }), ist('12:00'))).toBe(5);
    expect(nextCheckDelayMin(makeA({ eta1: istIso('12:06') }), ist('12:00'))).toBe(2);
  });

  it('halves delay when fogLevel >= 2 (floored at 2)', () => {
    expect(nextCheckDelayMin(makeA({ eta1: istIso('13:00'), fogLevel: 2 }), ist('12:00'))).toBe(5);
  });

  it('caps at 3 min when severity >= AT_RISK', () => {
    expect(
      nextCheckDelayMin(makeA({ eta1: istIso('14:00'), state: 'AT_RISK' }), ist('12:00')),
    ).toBe(3);
  });

  it('returns null for terminal states CONNECTED and MISSED', () => {
    expect(nextCheckDelayMin(makeA({ state: 'CONNECTED' }), ist('12:00'))).toBeNull();
    expect(nextCheckDelayMin(makeA({ state: 'MISSED' }), ist('12:00'))).toBeNull();
  });
});

describe('isTripFinished', () => {
  const trip = makeTrip();

  it('is true for CONNECTED or MISSED immediately', () => {
    expect(isTripFinished(makeA({ state: 'CONNECTED' }), trip, ist('12:00'))).toBe(true);
    expect(isTripFinished(makeA({ state: 'MISSED' }), trip, ist('12:00'))).toBe(true);
  });

  it('is true when now > S2d + 120 min', () => {
    expect(isTripFinished(makeA({ state: 'AT_RISK' }), trip, ist('17:10'))).toBe(false);
    expect(isTripFinished(makeA({ state: 'AT_RISK' }), trip, ist('17:11'))).toBe(true);
  });
});
