/** IST formatting helpers. The API speaks UTC ISO; the UI shows Asia/Kolkata, 24-hour. */
const IST = 'Asia/Kolkata';

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const dateFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: IST,
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** "2026-12-22T08:10:00Z" → "13:40". */
export function formatIst(iso: string): string {
  return timeFmt.format(new Date(iso));
}

/** "2026-12-22T08:10:00Z" → "Tue 22 Dec". */
export function formatIstDate(iso: string): string {
  return dateFmt.format(new Date(iso)).replace(',', '');
}

/** "2026-12-22" (an IST calendar date) → "Tue 22 Dec". */
export function formatJourneyDate(date: string): string {
  return formatIstDate(`${date}T12:00:00+05:30`);
}

/** 74 → "+74", 0 → "on time", -3 → "−3". */
export function formatDelay(min: number | null | undefined): string {
  if (min === null || min === undefined) return '';
  const m = Math.round(min);
  if (m === 0) return 'on time';
  return m > 0 ? `+${m}` : `−${Math.abs(m)}`;
}

/** 0.4234 → "42%". */
export function formatChance(p: number): string {
  return `${Math.round(Math.max(0, Math.min(1, p)) * 100)}%`;
}

/** Adds minutes to an ISO timestamp. */
export function addMinutes(iso: string, min: number): string {
  return new Date(Date.parse(iso) + min * 60_000).toISOString();
}

/** Today's date in IST as YYYY-MM-DD, offset by `days`. */
export function istDateString(nowMs: number, days = 0): string {
  const d = new Date(nowMs + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(d);
}

/** "HH:MM" + day offset → minutes since the journey date's midnight. */
export function hhmmToMinutes(hhmm: string, day: number): number {
  const [h = '0', m = '0'] = hhmm.split(':');
  return day * 1440 + Number(h) * 60 + Number(m);
}
