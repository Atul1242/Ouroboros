import { MINUTE_MS } from './math.js';
import type { TripClock } from './types.js';

/**
 * The time the engine should treat as "now" for a trip.
 * LIVE: the real time. REPLAY: simEpoch + (elapsed real time × speed) + manual steps.
 * Pure: the caller passes the real time in.
 */
export function virtualNow(clock: TripClock, realNow: Date): Date {
  if (clock.mode === 'LIVE') return new Date(realNow.getTime());

  const startedMs = Date.parse(clock.startedAt);
  const effectiveRealMs = clock.pausedAt ? Date.parse(clock.pausedAt) : realNow.getTime();
  const elapsedRealMs = Math.max(0, effectiveRealMs - startedMs);
  const simMs =
    Date.parse(clock.simEpoch) + elapsedRealMs * clock.speed + clock.offsetMin * MINUTE_MS;
  return new Date(simMs);
}

/**
 * Convert a delay in virtual minutes into real minutes for scheduling.
 * Live trips: unchanged. Replay: divided by speed, floored at `realFloorMin`.
 */
export function toRealDelayMin(
  clock: TripClock,
  virtualDelayMin: number,
  realFloorMin = 1,
): number {
  if (clock.mode === 'LIVE') return Math.max(realFloorMin, virtualDelayMin);
  return Math.max(realFloorMin, Math.ceil(virtualDelayMin / clock.speed));
}
