import type { LegRecord } from './adapters/dynamoRepo.js';
import { STUB_TRAINS, type RawTrain } from './stubs/catalog.js';

/**
 * Timetable access for the backend. Today it reads the temporary stub; when
 * @ouroboros/data exports the seed timetable (task 1.8), point TRAINS at it.
 */
const TRAINS: RawTrain[] = STUB_TRAINS;
const DAY_MS = 86_400_000;

export interface TrainSummary {
  trainNo: string;
  name: string;
  from: string;
  to: string;
}
export interface ResolvedStop {
  code: string;
  arr: string | null;
  dep: string | null;
}
export interface ResolvedTrain {
  trainNo: string;
  name: string;
  stops: ResolvedStop[];
}

const summary = (t: RawTrain): TrainSummary => ({
  trainNo: t.trainNo,
  name: t.name,
  from: t.stops[0]?.code ?? '',
  to: t.stops.at(-1)?.code ?? '',
});

export function searchTrains(q: string, limit = 10): TrainSummary[] {
  const needle = q.trim().toLowerCase();
  return TRAINS.filter((t) => t.trainNo.startsWith(needle) || t.name.toLowerCase().includes(needle))
    .slice(0, limit)
    .map(summary);
}

export function getTrain(trainNo: string): RawTrain | undefined {
  return TRAINS.find((t) => t.trainNo === trainNo);
}

/** IST "HH:MM" on journeyDate + day offset → UTC ISO string. */
export function istToIso(journeyDate: string, hhmm: string, day: number): string {
  return new Date(Date.parse(`${journeyDate}T${hhmm}:00+05:30`) + day * DAY_MS).toISOString();
}

export function resolveTrain(trainNo: string, journeyDate: string): ResolvedTrain | undefined {
  const t = getTrain(trainNo);
  if (!t) return undefined;
  return {
    trainNo: t.trainNo,
    name: t.name,
    stops: t.stops.map((st) => ({
      code: st.code,
      arr: st.arr ? istToIso(journeyDate, st.arr, st.day) : null,
      dep: st.dep ? istToIso(journeyDate, st.dep, st.day) : null,
    })),
  };
}

export function allResolvedTrains(journeyDate: string): ResolvedTrain[] {
  return TRAINS.map((t) => resolveTrain(t.trainNo, journeyDate)).filter(
    (t): t is ResolvedTrain => t !== undefined,
  );
}

/** A leg is valid if the train calls at `from` (departing) before `to` (arriving). */
export function resolveLeg(
  trainNo: string,
  from: string,
  to: string,
  journeyDate: string,
  seq: 1 | 2,
): LegRecord | undefined {
  const t = resolveTrain(trainNo, journeyDate);
  if (!t) return undefined;
  const i = t.stops.findIndex((st) => st.code === from);
  const j = t.stops.findIndex((st) => st.code === to);
  const dep = t.stops[i]?.dep;
  const arr = t.stops[j]?.arr;
  if (i < 0 || j <= i || !dep || !arr) return undefined;
  return { seq, trainNo, trainName: t.name, from, to, schedDep: dep, schedArr: arr };
}
