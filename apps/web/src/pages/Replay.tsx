import type { ScenarioSummary } from '@ouroboros/contracts';
import { IS_DEMO } from '../demo/installDemo';
import { CloudFog, Loader2, PlayCircle } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { EMAIL_RE } from '../components/EmailListInput';
import { ErrorState, Skeleton } from '../components/States';
import { copy } from '../copy/en';
import { ApiError, createTrip, listScenarios } from '../lib/api';
import { formatJourneyDate } from '../lib/format';
import { saveTrip } from '../lib/tripStore';

function errorText(err: unknown): string | undefined {
  if (err instanceof ApiError) return err.status === 0 ? copy.common.networkError : err.message;
  return undefined;
}

/** DESIGN §2 /replay: scenario picker → creates a replay trip → /trip/:id. */
export function Replay() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const autoStart = params.get('start');
  const [scenarios, setScenarios] = useState<ScenarioSummary[] | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [email, setEmail] = useState('');
  const [starting, setStarting] = useState<string | null>(null);
  const [createError, setCreateError] = useState<unknown>(null);
  const autoStarted = useRef(false);

  const start = useCallback(
    async (s: ScenarioSummary, emailInput: string) => {
      setStarting(s.id);
      setCreateError(null);
      try {
        const e = emailInput.trim();
        const res = await createTrip({
          journeyDate: s.journeyDate,
          legs: s.legs,
          mode: 'REPLAY',
          scenarioId: s.id,
          emails: e && EMAIL_RE.test(e) ? [e] : [],
        });
        saveTrip(res.tripId, res);
        navigate(`/trip/${encodeURIComponent(res.tripId)}?t=${encodeURIComponent(res.viewToken)}`);
      } catch (err) {
        setCreateError(err);
        setStarting(null);
      }
    },
    [navigate],
  );

  useEffect(() => {
    const controller = new AbortController();
    listScenarios(controller.signal)
      .then((list) => {
        setScenarios(list);
        setLoadError(null);
        // /replay?start=<id> creates the trip straight away (used for the demo video).
        const s = autoStart ? list.find((x) => x.id === autoStart) : undefined;
        if (s && !autoStarted.current) {
          autoStarted.current = true;
          void start(s, '');
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setLoadError(err);
      });
    return () => controller.abort();
  }, [reload, autoStart, start]);

  const emailInvalid = email.trim() !== '' && !EMAIL_RE.test(email.trim());

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 pt-8 pb-8">
      <div className="flex flex-col gap-2">
        <h1 className="flex items-center gap-2 text-[28px] leading-8 font-semibold">
          <CloudFog aria-hidden="true" size={28} className="text-fog-600" />
          {copy.replay.title}
        </h1>
        <p className="text-fog-600">{copy.replay.sub}</p>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="replay-email" className="text-sm font-semibold">
          {copy.replay.emailLabel}
        </label>
        <input
          id="replay-email"
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder={copy.form.emailPlaceholder}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={emailInvalid || undefined}
          aria-describedby="replay-email-hint"
          className="min-h-12 rounded-(--radius-control) border border-fog-300 bg-fog-50 px-3 text-base"
        />
        <p
          id="replay-email-hint"
          className={`text-sm ${emailInvalid ? 'text-state-missed' : 'text-fog-600'}`}
        >
          {emailInvalid
            ? copy.form.emailInvalid
            : IS_DEMO
              ? copy.demo.emailHint
              : copy.replay.emailHint}
        </p>
      </div>

      {createError !== null && (
        <ErrorState title={copy.replay.createError} detail={errorText(createError)} />
      )}

      {loadError !== null ? (
        <ErrorState
          title={copy.replay.loadError}
          detail={errorText(loadError)}
          onRetry={() => {
            setLoadError(null);
            setReload((n) => n + 1);
          }}
        />
      ) : scenarios === null ? (
        <div role="status" aria-label={copy.common.loading} className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-36" />
          ))}
        </div>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {scenarios.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                disabled={starting !== null || emailInvalid}
                onClick={() => void start(s, email)}
                className="flex h-full min-h-36 w-full flex-col gap-2 rounded-(--radius-card) border border-fog-300 bg-fog-100 p-4 text-left hover:border-ink-900 disabled:opacity-60"
              >
                <span className="text-lg leading-6 font-semibold">{s.title}</span>
                <span className="text-fog-600">{s.story}</span>
                <span className="mt-auto flex items-center justify-between gap-2 pt-2 text-sm">
                  <span className="text-fog-600">
                    {s.legs[0].from} → {s.legs[0].to} → {s.legs[1].to} ·{' '}
                    {formatJourneyDate(s.journeyDate)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    {starting === s.id ? (
                      <>
                        <Loader2 aria-hidden="true" size={18} className="animate-spin" />
                        {copy.replay.starting}
                      </>
                    ) : (
                      <>
                        <PlayCircle aria-hidden="true" size={18} />
                        {copy.replay.start}
                      </>
                    )}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
