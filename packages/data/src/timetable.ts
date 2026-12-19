import type { IsoTimestamp, Leg, StationCode, TrainNo } from '@ouroboros/core';
import { z } from 'zod';
import rawTimetableJson from './timetable.json' with { type: 'json' };

const TimeHhMmSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

const RawStopSchema = z.object({
  code: z.string().regex(/^[A-Z]{2,5}$/),
  arr: TimeHhMmSchema.nullable(),
  dep: TimeHhMmSchema.nullable(),
  day: z.number().int().min(0).max(5),
});

const RawTrainSchema = z.object({
  trainNo: z.string().regex(/^\d{5}$/),
  name: z.string().min(1),
  stops: z.array(RawStopSchema).min(2),
});

const TimetableFileSchema = z.object({
  note: z.string().min(1),
  trains: z.array(RawTrainSchema).min(1),
});

export type RawStop = z.infer<typeof RawStopSchema>;
export type RawTrain = z.infer<typeof RawTrainSchema>;

export interface ResolvedStop {
  code: StationCode;
  arr: IsoTimestamp | null;
  dep: IsoTimestamp | null;
}

export interface ResolvedTrain {
  trainNo: TrainNo;
  name: string;
  stops: ResolvedStop[];
}

export interface TrainSummary {
  trainNo: TrainNo;
  name: string;
  stops: StationCode[];
}

export const TIMETABLE = TimetableFileSchema.parse(rawTimetableJson);

function istWallToUtcIso(journeyDate: string, hhmm: string, dayOffset: number): string {
  const base = new Date(`${journeyDate}T00:00:00.000Z`);
  base.setUTCDate(base.getUTCDate() + dayOffset);
  const datePart = base.toISOString().slice(0, 10);
  return new Date(`${datePart}T${hhmm}:00+05:30`).toISOString();
}

export function listTrains(): TrainSummary[] {
  return TIMETABLE.trains.map((t) => ({
    trainNo: t.trainNo,
    name: t.name,
    stops: t.stops.map((s) => s.code),
  }));
}

export function getTrain(trainNo: TrainNo): RawTrain | undefined {
  return TIMETABLE.trains.find((t) => t.trainNo === trainNo);
}

/** Converts IST HH:MM + day into UTC ISO for a journey date (date of the train's first departure). */
export function resolveTrain(trainNo: TrainNo, journeyDate: string): ResolvedTrain | undefined {
  const raw = getTrain(trainNo);
  if (!raw) return undefined;
  return {
    trainNo: raw.trainNo,
    name: raw.name,
    stops: raw.stops.map((s) => ({
      code: s.code,
      arr: s.arr === null ? null : istWallToUtcIso(journeyDate, s.arr, s.day),
      dep: s.dep === null ? null : istWallToUtcIso(journeyDate, s.dep, s.day),
    })),
  };
}

export function resolveLeg(
  trainNo: TrainNo,
  from: StationCode,
  to: StationCode,
  journeyDate: string,
  seq: 1 | 2,
): Leg | undefined {
  const resolved = resolveTrain(trainNo, journeyDate);
  if (!resolved) return undefined;
  const fromIdx = resolved.stops.findIndex((s) => s.code === from && s.dep !== null);
  const toIdx = resolved.stops.findIndex((s) => s.code === to && s.arr !== null);
  if (fromIdx === -1 || toIdx === -1 || fromIdx >= toIdx) return undefined;
  return {
    seq,
    trainNo: resolved.trainNo,
    from,
    to,
    schedDep: resolved.stops[fromIdx]!.dep!,
    schedArr: resolved.stops[toIdx]!.arr!,
  };
}
