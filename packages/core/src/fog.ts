import { ENGINE_CONFIG } from './config.js';
import type { FogLevel } from './types.js';

export const FOG_LABELS = ['Clear', 'Moderate', 'Thick', 'Dense'] as const;

/** null (unknown visibility) → ENGINE_CONFIG.fog.unknownLevel (1, conservative). */
export function fogLevelFromVisibility(metres: number | null): FogLevel {
  if (metres === null) return ENGINE_CONFIG.fog.unknownLevel;
  if (metres < ENGINE_CONFIG.fog.denseBelowM) return 3;
  if (metres < ENGINE_CONFIG.fog.thickBelowM) return 2;
  if (metres < ENGINE_CONFIG.fog.moderateBelowM) return 1;
  return 0;
}

/** Extra delay accumulated per minute of remaining run time for the given fog level. */
export function delayGrowthPerRunMin(level: FogLevel): number {
  return ENGINE_CONFIG.fog.growthPerRunMin[level];
}
