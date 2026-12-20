import { describe, expect, it } from 'vitest';
import { walkMinutes } from '../src/transfer.js';

describe('walkMinutes', () => {
  it('computes NDLS (base 15) walk times for all profiles and platform states', () => {
    expect(walkMinutes({ stationBaseMin: 15, profile: 'LUGGAGE', platformKnown: true })).toBe(15);
    expect(walkMinutes({ stationBaseMin: 15, profile: 'LUGGAGE', platformKnown: false })).toBe(20);
    expect(walkMinutes({ stationBaseMin: 15, profile: 'LIGHT', platformKnown: true })).toBe(12);
    expect(walkMinutes({ stationBaseMin: 15, profile: 'EXTRA_TIME', platformKnown: true })).toBe(
      24,
    );
    expect(walkMinutes({ stationBaseMin: 15, profile: 'EXTRA_TIME', platformKnown: false })).toBe(
      29,
    );
  });

  it('falls back to defaultStationBaseMin when station is unknown', () => {
    expect(
      walkMinutes({ stationBaseMin: undefined, profile: 'LUGGAGE', platformKnown: true }),
    ).toBe(8);
  });
});
