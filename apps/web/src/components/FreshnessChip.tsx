import { copy } from '../copy/en';

interface Props {
  minutesAgo: number | null;
}

/** "Last heard: 12 min ago" with three dots: ≤ 10 fresh, ≤ 30 ageing, older quiet. */
export function FreshnessChip({ minutesAgo }: Props) {
  const m = minutesAgo === null ? null : Math.max(0, Math.round(minutesAgo));
  const level = m === null ? 0 : m <= 10 ? 3 : m <= 30 ? 2 : 1;
  const dot =
    level === 3
      ? 'bg-state-ontrack'
      : level === 2
        ? 'bg-state-watch'
        : 'border border-dashed border-state-quiet';
  return (
    <span className="inline-flex items-center gap-2 text-sm text-fog-600">
      <span>{m === null ? copy.trip.noReport : copy.trip.lastHeard(m)}</span>
      <span aria-hidden="true" className="inline-flex gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className={`inline-block size-2 rounded-full ${
              i < level
                ? `${dot} ${i === 0 && level === 3 ? 'motion-safe:animate-pulse' : ''}`
                : 'bg-fog-300'
            }`}
          />
        ))}
      </span>
    </span>
  );
}
