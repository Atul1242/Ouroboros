import type { AssessmentDto, LegView } from '@ouroboros/contracts';
import { Footprints, TrainFront } from 'lucide-react';
import { copy } from '../copy/en';
import { formatDelay, formatIst } from '../lib/format';
import { stationName } from '../lib/stations';

interface Props {
  legs: readonly [LegView, LegView];
  assessment: AssessmentDto | null;
  virtualNow: string;
  interchange: string;
}

function progress(now: string, start: string, end: string): number {
  const a = Date.parse(start);
  const b = Date.parse(end);
  const n = Date.parse(now);
  if (!(b > a)) return n >= b ? 1 : 0;
  return Math.max(0, Math.min(1, (n - a) / (b - a)));
}

function DelayBadge({ min }: { min: number | null }) {
  if (min === null) return null;
  const m = Math.round(min);
  const tone =
    m >= 30
      ? 'bg-state-risk-bg text-state-risk'
      : m > 5
        ? 'bg-state-watch-bg text-state-watch'
        : 'bg-state-ontrack-bg text-state-ontrack';
  const label = m === 0 ? copy.trip.onTime : m > 0 ? copy.trip.late(m) : copy.trip.early(-m);
  return (
    <span className={`rounded-full px-2 py-0.5 text-sm font-semibold ${tone}`} aria-label={label}>
      {m === 0 ? copy.trip.onTime : formatDelay(m)}
    </span>
  );
}

function LegRow({
  leg,
  expectedIso,
  expectedKind,
  virtualNow,
}: {
  leg: LegView;
  expectedIso: string | null;
  expectedKind: 'arr' | 'dep';
  virtualNow: string;
}) {
  const end = expectedKind === 'arr' && expectedIso ? expectedIso : leg.schedArr;
  const p = progress(virtualNow, leg.schedDep, end);
  const schedIso = expectedKind === 'arr' ? leg.schedArr : leg.schedDep;
  const changed = expectedIso !== null && formatIst(expectedIso) !== formatIst(schedIso);

  return (
    <li className="flex flex-col gap-2">
      <p className="flex items-center gap-2 text-sm text-fog-600">
        <TrainFront aria-hidden="true" size={16} />
        <span className="font-semibold text-ink-900">{leg.trainNo}</span>
        <span className="truncate">{leg.trainName}</span>
      </p>
      <div className="flex items-center gap-2 font-semibold">
        <span title={stationName(leg.from)}>{leg.from}</span>
        <div className="relative h-1.5 flex-1 rounded-full bg-fog-300" aria-hidden="true">
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-ink-900"
            style={{ width: `${p * 100}%` }}
          />
          <div
            className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-fog-50 bg-lamp-500 transition-[left] duration-500"
            style={{ left: `${p * 100}%` }}
          />
        </div>
        <span title={stationName(leg.to)}>{leg.to}</span>
      </div>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-base">
        <span>
          {expectedKind === 'arr' ? copy.trip.arr : copy.trip.dep}{' '}
          <span className={changed ? 'text-fog-600 line-through' : 'font-semibold'}>
            {formatIst(schedIso)}
          </span>
        </span>
        {changed && expectedIso && (
          <span>
            → {copy.trip.expected} <span className="font-semibold">{formatIst(expectedIso)}</span>
          </span>
        )}
        <DelayBadge min={leg.lastDelayMin} />
        {leg.lastDelayMin === null && (
          <span className="text-sm text-fog-600">{copy.trip.noDelayReport}</span>
        )}
      </p>
    </li>
  );
}

export function WalkChip({
  walkMin,
  platform,
  station,
}: {
  walkMin: number;
  platform: string | null;
  station: string;
}) {
  return (
    <p className="inline-flex flex-wrap items-center gap-2 self-start rounded-(--radius-control) bg-fog-100 px-3 py-1.5 text-sm">
      <Footprints aria-hidden="true" size={16} />
      <span className="font-semibold">{copy.trip.walk(Math.round(walkMin))}</span>
      <span className="text-fog-600">
        · {stationName(station)} ·{' '}
        {platform ? copy.trip.platform(platform) : copy.trip.platformUnknown}
      </span>
    </p>
  );
}

export function LegTimeline({ legs, assessment, virtualNow, interchange }: Props) {
  const [leg1, leg2] = legs;
  return (
    <section
      aria-labelledby="journey-title"
      className="rounded-(--radius-card) border border-fog-300 bg-fog-50 p-4"
    >
      <h2
        id="journey-title"
        className="mb-3 text-sm font-semibold tracking-wide text-fog-600 uppercase"
      >
        {copy.trip.journey}
      </h2>
      <ol className="flex flex-col gap-4">
        <LegRow
          leg={leg1}
          expectedIso={assessment?.eta1 ?? null}
          expectedKind="arr"
          virtualNow={virtualNow}
        />
        {assessment && (
          <WalkChip walkMin={assessment.walkMin} platform={leg2.platform} station={interchange} />
        )}
        <LegRow
          leg={leg2}
          expectedIso={assessment?.etd2 ?? null}
          expectedKind="dep"
          virtualNow={virtualNow}
        />
      </ol>
    </section>
  );
}
