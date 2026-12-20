import { Info, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { copy } from '../copy/en';
import type { DemoEmail } from './demoApi';

const REPO_URL = 'https://github.com/Atul1242/Ouroboros';

/** Always-visible note that this is the browser demo, not the AWS deployment. */
export function DemoBanner() {
  return (
    <div className="flex items-start gap-2 bg-lamp-500 px-4 py-2 text-sm text-ink-900" role="note">
      <Info aria-hidden="true" size={18} className="mt-0.5 shrink-0" />
      <p>
        {copy.demo.banner}{' '}
        <a href={REPO_URL} className="font-semibold underline underline-offset-4">
          {copy.demo.repoLink}
        </a>
      </p>
    </div>
  );
}

/** Shows the alert emails this trip would have received (the demo's stand-in for SNS). */
export function DemoInbox() {
  const { pathname } = useLocation();
  const tripId = /\/trip\/([^/]+)/.exec(pathname)?.[1];
  const [emails, setEmails] = useState<DemoEmail[]>([]);

  useEffect(() => {
    if (!tripId) return;
    let alive = true;
    const load = () =>
      fetch('/api/dev/outbox')
        .then((r) => r.json() as Promise<DemoEmail[]>)
        .then((all) => {
          if (alive)
            setEmails(all.filter((e) => e.tripId === decodeURIComponent(tripId)).reverse());
        })
        .catch(() => undefined);
    void load();
    const timer = setInterval(load, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [tripId]);

  if (!tripId) return null;
  return (
    <section aria-labelledby="demo-inbox-title" className="mx-auto mb-8 w-full max-w-5xl px-4">
      <div className="rounded-(--radius-card) border border-fog-300 bg-fog-100 p-4">
        <h2 id="demo-inbox-title" className="mb-1 flex items-center gap-2 font-semibold">
          <Mail aria-hidden="true" size={18} /> {copy.demo.inboxTitle}
        </h2>
        <p className="mb-3 text-sm text-fog-600">{copy.demo.inboxHint}</p>
        {emails.length === 0 ? (
          <p className="text-sm text-fog-600">{copy.demo.inboxEmpty}</p>
        ) : (
          <ul className="flex flex-col gap-3" aria-live="polite">
            {emails.map((e) => (
              <li key={`${e.kind}-${e.at}`} className="rounded-(--radius-control) bg-fog-50 p-3">
                <p className="font-semibold">{e.subject}</p>
                <pre className="mt-2 text-sm whitespace-pre-wrap text-ink-900">{e.body}</pre>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
