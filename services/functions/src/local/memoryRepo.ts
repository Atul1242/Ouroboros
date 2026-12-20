import type { Assessment, TripClock, TripStatus } from '@ouroboros/core';
import { ACTIVE, META, alertSk, evalSk, legSk, tripPk } from '../adapters/keys.js';
import type {
  AlertRecord,
  CachedVisibility,
  OverdueTrip,
  LegRecord,
  Subscriber,
  TripBundle,
  TripMeta,
} from '../adapters/dynamoRepo.js';
import { mem } from './memoryStore.js';

const weather = new Map<string, CachedVisibility>();

/** LOCAL MODE: the repository functions over the in-memory single table (same item layout). */
export const memRepo = {
  createTrip(meta: TripMeta, legs: [LegRecord, LegRecord]): void {
    const pk = tripPk(meta.tripId);
    mem.put(
      { PK: pk, SK: META, type: 'TRIP', ...meta, GSI1PK: ACTIVE, GSI1SK: meta.nextCheckAt },
      { ifNotExists: true },
    );
    for (const leg of legs) mem.put({ PK: pk, SK: legSk(leg.seq), type: 'LEG', ...leg });
  },

  getTripBundle(tripId: string): TripBundle | undefined {
    const items = mem.query(tripPk(tripId));
    const meta = items.find((i) => i.SK === META) as unknown as TripMeta | undefined;
    const leg1 = items.find((i) => i.SK === legSk(1)) as unknown as LegRecord | undefined;
    const leg2 = items.find((i) => i.SK === legSk(2)) as unknown as LegRecord | undefined;
    if (!meta || !leg1 || !leg2) return undefined;
    const evaluations = items
      .filter((i) => i.SK.startsWith('EVAL#'))
      .sort((a, b) => a.SK.localeCompare(b.SK))
      .map((i) => i.assessment as Assessment);
    const alerts = items
      .filter((i) => i.SK.startsWith('ALERT#'))
      .map((i) => i as unknown as AlertRecord)
      .sort((a, b) => a.claimedAt.localeCompare(b.claimedAt));
    return { meta, legs: [leg1, leg2], evaluations, alerts };
  },

  putEvaluation(tripId: string, assessment: Assessment): void {
    mem.put({ PK: tripPk(tripId), SK: evalSk(assessment.evaluatedAt), type: 'EVAL', assessment });
  },

  tryClaimAlert(
    tripId: string,
    alert: Omit<AlertRecord, 'status' | 'claimedAt'>,
    now: Date,
  ): boolean {
    try {
      mem.put(
        {
          PK: tripPk(tripId),
          SK: alertSk(alert.dedupeKey),
          type: 'ALERT',
          ...alert,
          status: 'CLAIMED',
          claimedAt: now.toISOString(),
        },
        { ifNotExists: true },
      );
      return true;
    } catch {
      return false;
    }
  },

  releaseAlert(tripId: string, dedupeKey: string): void {
    mem.delete(tripPk(tripId), alertSk(dedupeKey), (it) => it.status === 'CLAIMED');
  },

  markAlertSent(tripId: string, dedupeKey: string, snsMessageId: string, sentAt: Date): void {
    mem.update(tripPk(tripId), alertSk(dedupeKey), (it) => {
      it.status = 'SENT';
      it.sentAt = sentAt.toISOString();
      it.snsMessageId = snsMessageId;
    });
  },

  updateClock(tripId: string, clock: TripClock): void {
    mem.update(tripPk(tripId), META, (it) => {
      it.clock = clock;
    });
  },

  updateSchedule(tripId: string, nextCheckAt: string, scheduleSeq: number): void {
    mem.update(
      tripPk(tripId),
      META,
      (it) => {
        it.nextCheckAt = nextCheckAt;
        it.GSI1SK = nextCheckAt;
        it.scheduleSeq = scheduleSeq;
      },
      (it) => it.status === 'ACTIVE',
    );
  },

  addSubscriber(tripId: string, subscriber: Subscriber): void {
    mem.update(tripPk(tripId), META, (it) => {
      (it.subscribers as Subscriber[]).push(subscriber);
    });
  },

  finishTrip(tripId: string, status: Exclude<TripStatus, 'ACTIVE'>): void {
    mem.update(tripPk(tripId), META, (it) => {
      it.status = status;
      delete it.GSI1PK;
      delete it.GSI1SK;
    });
  },

  markSubscriberConfirmed(tripId: string, index: number): void {
    mem.update(tripPk(tripId), META, (it) => {
      const sub = (it.subscribers as Subscriber[])[index];
      if (sub) sub.confirmed = true;
    });
  },

  getWeather(cell: string): CachedVisibility | undefined {
    return weather.get(cell);
  },

  putWeather(cell: string, value: CachedVisibility): void {
    weather.set(cell, value);
  },

  listOverdueActive(beforeIso: string): OverdueTrip[] {
    return mem
      .all()
      .filter((i) => i.SK === META && i.GSI1PK === ACTIVE && String(i.GSI1SK) <= beforeIso)
      .map((i) => ({
        tripId: String(i.tripId),
        nextCheckAt: String(i.nextCheckAt),
        clock: i.clock as TripClock,
      }));
  },
};
