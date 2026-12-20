import type { AlternativeDto } from '@ouroboros/contracts';
import { CheckCircle2 } from 'lucide-react';
import { copy } from '../copy/en';
import { formatChance, formatDelay, formatIst } from '../lib/format';

export function AlternativeCard({ alt }: { alt: AlternativeDto }) {
  const good = alt.pConnect >= 0.8;
  return (
    <li className="flex items-center justify-between gap-3 rounded-(--radius-card) border border-fog-300 bg-fog-50 p-3">
      <div className="min-w-0">
        <p className="font-semibold">
          {alt.trainNo} · {copy.trip.optionDep(formatIst(alt.dep))}
          {alt.delayMin ? (
            <span className="ml-1 text-sm text-state-risk">{formatDelay(alt.delayMin)}</span>
          ) : null}
        </p>
        <p className="truncate text-sm text-fog-600">
          {alt.name} · {copy.trip.optionArr(formatIst(alt.arr))}
        </p>
      </div>
      <p
        className={`flex shrink-0 items-center gap-1 font-semibold ${good ? 'text-state-ontrack' : 'text-state-watch'}`}
      >
        {formatChance(alt.pConnect)}
        {good && <CheckCircle2 aria-hidden="true" size={18} />}
      </p>
    </li>
  );
}

export function Alternatives({
  alternatives,
  emphasis = false,
}: {
  alternatives: AlternativeDto[];
  emphasis?: boolean;
}) {
  return (
    <section
      aria-labelledby="options-title"
      className={emphasis ? 'rounded-(--radius-card) border-2 border-state-missed p-4' : ''}
    >
      <h2
        id="options-title"
        className="mb-3 text-sm font-semibold tracking-wide text-fog-600 uppercase"
      >
        {copy.trip.options}
      </h2>
      {alternatives.length === 0 ? (
        <p className="text-fog-600">{copy.trip.optionsEmpty}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {alternatives.slice(0, 3).map((alt) => (
            <AlternativeCard key={`${alt.trainNo}-${alt.dep}`} alt={alt} />
          ))}
        </ul>
      )}
    </section>
  );
}
