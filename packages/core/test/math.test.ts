import { describe, expect, it } from 'vitest';
import { addMinutes, clamp, minutesBetween, normalCdf, toIso } from '../src/math.js';

describe('normalCdf', () => {
  it('matches standard normal reference values', () => {
    expect(normalCdf(0)).toBeCloseTo(0.5, 6);
    expect(normalCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normalCdf(-1.96)).toBeCloseTo(0.025, 3);
    expect(normalCdf(8)).toBeGreaterThan(0.9999);
    expect(normalCdf(-8)).toBeLessThan(0.0001);
  });

  it('is strictly monotonic over -5..5', () => {
    let prev = -1;
    for (let z = -5; z <= 5; z += 0.25) {
      const val = normalCdf(z);
      expect(val).toBeGreaterThan(prev);
      prev = val;
    }
  });
});

describe('clamp', () => {
  it('clamps below, within, and above bounds', () => {
    expect(clamp(-5, 0, 10)).toBe(0);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(15, 0, 10)).toBe(10);
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });
});

describe('time helpers', () => {
  it('computes minutesBetween for UTC strings and Dates', () => {
    expect(minutesBetween('2026-12-22T10:00:00Z', '2026-12-22T10:30:00Z')).toBe(30);
    expect(minutesBetween('2026-12-22T10:30:00Z', '2026-12-22T10:00:00Z')).toBe(-30);
    expect(minutesBetween(new Date('2026-12-22T10:00:00Z'), new Date('2026-12-22T10:45:00Z'))).toBe(
      45,
    );
  });

  it('handles +05:30 timezone offsets correctly', () => {
    // 15:30 IST === 10:00 UTC
    expect(minutesBetween('2026-12-22T15:30:00+05:30', '2026-12-22T10:30:00Z')).toBe(30);
  });

  it('addMinutes and toIso round-trip to UTC ISO', () => {
    const out = addMinutes('2026-12-22T13:40:00+05:30', 0);
    expect(toIso(out)).toBe('2026-12-22T08:10:00.000Z');
    expect(toIso(addMinutes(out, 25))).toBe('2026-12-22T08:35:00.000Z');
  });
});
