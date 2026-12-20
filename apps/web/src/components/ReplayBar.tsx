import type { ReplayActionRequest } from '@ouroboros/contracts';
import { FastForward, FlaskConical, Pause, Play } from 'lucide-react';
import { copy } from '../copy/en';
import { formatIst } from '../lib/format';

export function SimulatedBadge({ speed }: { speed: number | null }) {
  return (
    <p className="inline-flex items-center gap-2 self-start rounded-full bg-ink-900 px-3 py-1 text-sm font-semibold tracking-wide text-lamp-500 uppercase">
      <FlaskConical aria-hidden="true" size={16} />
      {copy.trip.simulatedBadge}
      {speed ? <span className="text-fog-50">· {copy.trip.speed(speed)}</span> : null}
    </p>
  );
}

interface Props {
  virtualNow: string;
  paused: boolean;
  speed: number | null;
  busy: boolean;
  disabled?: boolean;
  onAction: (action: ReplayActionRequest) => void;
}

const btn =
  'inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-(--radius-control) px-2.5 font-semibold whitespace-nowrap disabled:opacity-50';

/** Sticky bottom on phones; a top toolbar on desktop (DESIGN §8). */
export function ReplayBar({ virtualNow, paused, speed, busy, disabled = false, onAction }: Props) {
  const off = busy || disabled;
  return (
    <div
      role="toolbar"
      aria-label={copy.trip.replayControls}
      className="-mx-4 flex items-center gap-1.5 border-t border-fog-300 bg-ink-900 px-4 py-2 text-fog-50 lg:static lg:mx-0 lg:rounded-(--radius-card) lg:border-0"
    >
      <button
        type="button"
        disabled={off}
        onClick={() => onAction(paused ? { action: 'resume' } : { action: 'pause' })}
        aria-label={paused ? copy.trip.resume : copy.trip.pause}
        className={`${btn} bg-lamp-500 text-ink-900`}
      >
        {paused ? <Play aria-hidden="true" size={20} /> : <Pause aria-hidden="true" size={20} />}
      </button>
      {[10, 30].map((n) => (
        <button
          key={n}
          type="button"
          disabled={off}
          aria-pressed={speed === n}
          aria-label={copy.trip.speedLabel(n)}
          onClick={() => onAction({ action: 'speed', value: n })}
          className={`${btn} border ${speed === n ? 'border-lamp-500 bg-fog-50 text-ink-900' : 'border-fog-600'}`}
        >
          {copy.trip.speed(n)}
        </button>
      ))}
      <button
        type="button"
        disabled={off}
        aria-label={copy.trip.stepLabel}
        onClick={() => onAction({ action: 'step', value: 5 })}
        className={`${btn} border border-fog-600`}
      >
        <FastForward aria-hidden="true" size={18} />
        {copy.trip.step}
      </button>
      <span className="ml-auto text-sm font-semibold whitespace-nowrap" aria-live="off">
        {copy.trip.sim(formatIst(virtualNow))}
      </span>
    </div>
  );
}
