import type { Observation, TripClock } from '@ouroboros/core';
import { getScenario, visibilityAt } from '@ouroboros/data';

export interface TripInputs {
  leg1Obs: Observation[];
  leg2Obs: Observation[];
  visibilityM: number | null;
}

/**
 * Observations and visibility the engine sees at `now`.
 * REPLAY: the scenario's recorded reports up to `now` (future reports stay hidden).
 * LIVE: no live train feed in v1 (ADR-011) → no reports; visibility unknown.
 */
export function tripInputs(clock: TripClock, legTrainNos: [string, string], now: Date): TripInputs {
  if (clock.mode !== 'REPLAY') return { leg1Obs: [], leg2Obs: [], visibilityM: null };
  const scenario = getScenario(clock.scenarioId);
  if (!scenario) return { leg1Obs: [], leg2Obs: [], visibilityM: null };
  const visible = scenario.observations.filter((o) => Date.parse(o.at) <= now.getTime());
  return {
    leg1Obs: visible.filter((o) => o.trainNo === legTrainNos[0]),
    leg2Obs: visible.filter((o) => o.trainNo === legTrainNos[1]),
    visibilityM: visibilityAt(scenario, now),
  };
}

/** Latest report for a leg (for the trip view). */
export function latest(obs: Observation[]): Observation | undefined {
  return [...obs].sort((a, b) => a.at.localeCompare(b.at)).at(-1);
}
