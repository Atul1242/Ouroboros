import {
  ALERT_KINDS,
  OBSERVATION_EVENTS,
  OBSERVATION_SOURCES,
  RISK_STATES,
  TRANSFER_PROFILES,
  type Observation,
  type StationCode,
  type TrainNo,
  type TransferProfile,
} from '@ouroboros/core';
import { z } from 'zod';
import { SCENARIO_DATA } from './scenarioData.js';

/** Any ISO-8601 timestamp with an offset (Z or ±HH:MM); normalized to UTC ISO. */
const Timestamp = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/)
  .transform((s) => new Date(Date.parse(s)).toISOString());

const LegRefSchema = z.object({
  trainNo: z.string().regex(/^\d{5}$/),
  from: z.string().min(2),
  to: z.string().min(2),
});

export const ScenarioSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  story: z.string().min(1),
  journeyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  simEpoch: Timestamp,
  profile: z.enum(TRANSFER_PROFILES),
  legs: z.tuple([LegRefSchema, LegRefSchema]),
  visibility: z.array(z.object({ from: Timestamp, metres: z.number().min(0) })).min(1),
  observations: z.array(
    z.object({
      trainNo: z.string().regex(/^\d{5}$/),
      at: Timestamp,
      stationCode: z.string().min(2),
      event: z.enum(OBSERVATION_EVENTS),
      delayMin: z.number(),
      platform: z.string().optional(),
      source: z.enum(OBSERVATION_SOURCES),
    }),
  ),
  expect: z.object({
    statesInOrder: z.array(z.enum(RISK_STATES)),
    finalState: z.enum(RISK_STATES),
    alertsInOrder: z.array(z.enum(ALERT_KINDS)),
    alertsNever: z.array(z.enum(ALERT_KINDS)),
  }),
});

export interface ScenarioLegRef {
  trainNo: TrainNo;
  from: StationCode;
  to: StationCode;
}

export type Scenario = z.infer<typeof ScenarioSchema> & {
  profile: TransferProfile;
  observations: Observation[];
};

export interface ScenarioSummary {
  id: string;
  title: string;
  story: string;
  journeyDate: string;
  legs: [ScenarioLegRef, ScenarioLegRef];
}

/** Validated at import (bad data throws), with every timestamp in UTC and sorted. */
export const SCENARIOS: readonly Scenario[] = SCENARIO_DATA.map((raw) => {
  const sc = ScenarioSchema.parse(raw);
  return {
    ...sc,
    visibility: [...sc.visibility].sort((a, b) => Date.parse(a.from) - Date.parse(b.from)),
    observations: [...sc.observations].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
  };
});

export function listScenarios(): ScenarioSummary[] {
  return SCENARIOS.map((s) => ({
    id: s.id,
    title: s.title,
    story: s.story,
    journeyDate: s.journeyDate,
    legs: [{ ...s.legs[0] }, { ...s.legs[1] }],
  }));
}

export function getScenario(id: string): Scenario | undefined {
  return SCENARIOS.find((s) => s.id === id);
}

/** Visibility in metres at time t (last entry with from ≤ t), or null before the first entry. */
export function visibilityAt(scenario: Pick<Scenario, 'visibility'>, t: Date): number | null {
  let out: number | null = null;
  for (const v of scenario.visibility) {
    if (Date.parse(v.from) <= t.getTime()) out = v.metres;
  }
  return out;
}
