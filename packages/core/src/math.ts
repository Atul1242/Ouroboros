export const MINUTE_MS = 60_000;

/**
 * Standard normal CDF Φ(z).
 * Uses the Abramowitz & Stegun 7.1.26 erf approximation (|error| < 1.5e-7).
 */
export function normalCdf(z: number): number {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return 0.5 * (1 + sign * y);
}

export function clamp(x: number, lo: number, hi: number): number {
  if (x < lo) return lo;
  if (x > hi) return hi;
  return x;
}

function toMs(t: Date | string): number {
  return t instanceof Date ? t.getTime() : Date.parse(t);
}

/** (b − a) in minutes; positive when b is later. Accepts Date or ISO string. */
export function minutesBetween(a: Date | string, b: Date | string): number {
  return (toMs(b) - toMs(a)) / MINUTE_MS;
}

export function addMinutes(t: Date | string, minutes: number): Date {
  return new Date(toMs(t) + minutes * MINUTE_MS);
}

/** Always UTC ISO string, e.g. 2026-12-22T08:10:00.000Z. */
export function toIso(d: Date): string {
  return d.toISOString();
}
