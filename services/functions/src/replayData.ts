import type { Observation, TripClock } from '@ouroboros/core';
import { findStation, getScenario, getTrain, visibilityAt } from '@ouroboros/data';
import type { Point } from './adapters/openMeteo.js';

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

/** Coordinates of leg 1's stops from boarding to the interchange (for the weather lookup). */
export function routePoints(trainNo: string, from: string, to: string): Point[] {
  const stops = getTrain(trainNo)?.stops ?? [];
  const i = stops.findIndex((st) => st.code === from);
  const j = stops.findIndex((st) => st.code === to);
  if (i < 0 || j <= i) return [];
  return stops
    .slice(i, j + 1)
    .map((st) => findStation(st.code))
    .filter((st): st is NonNullable<typeof st> => st !== undefined)
    .map((st) => ({ lat: st.lat, lon: st.lon }));
}
