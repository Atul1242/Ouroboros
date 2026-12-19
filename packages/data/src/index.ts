import type { StationCode } from '@ouroboros/core';

/**
 * Static data package. Phase 1 (tasks 1.8, 1.9) fills in:
 *  - seed timetable for 2–3 fog corridors through New Delhi (times are illustrative)
 *  - Fog Replay scenarios: fog-classic, both-late, gone-quiet, recovery
 *  - station coordinates from datameet/railways (CC0)
 */

export interface StationProfile {
  code: StationCode;
  name: string;
  /** Typical platform-to-platform walk for a traveller with luggage, in minutes. */
  walkBaseMin: number;
  lat: number;
  lon: number;
}

/** Starter set (PHASES.md task 1.2). Walk times are team estimates; see MEMORY.md AS-3. */
export const STATION_PROFILES: readonly StationProfile[] = [
  { code: 'NDLS', name: 'New Delhi', walkBaseMin: 15, lat: 28.6427, lon: 77.2196 },
  { code: 'LKO', name: 'Lucknow Charbagh', walkBaseMin: 10, lat: 26.8317, lon: 80.9186 },
  { code: 'CNB', name: 'Kanpur Central', walkBaseMin: 12, lat: 26.4539, lon: 80.3511 },
  { code: 'PRYJ', name: 'Prayagraj Junction', walkBaseMin: 10, lat: 25.4447, lon: 81.8257 },
  { code: 'CDG', name: 'Chandigarh', walkBaseMin: 8, lat: 30.6693, lon: 76.8213 },
];

export const SCENARIO_IDS = ['fog-classic', 'both-late', 'gone-quiet', 'recovery'] as const;
export type ScenarioId = (typeof SCENARIO_IDS)[number];

export function findStation(code: StationCode): StationProfile | undefined {
  return STATION_PROFILES.find((s) => s.code === code);
}
