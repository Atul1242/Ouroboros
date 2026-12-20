import type { Context } from 'aws-lambda';
import { toRealDelayMin, virtualNow, type Leg, type Trip, type TripClock } from '@ouroboros/core';
import {
  finishTrip,
  getTripBundle,
  putEvaluation,
  updateSchedule,
} from '../adapters/dynamoRepo.js';
import { publishRiskChanged } from '../adapters/events.js';
import { nextScheduleTime, scheduleNextCheck } from '../adapters/scheduler.js';
import { allResolvedTrains } from '../catalog.js';
import { routePoints, tripInputs } from '../replayData.js';
import { minVisibility } from '../adapters/openMeteo.js';
import { stationWalkBaseMin } from '@ouroboros/data';
import {
  ENGINE_NAME,
  assess,
  decideAlert,
  findAlternatives,
  isTripFinished,
  nextCheckDelayMin,
} from '../engine.js';
import { logger } from '../observability.js';
import { isLocal } from '../local/runtime.js';

export interface EvaluatorEvent {
  tripId: string;
  /** Set by EventBridge Scheduler payloads. */
  seq?: number;
  /** 'api' = one-off evaluation (no reschedule); 'api-restart' = also restart the schedule chain. */
  source?: 'api' | 'api-restart';
}

const MIN = 60_000;

/**
 * The heartbeat (ARCHITECTURE §5.2): evaluate one trip, persist, maybe publish an alert event,
 * then schedule its own next run — the evaluator holding its own tail.
 */
export async function handler(
  event: EvaluatorEvent,
  context?: Context,
): Promise<{ status: string }> {
  if (context) logger.addContext(context);
  const { tripId } = event;
  logger.appendKeys({ tripId });

  const bundle = await getTripBundle(tripId);
  if (!bundle) {
    logger.warn('trip not found');
    return { status: 'not-found' };
  }
  const { meta, legs } = bundle;
  if (meta.status !== 'ACTIVE') {
    logger.info('trip not active, skipping', { status: meta.status });
    return { status: 'inactive' };
  }

  const realNow = new Date();
  const now = virtualNow(meta.clock, realNow);
  const trip: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'> = {
    tripId,
    legs: legs.map(({ trainName: _n, ...leg }) => leg) as [Leg, Leg],
    interchange: meta.interchange,
    profile: meta.profile,
  };

  const inputs = tripInputs(meta.clock, [legs[0].trainNo, legs[1].trainNo], now);
  if (meta.clock.mode === 'LIVE') {
    // Real forecast for the rest of leg 1's route (Open-Meteo, cached 30 min; null on failure).
    inputs.visibilityM = await minVisibility(
      routePoints(legs[0].trainNo, legs[0].from, legs[0].to),
      realNow,
    );
  }
  const assessment = assess({
    trip,
    ...inputs,
    stationWalkBaseMin: stationWalkBaseMin(meta.interchange),
    now,
  });
  await putEvaluation(tripId, meta.journeyDate, assessment);

  const decision = decideAlert({
    tripId,
    history: [...bundle.evaluations, assessment],
    sent: bundle.alerts.map((a) => ({
      kind: a.kind,
      sentAt: a.sentAt ?? a.claimedAt,
      stateVersion: a.stateVersion,
    })),
    scheduledTransferAt: legs[1].schedDep,
    now,
  });
  logger.info('evaluated', {
    engine: ENGINE_NAME,
    mode: meta.clock.mode,
    virtualNow: now.toISOString(),
    state: assessment.state,
    pConnect: assessment.pConnect,
    decision,
  });

  // No live train feed in v1 (ADR-011): a LIVE trip's "staleness" is just missing data, so its
  // assessments are shown in the app but never emailed.
  const liveWithoutFeed = meta.clock.mode === 'LIVE';
  if (decision.send && liveWithoutFeed) {
    logger.info('alert suppressed: live feed not connected', { kind: decision.kind });
  }
  if (decision.send && decision.kind && decision.dedupeKey && !liveWithoutFeed) {
    const earliestDep = new Date(Date.parse(assessment.eta1) + assessment.walkMin * MIN);
    const alternatives = findAlternatives({
      trains: allResolvedTrains(meta.journeyDate),
      from: meta.interchange,
      to: legs[1].to,
      earliestDep: earliestDep.toISOString(),
      excludeTrainNo: legs[1].trainNo,
      latestDelayMin: () => null,
      sigmaMin: assessment.sigmaMin,
    });
    await publishRiskChanged({
      version: '1',
      tripId,
      kind: decision.kind,
      dedupeKey: decision.dedupeKey,
      mode: meta.clock.mode,
      assessment,
      alternatives,
    });
    logger.info('alert event published', { kind: decision.kind, dedupeKey: decision.dedupeKey });
  }

  if (isTripFinished(assessment, trip, now)) {
    await finishTrip(tripId, 'DONE');
    logger.info('trip finished', { state: assessment.state });
    return { status: 'done' };
  }

  // Only the live chain reschedules: the scheduled run with the current seq, or an explicit restart.
  const isCurrentChain = event.source === undefined && event.seq === meta.scheduleSeq;
  const restart = event.source === 'api-restart';
  const paused = meta.clock.mode === 'REPLAY' && meta.clock.pausedAt !== undefined;
  if ((!isCurrentChain && !restart) || paused) {
    return { status: 'evaluated' };
  }

  const delayVirtual = nextCheckDelayMin(assessment, now);
  if (delayVirtual === null) {
    await finishTrip(tripId, 'DONE');
    return { status: 'done' };
  }
  const at = isLocal()
    ? localNextTime(realNow, meta.clock, delayVirtual)
    : nextScheduleTime(realNow, toRealDelayMin(meta.clock, delayVirtual));
  const seq = meta.scheduleSeq + 1;
  await scheduleNextCheck(tripId, at, seq);
  try {
    await updateSchedule(tripId, at.toISOString(), seq);
  } catch (error) {
    if ((error as { name?: string }).name !== 'ConditionalCheckFailedException') throw error;
    logger.info('trip stopped while evaluating; next run will skip');
  }
  logger.info('next check scheduled', { at: at.toISOString(), seq, delayVirtual });
  return { status: 'scheduled' };
}

/** Local mode has no 1-minute Scheduler floor: tick as often as the replay speed implies (≥ 3 s). */
function localNextTime(realNow: Date, clock: TripClock, delayVirtualMin: number): Date {
  const speed = clock.mode === 'REPLAY' ? clock.speed : 1;
  const ms = Math.max(3_000, (delayVirtualMin / speed) * 60_000);
  return new Date(realNow.getTime() + ms);
}
