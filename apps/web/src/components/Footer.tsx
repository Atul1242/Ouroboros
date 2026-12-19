import { useEffect, useState } from 'react';
import { copy } from '../copy/en';
import { API_AVAILABLE, getHealth } from '../lib/api';

type ApiStatus = 'unknown' | 'online' | 'offline';

export function Footer() {
  const [status, setStatus] = useState<ApiStatus>('unknown');

  useEffect(() => {
    if (!API_AVAILABLE) return;
    const controller = new AbortController();
    getHealth(controller.signal)
      .then(() => setStatus('online'))
      .catch(() => {
        if (!controller.signal.aborted) setStatus('offline');
      });
    return () => controller.abort();
  }, []);

  return (
    <footer className="mt-auto border-t border-fog-300 px-4 py-4 text-sm text-fog-600">
      <p>{copy.footer.weather}</p>
      <p>{copy.footer.stations}</p>
      {status !== 'unknown' && (
        <p className="mt-2 flex items-center gap-2">
          <span
            aria-hidden="true"
            className={`inline-block size-2 rounded-full ${
              status === 'online' ? 'bg-state-ontrack' : 'bg-state-missed'
            }`}
          />
          {status === 'online' ? copy.footer.apiOnline : copy.footer.apiOffline}
        </p>
      )}
    </footer>
  );
}
