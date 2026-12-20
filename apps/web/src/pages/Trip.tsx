import type { ReplayActionRequest, TripViewResponse } from '@ouroboros/contracts';
import { STATE_SEVERITY } from '@ouroboros/core';
import { ChevronDown, ChevronUp, Hourglass, Share2, Square } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { AlertHistory } from '../components/AlertHistory';
import { Alternatives } from '../components/Alternatives';
import { ConfirmEmailBanner } from '../components/ConfirmEmailBanner';
import { FreshnessChip } from '../components/FreshnessChip';
import { LegTimeline } from '../components/LegTimeline';
import { ReplayBar, SimulatedBadge } from '../components/ReplayBar';
import { ErrorState, TripSkeleton } from '../components/States';
import { StatusPill } from '../components/StatusPill';
import { WhyPanel } from '../components/WhyPanel';
import { copy } from '../copy/en';
import { useTrip } from '../hooks/useTrip';
import { ApiError, evaluateTrip, replayAction, stopTrip } from '../lib/api';
import { formatChance } from '../lib/format';
import { STATE_META } from '../lib/stateMeta';
import { loadTrip } from '../lib/tripStore';

function describeError(err: unknown): { title: string; detail?: string | undefined } {
  if (err instanceof ApiError) {
    if (err.status === 404) return { title: copy.trip.notFound, detail: err.problem?.detail };
    if (err.status === 401 || err.status === 403) return { title: copy.trip.forbidden };
    if (err.status === 0)
      return { title: copy.common.errorTitle, detail: copy.common.networkError };
    return { title: copy.common.errorTitle, detail: err.message };
  }
  return { title: copy.common.errorTitle, detail: err instanceof Error ? err.message : undefined };
}

export function Trip() {
  const { tripId = '' } = useParams();
  const [params] = useSearchParams();
  const stored = loadTrip(tripId);
  const viewToken = params.get('t') ?? stored?.viewToken ?? null;
  const editToken = stored?.editToken ?? null;
  const { data, error, loading, refetch, setData } = useTrip(tripId, viewToken);

  if (!viewToken) {
    return (
      <Shell>
        <ErrorState title={copy.trip.missingToken} detail={copy.trip.missingTokenHint}>
          <Link
            to="/new"
            className="min-h-11 self-start font-semibold underline underline-offset-4"
          >
            {copy.trip.newTrip}
          </Link>
        </ErrorState>
      </Shell>
    );
  }
  if (loading) {
    return (
      <Shell>
        <TripSkeleton />
      </Shell>
    );
  }
  if (!data) {
    const e = describeError(error);
    return (
      <Shell>
        <ErrorState title={e.title} detail={e.detail} onRetry={refetch} />
      </Shell>
    );
  }
  return (
    <TripView
      key={data.tripId}
      view={data}
      viewToken={viewToken}
      editToken={editToken}
      onView={setData}
      refetch={refetch}
    />
  );
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-6 pb-8">{children}</main>
  );
}

interface ViewProps {
  view: TripViewResponse;
  viewToken: string;
  editToken: string | null;
  onView: (v: TripViewResponse) => void;
  refetch: () => void;
}

function TripView({ view, viewToken, editToken, onView, refetch }: ViewProps) {
  const a = view.assessment;
  const [whyOpen, setWhyOpen] = useState(false);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [copied, setCopied] = useState(false);
  const kicked = useRef(false);

  // Nudge the evaluator once so a fresh trip gets its first assessment quickly.
  useEffect(() => {
    if (kicked.current || a !== null || !editToken || view.status !== 'ACTIVE') return;
    kicked.current = true;
    evaluateTrip(view.tripId, editToken)
      .then(onView)
      .catch(() => undefined);
  }, [a, editToken, view.status, view.tripId, onView]);

  const active = view.status === 'ACTIVE';
  const isReplay = view.mode === 'REPLAY';
  const severity = a ? STATE_SEVERITY[a.state] : 0;
  const showOptions = a !== null && severity >= STATE_SEVERITY.AT_RISK && a.state !== 'CONNECTED';
  const missed = a?.state === 'MISSED';

  const runReplay = async (action: ReplayActionRequest) => {
    if (!editToken) return;
    setBusy(true);
    setActionError(false);
    try {
      const next = await replayAction(view.tripId, editToken, action);
      if (action.action === 'pause') setPaused(true);
      if (action.action === 'resume') setPaused(false);
      if (action.action === 'speed') {
        setSpeed(action.value);
        setPaused(false);
      }
      onView(next);
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  };

  const doStop = async () => {
    if (!editToken) return;
    setBusy(true);
    setActionError(false);
    try {
      await stopTrip(view.tripId, editToken);
      setConfirmStop(false);
      refetch();
    } catch {
      setActionError(true);
    } finally {
      setBusy(false);
    }
  };

  const share = async () => {
    const url = `${window.location.origin}/trip/${encodeURIComponent(view.tripId)}?t=${encodeURIComponent(viewToken)}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: copy.brand, url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      }
    } catch {
      // user cancelled
    }
  };

  const hero = (
    <section
      aria-label={a ? STATE_META[a.state].word : copy.trip.checking}
      className="flex flex-col gap-3 rounded-(--radius-card) border border-fog-300 bg-fog-50 p-4"
    >
      <div
        aria-live={a && STATE_META[a.state].assertive ? 'assertive' : 'polite'}
        aria-atomic="true"
      >
        {a ? (
          <div key={a.state} className="flex flex-col gap-2 motion-safe:animate-fade-in">
            <div>
              <StatusPill state={a.state} quiet={a.dataQuiet} size="lg" />
            </div>
            {a.state !== 'CONNECTED' && a.state !== 'MISSED' && (
              <p className={`text-xl leading-7 font-semibold ${STATE_META[a.state].text}`}>
                {copy.trip.chance(formatChance(a.pConnect))}
              </p>
            )}
            {a.state === 'CONNECTED' && (
              <p className="text-xl leading-7 font-semibold">{copy.trip.madeIt}</p>
            )}
            {missed && <p className="text-xl leading-7 font-semibold">{copy.trip.missedLead}</p>}
            {a.reasons[0] && <p className="text-base">{a.reasons[0]}</p>}
          </div>
        ) : (
          <p className="flex items-center gap-2 text-lg font-semibold">
            <Hourglass
              aria-hidden="true"
              size={22}
              className="text-fog-600 motion-safe:animate-pulse"
            />
            {active
              ? copy.trip.checking
              : view.status === 'STOPPED'
                ? copy.trip.stopped
                : copy.trip.done}
          </p>
        )}
      </div>
      {a && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {a.dataQuiet && a.staleness.leg1Min !== null ? (
            <span className="rounded-full border border-dashed border-state-quiet px-2 py-0.5 text-sm text-state-quiet">
              {copy.trip.quiet(Math.round(a.staleness.leg1Min))}
            </span>
          ) : (
            <FreshnessChip minutesAgo={a.staleness.leg1Min ?? a.staleness.leg2Min} />
          )}
          <button
            type="button"
            aria-expanded={whyOpen}
            aria-controls="why-mobile"
            onClick={() => setWhyOpen((o) => !o)}
            className="inline-flex min-h-11 items-center gap-1 rounded-(--radius-control) border border-fog-300 px-3 font-semibold lg:hidden"
          >
            {whyOpen ? copy.trip.hideWhy : copy.trip.why}
            {whyOpen ? (
              <ChevronUp aria-hidden="true" size={18} />
            ) : (
              <ChevronDown aria-hidden="true" size={18} />
            )}
          </button>
        </div>
      )}
      {a && whyOpen && (
        <div id="why-mobile" className="lg:hidden">
          <WhyPanel
            assessment={a}
            legs={view.legs}
            profile={view.profile}
            interchange={view.interchange}
          />
        </div>
      )}
      {!a && view.mode === 'LIVE' && active && (
        <p className="text-sm text-fog-600">{copy.form.liveNote}</p>
      )}
    </section>
  );

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pt-6 pb-0 lg:max-w-6xl lg:pb-8">
      {isReplay && active && editToken && (
        <div className="sticky bottom-0 z-10 order-last lg:static lg:order-first">
          <ReplayBar
            virtualNow={view.virtualNow}
            paused={paused}
            speed={speed}
            busy={busy}
            onAction={(act) => void runReplay(act)}
          />
        </div>
      )}

      <ConfirmEmailBanner subscribers={view.subscribers} />
      {isReplay && <SimulatedBadge speed={speed} />}
      {!active && (
        <p role="status" className="rounded-(--radius-card) bg-fog-100 p-3 font-semibold">
          {view.status === 'STOPPED' ? copy.trip.stopped : copy.trip.done}
        </p>
      )}
      {actionError && (
        <p
          role="alert"
          className="rounded-(--radius-card) bg-state-missed-bg p-3 text-state-missed"
        >
          {copy.trip.actionError}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-4">
          {hero}
          {missed && <Alternatives alternatives={view.alternatives} emphasis />}
          <LegTimeline
            legs={view.legs}
            assessment={a}
            virtualNow={view.virtualNow}
            interchange={view.interchange}
          />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {a && (
            <div className="hidden lg:block">
              <WhyPanel
                assessment={a}
                legs={view.legs}
                profile={view.profile}
                interchange={view.interchange}
              />
            </div>
          )}
          {!missed && a && (
            <div className={showOptions ? '' : 'hidden lg:block'}>
              <Alternatives alternatives={view.alternatives} />
            </div>
          )}
          <AlertHistory alerts={view.alerts} />

          <div className="flex flex-wrap gap-2 pb-4">
            <button
              type="button"
              onClick={() => void share()}
              className="inline-flex min-h-11 items-center gap-2 rounded-(--radius-control) border border-fog-300 px-4 font-semibold"
            >
              <Share2 aria-hidden="true" size={18} />
              {copied ? copy.trip.copied : copy.trip.share}
            </button>
            {active && editToken && !confirmStop && (
              <button
                type="button"
                onClick={() => setConfirmStop(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-(--radius-control) border border-state-missed px-4 font-semibold text-state-missed"
              >
                <Square aria-hidden="true" size={16} />
                {copy.trip.stop}
              </button>
            )}
          </div>
          {confirmStop && (
            <div
              role="alertdialog"
              aria-label={copy.trip.stop}
              className="flex flex-col gap-3 rounded-(--radius-card) border border-state-missed bg-state-missed-bg p-4"
            >
              <p className="font-semibold">{copy.trip.stopConfirm}</p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void doStop()}
                  className="min-h-11 rounded-(--radius-control) bg-state-missed px-4 font-semibold text-fog-50 disabled:opacity-60"
                >
                  {busy ? copy.trip.stopping : copy.trip.stopYes}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmStop(false)}
                  className="min-h-11 rounded-(--radius-control) border border-fog-300 bg-fog-50 px-4 font-semibold"
                >
                  {copy.trip.stopNo}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
