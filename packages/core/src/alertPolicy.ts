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
  /** Oldest → newest; last item is the current evaluation. */
  history: Assessment[];
  /** Alerts already sent for this trip, oldest → newest. */
  sent: SentAlert[];
  /** Scheduled departure of leg 2 (legs[1].schedDep). */
  scheduledTransferAt: IsoTimestamp;
  now: Date;
}

/** 1 + number of state changes across `history`. */
export function stateVersion(history: Assessment[]): number {
  if (history.length === 0) return 0;
  let version = 1;
  for (let i = 1; i < history.length; i++) {
    if (history[i]!.state !== history[i - 1]!.state) {
      version += 1;
    }
  }
  return version;
}

function isAtRiskOrWorse(kind: AlertKind): boolean {
  return kind === 'AT_RISK' || kind === 'LIKELY_MISSED' || kind === 'MISSED';
}

export function decideAlert(input: DecideAlertInput): AlertDecision {
  const { tripId, history, sent, scheduledTransferAt, now } = input;

  // 1. No history yet.
  if (history.length === 0) {
    return { send: false, reason: 'no evaluations yet' };
  }

  // 2. Per-trip alert cap.
  if (sent.length >= ENGINE_CONFIG.alerts.maxPerTrip) {
    return { send: false, reason: 'max alerts per trip reached' };
  }

  // 3. Episode = alerts sent after the last BACK_ON_TRACK (or all alerts if none).
  let lastBackOnTrackIdx = -1;
  for (let i = sent.length - 1; i >= 0; i--) {
    if (sent[i]!.kind === 'BACK_ON_TRACK') {
      lastBackOnTrackIdx = i;
      break;
    }
  }
  const episode = sent.slice(lastBackOnTrackIdx + 1);
  const cur = history[history.length - 1]!;
  const prev = history.length >= 2 ? history[history.length - 2] : undefined;

  let candidate: AlertKind;
  let critical = false;
  let sendReason: string;

  // 4. MISSED (critical).
  if (cur.state === 'MISSED' && !sent.some((a) => a.kind === 'MISSED')) {
    candidate = 'MISSED';
    critical = true;
    sendReason = 'connection missed';
  }
  // 5. LIKELY_MISSED (critical).
  else if (
    cur.state === 'LIKELY_MISSED' &&
    !episode.some((a) => a.kind === 'LIKELY_MISSED' || a.kind === 'MISSED')
  ) {
    candidate = 'LIKELY_MISSED';
    critical = true;
    sendReason = 'connection likely missed';
  }
  // 6. AT_RISK (requires confirmation unless sudden drop or close to deadline).
  else if (cur.state === 'AT_RISK' && !episode.some((a) => isAtRiskOrWorse(a.kind))) {
    const heldTwo = prev !== undefined && STATE_SEVERITY[prev.state] >= STATE_SEVERITY.AT_RISK;
    const suddenDrop =
      prev !== undefined && prev.pConnect - cur.pConnect >= ENGINE_CONFIG.alerts.suddenDropP;
    const nearDeadline =
      minutesBetween(now, scheduledTransferAt) <= ENGINE_CONFIG.alerts.actionableDeadlineMin;

    if (heldTwo || suddenDrop || nearDeadline) {
      candidate = 'AT_RISK';
      sendReason = heldTwo
        ? 'AT_RISK confirmed across consecutive evaluations'
        : suddenDrop
          ? 'sudden drop in connection chance'
          : 'within actionable transfer deadline';
    } else {
      return { send: false, reason: 'awaiting confirmation' };
    }
  }
  // 7. BACK_ON_TRACK (only once per trip, after an AT_RISK+ alert in the episode).
  else if (
    cur.state === 'ON_TRACK' &&
    prev?.state === 'ON_TRACK' &&
    episode.some((a) => isAtRiskOrWorse(a.kind)) &&
    !sent.some((a) => a.kind === 'BACK_ON_TRACK')
  ) {
    candidate = 'BACK_ON_TRACK';
    sendReason = 'connection back on track';
  }
  // 8. DATA_QUIET (only once per trip, when severity >= WATCH).
  else if (
    cur.dataQuiet &&
    STATE_SEVERITY[cur.state] >= STATE_SEVERITY.WATCH &&
    !sent.some((a) => a.kind === 'DATA_QUIET')
  ) {
    candidate = 'DATA_QUIET';
    sendReason = 'no recent update from the first train';
  }
  // 9. Nothing new.
  else {
    return { send: false, reason: 'nothing new to say' };
  }

  // Cooldown applies to non-critical alerts only.
  if (!critical && sent.length > 0) {
    const lastSent = sent[sent.length - 1]!;
    if (minutesBetween(lastSent.sentAt, now) < ENGINE_CONFIG.alerts.cooldownMin) {
      return { send: false, reason: 'cooldown' };
    }
  }

  const version = stateVersion(history);
  return {
    send: true,
    kind: candidate,
    reason: sendReason,
    dedupeKey: `${tripId}#${candidate}#${version}`,
  };
}
