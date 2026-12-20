/**
 * Fog Replay scenarios (PRD §5, playbook 1.9). Timestamps are IST (+05:30) for readability;
 * the loader in scenarios.ts validates them and normalizes to UTC ISO.
 * Corridor: 99101 CDG → NDLS (sched arr 13:40 IST), 99201 NDLS → PRYJ (sched dep 15:10 IST).
 * All trains and reports are illustrative.
 */

const D = '2026-12-22';
const t = (hhmm: string): string => `${D}T${hhmm}:00+05:30`;
const L1 = '99101';
const L2 = '99201';

type Ev = 'DEPARTED' | 'ARRIVED' | 'PASSED' | 'ESTIMATE';
const o1 = (hhmm: string, stationCode: string, event: Ev, delayMin: number) => ({
  trainNo: L1,
  at: t(hhmm),
  stationCode,
  event,
  delayMin,
  source: 'REPLAY',
});
const o2 = (hhmm: string, event: Ev, delayMin: number, platform?: string) => ({
  trainNo: L2,
  at: t(hhmm),
  stationCode: 'NDLS',
  event,
  delayMin,
  source: 'REPLAY',
  ...(platform ? { platform } : {}),
});

const legs = [
  { trainNo: L1, from: 'CDG', to: 'NDLS' },
  { trainNo: L2, from: 'NDLS', to: 'PRYJ' },
];

const fogClassic = {
  id: 'fog-classic',
  title: 'Thick fog, delay keeps growing',
  story:
    "Aman's Chandigarh train loses time in thick fog; his Prayagraj train leaves on time without him.",
  journeyDate: D,
  simEpoch: t('09:50'),
  profile: 'LUGGAGE',
  legs,
  visibility: [{ from: t('09:50'), metres: 150 }],
  observations: [
    o1('10:05', 'CDG', 'DEPARTED', 5),
    o1('10:50', 'UMB', 'DEPARTED', 15),
    o1('11:40', 'KKDE', 'DEPARTED', 30),
    o1('12:35', 'PNP', 'DEPARTED', 55),
    o1('13:30', 'PNP', 'ESTIMATE', 80),
    o1('14:00', 'SNP', 'ESTIMATE', 88),
    o1('14:30', 'SNP', 'DEPARTED', 95),
    o1('15:00', 'SNP', 'ESTIMATE', 100),
    o1('15:20', 'NDLS', 'ARRIVED', 100),
    o2('14:30', 'ESTIMATE', 0, '12'),
    o2('15:10', 'DEPARTED', 0, '12'),
  ],
  expect: {
    statesInOrder: ['ON_TRACK', 'AT_RISK', 'LIKELY_MISSED', 'MISSED'],
    finalState: 'MISSED',
    alertsInOrder: ['AT_RISK', 'LIKELY_MISSED', 'MISSED'],
    alertsNever: ['BACK_ON_TRACK', 'DATA_QUIET'],
  },
};

// Leg 2 reports every 15 min from 11:30, delay rising from +40 to +80.
const bothLateLeg2 = Array.from({ length: 20 }, (_, i) => {
  const mins = 11 * 60 + 30 + i * 15;
  const hhmm = `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
  const delay = 40 + Math.round((i * 40) / 19);
  return o2(hhmm, 'ESTIMATE', delay, mins >= 14 * 60 + 20 ? '16' : undefined);
});

const bothLate = {
  id: 'both-late',
  title: 'Fog delays both trains',
  story:
    'The first train is late, but the second train is fresh-reported late too. No false alarm.',
  journeyDate: D,
  simEpoch: t('09:50'),
  profile: 'LUGGAGE',
  legs,
  visibility: [{ from: t('09:50'), metres: 150 }],
  observations: [
    o1('10:05', 'CDG', 'DEPARTED', 5),
    o1('10:50', 'UMB', 'DEPARTED', 15),
    o1('11:40', 'KKDE', 'DEPARTED', 30),
    o1('12:35', 'PNP', 'DEPARTED', 55),
    o1('13:30', 'SNP', 'ESTIMATE', 80),
    o1('15:05', 'NDLS', 'ARRIVED', 85),
    ...bothLateLeg2,
    o2('14:20', 'ESTIMATE', 64, '16'),
    o2('16:30', 'DEPARTED', 80, '16'),
  ],
  expect: {
    statesInOrder: ['ON_TRACK', 'CONNECTED'],
    finalState: 'CONNECTED',
    alertsInOrder: [],
    alertsNever: ['AT_RISK', 'LIKELY_MISSED', 'MISSED'],
  },
};

const goneQuiet = {
  id: 'gone-quiet',
  title: 'The train goes quiet',
  story:
    'The first train stops reporting for over an hour as it nears Delhi. We say so once, then it turns up in time.',
  journeyDate: D,
  simEpoch: t('09:50'),
  profile: 'LUGGAGE',
  legs,
  visibility: [{ from: t('09:50'), metres: 80 }],
  observations: [
    o1('10:05', 'CDG', 'DEPARTED', 5),
    o1('10:50', 'UMB', 'DEPARTED', 20),
    o1('11:40', 'KKDE', 'DEPARTED', 30),
    o1('12:30', 'PNP', 'DEPARTED', 45),
    o1('13:45', 'SNP', 'DEPARTED', 50),
    o1('14:35', 'NDLS', 'ARRIVED', 55),
    o2('14:00', 'ESTIMATE', 0, '8'),
    o2('15:10', 'DEPARTED', 0, '8'),
  ],
  expect: {
    statesInOrder: ['ON_TRACK', 'WATCH', 'CONNECTED'],
    finalState: 'CONNECTED',
    alertsInOrder: ['DATA_QUIET'],
    alertsNever: ['AT_RISK', 'LIKELY_MISSED', 'MISSED'],
  },
};

const recovery = {
  id: 'recovery',
  title: 'Back on track',
  story: 'The first train looks at risk, then makes up time. We say so once it is clear.',
  journeyDate: D,
  simEpoch: t('09:50'),
  profile: 'LUGGAGE',
  legs,
  visibility: [{ from: t('09:50'), metres: 600 }],
  observations: [
    o1('10:05', 'CDG', 'DEPARTED', 20),
    o1('11:00', 'UMB', 'DEPARTED', 55),
    o1('12:00', 'KKDE', 'DEPARTED', 63),
    o1('12:30', 'PNP', 'DEPARTED', 60),
    o1('13:00', 'PNP', 'ESTIMATE', 45),
    o1('13:20', 'SNP', 'DEPARTED', 35),
    o1('14:10', 'NDLS', 'ARRIVED', 30),
    o2('13:30', 'ESTIMATE', 0, '5'),
    o2('15:10', 'DEPARTED', 0, '5'),
  ],
  expect: {
    statesInOrder: ['ON_TRACK', 'AT_RISK', 'ON_TRACK', 'CONNECTED'],
    finalState: 'CONNECTED',
    alertsInOrder: ['AT_RISK', 'BACK_ON_TRACK'],
    alertsNever: ['LIKELY_MISSED', 'MISSED'],
  },
};

export const SCENARIO_DATA: readonly unknown[] = [fogClassic, bothLate, goneQuiet, recovery];
