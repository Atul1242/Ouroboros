import { X } from 'lucide-react';
import { IS_DEMO } from '../demo/installDemo';
import { useId } from 'react';
import { copy } from '../copy/en';

interface Props {
  emails: string[];
  onChange: (emails: string[]) => void;
  max?: number;
  label?: string;
  hint?: string;
  error?: string | undefined;
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EmailListInput({
  emails,
  onChange,
  max = 3,
  label = copy.form.email,
  hint = IS_DEMO ? copy.demo.emailHint : copy.form.emailHint,
  error,
}: Props) {
  const id = useId();
  const list = emails.length === 0 ? [''] : emails;
  const update = (i: number, v: string) => onChange(list.map((e, j) => (j === i ? v : e)));
  const remove = (i: number) => onChange(list.filter((_, j) => j !== i));

  return (
    <div className="flex flex-col gap-2">
      {list.map((email, i) => {
        const invalid = email.trim() !== '' && !EMAIL_RE.test(email.trim());
        return (
          <div key={i} className="flex flex-col gap-1">
            <label htmlFor={`${id}-${i}`} className={i === 0 ? 'text-sm font-semibold' : 'sr-only'}>
              {label}
              {i > 0 ? ` ${i + 1}` : ''}
            </label>
            <div className="flex gap-2">
              <input
                id={`${id}-${i}`}
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder={copy.form.emailPlaceholder}
                value={email}
                onChange={(e) => update(i, e.target.value)}
                aria-invalid={invalid || error ? true : undefined}
                aria-describedby={`${id}-hint${invalid ? ` ${id}-err-${i}` : ''}${error ? ` ${id}-err` : ''}`}
                className="min-h-12 w-full rounded-(--radius-control) border border-fog-300 bg-fog-50 px-3 text-base"
              />
              {list.length > 1 && (
                <button
                  type="button"
                  onClick={() => remove(i)}
                  aria-label={copy.form.removeEmail(email)}
                  className="flex min-h-12 min-w-12 items-center justify-center rounded-(--radius-control) border border-fog-300"
                >
                  <X aria-hidden="true" size={18} />
                </button>
              )}
            </div>
            {invalid && (
              <p id={`${id}-err-${i}`} className="text-sm text-state-missed">
                {copy.form.emailInvalid}
              </p>
            )}
          </div>
        );
      })}
      {list.length < max && list[list.length - 1]?.trim() && (
        <button
          type="button"
          onClick={() => onChange([...list, ''])}
          className="min-h-11 self-start text-sm font-semibold underline underline-offset-4"
        >
          {copy.form.addEmail}
        </button>
      )}
      <p id={`${id}-hint`} className="text-sm text-fog-600">
        {hint}
      </p>
      {error && (
        <p id={`${id}-err`} className="text-sm text-state-missed">
          {error}
        </p>
      )}
    </div>
  );
}
