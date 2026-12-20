import type { RiskState } from '@ouroboros/core';
import { STATE_META } from '../lib/stateMeta';

interface Props {
  state: RiskState;
  /** Data has gone quiet: adds a dashed outline (DESIGN §4.3). */
  quiet?: boolean;
  size?: 'md' | 'lg';
}

/** Icon + word + colour; never colour alone. */
export function StatusPill({ state, quiet = false, size = 'md' }: Props) {
  const meta = STATE_META[state];
  const Icon = meta.icon;
  const sizing =
    size === 'lg'
      ? 'gap-2 px-4 py-2 text-[22px] leading-7 font-semibold'
      : 'gap-1.5 px-3 py-1 text-sm font-semibold';
  return (
    <span
      data-state={state}
      className={`inline-flex items-center rounded-full border-2 ${meta.pill} ${sizing} ${
        quiet ? 'border-dashed' : 'border-solid'
      }`}
    >
      <Icon aria-hidden="true" size={size === 'lg' ? 24 : 18} strokeWidth={2.25} />
      <span>{meta.word}</span>
    </span>
  );
}
