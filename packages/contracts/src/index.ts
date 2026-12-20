/**
 * API + event contracts v0 (ARCHITECTURE.md §7). Validate at every edge:
 * the api Lambda parses requests with these, the web app parses responses with these.
 */
import { ALERT_KINDS, RISK_STATES, TRANSFER_PROFILES, TRIP_STATUSES } from '@ouroboros/core';
import { z } from 'zod';

// ---------- primitives ----------
export const StationCodeSchema = z
  .string()
  .regex(/^[A-Z]{2,5}$/, 'Station code: 2–5 capital letters, e.g. NDLS');
export const TrainNoSchema = z.string().regex(/^\d{5}$/, 'Train number: 5 digits, e.g. 12046');
export const IsoTimestampSchema = z.iso.datetime({ offset: true });
export const JourneyDateSchema = z.iso.date();
export const TransferProfileSchema = z.enum(TRANSFER_PROFILES);
export const RiskStateSchema = z.enum(RISK_STATES);
export const AlertKindSchema = z.enum(ALERT_KINDS);
export const TripStatusSchema = z.enum(TRIP_STATUSES);
export const ClockModeSchema = z.enum(['LIVE', 'REPLAY']);

// ---------- requests ----------
export const LegInputSchema = z.strictObject({
  trainNo: TrainNoSchema,
  from: StationCodeSchema,
  to: StationCodeSchema,
});

export const CreateTripRequestSchema = z
  .strictObject({
    journeyDate: JourneyDateSchema,
    legs: z.tuple([LegInputSchema, LegInputSchema]),
    profile: TransferProfileSchema.default('LUGGAGE'),
    emails: z.array(z.email()).max(3).default([]),
    mode: ClockModeSchema.default('LIVE'),
    /** Required when mode = REPLAY. */
    scenarioId: z.string().min(1).optional(),
  })
  .refine((r) => r.legs[0].to === r.legs[1].from, {
    message: 'Leg 2 must start where leg 1 ends (the interchange station).',
    path: ['legs', 1, 'from'],
  })
  .refine((r) => r.mode === 'LIVE' || r.scenarioId !== undefined, {
    message: 'scenarioId is required for Fog Replay trips.',
    path: ['scenarioId'],
  });

export const AddSubscriberRequestSchema = z.strictObject({ email: z.email() });

export const ReplayActionRequestSchema = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('speed'), value: z.number().int().min(1).max(60) }),
  z.strictObject({ action: z.literal('step'), value: z.number().int().min(1).max(60) }),
  z.strictObject({ action: z.literal('pause') }),
  z.strictObject({ action: z.literal('resume') }),
]);

// ---------- responses ----------
export const HealthResponseSchema = z.strictObject({
  status: z.literal('ok'),
  service: z.string(),
  stage: z.string(),
  time: IsoTimestampSchema,
});

export const CreateTripResponseSchema = z.strictObject({
  tripId: z.string(),
  viewToken: z.string(),
  editToken: z.string(),
});

export const AssessmentSchema = z.strictObject({
  tripId: z.string(),
  evaluatedAt: IsoTimestampSchema,
  state: RiskStateSchema,
  pConnect: z.number().min(0).max(1),
  eta1: IsoTimestampSchema,
  etd2: IsoTimestampSchema,
  walkMin: z.number(),
  slackMin: z.number(),
  sigmaMin: z.number(),
  staleness: z.strictObject({ leg1Min: z.number().nullable(), leg2Min: z.number().nullable() }),
  fogLevel: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  dataQuiet: z.boolean(),
  reasons: z.array(z.string()),
});

export const LegViewSchema = z.strictObject({
  seq: z.union([z.literal(1), z.literal(2)]),
  trainNo: TrainNoSchema,
  trainName: z.string(),
  from: StationCodeSchema,
  to: StationCodeSchema,
  schedDep: IsoTimestampSchema,
  schedArr: IsoTimestampSchema,
  lastDelayMin: z.number().nullable(),
  lastReportAt: IsoTimestampSchema.nullable(),
  platform: z.string().nullable(),
});

export const AlertViewSchema = z.strictObject({
  kind: AlertKindSchema,
  sentAt: IsoTimestampSchema,
  channel: z.literal('EMAIL'),
  summary: z.string(),
});

export const AlternativeSchema = z.strictObject({
  trainNo: TrainNoSchema,
  name: z.string(),
  dep: IsoTimestampSchema,
  arr: IsoTimestampSchema,
  delayMin: z.number().nullable(),
  pConnect: z.number().min(0).max(1),
});

export const TripViewResponseSchema = z.strictObject({
  tripId: z.string(),
  journeyDate: JourneyDateSchema,
  mode: ClockModeSchema,
  scenarioId: z.string().nullable(),
  status: TripStatusSchema,
  profile: TransferProfileSchema,
  interchange: StationCodeSchema,
  legs: z.tuple([LegViewSchema, LegViewSchema]),
  virtualNow: IsoTimestampSchema,
  assessment: AssessmentSchema.nullable(),
  alerts: z.array(AlertViewSchema),
  alternatives: z.array(AlternativeSchema),
  /** Masked, e.g. "a***@gmail.com". */
  subscribers: z.array(z.strictObject({ email: z.string(), confirmed: z.boolean() })),
  /** Replay clock state (null for live trips), so a reloaded page shows the right controls. */
  replay: z.strictObject({ speed: z.number(), paused: z.boolean() }).nullable(),
});

export const TrainSummarySchema = z.strictObject({
  trainNo: TrainNoSchema,
  name: z.string(),
  from: StationCodeSchema,
  to: StationCodeSchema,
});

/** Stop times are IST wall-clock "HH:MM"; `day` = days after the train's first departure. */
export const TrainStopSchema = z.strictObject({
  code: StationCodeSchema,
  arr: z.string().nullable(),
  dep: z.string().nullable(),
  day: z.number().int().min(0),
});

export const TrainDetailSchema = z.strictObject({
  trainNo: TrainNoSchema,
  name: z.string(),
  stops: z.array(TrainStopSchema),
});

export const ScenarioSummarySchema = z.strictObject({
  id: z.string(),
  title: z.string(),
  story: z.string(),
  journeyDate: JourneyDateSchema,
  legs: z.tuple([LegInputSchema, LegInputSchema]),
});

/** RFC 7807-style error body. */
export const ProblemDetailsSchema = z.strictObject({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  errors: z.array(z.strictObject({ path: z.string(), message: z.string() })).optional(),
});

// ---------- events ----------
export const EVENT_SOURCE_EVALUATOR = 'ouroboros.evaluator';
export const DETAIL_TYPE_RISK_CHANGED = 'ConnectionRiskChanged';

/** EventBridge `detail` for ConnectionRiskChanged. Consumers must ignore unknown fields. */
export const ConnectionRiskChangedDetailSchema = z.object({
  version: z.literal('1'),
  tripId: z.string(),
  kind: AlertKindSchema,
  dedupeKey: z.string(),
  mode: ClockModeSchema,
  assessment: AssessmentSchema,
  alternatives: z.array(AlternativeSchema),
});

// ---------- inferred types ----------
export type CreateTripRequest = z.infer<typeof CreateTripRequestSchema>;
export type CreateTripRequestInput = z.input<typeof CreateTripRequestSchema>;
export type CreateTripResponse = z.infer<typeof CreateTripResponseSchema>;
export type AddSubscriberRequest = z.infer<typeof AddSubscriberRequestSchema>;
export type ReplayActionRequest = z.infer<typeof ReplayActionRequestSchema>;
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
export type AssessmentDto = z.infer<typeof AssessmentSchema>;
export type LegView = z.infer<typeof LegViewSchema>;
export type AlertView = z.infer<typeof AlertViewSchema>;
export type AlternativeDto = z.infer<typeof AlternativeSchema>;
export type TripViewResponse = z.infer<typeof TripViewResponseSchema>;
export type ProblemDetails = z.infer<typeof ProblemDetailsSchema>;
export type TrainSummary = z.infer<typeof TrainSummarySchema>;
export type TrainDetail = z.infer<typeof TrainDetailSchema>;
export type ScenarioSummary = z.infer<typeof ScenarioSummarySchema>;
export type ConnectionRiskChangedDetail = z.infer<typeof ConnectionRiskChangedDetailSchema>;
