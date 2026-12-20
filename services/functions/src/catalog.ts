import type { TrainSummary as TrainSummaryDto } from '@ouroboros/contracts';
import {
  getTrain as getRawTrain,
  listTrains,
  resolveAllTrains,
  resolveLeg as resolveDataLeg,
  type RawTrain,
} from '@ouroboros/data';
import type { LegRecord } from './adapters/dynamoRepo.js';

/** Timetable access for the backend, backed by the seed timetable in @ouroboros/data. */
export function searchTrains(q: string, limit = 10): TrainSummaryDto[] {
  const needle = q.trim().toLowerCase();
  return listTrains()
    .filter((t) => t.trainNo.startsWith(needle) || t.name.toLowerCase().includes(needle))
    .slice(0, limit)
    .map(({ trainNo, name, from, to }) => ({ trainNo, name, from, to }));
}

export function getTrain(trainNo: string): RawTrain | undefined {
  return getRawTrain(trainNo);
}

export const allResolvedTrains = resolveAllTrains;

export function resolveLeg(
  trainNo: string,
  from: string,
  to: string,
  journeyDate: string,
  seq: 1 | 2,
): LegRecord | undefined {
  return resolveDataLeg(trainNo, from, to, journeyDate, seq);
}
