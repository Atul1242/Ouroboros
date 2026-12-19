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
 * Station profiles for Corridor A (CDG→NDLS→PRYJ) and Corridor B (ASR→NDLS→LKO).
 * Coordinates approximate datameet/railways (CC0); walk times are team estimates (MEMORY.md AS-3).
 */
export const STATION_PROFILES: readonly StationProfile[] = [
  { code: 'NDLS', name: 'New Delhi', walkBaseMin: 15, lat: 28.6427, lon: 77.2196 },
  { code: 'CDG', name: 'Chandigarh', walkBaseMin: 8, lat: 30.6693, lon: 76.8213 },
  { code: 'UMB', name: 'Ambala Cantt', walkBaseMin: 10, lat: 30.3379, lon: 76.8287 },
  { code: 'KKDE', name: 'Kurukshetra Junction', walkBaseMin: 8, lat: 29.9695, lon: 76.8576 },
  { code: 'PNP', name: 'Panipat Junction', walkBaseMin: 8, lat: 29.3909, lon: 76.9635 },
  { code: 'SNP', name: 'Sonipat', walkBaseMin: 7, lat: 28.9931, lon: 77.0151 },
  { code: 'GZB', name: 'Ghaziabad', walkBaseMin: 9, lat: 28.6502, lon: 77.4281 },
  { code: 'ALJN', name: 'Aligarh Junction', walkBaseMin: 9, lat: 27.8931, lon: 78.0757 },
  { code: 'CNB', name: 'Kanpur Central', walkBaseMin: 12, lat: 26.4539, lon: 80.3511 },
  { code: 'PRYJ', name: 'Prayagraj Junction', walkBaseMin: 10, lat: 25.4447, lon: 81.8257 },
  { code: 'ASR', name: 'Amritsar Junction', walkBaseMin: 10, lat: 31.633, lon: 74.8673 },
  { code: 'JUC', name: 'Jalandhar City', walkBaseMin: 9, lat: 31.326, lon: 75.595 },
  { code: 'LDH', name: 'Ludhiana Junction', walkBaseMin: 10, lat: 30.912, lon: 75.848 },
  { code: 'MB', name: 'Moradabad', walkBaseMin: 9, lat: 28.8386, lon: 78.7733 },
  { code: 'BE', name: 'Bareilly', walkBaseMin: 9, lat: 28.347, lon: 79.423 },
  { code: 'LKO', name: 'Lucknow Charbagh', walkBaseMin: 10, lat: 26.8317, lon: 80.9186 },
];

export function findStation(code: StationCode): StationProfile | undefined {
  return STATION_PROFILES.find((s) => s.code === code);
}
