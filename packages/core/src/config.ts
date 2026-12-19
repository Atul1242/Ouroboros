import type { FogLevel, RiskState, TransferProfile } from './types.js';

/**
 * Every tunable number in the engine lives here (PRD §6.3–6.4, ARCHITECTURE §5.2).
 * These are heuristic defaults tuned on replay scenarios, not fitted on historical data.
 * Changing one? Update the scenario tests and note why in docs/MEMORY.md.
 */
export const ENGINE_CONFIG = {
  fog: {
    /** Visibility thresholds in metres: below DENSE → 3, below THICK → 2, below MODERATE → 1. */
    denseBelowM: 50,
    thickBelowM: 200,
    moderateBelowM: 1000,
    /** Extra delay per minute still to run, indexed by FogLevel. */
    growthPerRunMin: [0, 0.05, 0.12, 0.25] as const satisfies readonly number[],
    /** Fallback when visibility is unknown: assume MODERATE (conservative). */
    unknownLevel: 1 as FogLevel,
  },
  sigma: {
    baseMin: 3,
    perStaleMin: 0.25,
    staleCapMin: 90,
    fogPerLevel: 2,
  },
  leg2: {
    /** Good news (leg 2 also late) only counts if reported within this many minutes. */
    freshWithinMin: 20,
    /** And it's discounted, because trains make up time. */
    delayDiscount: 0.8,
    sigmaBaseMin: 3,
    sigmaPerDelayMin: 0.1,
    sigmaOnTimeMin: 1,
  },
  transfer: {
    defaultStationBaseMin: 8,
    platformUnknownPenaltyMin: 5,
    profileMultiplier: {
      LIGHT: 0.8,
      LUGGAGE: 1.0,
      EXTRA_TIME: 1.6,
    } satisfies Record<TransferProfile, number>,
  },
  states: {
    onTrackMin: 0.85,
    watchMin: 0.6,
    atRiskMin: 0.3,
  },
  alerts: {
    /** Escalations must hold for this many consecutive evaluations… */
    confirmEvaluations: 2,
    /** …unless pConnect drops this much in one evaluation… */
    suddenDropP: 0.25,
    /** …or we're within this many minutes of the scheduled transfer. */
    actionableDeadlineMin: 30,
    cooldownMin: 15,
    maxPerTrip: 5,
    dataQuietAfterMin: 30,
    dataQuietWindowMin: 60,
  },
  cadence: {
    minMin: 2,
    maxMin: 15,
    divisor: 6,
    atRiskMaxMin: 3,
    /** Scheduler granularity is 1 minute in real time. */
    realFloorMin: 1,
  },
} as const;

/** Severity order, used for "escalation" comparisons. CONNECTED is terminal-good. */
export const STATE_SEVERITY: Record<RiskState, number> = {
  CONNECTED: 0,
  ON_TRACK: 1,
  WATCH: 2,
  AT_RISK: 3,
  LIKELY_MISSED: 4,
  MISSED: 5,
};
