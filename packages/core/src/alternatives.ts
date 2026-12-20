import { addMinutes, minutesBetween, normalCdf, toIso } from './math.js';
import type { Alternative, IsoTimestamp, StationCode, TrainNo } from './types.js';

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

export interface FindAlternativesInput {
  trains: readonly ResolvedTrain[];
  /** The interchange. */
  from: StationCode;
  /** Final destination. */
  to: StationCode;
  /** ETA1 + walk. */
  earliestDep: IsoTimestamp;
  /** The booked leg-2 train. */
  excludeTrainNo: TrainNo;
  /** Fresh delay if known. */
  latestDelayMin: (trainNo: TrainNo) => number | null;
  /** Uncertainty of earliestDep (the assessment's σ). */
  sigmaMin: number;
  /** Default 3. */
  limit?: number;
}

/** How early (minutes) a train may leave before earliestDep and still be listed. */
export const ALTERNATIVE_EARLY_TOLERANCE_MIN = 10;

/** Later trains from the interchange to the destination, best (earliest arrival) first. */
export function findAlternatives(input: FindAlternativesInput): Alternative[] {
  const { from, to, earliestDep, excludeTrainNo, sigmaMin } = input;
  const limit = input.limit ?? 3;
  const cutoff = addMinutes(earliestDep, -ALTERNATIVE_EARLY_TOLERANCE_MIN).getTime();
  const out: { alt: Alternative; arrMs: number }[] = [];

  for (const train of input.trains) {
    if (train.trainNo === excludeTrainNo) continue;
    const iFrom = train.stops.findIndex((s) => s.code === from && s.dep !== null);
    const iTo = train.stops.findIndex((s) => s.code === to && s.arr !== null);
    if (iFrom < 0 || iTo < 0 || iFrom >= iTo) continue;
    const dep = train.stops[iFrom]?.dep;
    const arr = train.stops[iTo]?.arr;
    if (!dep || !arr) continue;

    const delay = input.latestDelayMin(train.trainNo);
    const expectedDep = addMinutes(dep, delay ?? 0);
    if (expectedDep.getTime() < cutoff) continue;
    const expectedArr = addMinutes(arr, delay ?? 0);
    const pConnect = normalCdf(minutesBetween(earliestDep, expectedDep) / Math.max(sigmaMin, 1));

    out.push({
      alt: {
        trainNo: train.trainNo,
        name: train.name,
        dep: toIso(expectedDep),
        arr: toIso(expectedArr),
        delayMin: delay,
        pConnect: Math.round(pConnect * 100) / 100,
      },
      arrMs: expectedArr.getTime(),
    });
  }

  return out
    .sort((a, b) => a.arrMs - b.arrMs)
    .slice(0, limit)
    .map((o) => o.alt);
}
