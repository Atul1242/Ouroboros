import {
  ConnectionRiskChangedDetailSchema,
  type ConnectionRiskChangedDetail,
} from '@ouroboros/contracts';
import type { Context, EventBridgeEvent } from 'aws-lambda';
import {
  getTripBundle,
  markAlertSent,
  releaseAlert,
  tryClaimAlert,
} from '../adapters/dynamoRepo.js';
import { publishAlert } from '../adapters/sns.js';
import { renderEmail } from '../email/render.js';
import { cfg } from '../env.js';
import { logger } from '../observability.js';

/** EventBridge rule target for ConnectionRiskChanged → exactly-once email via SNS. */
export async function handler(
  event: EventBridgeEvent<'ConnectionRiskChanged', unknown>,
  context?: Context,
): Promise<{ status: string }> {
  if (context) logger.addContext(context);
  const detail: ConnectionRiskChangedDetail = ConnectionRiskChangedDetailSchema.parse(event.detail);
  logger.appendKeys({ tripId: detail.tripId, kind: detail.kind });

  const bundle = await getTripBundle(detail.tripId);
  if (!bundle) {
    logger.warn('trip not found for alert');
    return { status: 'not-found' };
  }
  const { meta, legs } = bundle;

  const { subject, body } = renderEmail(
    detail,
    { interchange: meta.interchange, leg1TrainNo: legs[0].trainNo, leg2TrainNo: legs[1].trainNo },
    { tripUrl: `${cfg('APP_URL')}/trip/${detail.tripId}?t=${meta.viewToken}` },
  );

  const stateVersion = Number(detail.dedupeKey.split('#').at(-1)) || 0;
  const claimed = await tryClaimAlert(
    detail.tripId,
    meta.journeyDate,
    { dedupeKey: detail.dedupeKey, kind: detail.kind, stateVersion, summary: subject },
    new Date(),
  );
  if (!claimed) {
    logger.info('duplicate alert suppressed', { dedupeKey: detail.dedupeKey });
    return { status: 'duplicate' };
  }

  let messageId: string;
  try {
    messageId = await publishAlert(detail.tripId, subject, body);
  } catch (error) {
    // Release the claim so EventBridge's retry can send it; then fail loudly.
    await releaseAlert(detail.tripId, detail.dedupeKey);
    throw error;
  }
  await markAlertSent(detail.tripId, detail.dedupeKey, messageId, new Date());
  logger.info('alert sent', {
    dedupeKey: detail.dedupeKey,
    messageId,
    subscribers: meta.subscribers.length,
  });
  return { status: 'sent' };
}
