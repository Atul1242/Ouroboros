import { describe, expect, it } from 'vitest';
import { STATION_PROFILES, findStation } from '../src/index.js';

describe('station profiles', () => {
  it('has unique station codes', () => {
    const codes = STATION_PROFILES.map((s) => s.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it('has plausible coordinates (inside India) and walk times', () => {
    for (const s of STATION_PROFILES) {
      expect(s.lat).toBeGreaterThan(6);
      expect(s.lat).toBeLessThan(37);
      expect(s.lon).toBeGreaterThan(68);
      expect(s.lon).toBeLessThan(98);
      expect(s.walkBaseMin).toBeGreaterThan(0);
      expect(s.walkBaseMin).toBeLessThanOrEqual(30);
    }
  });

  it('finds stations by code', () => {
    expect(findStation('NDLS')?.name).toBe('New Delhi');
    expect(findStation('XXXX')).toBeUndefined();
  });
});
