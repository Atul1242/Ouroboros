import type { TrainSummary } from '@ouroboros/contracts';
import { Search, X } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { copy } from '../copy/en';
import { searchTrains } from '../lib/api';
import { stationName } from '../lib/stations';

interface Props {
  id: string;
  label: string;
  value: TrainSummary | null;
  onChange: (train: TrainSummary | null) => void;
  /** When given, filter these locally instead of searching the catalog. */
  options?: TrainSummary[] | undefined;
  hint?: string | undefined;
  error?: string | undefined;
  emptyText?: string | undefined;
  disabled?: boolean;
}

const norm = (s: string) => s.trim().toLowerCase();
/** Matches train number, train name, or either end station's code or name. */
const matches = (t: TrainSummary, q: string) =>
  q === '' ||
  t.trainNo.startsWith(q) ||
  t.name.toLowerCase().includes(q) ||
  [t.from, t.to].some((c) => c.toLowerCase() === q || stationName(c).toLowerCase().includes(q));

/** Combobox: type a number or name, pick from the list (ARIA combobox + listbox). */
export function TrainPicker({
  id,
  label,
  value,
  onChange,
  options,
  hint,
  error,
  emptyText,
  disabled = false,
}: Props) {
  const listId = useId();
  const hintId = `${id}-hint`;
  const errId = `${id}-err`;
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [remote, setRemote] = useState<TrainSummary[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Catalog search (debounced) when no local options are supplied.
  useEffect(() => {
    if (options || !open) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setSearching(true);
      searchTrains(query.trim(), controller.signal)
        .then((r) => setRemote(r))
        .catch(() => {
          if (!controller.signal.aborted) setRemote([]);
        })
        .finally(() => {
          if (!controller.signal.aborted) setSearching(false);
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, open, options]);

  const q = norm(query);
  const results = (options ? options.filter((t) => matches(t, q)) : (remote ?? [])).slice(0, 8);
  const describedBy =
    [hint ? hintId : '', error ? errId : ''].filter(Boolean).join(' ') || undefined;

  const pick = (t: TrainSummary) => {
    onChange(t);
    setQuery('');
    setOpen(false);
  };

  if (value) {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-sm font-semibold" id={`${id}-label`}>
          {label}
        </span>
        <div className="flex min-h-12 items-center gap-2 rounded-(--radius-control) border border-ink-900 bg-fog-50 px-3">
          <span className="min-w-0 flex-1 truncate" aria-labelledby={`${id}-label`}>
            <span className="font-semibold">{value.trainNo}</span> {value.name}
          </span>
          <button
            id={id}
            type="button"
            disabled={disabled}
            onClick={() => {
              onChange(null);
              setOpen(true);
            }}
            aria-label={`${label}: ${value.trainNo}. ${copy.form.choose}`}
            className="flex min-h-11 min-w-11 items-center justify-center"
          >
            <X aria-hidden="true" size={18} />
          </button>
        </div>
        {hint && (
          <p id={hintId} className="text-sm text-fog-600">
            {hint}
          </p>
        )}
        {error && (
          <p id={errId} className="text-sm text-state-missed">
            {error}
          </p>
        )}
      </div>
    );
  }

  const showList = open && !disabled;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <Search
          aria-hidden="true"
          size={18}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-fog-600"
        />
        <input
          id={id}
          type="text"
          role="combobox"
          inputMode="search"
          autoComplete="off"
          disabled={disabled}
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          placeholder={copy.form.trainPlaceholder}
          value={query}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQuery(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setActive((i) => Math.min(i + 1, Math.max(results.length - 1, 0)));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((i) => Math.max(i - 1, 0));
            } else if (e.key === 'Enter') {
              const t = results[active];
              if (showList && t) {
                e.preventDefault();
                pick(t);
              }
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
          className="min-h-12 w-full rounded-(--radius-control) border border-fog-300 bg-fog-50 pr-3 pl-10 text-base disabled:opacity-60"
        />
        {showList && (
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            className="absolute top-full right-0 left-0 z-20 mt-1 max-h-72 overflow-auto rounded-(--radius-control) border border-fog-300 bg-fog-50 shadow-lg"
          >
            {results.map((t, i) => (
              <li
                key={t.trainNo}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  pick(t);
                }}
                className={`flex min-h-12 cursor-pointer flex-col justify-center px-3 py-2 ${
                  i === active ? 'bg-fog-100' : ''
                }`}
              >
                <span>
                  <span className="font-semibold">{t.trainNo}</span> {t.name}
                </span>
                <span className="text-sm text-fog-600">
                  {t.from} → {t.to}
                </span>
              </li>
            ))}
            {results.length === 0 && (
              <li
                role="option"
                aria-selected={false}
                aria-disabled="true"
                className="px-3 py-3 text-sm text-fog-600"
              >
                {searching || (!options && remote === null)
                  ? copy.form.trainSearching
                  : q
                    ? copy.form.trainNone(query.trim())
                    : (emptyText ?? copy.form.choose)}
              </li>
            )}
          </ul>
        )}
      </div>
      {hint && (
        <p id={hintId} className="text-sm text-fog-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={errId} className="text-sm text-state-missed">
          {error}
        </p>
      )}
    </div>
  );
}
