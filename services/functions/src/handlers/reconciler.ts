import type { Context } from 'aws-lambda';
import { listOverdueActive } from '../adapters/dynamoRepo.js';
import { invokeEvaluator } from '../adapters/evaluatorInvoke.js';
import { logger } from '../observability.js';

/** A trip is "lost" when its next check is this late (a schedule failed or was deleted). */
export const OVERDUE_GRACE_MIN = 3;

/**
 * Safety net (ARCHITECTURE §5.4), run every 5 minutes by an EventBridge rule:
 * restart the evaluation chain of every ACTIVE trip whose next check is overdue.
 * The restarted run schedules a new sequence number, so a late original schedule
 * can't fork the chain (it no longer matches the trip's scheduleSeq).
 */
export async function handler(
  _event?: unknown,
  context?: Context,
): Promise<{ checked: number; recovered: number }> {
  if (context) logger.addContext(context);
  const cutoff = new Date(Date.now() - OVERDUE_GRACE_MIN * 60_000).toISOString();
  const overdue = await listOverdueActive(cutoff);

  let recovered = 0;
  for (const trip of overdue) {
    // Paused replays are idle on purpose: resuming restarts them.
    if (trip.clock.mode === 'REPLAY' && trip.clock.pausedAt !== undefined) continue;
    try {
      await invokeEvaluator(trip.tripId, false, 'api-restart');
      recovered++;
      logger.info('schedule recovered', { tripId: trip.tripId, nextCheckAt: trip.nextCheckAt });
    } catch (error) {
      logger.error('recovery failed', { tripId: trip.tripId, error: error as Error });
    }
  }
  logger.info('reconcile done', { checked: overdue.length, recovered });
  return { checked: overdue.length, recovered };
}
