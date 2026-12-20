/** Friendly names for the stations used by the demo timetable; anything else shows its code. */
const NAMES: Record<string, string> = {
  CDG: 'Chandigarh',
  UMB: 'Ambala Cantt',
  KKDE: 'Kurukshetra',
  PNP: 'Panipat',
  SNP: 'Sonipat',
  NDLS: 'New Delhi',
  NZM: 'Hazrat Nizamuddin',
  DLI: 'Old Delhi',
  ANVT: 'Anand Vihar Terminal',
  GZB: 'Ghaziabad',
  ALJN: 'Aligarh',
  CNB: 'Kanpur Central',
  PRYJ: 'Prayagraj Jn',
  ALD: 'Prayagraj Jn',
  LKO: 'Lucknow',
  BSB: 'Varanasi',
  HWH: 'Howrah',
  ASR: 'Amritsar',
  JAT: 'Jammu Tawi',
};

export function stationName(code: string): string {
  return NAMES[code] ?? code;
}

/** "New Delhi (NDLS)". */
export function stationLabel(code: string): string {
  const name = NAMES[code];
  return name ? `${name} (${code})` : code;
}
