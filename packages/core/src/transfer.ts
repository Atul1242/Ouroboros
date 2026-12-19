import { ENGINE_CONFIG } from './config.js';
import type { TransferProfile } from './types.js';

export interface WalkInput {
  /** Base walk time from the station profile; undefined falls back to defaultStationBaseMin (8). */
  stationBaseMin: number | undefined;
  profile: TransferProfile;
  platformKnown: boolean;
}

/**
 * Estimated platform-to-platform walk time in minutes:
 * ceil(base × profileMultiplier) + (platformKnown ? 0 : platformUnknownPenaltyMin)
 */
export function walkMinutes(input: WalkInput): number {
  const base = input.stationBaseMin ?? ENGINE_CONFIG.transfer.defaultStationBaseMin;
  const multiplier = ENGINE_CONFIG.transfer.profileMultiplier[input.profile];
  const penalty = input.platformKnown ? 0 : ENGINE_CONFIG.transfer.platformUnknownPenaltyMin;
  return Math.ceil(base * multiplier) + penalty;
}
