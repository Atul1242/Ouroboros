import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * LOCAL MODE (ADR-014): runs the same Lambda handlers on a laptop with no AWS account.
 * In-process stand-ins replace EventBridge Scheduler (timers), the event bus (direct call)
 * and SNS email (an "outbox" printed to the terminal and saved as .txt files).
 * Never active in Lambda: only when LOCAL_MODE=1.
 */
export const isLocal = (): boolean => process.env.LOCAL_MODE === '1';

export interface EvaluatorPayload {
  tripId: string;
  seq?: number;
  source?: 'api' | 'api-restart';
}

interface Hooks {
  evaluate: (payload: EvaluatorPayload) => Promise<unknown>;
  notify: (detail: unknown) => Promise<unknown>;
}

let hooks: Hooks | undefined;

/** Called once by the local server, so adapters can reach handlers without import cycles. */
export function registerLocalHooks(h: Hooks): void {
  hooks = h;
}

function requireHooks(): Hooks {
  if (!hooks) throw new Error('Local hooks not registered (start via the local server).');
  return hooks;
}

// ---------- EventBridge Scheduler stand-in ----------
const timers = new Map<string, NodeJS.Timeout>();

export function localSchedule(name: string, at: Date, payload: EvaluatorPayload): void {
  if (timers.has(name)) return; // same name = already scheduled (idempotent, like Scheduler)
  const delay = Math.max(0, at.getTime() - Date.now());
  timers.set(
    name,
    setTimeout(() => {
      timers.delete(name);
      requireHooks()
        .evaluate(payload)
        .catch((error: unknown) => process.stderr.write(`[local scheduler] ${String(error)}\n`));
    }, delay),
  );
}

export function localDeleteSchedules(prefix: string): number {
  let n = 0;
  for (const [name, timer] of timers) {
    if (name.startsWith(prefix)) {
      clearTimeout(timer);
      timers.delete(name);
      n++;
    }
  }
  return n;
}

// ---------- EventBridge bus + Lambda invoke stand-ins ----------
export function localPublish(detail: unknown): void {
  // Asynchronous like a real event bus: the evaluator doesn't wait for the notifier.
  setImmediate(() => {
    requireHooks()
      .notify(detail)
      .catch((error: unknown) => process.stderr.write(`[local bus] ${String(error)}\n`));
  });
}

export async function localInvokeEvaluator(payload: EvaluatorPayload, sync: boolean) {
  const run = requireHooks().evaluate(payload);
  if (sync) await run;
  else run.catch((error: unknown) => process.stderr.write(`[local invoke] ${String(error)}\n`));
}

// ---------- SNS email stand-in: the outbox ----------
export interface OutboxEmail {
  at: string;
  tripId: string;
  subject: string;
  body: string;
}
export const outbox: OutboxEmail[] = [];
const OUTBOX_DIR = join(process.cwd(), 'local-outbox');

export function localSendEmail(tripId: string, subject: string, body: string): string {
  const at = new Date().toISOString();
  outbox.push({ at, tripId, subject, body });
  try {
    mkdirSync(OUTBOX_DIR, { recursive: true });
    const file = join(OUTBOX_DIR, `${at.replace(/[:.]/g, '-')}-${tripId}.txt`);
    writeFileSync(file, `Subject: ${subject}\n\n${body}\n`, 'utf8');
  } catch {
    // The terminal copy below is enough.
  }
  const line = '═'.repeat(72);
  process.stdout.write(
    `\n${line}\n📧  ALERT EMAIL (local outbox)\nSubject: ${subject}\n\n${body}\n${line}\n\n`,
  );
  return `local-${outbox.length}`;
}
