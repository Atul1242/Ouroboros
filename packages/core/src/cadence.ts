import { ENGINE_CONFIG, STATE_SEVERITY } from './config.js';
import { clamp, minutesBetween } from './math.js';
import type { Assessment, Trip } from './types.js';

/** Grace period after the scheduled leg-2 departure before monitoring stops on its own. */
export const FINISH_AFTER_TRANSFER_MIN = 120;

/** Minutes (virtual) until the next evaluation, or null when monitoring should stop. */
export function nextCheckDelayMin(a: Assessment, now: Date): number | null {
  if (a.state === 'CONNECTED' || a.state === 'MISSED') return null;
  const c = ENGINE_CONFIG.cadence;
  const m = minutesBetween(now, a.eta1);
  let delay = clamp(m / c.divisor, c.minMin, c.maxMin);
  if (a.fogLevel >= 2) delay = Math.max(c.minMin, delay / 2);
  if (STATE_SEVERITY[a.state] >= STATE_SEVERITY.AT_RISK) delay = Math.min(delay, c.atRiskMaxMin);
  return Math.ceil(delay);
}

/** True when the trip is over: CONNECTED/MISSED, or now > legs[1].schedDep + 120 min. */
export function isTripFinished(a: Assessment, trip: Pick<Trip, 'legs'>, now: Date): boolean {
  if (a.state === 'CONNECTED' || a.state === 'MISSED') return true;
  return minutesBetween(trip.legs[1].schedDep, now) > FINISH_AFTER_TRANSFER_MIN;
}
