import { describe, expect, it } from 'vitest';
import { ENGINE_CONFIG, RISK_STATES, STATE_SEVERITY } from '../src/index.js';

describe('ENGINE_CONFIG sanity', () => {
  it('fog thresholds are increasing', () => {
    const { denseBelowM, thickBelowM, moderateBelowM } = ENGINE_CONFIG.fog;
    expect(denseBelowM).toBeLessThan(thickBelowM);
    expect(thickBelowM).toBeLessThan(moderateBelowM);
  });

  it('has a growth rate for every fog level, increasing with fog', () => {
    const g = ENGINE_CONFIG.fog.growthPerRunMin;
    expect(g).toHaveLength(4);
    expect([...g]).toEqual([...g].sort((a, b) => a - b));
  });

  it('state thresholds are ordered', () => {
    const { onTrackMin, watchMin, atRiskMin } = ENGINE_CONFIG.states;
    expect(onTrackMin).toBeGreaterThan(watchMin);
    expect(watchMin).toBeGreaterThan(atRiskMin);
    expect(atRiskMin).toBeGreaterThan(0);
  });

  it('every risk state has a unique severity', () => {
    const severities = RISK_STATES.map((s) => STATE_SEVERITY[s]);
    expect(new Set(severities).size).toBe(RISK_STATES.length);
  });
});
