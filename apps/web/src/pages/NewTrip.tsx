import type { TrainDetail, TrainSummary } from '@ouroboros/contracts';
import { TRANSFER_PROFILES, type TransferProfile } from '@ouroboros/core';
import { ArrowRight, Info, Loader2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { EMAIL_RE, EmailListInput } from '../components/EmailListInput';
import { SegmentedControl } from '../components/SegmentedControl';
import { ErrorState } from '../components/States';
import { TrainPicker } from '../components/TrainPicker';
import { copy } from '../copy/en';
import { ApiError, createTrip, getTrain, searchTrains } from '../lib/api';
import { hhmmToMinutes, istDateString } from '../lib/format';
import { stationLabel, stationName } from '../lib/stations';
import { saveTrip } from '../lib/tripStore';

type Field = 'date' | 'train1' | 'from' | 'changeAt' | 'train2' | 'to' | 'emails';
const FIELD_IDS: Record<Field, string> = {
  date: 'trip-date',
  train1: 'trip-train1',
  from: 'trip-from',
  changeAt: 'trip-change',
  train2: 'trip-train2',
  to: 'trip-to',
  emails: 'trip-emails',
};

/** A tight change is still allowed, but warned about. */
const TIGHT_GAP_MIN = 30;

/** Map a server ProblemDetails path ("legs.1.from", "emails.0") to a form field. */
function fieldForPath(path: string): Field | null {
  if (path.startsWith('journeyDate')) return 'date';
  if (path.startsWith('emails')) return 'emails';
  if (path === 'legs.0.from') return 'from';
  if (path === 'legs.0.to') return 'changeAt';
  if (path.startsWith('legs.0')) return 'train1';
  if (path === 'legs.1.to') return 'to';
  if (path === 'legs.1.from') return 'changeAt';
  if (path.startsWith('legs.1')) return 'train2';
  return null;
}

function useTrainDetails(trainNos: string[]): Record<string, TrainDetail> {
  const [details, setDetails] = useState<Record<string, TrainDetail>>({});
  const key = trainNos.join(',');
  useEffect(() => {
    const controller = new AbortController();
    for (const no of key.split(',').filter(Boolean)) {
      getTrain(no, controller.signal)
        .then((d) => setDetails((prev) => (prev[no] ? prev : { ...prev, [no]: d })))
        .catch(() => undefined);
    }
    return () => controller.abort();
  }, [key]);
  return details;
}

interface StopOption {
  code: string;
  time: string;
  minutes: number;
  /** Connecting trains that leave this station (only for 'Change at'). */
  connections?: number;
}

export function NewTrip() {
  const navigate = useNavigate();
  const { form } = copy;
  const [today] = useState(() => istDateString(Date.now()));
  const [date, setDate] = useState(() => istDateString(Date.now(), 1));
  const [train1, setTrain1] = useState<TrainSummary | null>(null);
  const [from, setFrom] = useState('');
  const [changeAt, setChangeAt] = useState('');
  const [train2, setTrain2] = useState<TrainSummary | null>(null);
  const [to, setTo] = useState('');
  const [profile, setProfile] = useState<TransferProfile>('LUGGAGE');
  const [emails, setEmails] = useState<string[]>([]);
  const [allTrains, setAllTrains] = useState<TrainSummary[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [serverErrors, setServerErrors] = useState<Partial<Record<Field, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // The whole (small) catalog, used to find second trains that call at the interchange.
  useEffect(() => {
    const controller = new AbortController();
    searchTrains('', controller.signal)
      .then(setAllTrains)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const wanted = useMemo(() => {
    const nos = new Set<string>();
    if (train1) nos.add(train1.trainNo);
    if (train2) nos.add(train2.trainNo);
    // The demo catalog is small, so load every train's stops once: we need them to count
    // connections per station before the traveller picks where to change.
    for (const t of allTrains) nos.add(t.trainNo);
    return [...nos].sort();
  }, [train1, train2, allTrains]);
  const details = useTrainDetails(wanted);
  const d1 = train1 ? details[train1.trainNo] : undefined;
  const d2 = train2 ? details[train2.trainNo] : undefined;

  // Leg 1 stations, in running order.
  const fromOptions: StopOption[] = useMemo(
    () =>
      (d1?.stops ?? [])
        .slice(0, -1)
        .filter((s) => s.dep)
        .map((s) => ({
          code: s.code,
          time: s.dep ?? '',
          minutes: hhmmToMinutes(s.dep ?? '0:0', s.day),
        })),
    [d1],
  );
  // How many other trains depart each station with somewhere to go afterwards.
  const connectionsAt = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of allTrains) {
      if (t.trainNo === train1?.trainNo) continue;
      const stops = details[t.trainNo]?.stops ?? [];
      stops.forEach((s, i) => {
        if (s.dep && i < stops.length - 1) counts.set(s.code, (counts.get(s.code) ?? 0) + 1);
      });
    }
    return counts;
  }, [allTrains, details, train1]);

  const changeOptions: StopOption[] = useMemo(() => {
    const stops = d1?.stops ?? [];
    const i = stops.findIndex((s) => s.code === from);
    if (i < 0) return [];
    return stops
      .slice(i + 1)
      .filter((s) => s.arr)
      .map((s) => ({
        code: s.code,
        time: s.arr ?? '',
        minutes: hhmmToMinutes(s.arr ?? '0:0', s.day),
        connections: connectionsAt.get(s.code) ?? 0,
      }));
  }, [d1, from, connectionsAt]);

  // Best place to change: most connections, else the end of the first train.
  const bestChange = useMemo(() => {
    if (changeOptions.length === 0) return undefined;
    const top = [...changeOptions].sort((a, b) => (b.connections ?? 0) - (a.connections ?? 0))[0];
    return top && (top.connections ?? 0) > 0 ? top : changeOptions.at(-1);
  }, [changeOptions]);

  // The traveller's pick wins; until they pick, default to the best station.
  const chosenChange = changeAt || (from ? (bestChange?.code ?? '') : '');

  const arrival = changeOptions.find((o) => o.code === chosenChange);

  // Second trains: call at the interchange (departing) with somewhere to go after it.
  const train2Options = useMemo(() => {
    if (!chosenChange) return [];
    return allTrains.filter((t) => {
      if (t.trainNo === train1?.trainNo) return false;
      const stops = details[t.trainNo]?.stops;
      if (!stops) return false;
      const i = stops.findIndex((s) => s.code === chosenChange && s.dep);
      return i >= 0 && i < stops.length - 1;
    });
  }, [allTrains, details, chosenChange, train1]);

  const toOptions: StopOption[] = useMemo(() => {
    const stops = d2?.stops ?? [];
    const i = stops.findIndex((s) => s.code === chosenChange);
    if (i < 0) return [];
    return stops
      .slice(i + 1)
      .filter((s) => s.arr)
      .map((s) => ({
        code: s.code,
        time: s.arr ?? '',
        minutes: hhmmToMinutes(s.arr ?? '0:0', s.day),
      }));
  }, [d2, chosenChange]);
  const departStop = d2?.stops.find((s) => s.code === chosenChange);
  const departure = departStop?.dep
    ? { time: departStop.dep, minutes: hhmmToMinutes(departStop.dep, departStop.day) }
    : undefined;
  const gap = arrival && departure ? departure.minutes - arrival.minutes : null;

  const cleanEmails = emails.map((e) => e.trim()).filter(Boolean);
  const emailsValid = cleanEmails.every((e) => EMAIL_RE.test(e));

  const reason: string | null = !date
    ? form.reasons.date
    : date < today
      ? form.reasons.datePast
      : !train1
        ? form.reasons.train1
        : !from
          ? form.reasons.from
          : !chosenChange
            ? form.reasons.changeAt
            : !train2
              ? form.reasons.train2
              : train1.trainNo === train2.trainNo
                ? form.reasons.sameTrain
                : gap !== null && gap <= 0
                  ? form.reasons.gap
                  : !to
                    ? form.reasons.to
                    : !emailsValid
                      ? form.reasons.email
                      : null;

  const resetFrom = () => {
    setFrom('');
    setChangeAt('');
    setTrain2(null);
    setTo('');
  };

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (reason || !train1 || !train2) return;
    setSubmitting(true);
    setServerErrors({});
    setSubmitError(null);
    try {
      const res = await createTrip({
        journeyDate: date,
        legs: [
          { trainNo: train1.trainNo, from, to: chosenChange },
          { trainNo: train2.trainNo, from: chosenChange, to },
        ],
        profile,
        emails: cleanEmails,
        mode: 'LIVE',
      });
      saveTrip(res.tripId, res);
      navigate(`/trip/${encodeURIComponent(res.tripId)}?t=${encodeURIComponent(res.viewToken)}`);
    } catch (err) {
      setSubmitting(false);
      if (err instanceof ApiError) {
        const mapped: Partial<Record<Field, string>> = {};
        for (const [path, msg] of Object.entries(err.fieldErrors)) {
          const f = fieldForPath(path);
          if (f && !mapped[f]) mapped[f] = msg;
        }
        setServerErrors(mapped);
        setSubmitError(err.status === 0 ? copy.common.networkError : err.message);
        const first = (Object.keys(FIELD_IDS) as Field[]).find((f) => mapped[f]);
        if (first) document.getElementById(FIELD_IDS[first])?.focus();
      } else {
        setSubmitError(form.createError);
      }
    }
  };

  const errFor = (f: Field) => serverErrors[f];
  const sectionTitle = 'mb-3 text-sm font-semibold tracking-wide text-fog-600 uppercase';
  const selectCls =
    'min-h-12 w-full rounded-(--radius-control) border border-fog-300 bg-fog-50 px-3 text-base disabled:opacity-60';

  const gapLine =
    gap === null ? null : gap <= 0 ? (
      <p className="font-semibold text-state-missed">{form.gapNegative}</p>
    ) : gap < TIGHT_GAP_MIN ? (
      <p className="font-semibold text-state-risk">{form.gapTight(gap)}</p>
    ) : (
      <p className="font-semibold text-state-ontrack">{form.gapOk(gap)}</p>
    );

  return (
    <main className="mx-auto flex w-full max-w-md flex-col gap-6 px-4 pt-8 pb-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-[28px] leading-8 font-semibold">{form.title}</h1>
        <p className="text-fog-600">{form.sub}</p>
      </div>

      <form onSubmit={(e) => void onSubmit(e)} noValidate className="flex flex-col gap-6">
        <div className="flex flex-col gap-1">
          <label htmlFor={FIELD_IDS.date} className="text-sm font-semibold">
            {form.journeyDate}
          </label>
          <input
            id={FIELD_IDS.date}
            type="date"
            min={today}
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={errFor('date') || date < today ? true : undefined}
            aria-describedby={errFor('date') ? `${FIELD_IDS.date}-err` : undefined}
            className={selectCls}
          />
          {errFor('date') && (
            <p id={`${FIELD_IDS.date}-err`} className="text-sm text-state-missed">
              {errFor('date')}
            </p>
          )}
        </div>

        <fieldset className="flex min-w-0 flex-col gap-3 rounded-(--radius-card) border border-fog-300 p-4">
          <legend className={`${sectionTitle} px-1`}>{form.firstTrain}</legend>
          <TrainPicker
            id={FIELD_IDS.train1}
            label={form.train}
            value={train1}
            onChange={(t) => {
              setTrain1(t);
              resetFrom();
            }}
            error={errFor('train1')}
          />
          <StopSelect
            id={FIELD_IDS.from}
            label={form.from}
            value={from}
            options={fromOptions}
            disabled={!d1}
            onChange={(v) => {
              setFrom(v);
              setChangeAt('');
              setTrain2(null);
              setTo('');
            }}
            timeLabel={form.departs}
            error={errFor('from')}
            className={selectCls}
          />
          <StopSelect
            id={FIELD_IDS.changeAt}
            label={form.changeAt}
            value={chosenChange}
            options={changeOptions}
            disabled={!from}
            onChange={(v) => {
              setChangeAt(v);
              setTrain2(null);
              setTo('');
            }}
            timeLabel={form.arrives}
            error={errFor('changeAt')}
            className={selectCls}
          />
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-3 rounded-(--radius-card) border border-fog-300 p-4">
          <legend className={`${sectionTitle} px-1`}>{form.secondTrain}</legend>
          <TrainPicker
            id={FIELD_IDS.train2}
            label={form.train}
            value={train2}
            onChange={(t) => {
              setTrain2(t);
              setTo('');
            }}
            options={train2Options}
            disabled={!chosenChange}
            hint={chosenChange ? form.trainVia(stationName(chosenChange)) : undefined}
            emptyText={chosenChange ? form.trainNoneVia(stationName(chosenChange)) : undefined}
            error={errFor('train2')}
          />
          {chosenChange && d1 && train2Options.length === 0 && (
            <div
              role="status"
              className="flex flex-col gap-2 rounded-(--radius-control) bg-state-risk-bg p-3 text-sm"
            >
              <p className="text-ink-900">{form.noTrainsFrom(stationName(chosenChange))}</p>
              {bestChange &&
                bestChange.code !== chosenChange &&
                (bestChange.connections ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setChangeAt(bestChange.code);
                      setTrain2(null);
                      setTo('');
                    }}
                    className="min-h-11 self-start rounded-(--radius-control) bg-ink-900 px-4 font-semibold text-fog-50"
                  >
                    {form.switchChangeAt(stationName(bestChange.code))}
                  </button>
                )}
            </div>
          )}
          {departure && <p className="text-sm text-fog-600">{form.departs(departure.time)}</p>}
          <StopSelect
            id={FIELD_IDS.to}
            label={form.to}
            value={to}
            options={toOptions}
            disabled={!d2}
            onChange={setTo}
            timeLabel={form.arrives}
            error={errFor('to')}
            className={selectCls}
          />
          <div aria-live="polite">{gapLine}</div>
        </fieldset>

        <section aria-labelledby="profile-title" className="flex flex-col gap-3">
          <h2 id="profile-title" className={sectionTitle}>
            {form.profileTitle}
          </h2>
          <SegmentedControl
            label={form.profileTitle}
            options={TRANSFER_PROFILES.map((p) => ({ value: p, label: form.profiles[p] }))}
            value={profile}
            onChange={setProfile}
          />
        </section>

        <section
          aria-labelledby="alerts-title-form"
          id={FIELD_IDS.emails}
          tabIndex={-1}
          className="flex flex-col gap-3"
        >
          <h2 id="alerts-title-form" className={sectionTitle}>
            {form.alertsTitle}
          </h2>
          <EmailListInput emails={emails} onChange={setEmails} max={3} error={errFor('emails')} />
        </section>

        <p className="flex items-start gap-2 rounded-(--radius-card) bg-fog-100 p-3 text-sm">
          <Info aria-hidden="true" size={18} className="mt-0.5 shrink-0 text-fog-600" />
          <span>
            {form.liveNote}{' '}
            <Link to="/replay" className="font-semibold underline underline-offset-4">
              {form.tryReplay}
            </Link>
          </span>
        </p>

        {submitError && <ErrorState title={form.createError} detail={submitError} />}

        <div className="flex flex-col gap-2">
          <button
            type="submit"
            disabled={reason !== null || submitting}
            aria-describedby={reason ? 'submit-reason' : undefined}
            className="flex min-h-12 items-center justify-between rounded-(--radius-control) bg-ink-900 px-4 font-semibold text-fog-50 disabled:bg-fog-300 disabled:text-fog-600"
          >
            {submitting ? form.submitting : form.submit}
            {submitting ? (
              <Loader2 aria-hidden="true" size={20} className="animate-spin" />
            ) : (
              <ArrowRight aria-hidden="true" size={20} />
            )}
          </button>
          {reason && (
            <p id="submit-reason" role="status" className="text-sm text-fog-600">
              {reason}
            </p>
          )}
        </div>
      </form>
    </main>
  );
}

interface StopSelectProps {
  id: string;
  label: string;
  value: string;
  options: StopOption[];
  disabled: boolean;
  onChange: (code: string) => void;
  timeLabel: (t: string) => string;
  error?: string | undefined;
  className: string;
}

function StopSelect({
  id,
  label,
  value,
  options,
  disabled,
  onChange,
  timeLabel,
  error,
  className,
}: StopSelectProps) {
  const chosen = options.find((o) => o.code === value);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={
          [chosen ? `${id}-time` : '', error ? `${id}-err` : ''].filter(Boolean).join(' ') ||
          undefined
        }
        className={className}
      >
        <option value="">{copy.form.choose}</option>
        {options.map((o) => (
          <option key={o.code} value={o.code}>
            {stationLabel(o.code)} · {o.time}
            {o.connections !== undefined ? ` · ${copy.form.connections(o.connections)}` : ''}
          </option>
        ))}
      </select>
      {chosen && (
        <p id={`${id}-time`} className="text-sm text-fog-600">
          {timeLabel(chosen.time)}
        </p>
      )}
      {error && (
        <p id={`${id}-err`} className="text-sm text-state-missed">
          {error}
        </p>
      )}
    </div>
  );
}
