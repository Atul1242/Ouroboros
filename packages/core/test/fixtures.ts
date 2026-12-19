import type { Observation, TransferProfile, Trip } from '../src/types.js';

/** Convert an IST wall-clock timestamp string on 2026-12-22 to a Date. */
export function ist(hhmm: string, dayOffset = 0): Date {
  const day = 22 + dayOffset;
  return new Date(`2026-12-${String(day).padStart(2, '0')}T${hhmm}:00+05:30`);
}

export function istIso(hhmm: string, dayOffset = 0): string {
  return ist(hhmm, dayOffset).toISOString();
}

export function makeTrip(
  profile: TransferProfile = 'LUGGAGE',
): Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'> {
  return {
    tripId: 'trip-test-1',
    interchange: 'NDLS',
    profile,
    legs: [
      {
        seq: 1,
        trainNo: '12046',
        from: 'CDG',
        to: 'NDLS',
        schedDep: istIso('10:00'),
        schedArr: istIso('13:40'),
      },
      {
        seq: 2,
        trainNo: '12418',
        from: 'NDLS',
        to: 'PRYJ',
        schedDep: istIso('15:10'),
        schedArr: istIso('22:00'),
      },
    ],
  };
}

export function obs(
  trainNo: string,
  atIst: string,
  delayMin: number,
  overrides: Partial<Observation> = {},
): Observation {
  return {
    trainNo,
    at: istIso(atIst),
    stationCode: 'PNP',
    event: 'PASSED',
    delayMin,
    source: 'REPLAY',
    ...overrides,
  };
}
