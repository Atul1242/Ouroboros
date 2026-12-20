import type { StationCode } from '@ouroboros/core';

export interface StationProfile {
  code: StationCode;
  name: string;
  /** Typical platform-to-platform walk for a traveller with luggage, in minutes. */
  walkBaseMin: number;
  lat: number;
  lon: number;
}

/**
 * Every station used by the seed timetable. Walk times are team estimates (MEMORY.md AS-3);
 * coordinates are approximate (datameet/railways, CC0).
 */
export const STATION_PROFILES: readonly StationProfile[] = [
  { code: 'NDLS', name: 'New Delhi', walkBaseMin: 15, lat: 28.6427, lon: 77.2196 },
  { code: 'LKO', name: 'Lucknow Charbagh', walkBaseMin: 10, lat: 26.8317, lon: 80.9186 },
  { code: 'CNB', name: 'Kanpur Central', walkBaseMin: 12, lat: 26.4539, lon: 80.3511 },
  { code: 'PRYJ', name: 'Prayagraj Junction', walkBaseMin: 10, lat: 25.4447, lon: 81.8257 },
  { code: 'CDG', name: 'Chandigarh', walkBaseMin: 8, lat: 30.6693, lon: 76.8213 },
  { code: 'UMB', name: 'Ambala Cantt', walkBaseMin: 8, lat: 30.338, lon: 76.827 },
  { code: 'KKDE', name: 'Kurukshetra Junction', walkBaseMin: 8, lat: 29.9625, lon: 76.834 },
  { code: 'PNP', name: 'Panipat Junction', walkBaseMin: 8, lat: 29.388, lon: 76.969 },
  { code: 'SNP', name: 'Sonipat', walkBaseMin: 8, lat: 28.993, lon: 77.015 },
  { code: 'GZB', name: 'Ghaziabad', walkBaseMin: 8, lat: 28.65, lon: 77.429 },
  { code: 'ALJN', name: 'Aligarh Junction', walkBaseMin: 8, lat: 27.887, lon: 78.079 },
  { code: 'ASR', name: 'Amritsar Junction', walkBaseMin: 8, lat: 31.633, lon: 74.868 },
  { code: 'JUC', name: 'Jalandhar City', walkBaseMin: 8, lat: 31.324, lon: 75.578 },
  { code: 'LDH', name: 'Ludhiana Junction', walkBaseMin: 8, lat: 30.912, lon: 75.849 },
  { code: 'MB', name: 'Moradabad', walkBaseMin: 8, lat: 28.827, lon: 78.77 },
  { code: 'BE', name: 'Bareilly', walkBaseMin: 8, lat: 28.343, lon: 79.413 },
];

export function findStation(code: StationCode): StationProfile | undefined {
  return STATION_PROFILES.find((s) => s.code === code);
}

/** Walk base for a station, or undefined (the engine then uses its default of 8). */
export function stationWalkBaseMin(code: StationCode): number | undefined {
  return findStation(code)?.walkBaseMin;
}
