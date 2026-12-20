import type { ReplayActionRequest } from '@ouroboros/contracts';
import { virtualNow, type TripClock } from '@ouroboros/core';
import { ConflictError } from './errors.js';

type ReplayClock = Extract<TripClock, { mode: 'REPLAY' }>;

export function replayClockOrThrow(clock: TripClock): ReplayClock {
  if (clock.mode !== 'REPLAY')
    throw new ConflictError('Replay controls only work on Fog Replay trips.');
  return clock;
}

/**
 * Pure: applies a replay control (phase-2 playbook §2.2 step 5) and returns the new clock.
 * Speed changes re-base the clock first so virtual time never jumps.
 */
export function applyReplayAction(
  clock: ReplayClock,
  action: ReplayActionRequest,
  realNow: Date,
): ReplayClock {
  const nowIso = realNow.toISOString();
  switch (action.action) {
    case 'pause':
      return clock.pausedAt ? clock : { ...clock, pausedAt: nowIso };
    case 'resume': {
      if (!clock.pausedAt) return clock;
      const pausedForMs = realNow.getTime() - Date.parse(clock.pausedAt);
      return {
        ...clock,
        startedAt: new Date(Date.parse(clock.startedAt) + pausedForMs).toISOString(),
        pausedAt: undefined,
      };
    }
    case 'speed': {
      const simNow = virtualNow(clock, realNow).toISOString();
      return {
        ...clock,
        simEpoch: simNow,
        startedAt: nowIso,
        offsetMin: 0,
        speed: action.value,
        // Speed buttons mean "play at this speed", so they also resume a paused replay.
        pausedAt: undefined,
      };
    }
    case 'step':
      return { ...clock, offsetMin: clock.offsetMin + action.value };
  }
}
