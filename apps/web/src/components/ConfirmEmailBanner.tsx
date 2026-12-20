import type { TripViewResponse } from '@ouroboros/contracts';
import { MailWarning } from 'lucide-react';
import { copy } from '../copy/en';

export function ConfirmEmailBanner({
  subscribers,
}: {
  subscribers: TripViewResponse['subscribers'];
}) {
  const pending = subscribers.filter((s) => !s.confirmed);
  if (pending.length === 0) return null;
  return (
    <div
      role="status"
      className="flex items-start gap-3 rounded-(--radius-card) border border-lamp-500 bg-state-watch-bg p-3 text-sm text-ink-900"
    >
      <MailWarning aria-hidden="true" size={20} className="mt-0.5 shrink-0 text-state-watch" />
      <p>
        <span className="font-semibold">{copy.trip.confirmBanner}</span>
        <span className="block text-fog-600">{pending.map((s) => s.email).join(', ')}</span>
      </p>
    </div>
  );
}
