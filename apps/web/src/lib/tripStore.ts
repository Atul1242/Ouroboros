/** Tokens for trips created on this device, keyed `ouroboros:trip:<id>`. */
export interface StoredTrip {
  editToken: string;
  viewToken: string;
  createdAt: string;
}

const key = (tripId: string) => `ouroboros:trip:${tripId}`;

export function saveTrip(tripId: string, tokens: { editToken: string; viewToken: string }): void {
  try {
    const value: StoredTrip = { ...tokens, createdAt: new Date().toISOString() };
    localStorage.setItem(key(tripId), JSON.stringify(value));
  } catch {
    // storage full or disabled: the view link still works
  }
}

export function loadTrip(tripId: string): StoredTrip | null {
  try {
    const raw = localStorage.getItem(key(tripId));
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<StoredTrip>;
    if (typeof v.editToken !== 'string' || typeof v.viewToken !== 'string') return null;
    return { editToken: v.editToken, viewToken: v.viewToken, createdAt: v.createdAt ?? '' };
  } catch {
    return null;
  }
}

export function forgetTrip(tripId: string): void {
  try {
    localStorage.removeItem(key(tripId));
  } catch {
    // ignore
  }
}
