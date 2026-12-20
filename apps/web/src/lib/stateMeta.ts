import type { RiskState } from '@ouroboros/core';
import {
  AlertTriangle,
  CheckCheck,
  CheckCircle2,
  Eye,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import { copy } from '../copy/en';

export interface StateMeta {
  icon: LucideIcon;
  word: string;
  /** Tailwind classes using the state-* tokens only (DESIGN §4.2–4.3). */
  pill: string;
  /** Accent text colour for the state. */
  text: string;
  /** Severe states are announced assertively. */
  assertive: boolean;
}

/** DESIGN.md §4.3: every state has an icon and a word, never colour alone. */
export const STATE_META: Record<RiskState, StateMeta> = {
  ON_TRACK: {
    icon: CheckCircle2,
    word: copy.states.ON_TRACK,
    pill: 'bg-state-ontrack-bg text-state-ontrack border-state-ontrack',
    text: 'text-state-ontrack',
    assertive: false,
  },
  WATCH: {
    icon: Eye,
    word: copy.states.WATCH,
    pill: 'bg-state-watch-bg text-state-watch border-state-watch',
    text: 'text-state-watch',
    assertive: false,
  },
  AT_RISK: {
    icon: AlertTriangle,
    word: copy.states.AT_RISK,
    pill: 'bg-state-risk-bg text-state-risk border-state-risk',
    text: 'text-state-risk',
    assertive: false,
  },
  LIKELY_MISSED: {
    icon: XCircle,
    word: copy.states.LIKELY_MISSED,
    pill: 'bg-state-missed-bg text-state-missed border-state-missed',
    text: 'text-state-missed',
    assertive: true,
  },
  MISSED: {
    icon: XCircle,
    word: copy.states.MISSED,
    pill: 'bg-state-missed text-fog-50 border-state-missed',
    text: 'text-state-missed',
    assertive: true,
  },
  CONNECTED: {
    icon: CheckCheck,
    word: copy.states.CONNECTED,
    pill: 'bg-state-ontrack text-fog-50 border-state-ontrack',
    text: 'text-state-ontrack',
    assertive: false,
  },
};
