import { describe, expect, it } from 'vitest';
import {
  RAW_TRAINS,
  TimetableSchema,
  findStation,
  getTrain,
  istToUtcIso,
  listTrains,
  resolveAllTrains,
  resolveLeg,
  resolveTrain,
} from '../src/index.js';
import { TIMETABLE_DATA } from '../src/timetableData.js';

describe('seed timetable', () => {
  it('validates against the schema and says it is illustrative', () => {
    const t = TimetableSchema.parse(TIMETABLE_DATA);
    expect(t.note).toMatch(/illustrative/i);
    for (const tr of t.trains) {
      expect(tr.trainNo).toMatch(/^99\d{3}$/);
      expect(tr.name).toMatch(/\(illustrative\)$/);
    }
  });

  it('rejects bad data', () => {
    expect(() =>
      TimetableSchema.parse({ note: 'x', trains: [{ trainNo: '1', name: 'x', stops: [] }] }),
    ).toThrow();
  });

  it('has both corridors with the required trains', () => {
    const nos = RAW_TRAINS.map((t) => t.trainNo);
    for (const no of ['99101', '99201', '99203', '99205', '99207']) expect(nos).toContain(no);
    for (const no of ['99102', '99211', '99213', '99215', '99217']) expect(nos).toContain(no);
    expect(getTrain('99101')?.stops.at(-1)).toMatchObject({ code: 'NDLS', arr: '13:40' });
    expect(getTrain('99201')?.stops[0]).toMatchObject({ code: 'NDLS', dep: '15:10' });
  });

  it('every stop code exists in the station list', () => {
    for (const t of RAW_TRAINS) {
      for (const s of t.stops) expect(findStation(s.code), `${t.trainNo} ${s.code}`).toBeDefined();
    }
  });

  it('stops are in time order', () => {
    for (const t of resolveAllTrains('2026-12-22')) {
      const times = t.stops.flatMap((s) => [s.arr, s.dep]).filter((x): x is string => x !== null);
      const ms = times.map((x) => Date.parse(x));
      expect(ms, t.trainNo).toEqual([...ms].sort((a, b) => a - b));
      expect(t.stops[0]?.arr).toBeNull();
      expect(t.stops.at(-1)?.dep).toBeNull();
    }
  });

  it('resolves 13:40 IST to 08:10Z', () => {
    const t = resolveTrain('99101', '2026-12-22');
    expect(t?.stops.at(-1)?.arr).toBe('2026-12-22T08:10:00.000Z');
    expect(resolveTrain('00000', '2026-12-22')).toBeUndefined();
  });

  it('rolls day: 1 over to the next date', () => {
    const t = resolveTrain('99205', '2026-12-22');
    expect(t?.stops.at(-1)?.arr).toBe(istToUtcIso('2026-12-23', '00:40'));
    expect(t?.stops.at(-1)?.arr).toBe('2026-12-22T19:10:00.000Z');
    expect(istToUtcIso('2026-12-31', '01:00', 1)).toBe('2026-12-31T19:30:00.000Z');
  });

  it('resolveLeg returns a leg in travel order, undefined otherwise', () => {
    const leg = resolveLeg('99201', 'NDLS', 'PRYJ', '2026-12-22', 2);
    expect(leg).toEqual({
      seq: 2,
      trainNo: '99201',
      from: 'NDLS',
      to: 'PRYJ',
      schedDep: '2026-12-22T09:40:00.000Z',
      schedArr: '2026-12-22T17:15:00.000Z',
      trainName: 'New Delhi–Prayagraj Express (illustrative)',
    });
    expect(resolveLeg('99201', 'PRYJ', 'NDLS', '2026-12-22', 2)).toBeUndefined();
    expect(resolveLeg('99201', 'NDLS', 'LKO', '2026-12-22', 2)).toBeUndefined();
  });

  it('lists trains for autocomplete', () => {
    const list = listTrains();
    expect(list).toHaveLength(RAW_TRAINS.length);
    expect(list.find((t) => t.trainNo === '99102')).toMatchObject({ from: 'ASR', to: 'NDLS' });
  });
});
