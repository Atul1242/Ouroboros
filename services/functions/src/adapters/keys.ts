/** All DynamoDB key builders (ARCHITECTURE.md §6). Nothing else builds keys by hand. */
export const tripPk = (tripId: string) => `TRIP#${tripId}`;
export const META = 'META';
export const legSk = (seq: 1 | 2) => `LEG#${seq}`;
export const evalSk = (iso: string) => `EVAL#${iso}`;
export const alertSk = (dedupeKey: string) => `ALERT#${dedupeKey}`;
export const trainPk = (trainNo: string, date: string) => `TRAIN#${trainNo}#${date}`;
export const obsSk = (iso: string, station: string) => `OBS#${iso}#${station}`;

const quarter = (x: number) => (Math.round(x * 4) / 4).toFixed(2);
export const wxPk = (lat: number, lon: number) => `WX#${quarter(lat)}#${quarter(lon)}`;
export const hourSk = (isoHour: string) => `HOUR#${isoHour}`;

/** GSI1 partition for trips still being watched; GSI1SK = nextCheckAt. */
export const ACTIVE = 'ACTIVE';

/** Epoch seconds `days` after the journey date (IST midnight); used as the DynamoDB TTL. */
export function ttlAfterJourney(journeyDate: string, days = 7): number {
  return Math.floor(Date.parse(`${journeyDate}T00:00:00+05:30`) / 1000) + days * 86_400;
}
