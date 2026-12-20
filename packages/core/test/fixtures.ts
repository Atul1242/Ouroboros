import type { AssessInput } from '../src/riskEngine.js';
import type { Assessment, Leg, Observation, RiskState, Trip } from '../src/types.js';

/** IST wall-clock on 2026-12-22 → Date. */
export const ist = (hhmm: string): Date => new Date(`2026-12-22T${hhmm}:00+05:30`);
export const istIso = (hhmm: string): string => ist(hhmm).toISOString();

export const LEG1: Leg = {
  seq: 1,
  trainNo: '99101',
  from: 'CDG',
  to: 'NDLS',
  schedDep: istIso('10:00'),
  schedArr: istIso('13:40'),
};
export const LEG2: Leg = {
  seq: 2,
  trainNo: '99201',
  from: 'NDLS',
  to: 'PRYJ',
  schedDep: istIso('15:10'),
  schedArr: istIso('22:45'),
};

export const TRIP: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'> = {
  tripId: 'trip',
  legs: [LEG1, LEG2],
  interchange: 'NDLS',
  profile: 'LUGGAGE',
};

export function obs1(at: string, delayMin: number, extra: Partial<Observation> = {}): Observation {
  return {
    trainNo: '99101',
    at: istIso(at),
    stationCode: 'PNP',
    event: 'DEPARTED',
    delayMin,
    source: 'REPLAY',
    ...extra,
  };
}

export function obs2(at: string, delayMin: number, extra: Partial<Observation> = {}): Observation {
  return {
    trainNo: '99201',
    at: istIso(at),
    stationCode: 'NDLS',
    event: 'ESTIMATE',
    delayMin,
    source: 'REPLAY',
    ...extra,
  };
}

/** Base fixture: clear sky, NDLS base 15, LUGGAGE, now = 12:00 IST. */
export function baseInput(over: Partial<AssessInput> = {}): AssessInput {
  return {
    trip: TRIP,
    leg1Obs: [],
    leg2Obs: [],
    visibilityM: 20_000,
    stationWalkBaseMin: 15,
    now: ist('12:00'),
    ...over,
  };
}

export function mkAssessment(
  state: RiskState,
  pConnect: number,
  over: Partial<Assessment> = {},
): Assessment {
  return {
    tripId: 'trip',
    evaluatedAt: istIso('12:00'),
    state,
    pConnect,
    eta1: istIso('13:40'),
    etd2: istIso('15:10'),
    walkMin: 15,
    slackMin: 0,
    sigmaMin: 5,
    staleness: { leg1Min: 5, leg2Min: null },
    fogLevel: 0,
    dataQuiet: false,
    reasons: [],
    ...over,
  };
}
