import type { AlertView } from '@ouroboros/contracts';
import { Mail } from 'lucide-react';
import { copy } from '../copy/en';
import { formatIst } from '../lib/format';

export function AlertHistory({ alerts }: { alerts: AlertView[] }) {
  const sorted = [...alerts].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt));
  return (
    <section aria-labelledby="alerts-title">
      <h2
        id="alerts-title"
        className="mb-3 text-sm font-semibold tracking-wide text-fog-600 uppercase"
      >
        {copy.trip.alerts}
      </h2>
      {sorted.length === 0 ? (
        <p className="text-fog-600">{copy.trip.alertsEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {sorted.map((a) => (
            <li
              key={`${a.kind}-${a.sentAt}`}
              className="flex gap-3 rounded-(--radius-card) bg-fog-100 p-3"
            >
              <span className="font-semibold">{formatIst(a.sentAt)}</span>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {copy.trip.alertKinds[a.kind]}
                  <span className="inline-flex items-center gap-1 text-sm font-normal text-fog-600">
                    <Mail aria-hidden="true" size={14} /> {copy.trip.emailSent}
                  </span>
                </p>
                <p className="text-sm text-fog-600">{a.summary}</p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
