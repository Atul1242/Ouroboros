import { describe, expect, it } from 'vitest';
import { delayGrowthPerRunMin, FOG_LABELS, fogLevelFromVisibility } from '../src/fog.js';

describe('fogLevelFromVisibility', () => {
  it('maps visibility boundaries accurately', () => {
    expect(fogLevelFromVisibility(0)).toBe(3);
    expect(fogLevelFromVisibility(49)).toBe(3);
    expect(fogLevelFromVisibility(50)).toBe(2);
    expect(fogLevelFromVisibility(199)).toBe(2);
    expect(fogLevelFromVisibility(200)).toBe(1);
    expect(fogLevelFromVisibility(999)).toBe(1);
    expect(fogLevelFromVisibility(1000)).toBe(0);
    expect(fogLevelFromVisibility(24_000)).toBe(0);
    expect(fogLevelFromVisibility(null)).toBe(1);
  });
});

describe('delayGrowthPerRunMin', () => {
  it('returns configured growth factors per level', () => {
    expect(delayGrowthPerRunMin(0)).toBe(0);
    expect(delayGrowthPerRunMin(1)).toBe(0.05);
    expect(delayGrowthPerRunMin(2)).toBe(0.12);
    expect(delayGrowthPerRunMin(3)).toBe(0.25);
  });

  it('provides human-readable labels for all 4 levels', () => {
    expect(FOG_LABELS).toEqual(['Clear', 'Moderate', 'Thick', 'Dense']);
  });
});
