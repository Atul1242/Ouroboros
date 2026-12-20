import type { Leg, ResolvedTrain, StationCode, TrainNo } from '@ouroboros/core';
import { z } from 'zod';
import { TIMETABLE_DATA } from './timetableData.js';

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'expected HH:MM');

export const RawStopSchema = z.object({
  code: z.string().min(2).max(5),
  arr: HHMM.nullable(),
  dep: HHMM.nullable(),
  day: z.number().int().min(0).max(3),
});

export const RawTrainSchema = z.object({
  trainNo: z.string().regex(/^\d{5}$/),
  name: z.string().min(1),
  stops: z.array(RawStopSchema).min(2),
});

export const TimetableSchema = z.object({
  note: z.string().min(1),
  trains: z.array(RawTrainSchema).min(1),
});

export type RawStop = z.infer<typeof RawStopSchema>;
export type RawTrain = z.infer<typeof RawTrainSchema>;
export type Timetable = z.infer<typeof TimetableSchema>;

export interface TrainSummary {
  trainNo: TrainNo;
  name: string;
  from: StationCode;
  to: StationCode;
  stops: StationCode[];
}

/** Validated at import: bad data throws. */
export const TIMETABLE: Timetable = TimetableSchema.parse(TIMETABLE_DATA);
export const RAW_TRAINS: readonly RawTrain[] = TIMETABLE.trains;

export function listTrains(): TrainSummary[] {
  return RAW_TRAINS.map((t) => ({
    trainNo: t.trainNo,
    name: t.name,
    from: t.stops[0]?.code ?? '',
    to: t.stops.at(-1)?.code ?? '',
    stops: t.stops.map((s) => s.code),
  }));
}

export function getTrain(trainNo: TrainNo): RawTrain | undefined {
  return RAW_TRAINS.find((t) => t.trainNo === trainNo);
}

const IST_OFFSET_MIN = 330;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** IST "HH:MM" on (journeyDate + day) → UTC ISO string. */
export function istToUtcIso(journeyDate: string, hhmm: string, day = 0): string {
  const m = DATE_RE.exec(journeyDate);
  if (!m) throw new Error(`bad journeyDate: ${journeyDate}`);
  const [hh, mm] = hhmm.split(':').map(Number);
  const ms = Date.UTC(
    Number(m[1]),
    Number(m[2]) - 1,
    Number(m[3]) + day,
    hh ?? 0,
    (mm ?? 0) - IST_OFFSET_MIN,
  );
  return new Date(ms).toISOString();
}

/** Converts IST HH:MM + day into UTC ISO for a journey date (date of the train's first departure). */
export function resolveTrain(trainNo: TrainNo, journeyDate: string): ResolvedTrain | undefined {
  const t = getTrain(trainNo);
  if (!t || !DATE_RE.test(journeyDate)) return undefined;
  return {
    trainNo: t.trainNo,
    name: t.name,
    stops: t.stops.map((s) => ({
      code: s.code,
      arr: s.arr === null ? null : istToUtcIso(journeyDate, s.arr, s.day),
      dep: s.dep === null ? null : istToUtcIso(journeyDate, s.dep, s.day),
    })),
  };
}

export type ResolvedLeg = Leg & { trainName: string };

/** A leg of `trainNo` from `from` to `to`, or undefined if the train doesn't call there in that order. */
export function resolveLeg(
  trainNo: TrainNo,
  from: StationCode,
  to: StationCode,
  journeyDate: string,
  seq: 1 | 2,
): ResolvedLeg | undefined {
  const t = resolveTrain(trainNo, journeyDate);
  if (!t) return undefined;
  const iFrom = t.stops.findIndex((s) => s.code === from);
  const iTo = t.stops.findIndex((s) => s.code === to);
  if (iFrom < 0 || iTo < 0 || iFrom >= iTo) return undefined;
  const dep = t.stops[iFrom]?.dep;
  const arr = t.stops[iTo]?.arr;
  if (!dep || !arr) return undefined;
  return { seq, trainNo: t.trainNo, from, to, schedDep: dep, schedArr: arr, trainName: t.name };
}

/** Every resolved train in the timetable for a journey date (input to findAlternatives). */
export function resolveAllTrains(journeyDate: string): ResolvedTrain[] {
  return RAW_TRAINS.map((t) => resolveTrain(t.trainNo, journeyDate)).filter(
    (t): t is ResolvedTrain => t !== undefined,
  );
}
