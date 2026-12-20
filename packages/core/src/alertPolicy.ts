import { ENGINE_CONFIG, STATE_SEVERITY } from './config.js';
import { minutesBetween } from './math.js';
import type { AlertDecision, AlertKind, Assessment, IsoTimestamp } from './types.js';

export interface SentAlert {
  kind: AlertKind;
  sentAt: IsoTimestamp;
  stateVersion: number;
}

export interface DecideAlertInput {
  tripId: string;
  /** Oldest → newest; the last item is the current evaluation. */
  history: readonly Assessment[];
  /** Alerts already sent for this trip, oldest → newest. */
  sent: readonly SentAlert[];
  /** legs[1].schedDep */
  scheduledTransferAt: IsoTimestamp;
  now: Date;
}

/** 1 + the number of state changes in the history. */
export function stateVersion(history: readonly Assessment[]): number {
  let version = 1;
  for (let i = 1; i < history.length; i++) {
    if (history[i]?.state !== history[i - 1]?.state) version++;
  }
  return version;
}

const ESCALATION_KINDS: readonly AlertKind[] = ['AT_RISK', 'LIKELY_MISSED', 'MISSED'];

/** Alert policy (PRD §6.4): confirm escalations, never repeat, cool down, cap per trip. */
export function decideAlert(input: DecideAlertInput): AlertDecision {
  const { tripId, history, sent, scheduledTransferAt, now } = input;
  const cfg = ENGINE_CONFIG.alerts;

  // 1
  const cur = history.at(-1);
  if (!cur) return { send: false, reason: 'no evaluations yet' };
  // 2
  if (sent.length >= cfg.maxPerTrip) return { send: false, reason: 'max alerts per trip reached' };

  // 3. Episode = alerts after the last BACK_ON_TRACK
  let lastBackIdx = -1;
  sent.forEach((a, i) => {
    if (a.kind === 'BACK_ON_TRACK') lastBackIdx = i;
  });
  const episode = sent.slice(lastBackIdx + 1);
  const prev = history.length >= 2 ? history.at(-2) : undefined;
  const version = stateVersion(history);
  const key = (kind: AlertKind): string => `${tripId}#${kind}#${version}`;
  const episodeHas = (kinds: readonly AlertKind[]): boolean =>
    episode.some((a) => kinds.includes(a.kind));
  const everSent = (kind: AlertKind): boolean => sent.some((a) => a.kind === kind);

  const critical = (kind: AlertKind, reason: string): AlertDecision => ({
    send: true,
    kind,
    reason,
    dedupeKey: key(kind),
  });
  const nonCritical = (kind: AlertKind, reason: string): AlertDecision => {
    const last = sent.at(-1);
    if (last && minutesBetween(last.sentAt, now) < cfg.cooldownMin) {
      return { send: false, reason: 'cooldown' };
    }
    return { send: true, kind, reason, dedupeKey: key(kind) };
  };

  // 4
  if (cur.state === 'MISSED' && !everSent('MISSED')) {
    return critical('MISSED', 'connection missed');
  }
  // 5
  if (cur.state === 'LIKELY_MISSED' && !episodeHas(['LIKELY_MISSED', 'MISSED'])) {
    return critical('LIKELY_MISSED', `chance fell to ${Math.round(cur.pConnect * 100)}%`);
  }
  // 6
  if (cur.state === 'AT_RISK' && !episodeHas(ESCALATION_KINDS)) {
    const prevSevere = prev !== undefined && STATE_SEVERITY[prev.state] >= STATE_SEVERITY.AT_RISK;
    const suddenDrop = prev !== undefined && prev.pConnect - cur.pConnect >= cfg.suddenDropP - 1e-9;
    const nearDeadline = minutesBetween(now, scheduledTransferAt) <= cfg.actionableDeadlineMin;
    if (!(prevSevere || suddenDrop || nearDeadline)) {
      return { send: false, reason: 'awaiting confirmation' };
    }
    const why = prevSevere
      ? 'at risk on two evaluations in a row'
      : suddenDrop
        ? 'sudden drop in the chance of connecting'
        : 'close to the scheduled transfer';
    return nonCritical('AT_RISK', why);
  }
  // 7
  if (
    cur.state === 'ON_TRACK' &&
    prev?.state === 'ON_TRACK' &&
    episodeHas(ESCALATION_KINDS) &&
    !everSent('BACK_ON_TRACK')
  ) {
    return nonCritical('BACK_ON_TRACK', 'on track again for two evaluations');
  }
  // 8
  if (
    cur.dataQuiet &&
    STATE_SEVERITY[cur.state] >= STATE_SEVERITY.WATCH &&
    !everSent('DATA_QUIET')
  ) {
    return nonCritical('DATA_QUIET', 'first train has gone quiet near the change');
  }
  // 9
  return { send: false, reason: 'nothing new to say' };
}
