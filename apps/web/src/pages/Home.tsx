import { ArrowRight, PlayCircle } from 'lucide-react';
import { Link } from 'react-router';
import { copy } from '../copy/en';

/** DESIGN.md §3.1. Landing page with quick access to trip setup and Fog Replay. */
export function Home() {
  const { home } = copy;
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-8 px-4 pt-10 pb-8">
      <h1 className="text-[28px] leading-8 font-semibold">
        {home.headlineLines.map((line) => (
          <span key={line} className="block">
            {line}
          </span>
        ))}
      </h1>
      <p className="text-base text-fog-600">{home.sub}</p>

      <div className="flex flex-col gap-3">
        <Link
          to="/new"
          className="flex min-h-12 items-center justify-between rounded-(--radius-control) bg-ink-900 px-4 font-semibold text-fog-50"
        >
          {home.addTrip}
          <ArrowRight aria-hidden="true" size={20} />
        </Link>
        <Link
          to="/replay"
          className="flex min-h-12 items-center justify-between rounded-(--radius-control) border border-fog-300 bg-fog-100 px-4 font-semibold"
        >
          {home.tryReplay}
          <PlayCircle aria-hidden="true" size={20} />
        </Link>
      </div>

      <section aria-labelledby="how-title" className="rounded-(--radius-card) bg-fog-100 p-4">
        <h2
          id="how-title"
          className="mb-3 text-sm font-semibold tracking-wide text-fog-600 uppercase"
        >
          {home.howTitle}
        </h2>
        <ol className="flex flex-col gap-2">
          {home.steps.map((step, i) => (
            <li key={step} className="flex gap-3">
              <span
                aria-hidden="true"
                className="flex size-6 shrink-0 items-center justify-center rounded-full bg-lamp-500 text-sm font-semibold text-ink-900"
              >
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
