import { addMinutes, type SimulateInput, type Trip } from '@ouroboros/core';
import { getScenario, visibilityAt, type Scenario } from './scenarios.js';
import { stationWalkBaseMin } from './stations.js';
import { resolveLeg } from './timetable.js';

export type ScenarioTrip = Pick<
  Trip,
  'tripId' | 'journeyDate' | 'legs' | 'interchange' | 'profile'
>;

/** Resolves a scenario's two legs from the timetable into a trip (throws on bad data). */
export function scenarioTrip(scenario: Scenario, tripId = `replay-${scenario.id}`): ScenarioTrip {
  const [a, b] = scenario.legs;
  const leg1 = resolveLeg(a.trainNo, a.from, a.to, scenario.journeyDate, 1);
  const leg2 = resolveLeg(b.trainNo, b.from, b.to, scenario.journeyDate, 2);
  if (!leg1 || !leg2) throw new Error(`scenario ${scenario.id}: legs not in timetable`);
  const strip = ({ trainName: _n, ...leg }: typeof leg1) => leg;
  return {
    tripId,
    journeyDate: scenario.journeyDate,
    legs: [strip(leg1), strip(leg2)],
    interchange: leg1.to,
    profile: scenario.profile,
  };
}

/** Everything `simulate()` needs to replay a scenario, from simEpoch to leg-2 dep + 3 h. */
export function scenarioSimInput(id: string, stepMin?: number): SimulateInput {
  const scenario = getScenario(id);
  if (!scenario) throw new Error(`unknown scenario: ${id}`);
  const trip = scenarioTrip(scenario);
  return {
    trip,
    observations: scenario.observations,
    visibilityAt: (t) => visibilityAt(scenario, t),
    stationWalkBaseMin: stationWalkBaseMin(trip.interchange),
    start: new Date(Date.parse(scenario.simEpoch)),
    end: addMinutes(trip.legs[1].schedDep, 180),
    ...(stepMin !== undefined ? { stepMin } : {}),
  };
}
