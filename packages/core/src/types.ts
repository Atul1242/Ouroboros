/**
 * Domain types for Ouroboros. See docs/ARCHITECTURE.md §4.
 * All timestamps are UTC ISO-8601 strings. IST conversion happens only in the UI and emails.
 */

export type StationCode = string; // e.g. "NDLS"
export type TrainNo = string; // e.g. "12046"
export type IsoTimestamp = string;

export const TRANSFER_PROFILES = ['LIGHT', 'LUGGAGE', 'EXTRA_TIME'] as const;
export type TransferProfile = (typeof TRANSFER_PROFILES)[number];

export const RISK_STATES = [
  'ON_TRACK',
  'WATCH',
  'AT_RISK',
  'LIKELY_MISSED',
  'MISSED',
  'CONNECTED',
] as const;
export type RiskState = (typeof RISK_STATES)[number];

export const ALERT_KINDS = [
  'AT_RISK',
  'LIKELY_MISSED',
  'MISSED',
  'BACK_ON_TRACK',
  'DATA_QUIET',
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];

export const TRIP_STATUSES = ['ACTIVE', 'DONE', 'STOPPED'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export const OBSERVATION_EVENTS = ['DEPARTED', 'ARRIVED', 'PASSED', 'ESTIMATE'] as const;
export type ObservationEvent = (typeof OBSERVATION_EVENTS)[number];

export const OBSERVATION_SOURCES = ['REPLAY', 'RAILRADAR', 'MANUAL'] as const;
export type ObservationSource = (typeof OBSERVATION_SOURCES)[number];

export type FogLevel = 0 | 1 | 2 | 3;

export interface Leg {
  seq: 1 | 2;
  trainNo: TrainNo;
  from: StationCode;
  to: StationCode;
  /** Scheduled departure at `from`. */
  schedDep: IsoTimestamp;
  /** Scheduled arrival at `to`. */
  schedArr: IsoTimestamp;
}

/** Live trips follow the wall clock; replay trips run on a virtual clock (see clock.ts). */
export type TripClock =
  | { mode: 'LIVE' }
  | {
      mode: 'REPLAY';
      scenarioId: string;
      /** Virtual time at the moment the replay started. */
      simEpoch: IsoTimestamp;
      /** Real time at which the replay started (or last resumed). */
      startedAt: IsoTimestamp;
      /** Virtual minutes per real minute, e.g. 10 or 30. */
      speed: number;
      /** Manual "+5 min" steps, in virtual minutes. */
      offsetMin: number;
      /** If set, the replay is paused at this real time. */
      pausedAt?: IsoTimestamp | undefined;
    };

export interface Trip {
  tripId: string;
  /** YYYY-MM-DD in IST. */
  journeyDate: string;
  legs: [Leg, Leg];
  /** Station where the traveller changes trains. v1: legs[0].to === legs[1].from. */
  interchange: StationCode;
  profile: TransferProfile;
  clock: TripClock;
  status: TripStatus;
  nextCheckAt: IsoTimestamp;
  createdAt: IsoTimestamp;
}

/** One report about one train. `at` is when the report was produced, not when we fetched it. */
export interface Observation {
  trainNo: TrainNo;
  at: IsoTimestamp;
  stationCode: StationCode;
  event: ObservationEvent;
  delayMin: number;
  /** Platform at the interchange, if announced. */
  platform?: string | undefined;
  source: ObservationSource;
}

export interface Assessment {
  tripId: string;
  /** Virtual "now" used for this evaluation. */
  evaluatedAt: IsoTimestamp;
  state: RiskState;
  /** Probability of making the connection, 0..1. */
  pConnect: number;
  eta1: IsoTimestamp;
  etd2: IsoTimestamp;
  walkMin: number;
  slackMin: number;
  sigmaMin: number;
  staleness: { leg1Min: number | null; leg2Min: number | null };
  fogLevel: FogLevel;
  dataQuiet: boolean;
  /** Human-readable reasons, most important first. */
  reasons: string[];
}

export interface AlertDecision {
  send: boolean;
  kind?: AlertKind | undefined;
  /** Why we sent, or why we suppressed. Always logged. */
  reason: string;
  /** `${tripId}#${kind}#${stateVersion}` — makes alerts exactly-once. */
  dedupeKey?: string | undefined;
}

export interface Alternative {
  trainNo: TrainNo;
  name: string;
  dep: IsoTimestamp;
  arr: IsoTimestamp;
  delayMin: number | null;
  pConnect: number;
}
