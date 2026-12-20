import { decideAlert, stateVersion, type SentAlert } from './alertPolicy.js';
import { isTripFinished, nextCheckDelayMin } from './cadence.js';
import { addMinutes, toIso } from './math.js';
import { assess } from './riskEngine.js';
import type { AlertDecision, Assessment, IsoTimestamp, Observation, Trip } from './types.js';

export interface SimulateInput {
  trip: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'>;
  observations: readonly Observation[];
  visibilityAt: (t: Date) => number | null;
  stationWalkBaseMin: number | undefined;
  start: Date;
  end: Date;
  /** Fixed step in virtual minutes. Default: nextCheckDelayMin (like production). */
  stepMin?: number;
}

export interface SimStep {
  at: IsoTimestamp;
  assessment: Assessment;
  decision: AlertDecision;
}

/** Safety net against an endless loop if a caller passes a huge window. */
const MAX_STEPS = 2000;

/** Replays a trip through assess → decideAlert → cadence. Pure. */
export function simulate(input: SimulateInput): SimStep[] {
  const { trip, observations } = input;
  const [leg1, leg2] = trip.legs;
  const leg1Obs = observations.filter((o) => o.trainNo === leg1.trainNo);
  const leg2Obs = observations.filter((o) => o.trainNo === leg2.trainNo);

  const steps: SimStep[] = [];
  const history: Assessment[] = [];
  const sent: SentAlert[] = [];
  let now = new Date(input.start.getTime());

  while (now.getTime() <= input.end.getTime() && steps.length < MAX_STEPS) {
    const assessment = assess({
      trip,
      leg1Obs,
      leg2Obs,
      visibilityM: input.visibilityAt(now),
      stationWalkBaseMin: input.stationWalkBaseMin,
      now,
    });
    history.push(assessment);
    const decision = decideAlert({
      tripId: trip.tripId,
      history,
      sent,
      scheduledTransferAt: leg2.schedDep,
      now,
    });
    if (decision.send && decision.kind) {
      sent.push({ kind: decision.kind, sentAt: toIso(now), stateVersion: stateVersion(history) });
    }
    steps.push({ at: toIso(now), assessment, decision });

    if (isTripFinished(assessment, trip, now)) break;
    const step = input.stepMin ?? nextCheckDelayMin(assessment, now);
    if (step === null) break;
    now = addMinutes(now, Math.max(1, step));
  }
  return steps;
}
