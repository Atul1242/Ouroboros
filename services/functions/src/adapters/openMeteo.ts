import { getWeather, putWeather, type CachedVisibility } from './dynamoRepo.js';
import { logger } from '../observability.js';

/**
 * Forecast visibility from Open-Meteo (free, no key, non-commercial; data CC BY 4.0, credited
 * in the web footer). Used for LIVE trips; Fog Replay trips use the scenario's own visibility.
 * Every failure degrades to `null`, which the engine treats as MODERATE fog (conservative).
 */
const BASE = 'https://api.open-meteo.com/v1/forecast';
const TIMEOUT_MS = 3_000;
const FRESH_MS = 30 * 60_000;
const HOUR_MS = 3_600_000;

export interface Point {
  lat: number;
  lon: number;
}

const hourKey = (ms: number) => new Date(ms).toISOString().slice(0, 13); // yyyy-mm-ddThh (UTC)

/** Parses Open-Meteo's hourly response into { "yyyy-mm-ddThh": metres }. */
export function parseHourly(body: unknown): Record<string, number> {
  const hourly = (body as { hourly?: { time?: unknown; visibility?: unknown } }).hourly;
  const times = Array.isArray(hourly?.time) ? (hourly.time as unknown[]) : [];
  const vis = Array.isArray(hourly?.visibility) ? (hourly.visibility as unknown[]) : [];
  const out: Record<string, number> = {};
  times.forEach((t, i) => {
    const v = vis[i];
    // timezone=GMT → times look like "2026-12-22T08:00"
    if (typeof t === 'string' && typeof v === 'number' && Number.isFinite(v)) {
      out[t.slice(0, 13)] = v;
    }
  });
  return out;
}

/** Lowest visibility at any point over [from, from + hours]. Null when nothing is known. */
export function minOver(
  series: Record<string, number>[],
  from: Date,
  hours: number,
): number | null {
  let min: number | null = null;
  for (let h = 0; h <= hours; h++) {
    const key = hourKey(from.getTime() + h * HOUR_MS);
    for (const s of series) {
      const v = s[key];
      if (v !== undefined && (min === null || v < min)) min = v;
    }
  }
  return min;
}

async function fetchPoint(p: Point): Promise<Record<string, number> | null> {
  const url = `${BASE}?latitude=${p.lat.toFixed(3)}&longitude=${p.lon.toFixed(3)}&hourly=visibility&forecast_days=2&timezone=GMT`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return parseHourly(await res.json());
  } catch (error) {
    logger.warn('open-meteo unavailable', { error: String(error) });
    return null;
  }
}

async function seriesFor(p: Point, now: Date): Promise<Record<string, number> | null> {
  const cached = await getWeather(p.lat, p.lon).catch(() => undefined);
  if (cached && now.getTime() - Date.parse(cached.fetchedAt) < FRESH_MS) return cached.hours;
  const hours = await fetchPoint(p);
  if (hours && Object.keys(hours).length > 0) {
    const value: CachedVisibility = { hours, fetchedAt: now.toISOString() };
    await putWeather(p.lat, p.lon, value).catch(() => undefined);
    return hours;
  }
  return cached?.hours ?? null; // stale cache beats nothing
}

/**
 * Minimum forecast visibility (metres) over the next `hours` across up to 4 route points.
 * `now` is the real wall-clock time (forecasts are about the real world, not replay time).
 */
export async function minVisibility(points: Point[], now: Date, hours = 3): Promise<number | null> {
  const picked = pickPoints(points, 4);
  if (picked.length === 0) return null;
  const series = (await Promise.all(picked.map((p) => seriesFor(p, now)))).filter(
    (s): s is Record<string, number> => s !== null,
  );
  return series.length === 0 ? null : minOver(series, now, hours);
}

/** Evenly spaced points, always keeping the last one (the interchange). */
export function pickPoints(points: Point[], max: number): Point[] {
  if (points.length <= max) return points;
  const out: Point[] = [];
  for (let i = 0; i < max; i++) {
    const idx = Math.round((i * (points.length - 1)) / (max - 1));
    const p = points[idx];
    if (p) out.push(p);
  }
  return out;
}
