import type { TripViewResponse } from '@ouroboros/contracts';
import { useCallback, useEffect, useRef, useState } from 'react';
import { getTrip } from '../lib/api';

export const POLL_REPLAY_MS = 3_000;
export const POLL_LIVE_MS = 15_000;

export interface TripState {
  data: TripViewResponse | null;
  error: unknown;
  loading: boolean;
  /** Re-fetch now (also restarts polling after an error). */
  refetch: () => void;
  /** Replace the view with one returned by an action (replay, evaluate). */
  setData: (view: TripViewResponse) => void;
}

/** Polls the trip view: every 3 s for REPLAY, 15 s for LIVE; stops once status ≠ ACTIVE. */
export function useTrip(tripId: string, viewToken: string | null): TripState {
  const [data, setDataState] = useState<TripViewResponse | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [tick, setTick] = useState(0);
  const dataRef = useRef<TripViewResponse | null>(null);

  const setData = useCallback((view: TripViewResponse) => {
    dataRef.current = view;
    setDataState(view);
    setError(null);
  }, []);

  const refetch = useCallback(() => {
    setError(null);
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    if (!viewToken) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const load = async () => {
      try {
        const view = await getTrip(tripId, viewToken, controller.signal);
        if (controller.signal.aborted) return;
        dataRef.current = view;
        setDataState(view);
        setError(null);
        if (view.status === 'ACTIVE') {
          timer = setTimeout(load, view.mode === 'REPLAY' ? POLL_REPLAY_MS : POLL_LIVE_MS);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err);
        // Keep trying while we already have a view (transient blip); otherwise wait for retry.
        const prev = dataRef.current;
        if (prev && prev.status === 'ACTIVE') {
          timer = setTimeout(load, prev.mode === 'REPLAY' ? POLL_REPLAY_MS : POLL_LIVE_MS);
        }
      }
    };
    void load();

    return () => {
      controller.abort();
      if (timer) clearTimeout(timer);
    };
  }, [tripId, viewToken, tick]);

  const loading = viewToken !== null && data === null && error === null;
  return { data, error, loading, refetch, setData };
}
