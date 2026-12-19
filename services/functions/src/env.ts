import { z } from 'zod';

/**
 * Environment for every Lambda, validated once on first use (not at import, so unit tests can set
 * process.env first). Each handler only needs some of these; `cfg()` throws loudly if one is missing.
 */
const EnvSchema = z.object({
  STAGE: z.string().default('local'),
  TABLE_NAME: z.string().min(1).optional(),
  TOPIC_ARN: z.string().min(1).optional(),
  SCHEDULE_GROUP: z.string().min(1).optional(),
  SCHEDULER_ROLE_ARN: z.string().min(1).optional(),
  EVALUATOR_ARN: z.string().min(1).optional(),
  DLQ_ARN: z.string().min(1).optional(),
  EVENT_BUS_NAME: z.string().min(1).optional(),
  APP_URL: z.string().min(1).default('http://localhost:5173'),
});
type Env = z.infer<typeof EnvSchema>;

let cached: Env | undefined;

function parsed(): Env {
  cached ??= EnvSchema.parse(process.env);
  return cached;
}

export function cfg<K extends keyof Env>(key: K): NonNullable<Env[K]> {
  const value = parsed()[key];
  if (value === undefined || value === null || value === '') {
    throw new Error(`Missing required environment variable ${key}`);
  }
  return value as NonNullable<Env[K]>;
}

/** Tests only: forget the cached env after changing process.env. */
export function resetEnvForTests(): void {
  cached = undefined;
}
