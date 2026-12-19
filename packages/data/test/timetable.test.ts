import { describe, expect, it } from 'vitest';
import { findStation } from '../src/stations.js';
import { listTrains, resolveLeg, resolveTrain, TIMETABLE } from '../src/timetable.js';

describe('timetable', () => {
  it('contains illustrative note and both corridors with alternatives', () => {
    expect(TIMETABLE.note.toLowerCase()).toContain('illustrative');
    expect(listTrains().length).toBeGreaterThanOrEqual(10);
  });

  it('every stop station exists in stations.ts', () => {
    for (const train of TIMETABLE.trains) {
      for (const stop of train.stops) {
        expect(
          findStation(stop.code),
          `Missing station ${stop.code} in ${train.trainNo}`,
        ).toBeDefined();
      }
    }
  });

  it('stops are in strictly increasing time order', () => {
    for (const train of TIMETABLE.trains) {
      const resolved = resolveTrain(train.trainNo, '2026-12-22')!;
      let prevMs = -Infinity;
      for (const stop of resolved.stops) {
        if (stop.arr !== null) {
          const arrMs = Date.parse(stop.arr);
          expect(arrMs, `${train.trainNo} ${stop.code} arr`).toBeGreaterThan(prevMs);
          prevMs = arrMs;
        }
        if (stop.dep !== null) {
          const depMs = Date.parse(stop.dep);
          expect(depMs, `${train.trainNo} ${stop.code} dep`).toBeGreaterThanOrEqual(prevMs);
          prevMs = depMs;
        }
      }
    }
  });

  it('converts 13:40 IST on 2026-12-22 to 08:10:00.000Z', () => {
    const resolved = resolveTrain('99001', '2026-12-22')!;
    const ndls = resolved.stops.find((s) => s.code === 'NDLS')!;
    expect(ndls.arr).toBe('2026-12-22T08:10:00.000Z');
  });

  it('rolls day: 1 over to the next date', () => {
    const resolved = resolveTrain('99004', '2026-12-22')!;
    const pryj = resolved.stops.find((s) => s.code === 'PRYJ')!;
    // 01:05 IST on 23 Dec 2026 === 19:35 UTC on 22 Dec 2026
    expect(pryj.arr).toBe('2026-12-22T19:35:00.000Z');
  });

  it('resolveLeg returns undefined when from is after to', () => {
    expect(resolveLeg('99001', 'NDLS', 'CDG', '2026-12-22', 1)).toBeUndefined();
    expect(resolveLeg('99001', 'CDG', 'NDLS', '2026-12-22', 1)).toBeDefined();
  });
});
