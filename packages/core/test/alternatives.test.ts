import { describe, expect, it } from 'vitest';
import { findAlternatives, type ResolvedTrain } from '../src/alternatives.js';
import { istIso } from './fixtures.js';

const train = (
  trainNo: string,
  stops: [string, string | null, string | null][],
): ResolvedTrain => ({
  trainNo,
  name: `Train ${trainNo}`,
  stops: stops.map(([code, arr, dep]) => ({
    code,
    arr: arr ? istIso(arr) : null,
    dep: dep ? istIso(dep) : null,
  })),
});

const TRAINS: ResolvedTrain[] = [
  train('99201', [
    ['NDLS', null, '15:10'],
    ['PRYJ', '22:45', null],
  ]), // booked
  train('99203', [
    ['NDLS', null, '16:25'],
    ['CNB', '21:40', '21:45'],
    ['PRYJ', '23:55', null],
  ]),
  train('99205', [
    ['NDLS', null, '17:40'],
    ['PRYJ', '23:30', null],
  ]), // faster: arrives earlier
  train('99207', [
    ['NDLS', null, '20:15'],
    ['PRYJ', '23:59', null],
  ]),
  train('99301', [
    ['PRYJ', null, '16:00'],
    ['NDLS', '23:00', null],
  ]), // wrong direction
  train('99302', [
    ['NDLS', null, '16:30'],
    ['CNB', '21:00', null],
  ]), // doesn't reach PRYJ
  train('99303', [
    ['NDLS', null, '15:00'],
    ['PRYJ', '22:00', null],
  ]), // leaves too early
];

const base = {
  trains: TRAINS,
  from: 'NDLS',
  to: 'PRYJ',
  earliestDep: istIso('16:00'),
  excludeTrainNo: '99201',
  latestDelayMin: () => null,
  sigmaMin: 8,
};

describe('findAlternatives', () => {
  it('filters wrong direction, the booked train, trains missing `to`, and early departures', () => {
    const nos = findAlternatives({ ...base, limit: 10 }).map((a) => a.trainNo);
    expect(nos).not.toContain('99201');
    expect(nos).not.toContain('99301');
    expect(nos).not.toContain('99302');
    expect(nos).not.toContain('99303');
    expect(nos.sort()).toEqual(['99203', '99205', '99207']);
  });

  it('sorts by arrival at the destination', () => {
    expect(findAlternatives(base).map((a) => a.trainNo)).toEqual(['99205', '99203', '99207']);
  });

  it('applies a known delay to dep and arr', () => {
    const alts = findAlternatives({
      ...base,
      latestDelayMin: (no) => (no === '99205' ? 60 : null),
    });
    const a = alts.find((x) => x.trainNo === '99205');
    expect(a?.dep).toBe(istIso('18:40'));
    expect(a?.delayMin).toBe(60);
    expect(alts.map((x) => x.trainNo)).toEqual(['99203', '99207', '99205']); // 23:30 + 60 → 00:30
  });

  it('gives p ≈ 0.5 when the train leaves exactly at earliestDep', () => {
    const [a] = findAlternatives({ ...base, earliestDep: istIso('16:25'), limit: 10 }).filter(
      (x) => x.trainNo === '99203',
    );
    expect(a?.pConnect).toBeCloseTo(0.5, 2);
  });

  it('keeps a train leaving up to 10 min before earliestDep', () => {
    const nos = findAlternatives({ ...base, earliestDep: istIso('16:35') }).map((a) => a.trainNo);
    expect(nos).toContain('99203');
    const later = findAlternatives({ ...base, earliestDep: istIso('16:36') }).map((a) => a.trainNo);
    expect(later).not.toContain('99203');
  });

  it('respects limit', () => {
    expect(findAlternatives({ ...base, limit: 1 })).toHaveLength(1);
  });
});
