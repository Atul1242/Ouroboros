import type { ScenarioSummary } from '@ouroboros/contracts';

/**
 * TEMPORARY scenario list until P2's Fog Replay scenarios land in @ouroboros/data (task 1.9).
 * All four use the illustrative corridor CDG → NDLS → PRYJ. With the stub engine they all
 * play the same story; the real engine makes each one behave as described.
 */
const legs: ScenarioSummary['legs'] = [
  { trainNo: '99101', from: 'CDG', to: 'NDLS' },
  { trainNo: '99201', from: 'NDLS', to: 'PRYJ' },
];
const journeyDate = '2026-12-22';

export const STUB_SCENARIOS: ScenarioSummary[] = [
  {
    id: 'fog-classic',
    title: 'Thick fog, delay keeps growing',
    story: "Aman's Chandigarh train loses time in fog; his Prayagraj train leaves on time.",
    journeyDate,
    legs,
  },
  {
    id: 'both-late',
    title: 'Fog delays both trains',
    story: 'The first train is late, but so is the second. No false alarm.',
    journeyDate,
    legs,
  },
  {
    id: 'gone-quiet',
    title: 'The train goes quiet',
    story: 'The first train stops reporting for 50 minutes near the change.',
    journeyDate,
    legs,
  },
  {
    id: 'recovery',
    title: 'Back on track',
    story: 'The first train looks at risk, then makes up time.',
    journeyDate,
    legs,
  },
];
