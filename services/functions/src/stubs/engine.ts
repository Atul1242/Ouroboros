/**
 * TEMPORARY stand-in for the Phase 1 engine (tasks 1.4–1.7), so the AWS pipeline (M1) can be
 * built and tested before the real engine is merged. Same function names and input shapes as
 * docs/playbooks/phase-1-core.md. It fakes a "fog-classic" story from the clock alone:
 * leg 1's delay grows as the journey progresses until the connection is missed.
 * Swap: change src/engine.ts to re-export from '@ouroboros/core'.
 */
import {
  ENGINE_CONFIG,
  STATE_SEVERITY,
  type AlertDecision,
  type AlertKind,
  type Alternative,
  type Assessment,
  type Observation,
  type RiskState,
  type Trip,
} from '@ouroboros/core';

type LegsTrip = Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'>;

export interface AssessInput {
  trip: LegsTrip;
  leg1Obs: Observation[];
  leg2Obs: Observation[];
  visibilityM: number | null;
  stationWalkBaseMin: number | undefined;
  now: Date;
}

export interface SentAlert {
  kind: AlertKind;
  sentAt: string;
  stateVersion: number;
}

export interface DecideAlertInput {
  tripId: string;
  history: Assessment[];
  sent: SentAlert[];
  scheduledTransferAt: string;
  now: Date;
}

const MIN = 60_000;
const minutes = (a: string | Date, b: string | Date) =>
  (new Date(b).getTime() - new Date(a).getTime()) / MIN;
const iso = (ms: number) => new Date(ms).toISOString();
const logistic = (z: number) => 1 / (1 + Math.exp(-z));

function stateFor(p: number): RiskState {
  const { onTrackMin, watchMin, atRiskMin } = ENGINE_CONFIG.states;
  if (p >= onTrackMin) return 'ON_TRACK';
  if (p >= watchMin) return 'WATCH';
  if (p >= atRiskMin) return 'AT_RISK';
  return 'LIKELY_MISSED';
}

export function assess(input: AssessInput): Assessment {
  const { trip, now } = input;
  const [leg1, leg2] = trip.legs;
  const runMin = Math.max(1, minutes(leg1.schedDep, leg1.schedArr));
  const progress = Math.min(1, Math.max(0, minutes(leg1.schedDep, now) / runMin));
  const delay1 = Math.round(95 * progress ** 1.3);
  const walkMin = 15;
  const eta1Ms = Date.parse(leg1.schedArr) + delay1 * MIN;
  const etd2Ms = Date.parse(leg2.schedDep);
  const slack = (etd2Ms - eta1Ms) / MIN - walkMin;
  const sigma = 6;
  let pConnect = logistic(slack / sigma);
  let state = stateFor(pConnect);

  if (now.getTime() >= etd2Ms) {
    const made = eta1Ms + walkMin * MIN <= etd2Ms;
    state = made ? 'CONNECTED' : 'MISSED';
    pConnect = made ? 1 : 0;
  }

  return {
    tripId: trip.tripId,
    evaluatedAt: now.toISOString(),
    state,
    pConnect: Math.round(pConnect * 100) / 100,
    eta1: iso(eta1Ms),
    etd2: iso(etd2Ms),
    walkMin,
    slackMin: Math.round(slack),
    sigmaMin: sigma,
    staleness: { leg1Min: 5, leg2Min: null },
    fogLevel: 2,
    dataQuiet: false,
    reasons: [
      `First train is ~${delay1} min late (placeholder engine).`,
      'Changing platforms takes ~15 min with luggage.',
    ],
  };
}

export function stateVersion(history: Assessment[]): number {
  let version = 1;
  for (let i = 1; i < history.length; i++) {
    if (history[i]?.state !== history[i - 1]?.state) version++;
  }
  return version;
}

export function decideAlert(input: DecideAlertInput): AlertDecision {
  const { tripId, history, sent } = input;
  const cur = history.at(-1);
  const prev = history.at(-2);
  if (!cur) return { send: false, reason: 'no evaluations yet' };
  if (sent.length >= ENGINE_CONFIG.alerts.maxPerTrip) {
    return { send: false, reason: 'max alerts per trip reached' };
  }
  const has = (k: AlertKind) => sent.some((a) => a.kind === k);
  const key = (kind: AlertKind) => `${tripId}#${kind}#${stateVersion(history)}`;

  if (cur.state === 'MISSED' && !has('MISSED')) {
    return { send: true, kind: 'MISSED', reason: 'connection missed', dedupeKey: key('MISSED') };
  }
  if (cur.state === 'LIKELY_MISSED' && !has('LIKELY_MISSED') && !has('MISSED')) {
    return {
      send: true,
      kind: 'LIKELY_MISSED',
      reason: 'escalated to likely missed',
      dedupeKey: key('LIKELY_MISSED'),
    };
  }
  if (cur.state === 'AT_RISK' && !has('AT_RISK') && !has('LIKELY_MISSED') && !has('MISSED')) {
    const confirmed = prev !== undefined && STATE_SEVERITY[prev.state] >= STATE_SEVERITY.AT_RISK;
    return confirmed
      ? { send: true, kind: 'AT_RISK', reason: 'at risk, confirmed', dedupeKey: key('AT_RISK') }
      : { send: false, reason: 'awaiting confirmation' };
  }
  return { send: false, reason: 'nothing new to say' };
}

/** Virtual minutes to the next evaluation; null = stop. */
export function nextCheckDelayMin(a: Assessment): number | null {
  if (a.state === 'MISSED' || a.state === 'CONNECTED') return null;
  return STATE_SEVERITY[a.state] >= STATE_SEVERITY.AT_RISK ? 3 : 10;
}

export function isTripFinished(a: Assessment, trip: Pick<Trip, 'legs'>, now: Date): boolean {
  if (a.state === 'MISSED' || a.state === 'CONNECTED') return true;
  return minutes(trip.legs[1].schedDep, now) > 120;
}

export interface FindAlternativesInput {
  trains: {
    trainNo: string;
    name: string;
    stops: { code: string; arr: string | null; dep: string | null }[];
  }[];
  from: string;
  to: string;
  earliestDep: string;
  excludeTrainNo: string;
  latestDelayMin: (trainNo: string) => number | null;
  sigmaMin: number;
  limit?: number;
}

export function findAlternatives(input: FindAlternativesInput): Alternative[] {
  const out: (Alternative & { arrMs: number })[] = [];
  for (const t of input.trains) {
    if (t.trainNo === input.excludeTrainNo) continue;
    const i = t.stops.findIndex((s) => s.code === input.from);
    const j = t.stops.findIndex((s) => s.code === input.to);
    const dep = t.stops[i]?.dep;
    const arr = t.stops[j]?.arr;
    if (i < 0 || j <= i || !dep || !arr) continue;
    const delay = input.latestDelayMin(t.trainNo) ?? 0;
    const depMs = Date.parse(dep) + delay * MIN;
    const gap = (depMs - Date.parse(input.earliestDep)) / MIN;
    if (gap < -10) continue;
    out.push({
      trainNo: t.trainNo,
      name: t.name,
      dep: iso(depMs),
      arr: iso(Date.parse(arr) + delay * MIN),
      delayMin: delay || null,
      pConnect: Math.round(logistic(gap / Math.max(1, input.sigmaMin)) * 100) / 100,
      arrMs: Date.parse(arr) + delay * MIN,
    });
  }
  return out
    .sort((a, b) => a.arrMs - b.arrMs)
    .slice(0, input.limit ?? 3)
    .map(({ arrMs: _arrMs, ...alt }) => alt);
}
