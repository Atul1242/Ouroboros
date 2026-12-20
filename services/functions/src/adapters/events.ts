import { EventBridgeClient, PutEventsCommand } from '@aws-sdk/client-eventbridge';
import {
  DETAIL_TYPE_RISK_CHANGED,
  EVENT_SOURCE_EVALUATOR,
  type ConnectionRiskChangedDetail,
} from '@ouroboros/contracts';
import { cfg } from '../env.js';
import { isLocal, localPublish } from '../local/runtime.js';

const eventbridge = new EventBridgeClient({});

/** Publishes the domain event; the notifier is subscribed to it by an EventBridge rule. */
export async function publishRiskChanged(detail: ConnectionRiskChangedDetail): Promise<void> {
  if (isLocal()) return localPublish(detail);
  const res = await eventbridge.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: cfg('EVENT_BUS_NAME'),
          Source: EVENT_SOURCE_EVALUATOR,
          DetailType: DETAIL_TYPE_RISK_CHANGED,
          Detail: JSON.stringify(detail),
        },
      ],
    }),
  );
  if ((res.FailedEntryCount ?? 0) > 0) {
    throw new Error(`PutEvents failed: ${JSON.stringify(res.Entries)}`);
  }
}
