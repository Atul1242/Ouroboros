import {
  AddSubscriberRequestSchema,
  CreateTripRequestSchema,
  ReplayActionRequestSchema,
  TripViewResponseSchema,
  type CreateTripResponse,
  type HealthResponse,
  type TrainDetail,
  type TripViewResponse,
} from '@ouroboros/contracts';
import { STATE_SEVERITY, virtualNow, type Observation, type TripClock } from '@ouroboros/core';
import type {
  APIGatewayProxyEventV2,
  APIGatewayProxyStructuredResultV2,
  Context,
} from 'aws-lambda';
import { ulid } from 'ulid';
import type { ZodType } from 'zod';
import {
  addSubscriber,
  createTrip,
  finishTrip,
  getTripBundle,
  markSubscriberConfirmed,
  updateClock,
  type Subscriber,
  type TripBundle,
  type TripMeta,
} from '../adapters/dynamoRepo.js';
import { invokeEvaluator } from '../adapters/evaluatorInvoke.js';
import { deleteTripSchedules, nextScheduleTime, scheduleNextCheck } from '../adapters/scheduler.js';
import { detachTrip, isConfirmed, subscribeEmail } from '../adapters/sns.js';
import { hashToken, maskEmail, newToken, safeEqual, verifyEditToken } from '../adapters/tokens.js';
import { allResolvedTrains, getTrain, resolveLeg, searchTrains } from '../catalog.js';
import { findAlternatives } from '../engine.js';
import {
  AppError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  ValidationError,
} from '../errors.js';
import { json, problem } from '../http.js';
import { logger } from '../observability.js';
import { applyReplayAction, replayClockOrThrow } from '../replayClock.js';
import { getScenario, listScenarios } from '@ouroboros/data';
import { latest, tripInputs } from '../replayData.js';

type Event = APIGatewayProxyEventV2;
type Result = APIGatewayProxyStructuredResultV2;
type Route = (event: Event) => Promise<Result>;

const MIN = 60_000;
const MAX_SUBSCRIBERS = 3;

// ---------- helpers ----------
function parseBody<T>(event: Event, schema: ZodType<T>): T {
  let raw: unknown;
  try {
    const text = event.isBase64Encoded
      ? Buffer.from(event.body ?? '', 'base64').toString('utf8')
      : (event.body ?? '');
    raw = text ? JSON.parse(text) : {};
  } catch {
    throw new ValidationError('The request body is not valid JSON.');
  }
  const result = schema.safeParse(raw);
  if (!result.success) {
    throw new ValidationError(
      'Some fields are missing or invalid.',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}

const tripIdOf = (event: Event): string => {
  const id = event.pathParameters?.tripId;
  if (!id) throw new NotFoundError('Missing trip id.');
  return id;
};

async function loadTrip(tripId: string): Promise<TripBundle> {
  const bundle = await getTripBundle(tripId);
  if (!bundle) throw new NotFoundError("We couldn't find that trip.");
  return bundle;
}

function requireEdit(event: Event, meta: TripMeta): void {
  if (!verifyEditToken(event.headers['x-edit-token'], meta.editTokenHash))
    throw new ForbiddenError();
}

function requireView(event: Event, meta: TripMeta): void {
  const t = event.queryStringParameters?.t;
  const viewOk = t !== undefined && safeEqual(t, meta.viewToken);
  if (!viewOk && !verifyEditToken(event.headers['x-edit-token'], meta.editTokenHash)) {
    throw new ForbiddenError();
  }
}

/** Builds the contract-valid trip view (validated before it leaves the API). */
async function buildView(bundle: TripBundle, realNow: Date): Promise<TripViewResponse> {
  const { meta, legs } = bundle;
  const assessment = bundle.evaluations.at(-1) ?? null;
  const simNow = virtualNow(meta.clock, realNow);
  const inputs = tripInputs(meta.clock, [legs[0].trainNo, legs[1].trainNo], simNow);
  const alternatives =
    assessment && STATE_SEVERITY[assessment.state] >= STATE_SEVERITY.AT_RISK
      ? findAlternatives({
          trains: allResolvedTrains(meta.journeyDate),
          from: meta.interchange,
          to: legs[1].to,
          earliestDep: new Date(
            Date.parse(assessment.eta1) + assessment.walkMin * MIN,
          ).toISOString(),
          excludeTrainNo: legs[1].trainNo,
          latestDelayMin: () => null,
          sigmaMin: assessment.sigmaMin,
        })
      : [];
  const subscribers = await Promise.all(
    meta.subscribers.map(async (s, i) => {
      if (s.confirmed) return { email: s.emailMasked, confirmed: true };
      const confirmed = await isConfirmed(s.subscriptionArn);
      if (confirmed) await markSubscriberConfirmed(meta.tripId, i).catch(() => undefined);
      return { email: s.emailMasked, confirmed };
    }),
  );
  const view: TripViewResponse = {
    tripId: meta.tripId,
    journeyDate: meta.journeyDate,
    mode: meta.clock.mode,
    scenarioId: meta.clock.mode === 'REPLAY' ? meta.clock.scenarioId : null,
    status: meta.status,
    profile: meta.profile,
    interchange: meta.interchange,
    legs: [
      legView(legs[0], inputs.leg1Obs),
      legView(legs[1], inputs.leg2Obs),
    ] as TripViewResponse['legs'],
    virtualNow: simNow.toISOString(),
    assessment,
    alerts: bundle.alerts.map((a) => ({
      kind: a.kind,
      sentAt: a.sentAt ?? a.claimedAt,
      channel: 'EMAIL' as const,
      summary: a.summary,
    })),
    alternatives,
    subscribers,
    replay:
      meta.clock.mode === 'REPLAY'
        ? { speed: meta.clock.speed, paused: meta.clock.pausedAt !== undefined }
        : null,
  };
  return TripViewResponseSchema.parse(view);
}

function legView(leg: TripBundle['legs'][number], obs: Observation[]) {
  const last = latest(obs);
  const platform = [...obs].reverse().find((o) => o.platform)?.platform ?? null;
  return {
    seq: leg.seq,
    trainNo: leg.trainNo,
    trainName: leg.trainName,
    from: leg.from,
    to: leg.to,
    schedDep: leg.schedDep,
    schedArr: leg.schedArr,
    lastDelayMin: last?.delayMin ?? null,
    lastReportAt: last?.at ?? null,
    platform,
  };
}

// ---------- routes ----------
const routes: Record<string, Route> = {
  'GET /api/health': async () => {
    const body: HealthResponse = {
      status: 'ok',
      service: 'ouroboros-api',
      stage: process.env.STAGE ?? 'local',
      time: new Date().toISOString(),
    };
    return json(200, body);
  },

  'GET /api/catalog/trains': async (event) => {
    const q = event.queryStringParameters?.q ?? '';
    return json(200, q.trim().length === 0 ? searchTrains('', 20) : searchTrains(q));
  },

  'GET /api/catalog/trains/{trainNo}': async (event) => {
    const train = getTrain(event.pathParameters?.trainNo ?? '');
    if (!train) throw new NotFoundError("We couldn't find that train number.");
    const body: TrainDetail = { trainNo: train.trainNo, name: train.name, stops: train.stops };
    return json(200, body);
  },

  'GET /api/scenarios': async () => json(200, listScenarios()),

  'POST /api/trips': async (event) => {
    const req = parseBody(event, CreateTripRequestSchema);
    const [l1, l2] = req.legs;
    const leg1 = resolveLeg(l1.trainNo, l1.from, l1.to, req.journeyDate, 1);
    const leg2 = resolveLeg(l2.trainNo, l2.from, l2.to, req.journeyDate, 2);
    if (!leg1)
      throw new ValidationError(`Train ${l1.trainNo} doesn't run ${l1.from} → ${l1.to}.`, [
        { path: 'legs.0', message: 'Unknown train or stations' },
      ]);
    if (!leg2)
      throw new ValidationError(`Train ${l2.trainNo} doesn't run ${l2.from} → ${l2.to}.`, [
        { path: 'legs.1', message: 'Unknown train or stations' },
      ]);
    if (Date.parse(leg2.schedDep) <= Date.parse(leg1.schedArr)) {
      throw new ValidationError('The second train leaves before the first one arrives.', [
        { path: 'legs.1.trainNo', message: 'Leaves before you arrive' },
      ]);
    }
    const scenario = req.mode === 'REPLAY' ? getScenario(req.scenarioId ?? '') : undefined;
    if (req.mode === 'REPLAY' && !scenario) {
      throw new ValidationError(`Unknown scenario "${req.scenarioId}".`, [
        { path: 'scenarioId', message: 'Unknown scenario' },
      ]);
    }

    const realNow = new Date();
    const tripId = ulid();
    const editToken = newToken();
    const viewToken = newToken();
    const clock: TripClock =
      req.mode === 'REPLAY'
        ? {
            mode: 'REPLAY',
            scenarioId: scenario!.id,
            simEpoch: scenario!.simEpoch,
            startedAt: realNow.toISOString(),
            speed: 10,
            offsetMin: 0,
          }
        : { mode: 'LIVE' };

    const subscribers: Subscriber[] = [];
    for (const email of req.emails) {
      subscribers.push({
        emailMasked: maskEmail(email),
        subscriptionArn: await subscribeEmail(tripId, email),
      });
    }

    const firstCheck = nextScheduleTime(realNow, 1);
    await createTrip(
      {
        tripId,
        journeyDate: req.journeyDate,
        interchange: leg1.to,
        profile: scenario?.profile ?? req.profile,
        clock,
        status: 'ACTIVE',
        nextCheckAt: firstCheck.toISOString(),
        scheduleSeq: 1,
        createdAt: realNow.toISOString(),
        editTokenHash: hashToken(editToken),
        viewToken,
        subscribers,
      },
      [leg1, leg2],
    );
    await scheduleNextCheck(tripId, firstCheck, 1);
    logger.info('trip created', { tripId, mode: clock.mode, subscribers: subscribers.length });

    const body: CreateTripResponse = { tripId, viewToken, editToken };
    return json(201, body);
  },

  'GET /api/trips/{tripId}': async (event) => {
    const bundle = await loadTrip(tripIdOf(event));
    requireView(event, bundle.meta);
    return json(200, await buildView(bundle, new Date()));
  },

  'POST /api/trips/{tripId}/subscribers': async (event) => {
    const tripId = tripIdOf(event);
    const bundle = await loadTrip(tripId);
    requireEdit(event, bundle.meta);
    const { email } = parseBody(event, AddSubscriberRequestSchema);
    if (bundle.meta.status !== 'ACTIVE') {
      throw new ConflictError('This trip is no longer being watched.');
    }
    if (bundle.meta.subscribers.length >= MAX_SUBSCRIBERS) {
      throw new ConflictError(`A trip can have at most ${MAX_SUBSCRIBERS} alert emails.`);
    }
    await addSubscriber(tripId, {
      emailMasked: maskEmail(email),
      subscriptionArn: await subscribeEmail(tripId, email),
    });
    return json(200, await buildView(await loadTrip(tripId), new Date()));
  },

  'POST /api/trips/{tripId}/replay': async (event) => {
    const tripId = tripIdOf(event);
    const bundle = await loadTrip(tripId);
    requireEdit(event, bundle.meta);
    const action = parseBody(event, ReplayActionRequestSchema);
    const clock = replayClockOrThrow(bundle.meta.clock);
    if (bundle.meta.status !== 'ACTIVE')
      throw new ConflictError('This trip is no longer being watched.');
    await updateClock(tripId, applyReplayAction(clock, action, new Date()));
    if (action.action !== 'pause') {
      // Resuming (or pressing a speed while paused) restarts the paused schedule chain.
      const restart = action.action === 'resume' || (action.action === 'speed' && !!clock.pausedAt);
      await invokeEvaluator(tripId, true, restart ? 'api-restart' : 'api');
    }
    return json(200, await buildView(await loadTrip(tripId), new Date()));
  },

  'POST /api/trips/{tripId}/evaluate': async (event) => {
    const tripId = tripIdOf(event);
    const bundle = await loadTrip(tripId);
    requireEdit(event, bundle.meta);
    await invokeEvaluator(tripId, true, 'api');
    return json(200, await buildView(await loadTrip(tripId), new Date()));
  },

  'DELETE /api/trips/{tripId}': async (event) => {
    const tripId = tripIdOf(event);
    const bundle = await loadTrip(tripId);
    requireEdit(event, bundle.meta);
    await deleteTripSchedules(tripId);
    await Promise.all(bundle.meta.subscribers.map((s) => detachTrip(s.subscriptionArn, tripId)));
    if (bundle.meta.status === 'ACTIVE') await finishTrip(tripId, 'STOPPED');
    logger.info('trip stopped', { tripId });
    return { statusCode: 204 };
  },
};

export async function handler(event: Event, context?: Context): Promise<Result> {
  if (context) logger.addContext(context);
  const route = routes[event.routeKey];
  if (!route) {
    logger.info('route not found', { routeKey: event.routeKey });
    return problem(404, 'Not found', `No route for ${event.routeKey}`);
  }
  try {
    return await route(event);
  } catch (error) {
    if (error instanceof ValidationError)
      return problem(400, error.title, error.message, error.errors);
    if (error instanceof AppError) return problem(error.status, error.title, error.message);
    logger.error('unhandled error', { routeKey: event.routeKey, error: error as Error });
    return problem(500, 'Internal error', 'Something went wrong on our side. Please try again.');
  }
}
