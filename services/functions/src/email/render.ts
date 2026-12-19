import type { ConnectionRiskChangedDetail } from '@ouroboros/contracts';
import type { AlertKind } from '@ouroboros/core';

/**
 * Plain-text alert email (SNS email doesn't render HTML). Follows DESIGN.md §3.5.
 * First version by P1 for M1; P2 owns polishing it (PHASES §0, task 4.4).
 */
const istTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const formatIst = (iso: string) => istTime.format(new Date(iso));

const SUBJECT_PREFIX: Record<AlertKind, string> = {
  AT_RISK: '⚠ At risk:',
  LIKELY_MISSED: '✖ Likely missed:',
  MISSED: '✖ Missed:',
  BACK_ON_TRACK: '✓ Back on track:',
  DATA_QUIET: '… Data gone quiet:',
};

const HEADLINE: Record<AlertKind, (pct: number, station: string) => string> = {
  AT_RISK: (pct, st) => `Your connection at ${st} may be missed (${pct}% chance you make it).`,
  LIKELY_MISSED: (pct, st) => `You will probably miss your connection at ${st} (${pct}% chance).`,
  MISSED: (_pct, st) => `Your connection at ${st} has been missed. Here are your next options.`,
  BACK_ON_TRACK: (pct, st) =>
    `Good news: your connection at ${st} looks OK again (${pct}% chance).`,
  DATA_QUIET: (pct, st) =>
    `The first train has stopped reporting. Our best estimate for ${st}: ${pct}% chance.`,
};

export interface EmailLinks {
  tripUrl: string;
}

export function renderEmail(
  detail: ConnectionRiskChangedDetail,
  meta: { interchange: string; leg1TrainNo: string; leg2TrainNo: string },
  links: EmailLinks,
): { subject: string; body: string } {
  const a = detail.assessment;
  const pct = Math.round(a.pConnect * 100);
  const st = meta.interchange;
  const subject = `${SUBJECT_PREFIX[detail.kind]} your ${formatIst(a.etd2)} connection at ${st}`;

  const lines = [
    HEADLINE[detail.kind](pct, st),
    '',
    ...a.reasons.map((r) => `• ${r}`),
    `• Expected arrival ${formatIst(a.eta1)} · walk ~${a.walkMin} min · train ${meta.leg2TrainNo} leaves ${formatIst(a.etd2)}.`,
  ];
  if (detail.alternatives.length > 0 && detail.kind !== 'BACK_ON_TRACK') {
    lines.push('', `Next options from ${st}:`);
    for (const alt of detail.alternatives) {
      lines.push(
        `  ${alt.trainNo}  dep ${formatIst(alt.dep)}  (${Math.round(alt.pConnect * 100)}% chance)  ${alt.name}`,
      );
    }
  }
  lines.push(
    '',
    `Live status: ${links.tripUrl}`,
    '',
    `— Ouroboros · ${detail.mode === 'REPLAY' ? 'Fog Replay (simulated)' : 'Live data'}`,
  );
  return { subject, body: lines.join('\n') };
}
