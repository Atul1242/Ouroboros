import {
  CreateScheduleCommand,
  DeleteScheduleCommand,
  ListSchedulesCommand,
  SchedulerClient,
} from '@aws-sdk/client-scheduler';
import { cfg } from '../env.js';
import { isLocal, localDeleteSchedules, localSchedule } from '../local/runtime.js';

const scheduler = new SchedulerClient({});
const MINUTE_MS = 60_000;

/** Scheduler fires at whole minutes and needs a time in the future: round up, at least +1 min. */
export function nextScheduleTime(realNow: Date, delayRealMin: number): Date {
  const target = realNow.getTime() + Math.max(1, delayRealMin) * MINUTE_MS;
  return new Date(Math.ceil(target / MINUTE_MS) * MINUTE_MS);
}

export const scheduleName = (tripId: string, seq: number) => `trip-${tripId}-${seq}`;

/**
 * One-time schedule that invokes the evaluator for this trip, then deletes itself.
 * Idempotent: if the name already exists, someone else already scheduled this tick.
 */
export async function scheduleNextCheck(tripId: string, at: Date, seq: number): Promise<void> {
  if (isLocal()) return localSchedule(scheduleName(tripId, seq), at, { tripId, seq });
  try {
    await scheduler.send(
      new CreateScheduleCommand({
        Name: scheduleName(tripId, seq),
        GroupName: cfg('SCHEDULE_GROUP'),
        ScheduleExpression: `at(${at.toISOString().slice(0, 19)})`,
        ScheduleExpressionTimezone: 'UTC',
        FlexibleTimeWindow: { Mode: 'OFF' },
        ActionAfterCompletion: 'DELETE',
        Target: {
          Arn: cfg('EVALUATOR_ARN'),
          RoleArn: cfg('SCHEDULER_ROLE_ARN'),
          Input: JSON.stringify({ tripId, seq }),
          RetryPolicy: { MaximumRetryAttempts: 2, MaximumEventAgeInSeconds: 300 },
          DeadLetterConfig: { Arn: cfg('DLQ_ARN') },
        },
      }),
    );
  } catch (error) {
    if ((error as { name?: string }).name === 'ConflictException') return;
    throw error;
  }
}

export async function deleteTripSchedules(tripId: string): Promise<number> {
  if (isLocal()) return localDeleteSchedules(`trip-${tripId}`);
  const group = cfg('SCHEDULE_GROUP');
  let deleted = 0;
  let nextToken: string | undefined;
  do {
    const page = await scheduler.send(
      new ListSchedulesCommand({
        GroupName: group,
        NamePrefix: `trip-${tripId}`,
        NextToken: nextToken,
      }),
    );
    for (const s of page.Schedules ?? []) {
      if (!s.Name) continue;
      try {
        await scheduler.send(new DeleteScheduleCommand({ Name: s.Name, GroupName: group }));
        deleted++;
      } catch (error) {
        if ((error as { name?: string }).name !== 'ResourceNotFoundException') throw error;
      }
    }
    nextToken = page.NextToken;
  } while (nextToken);
  return deleted;
}
