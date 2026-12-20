/**
 * BROWSER DEMO (GitHub Pages): answers the app's /api/* calls inside the browser, using the
 * real engine (@ouroboros/core) and the real Fog Replay data (@ouroboros/data). No server,
 * no AWS. The production backend is the AWS stack in /infra; this mirrors its behaviour:
 * - the "scheduler" is replayed lazily: every read catches up all checks that were due,
 *   each one scheduling the next with the same adaptive cadence (the self-scheduling loop);
 * - alert "emails" go to an in-page outbox instead of SNS.
 * State lives in localStorage so reloads and shared tabs keep working.
 */
import {
  AddSubscriberRequestSchema,
  CreateTripRequestSchema,
  ReplayActionRequestSchema,
  TripViewResponseSchema,
  type AlertView,
  type ProblemDetails,
  type ReplayActionRequest,
  type TripViewResponse,
} from '@ouroboros/contracts';
import {
  STATE_SEVERITY,
  assess,
  decideAlert,
  findAlternatives,
  isTripFinished,
  nextCheckDelayMin,
  stateVersion,
  virtualNow,
  type AlertKind,
  type Alternative,
  type Assessment,
  type Leg,
  type Observation,
  type TransferProfile,
  type TripClock,
  type TripStatus,
} from '@ouroboros/core';
import {
  getScenario,
  getTrain,
  listScenarios,
  listTrains,
  resolveAllTrains,
  resolveLeg,
  stationWalkBaseMin,
  visibilityAt,
} from '@ouroboros/data';

type LegRecord = Leg & { trainName: string };
type ReplayClock = Extract<TripClock, { mode: 'REPLAY' }>;

export interface DemoEmail {
  tripId: string;
  kind: AlertKind;
  at: string;
  subject: string;
  body: string;
}

interface DemoTrip {
  tripId: string;
  viewToken: string;
  editToken: string;
  journeyDate: string;
  interchange: string;
  profile: TransferProfile;
  legs: [LegRecord, LegRecord];
  clock: TripClock;
  status: TripStatus;
  /** Virtual time of the next scheduled check, or null when monitoring has stopped. */
  nextCheckAt: string | null;
  evaluations: Assessment[];
  alerts: (AlertView & { stateVersion: number; dedupeKey: string })[];
  emails: string[];
}

const KEY = 'ouroboros:demo:v1';
const MIN = 60_000;
const MAX_CATCH_UP = 600;

interface Store {
  trips: Record<string, DemoTrip>;
  outbox: DemoEmail[];
}

function load(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Store;
  } catch {
    // corrupted or unavailable storage: start fresh
  }
  return { trips: {}, outbox: [] };
}

function save(store: Store): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // storage full: the demo keeps working for this page view
  }
}

const token = () => {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};
const newId = () =>
  `DEMO${Date.now().toString(36).toUpperCase()}${token().slice(0, 8).toUpperCase()}`;
const mask = (email: string) => {
  const [u = '', d = ''] = email.split('@');
  return `${u.slice(0, 1)}***@${d}`;
};

// ---------- responses ----------
export interface DemoResponse {
  status: number;
  body?: unknown;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail: string,
    readonly errors?: ProblemDetails['errors'],
  ) {
    super(detail);
  }
}

const problem = (e: HttpError): DemoResponse => ({
  status: e.status,
  body: {
    type: `https://ouroboros.app/problems/${e.status}`,
    title: e.title,
    status: e.status,
    detail: e.detail,
    ...(e.errors ? { errors: e.errors } : {}),
  } satisfies ProblemDetails,
});

const bad = (detail: string, path = '') =>
  new HttpError(400, 'Invalid request', detail, path ? [{ path, message: detail }] : undefined);

// ---------- the engine loop (mirrors services/functions evaluator) ----------
function inputsAt(trip: DemoTrip, t: Date) {
  if (trip.clock.mode !== 'REPLAY') {
    return { leg1Obs: [] as Observation[], leg2Obs: [] as Observation[], visibilityM: null };
  }
  const scenario = getScenario(trip.clock.scenarioId);
  if (!scenario) return { leg1Obs: [], leg2Obs: [], visibilityM: null };
  const seen = scenario.observations.filter((o) => Date.parse(o.at) <= t.getTime());
  return {
    leg1Obs: seen.filter((o) => o.trainNo === trip.legs[0].trainNo),
    leg2Obs: seen.filter((o) => o.trainNo === trip.legs[1].trainNo),
    visibilityM: visibilityAt(scenario, t),
  };
}

function alternativesFor(trip: DemoTrip, a: Assessment): Alternative[] {
  return findAlternatives({
    trains: resolveAllTrains(trip.journeyDate),
    from: trip.interchange,
    to: trip.legs[1].to,
    earliestDep: new Date(Date.parse(a.eta1) + a.walkMin * MIN).toISOString(),
    excludeTrainNo: trip.legs[1].trainNo,
    latestDelayMin: () => null,
    sigmaMin: a.sigmaMin,
  });
}

const istTime = (iso: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(iso));

const SUBJECT: Record<AlertKind, string> = {
  AT_RISK: '⚠ At risk:',
  LIKELY_MISSED: '✖ Likely missed:',
  MISSED: '✖ Missed:',
  BACK_ON_TRACK: '✓ Back on track:',
  DATA_QUIET: '… Data gone quiet:',
};

function emailFor(
  trip: DemoTrip,
  kind: AlertKind,
  a: Assessment,
): { subject: string; body: string } {
  const pct = Math.round(a.pConnect * 100);
  const st = trip.interchange;
  const subject = `${SUBJECT[kind]} your ${istTime(a.etd2)} connection at ${st}`;
  const alts = kind === 'BACK_ON_TRACK' ? [] : alternativesFor(trip, a);
  const lines = [
    kind === 'BACK_ON_TRACK'
      ? `Good news: your connection at ${st} looks OK again (${pct}% chance).`
      : kind === 'MISSED'
        ? `Your connection at ${st} has been missed. Here are your next options.`
        : `Your connection at ${st} may be missed (${pct}% chance you make it).`,
    '',
    ...a.reasons.map((r) => `• ${r}`),
    `• Expected arrival ${istTime(a.eta1)} · walk ~${a.walkMin} min · train ${trip.legs[1].trainNo} leaves ${istTime(a.etd2)}.`,
  ];
  if (alts.length > 0) {
    lines.push('', `Next options from ${st}:`);
    for (const alt of alts) {
      lines.push(
        `  ${alt.trainNo}  dep ${istTime(alt.dep)}  (${Math.round(alt.pConnect * 100)}% chance)`,
      );
    }
  }
  lines.push('', '— Ouroboros · Fog Replay (simulated) · browser demo');
  return { subject, body: lines.join('\n') };
}

function evaluateAt(store: Store, trip: DemoTrip, t: Date): Assessment {
  const assessment = assess({
    trip,
    ...inputsAt(trip, t),
    stationWalkBaseMin: stationWalkBaseMin(trip.interchange),
    now: t,
  });
  trip.evaluations.push(assessment);
  const decision = decideAlert({
    tripId: trip.tripId,
    history: trip.evaluations,
    sent: trip.alerts.map((x) => ({
      kind: x.kind,
      sentAt: x.sentAt,
      stateVersion: x.stateVersion,
    })),
    scheduledTransferAt: trip.legs[1].schedDep,
    now: t,
  });
  // Live trips have no train feed in v1, so (like the AWS backend) they never email.
  if (decision.send && decision.kind && decision.dedupeKey && trip.clock.mode === 'REPLAY') {
    if (!trip.alerts.some((x) => x.dedupeKey === decision.dedupeKey)) {
      const { subject, body } = emailFor(trip, decision.kind, assessment);
      trip.alerts.push({
        kind: decision.kind,
        sentAt: t.toISOString(),
        channel: 'EMAIL',
        summary: subject,
        stateVersion: stateVersion(trip.evaluations),
        dedupeKey: decision.dedupeKey,
      });
      store.outbox.push({
        tripId: trip.tripId,
        kind: decision.kind,
        at: t.toISOString(),
        subject,
        body,
      });
    }
  }
  if (isTripFinished(assessment, trip, t)) {
    trip.status = 'DONE';
    trip.nextCheckAt = null;
  }
  return assessment;
}

/** Run every check that was due by now, each scheduling the next one (the Scheduler loop). */
function catchUp(store: Store, trip: DemoTrip, realNow: Date): void {
  if (trip.status !== 'ACTIVE') return;
  const vnow = virtualNow(trip.clock, realNow).getTime();
  for (let i = 0; i < MAX_CATCH_UP && trip.status === 'ACTIVE' && trip.nextCheckAt; i++) {
    const due = Date.parse(trip.nextCheckAt);
    if (due > vnow) break;
    const at = new Date(due);
    const a = evaluateAt(store, trip, at);
    if (trip.status !== 'ACTIVE') break;
    const delay = nextCheckDelayMin(a, at);
    trip.nextCheckAt = delay === null ? null : new Date(due + delay * MIN).toISOString();
    if (delay === null) trip.status = 'DONE';
  }
}

/** One-off check at "now" (like the API's synchronous evaluate), without moving the chain. */
function evaluateNow(store: Store, trip: DemoTrip, realNow: Date): void {
  if (trip.status !== 'ACTIVE') return;
  const vnow = virtualNow(trip.clock, realNow);
  const last = trip.evaluations.at(-1);
  if (last && Date.parse(last.evaluatedAt) >= vnow.getTime()) return;
  evaluateAt(store, trip, vnow);
}

function applyReplay(clock: ReplayClock, action: ReplayActionRequest, realNow: Date): ReplayClock {
  const nowIso = realNow.toISOString();
  switch (action.action) {
    case 'pause':
      return clock.pausedAt ? clock : { ...clock, pausedAt: nowIso };
    case 'resume':
      if (!clock.pausedAt) return clock;
      return {
        ...clock,
        startedAt: new Date(
          Date.parse(clock.startedAt) + (realNow.getTime() - Date.parse(clock.pausedAt)),
        ).toISOString(),
        pausedAt: undefined,
      };
    case 'speed':
      return {
        ...clock,
        simEpoch: virtualNow(clock, realNow).toISOString(),
        startedAt: nowIso,
        offsetMin: 0,
        speed: action.value,
        pausedAt: undefined,
      };
    case 'step':
      return { ...clock, offsetMin: clock.offsetMin + action.value };
  }
}

// ---------- views ----------
function view(trip: DemoTrip, realNow: Date): TripViewResponse {
  const a = trip.evaluations.at(-1) ?? null;
  const vnow = virtualNow(trip.clock, realNow);
  const inputs = inputsAt(trip, vnow);
  const legView = (leg: LegRecord, obs: Observation[]) => {
    const sorted = [...obs].sort((x, y) => x.at.localeCompare(y.at));
    const last = sorted.at(-1);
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
      platform: [...sorted].reverse().find((o) => o.platform)?.platform ?? null,
    };
  };
  return TripViewResponseSchema.parse({
    tripId: trip.tripId,
    journeyDate: trip.journeyDate,
    mode: trip.clock.mode,
    scenarioId: trip.clock.mode === 'REPLAY' ? trip.clock.scenarioId : null,
    status: trip.status,
    profile: trip.profile,
    interchange: trip.interchange,
    legs: [legView(trip.legs[0], inputs.leg1Obs), legView(trip.legs[1], inputs.leg2Obs)],
    virtualNow: vnow.toISOString(),
    assessment: a,
    alerts: trip.alerts.map(({ kind, sentAt, channel, summary }) => ({
      kind,
      sentAt,
      channel,
      summary,
    })),
    alternatives:
      a && STATE_SEVERITY[a.state] >= STATE_SEVERITY.AT_RISK ? alternativesFor(trip, a) : [],
    subscribers: trip.emails.map((e) => ({ email: mask(e), confirmed: true })),
    replay:
      trip.clock.mode === 'REPLAY'
        ? { speed: trip.clock.speed, paused: trip.clock.pausedAt !== undefined }
        : null,
  });
}

// ---------- router ----------
function parse<T>(
  raw: string | undefined,
  schema: {
    safeParse: (
      x: unknown,
    ) =>
      | { success: true; data: T }
      | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } };
  },
): T {
  let json: unknown;
  try {
    json = raw ? JSON.parse(raw) : {};
  } catch {
    throw bad('The request body is not valid JSON.');
  }
  const r = schema.safeParse(json);
  if (!r.success) {
    throw new HttpError(
      400,
      'Invalid request',
      'Some fields are missing or invalid.',
      r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), message: i.message })),
    );
  }
  return r.data;
}

export function handleDemoRequest(
  method: string,
  url: URL,
  body: string | undefined,
  headers: Record<string, string>,
  realNow: Date = new Date(),
): DemoResponse {
  const path = url.pathname.replace(/^.*?\/api\//, '/api/');
  const store = load();
  try {
    const res = route(store, method.toUpperCase(), path, url, body, headers, realNow);
    save(store);
    return res;
  } catch (error) {
    if (error instanceof HttpError) return problem(error);
    return problem(new HttpError(500, 'Internal error', String(error)));
  }
}

function route(
  store: Store,
  method: string,
  path: string,
  url: URL,
  body: string | undefined,
  headers: Record<string, string>,
  realNow: Date,
): DemoResponse {
  if (method === 'GET' && path === '/api/health') {
    return {
      status: 200,
      body: {
        status: 'ok',
        service: 'ouroboros-browser-demo',
        stage: 'demo',
        time: realNow.toISOString(),
      },
    };
  }
  if (method === 'GET' && path === '/api/scenarios') return { status: 200, body: listScenarios() };
  if (method === 'GET' && path === '/api/dev/outbox') return { status: 200, body: store.outbox };
  if (method === 'GET' && path === '/api/catalog/trains') {
    const q = (url.searchParams.get('q') ?? '').trim().toLowerCase();
    const trains = listTrains()
      .filter((t) => !q || t.trainNo.startsWith(q) || t.name.toLowerCase().includes(q))
      .slice(0, q ? 10 : 20)
      .map(({ trainNo, name, from, to }) => ({ trainNo, name, from, to }));
    return { status: 200, body: trains };
  }
  const trainMatch = /^\/api\/catalog\/trains\/([^/]+)$/.exec(path);
  if (method === 'GET' && trainMatch) {
    const t = getTrain(decodeURIComponent(trainMatch[1] ?? ''));
    if (!t) throw new HttpError(404, 'Not found', "We couldn't find that train number.");
    return { status: 200, body: { trainNo: t.trainNo, name: t.name, stops: t.stops } };
  }

  if (method === 'POST' && path === '/api/trips') {
    const req = parse(body, CreateTripRequestSchema);
    const [l1, l2] = req.legs;
    const leg1 = resolveLeg(l1.trainNo, l1.from, l1.to, req.journeyDate, 1);
    const leg2 = resolveLeg(l2.trainNo, l2.from, l2.to, req.journeyDate, 2);
    if (!leg1) throw bad(`Train ${l1.trainNo} doesn't run ${l1.from} → ${l1.to}.`, 'legs.0');
    if (!leg2) throw bad(`Train ${l2.trainNo} doesn't run ${l2.from} → ${l2.to}.`, 'legs.1');
    if (Date.parse(leg2.schedDep) <= Date.parse(leg1.schedArr)) {
      throw bad('The second train leaves before the first one arrives.', 'legs.1.trainNo');
    }
    const scenario = req.mode === 'REPLAY' ? getScenario(req.scenarioId ?? '') : undefined;
    if (req.mode === 'REPLAY' && !scenario)
      throw bad(`Unknown scenario "${req.scenarioId}".`, 'scenarioId');
    const clock: TripClock = scenario
      ? {
          mode: 'REPLAY',
          scenarioId: scenario.id,
          simEpoch: scenario.simEpoch,
          startedAt: realNow.toISOString(),
          speed: 10,
          offsetMin: 0,
        }
      : { mode: 'LIVE' };
    const trip: DemoTrip = {
      tripId: newId(),
      viewToken: token(),
      editToken: token(),
      journeyDate: req.journeyDate,
      interchange: leg1.to,
      profile: scenario?.profile ?? req.profile,
      legs: [leg1, leg2],
      clock,
      status: 'ACTIVE',
      nextCheckAt: virtualNow(clock, realNow).toISOString(),
      evaluations: [],
      alerts: [],
      emails: req.emails,
    };
    store.trips[trip.tripId] = trip;
    return {
      status: 201,
      body: { tripId: trip.tripId, viewToken: trip.viewToken, editToken: trip.editToken },
    };
  }

  const tripMatch = /^\/api\/trips\/([^/]+)(\/[a-z]+)?$/.exec(path);
  if (!tripMatch) throw new HttpError(404, 'Not found', `No route for ${method} ${path}`);
  const trip = store.trips[decodeURIComponent(tripMatch[1] ?? '')];
  if (!trip)
    throw new HttpError(
      404,
      'Not found',
      "We couldn't find that trip. (Demo trips live in this browser only.)",
    );
  const sub = tripMatch[2] ?? '';
  const edit = headers['x-edit-token'] === trip.editToken;
  const viewOk = edit || url.searchParams.get('t') === trip.viewToken;
  const forbidden = new HttpError(403, 'Forbidden', "This link doesn't give access to that trip.");

  if (method === 'GET' && sub === '') {
    if (!viewOk) throw forbidden;
    catchUp(store, trip, realNow);
    return { status: 200, body: view(trip, realNow) };
  }
  if (!edit) throw forbidden;
  if (method === 'DELETE' && sub === '') {
    if (trip.status === 'ACTIVE') trip.status = 'STOPPED';
    trip.nextCheckAt = null;
    return { status: 204 };
  }
  if (method === 'POST' && sub === '/evaluate') {
    catchUp(store, trip, realNow);
    evaluateNow(store, trip, realNow);
    return { status: 200, body: view(trip, realNow) };
  }
  if (method === 'POST' && sub === '/subscribers') {
    const { email } = parse(body, AddSubscriberRequestSchema);
    if (trip.status !== 'ACTIVE')
      throw new HttpError(409, 'Conflict', 'This trip is no longer being watched.');
    if (trip.emails.length >= 3)
      throw new HttpError(409, 'Conflict', 'A trip can have at most 3 alert emails.');
    trip.emails.push(email);
    return { status: 200, body: view(trip, realNow) };
  }
  if (method === 'POST' && sub === '/replay') {
    if (trip.clock.mode !== 'REPLAY')
      throw new HttpError(409, 'Conflict', 'Replay controls only work on Fog Replay trips.');
    if (trip.status !== 'ACTIVE')
      throw new HttpError(409, 'Conflict', 'This trip is no longer being watched.');
    const action = parse(body, ReplayActionRequestSchema);
    catchUp(store, trip, realNow);
    trip.clock = applyReplay(trip.clock, action, realNow);
    catchUp(store, trip, realNow);
    if (action.action !== 'pause') evaluateNow(store, trip, realNow);
    return { status: 200, body: view(trip, realNow) };
  }
  throw new HttpError(404, 'Not found', `No route for ${method} ${path}`);
}
