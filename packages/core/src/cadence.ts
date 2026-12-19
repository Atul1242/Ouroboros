import { ENGINE_CONFIG, STATE_SEVERITY } from './config.js';
import { addMinutes, clamp, minutesBetween } from './math.js';
import type { Assessment, Trip } from './types.js';

const FINISHED_GRACE_MIN = 120;

/** Minutes (virtual) until the next evaluation, or null when monitoring should stop. */
export function nextCheckDelayMin(a: Assessment, now: Date): number | null {
  if (a.state === 'CONNECTED' || a.state === 'MISSED') {
    return null;
  }
  const m = minutesBetween(now, a.eta1);
  let delay = clamp(
    m / ENGINE_CONFIG.cadence.divisor,
    ENGINE_CONFIG.cadence.minMin,
    ENGINE_CONFIG.cadence.maxMin,
  );
  if (a.fogLevel >= 2) {
    delay = Math.max(ENGINE_CONFIG.cadence.minMin, delay / 2);
  }
  if (STATE_SEVERITY[a.state] >= STATE_SEVERITY.AT_RISK) {
    delay = Math.min(delay, ENGINE_CONFIG.cadence.atRiskMaxMin);
  }
  return Math.ceil(delay);
}

/** True when the trip is over: CONNECTED/MISSED, or now > legs[1].schedDep + 120 min. */
export function isTripFinished(a: Assessment, trip: Pick<Trip, 'legs'>, now: Date): boolean {
  if (a.state === 'CONNECTED' || a.state === 'MISSED') {
    return true;
  }
  const cutoff = addMinutes(trip.legs[1].schedDep, FINISHED_GRACE_MIN);
  return now.getTime() > cutoff.getTime();
}
