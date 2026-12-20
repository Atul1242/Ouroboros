import { ENGINE_CONFIG } from './config.js';
import { FOG_LABELS, delayGrowthPerRunMin, fogLevelFromVisibility } from './fog.js';
import { addMinutes, minutesBetween, normalCdf, toIso } from './math.js';
import { walkMinutes } from './transfer.js';
import type { Assessment, Observation, RiskState, Trip } from './types.js';

export interface AssessInput {
  trip: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'>;
  /** Any order; may include future items (replay). Items with `at` > now are ignored. */
  leg1Obs: readonly Observation[];
  leg2Obs: readonly Observation[];
  /** Min forecast visibility on the remaining leg-1 route over the next 3 h. */
  visibilityM: number | null;
  stationWalkBaseMin: number | undefined;
  now: Date;
}

const PROFILE_PHRASE = {
  LIGHT: 'travelling light',
  LUGGAGE: 'with luggage',
  EXTRA_TIME: 'with extra time',
} as const;

function visibleSorted(obs: readonly Observation[], now: Date): Observation[] {
  const nowMs = now.getTime();
  return obs
    .filter((o) => Date.parse(o.at) <= nowMs)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

export function stateFromP(p: number): RiskState {
  const { onTrackMin, watchMin, atRiskMin } = ENGINE_CONFIG.states;
  if (p >= onTrackMin) return 'ON_TRACK';
  if (p >= watchMin) return 'WATCH';
  if (p >= atRiskMin) return 'AT_RISK';
  return 'LIKELY_MISSED';
}

const laterOf = (a: Date, b: Date): Date => (a.getTime() >= b.getTime() ? a : b);

/** The risk engine (PRD §6.3). Pure: same input → same output; `now` is always passed in. */
export function assess(input: AssessInput): Assessment {
  const { trip, now, visibilityM, stationWalkBaseMin } = input;
  const [leg1, leg2] = trip.legs;
  const cfg = ENGINE_CONFIG;

  // 1. Visible observations
  const obs1 = visibleSorted(input.leg1Obs, now);
  const obs2 = visibleSorted(input.leg2Obs, now);
  const latest1 = obs1.at(-1);
  const latest2 = obs2.at(-1);

  // 2. Facts
  const arrived1 = obs1.find((o) => o.event === 'ARRIVED' && o.stationCode === trip.interchange);
  const departed2 = obs2.find((o) => o.event === 'DEPARTED' && o.stationCode === trip.interchange);

  // 3. Schedule
  const S1a = leg1.schedArr;
  const S2d = leg2.schedDep;

  // 4. Leg 1
  const d1 = latest1?.delayMin ?? 0;
  const lastHeard1: string | null =
    latest1?.at ?? (now.getTime() >= Date.parse(leg1.schedDep) ? leg1.schedDep : null);
  const stale1 = lastHeard1 !== null ? minutesBetween(lastHeard1, now) : null;

  // 5. Fog
  const fogLevel = fogLevelFromVisibility(visibilityM);
  const growth = delayGrowthPerRunMin(fogLevel);

  // 6. ETA1
  let eta1: Date;
  let sigma1: number;
  let R1: number;
  if (arrived1) {
    eta1 = new Date(Date.parse(arrived1.at));
    sigma1 = 0;
    R1 = 0;
  } else {
    const predicted = addMinutes(S1a, d1);
    R1 = Math.max(0, minutesBetween(now, predicted));
    eta1 = laterOf(now, addMinutes(predicted, growth * R1));
    sigma1 =
      cfg.sigma.baseMin +
      cfg.sigma.perStaleMin * Math.min(stale1 ?? 0, cfg.sigma.staleCapMin) +
      cfg.sigma.fogPerLevel * fogLevel * Math.sqrt(R1 / 60);
  }

  // 7. Leg 2
  const stale2 = latest2 ? minutesBetween(latest2.at, now) : null;
  let etd2: Date;
  let sigma2: number;
  let fresh2 = false;
  if (departed2) {
    etd2 = new Date(Date.parse(departed2.at));
    sigma2 = 0;
  } else {
    fresh2 = latest2 !== undefined && stale2 !== null && stale2 <= cfg.leg2.freshWithinMin;
    const d2eff = fresh2 && latest2 ? latest2.delayMin * cfg.leg2.delayDiscount : 0;
    etd2 = addMinutes(S2d, d2eff);
    sigma2 =
      d2eff > 0
        ? cfg.leg2.sigmaBaseMin + cfg.leg2.sigmaPerDelayMin * d2eff
        : cfg.leg2.sigmaOnTimeMin;
  }

  // 8. Walk
  const platformObs = obs2.filter((o) => o.platform !== undefined && o.platform !== '').at(-1);
  const platformKnown = platformObs !== undefined;
  const W = walkMinutes({
    stationBaseMin: stationWalkBaseMin,
    profile: trip.profile,
    platformKnown,
  });

  // 9. Chance
  const slack = minutesBetween(addMinutes(eta1, W), etd2);
  const sigma = Math.max(0.5, Math.sqrt(sigma1 * sigma1 + sigma2 * sigma2));
  let p = normalCdf(slack / sigma);

  // 10. Hard overrides  11. State
  let state: RiskState;
  if (departed2 && !arrived1) {
    state = 'MISSED';
    p = 0;
  } else if (departed2 && arrived1) {
    const made = Date.parse(arrived1.at) <= Date.parse(departed2.at);
    state = made ? 'CONNECTED' : 'MISSED';
    p = made ? 1 : 0;
  } else {
    if (arrived1 && addMinutes(now, W).getTime() <= etd2.getTime()) p = Math.max(p, 0.95);
    state = stateFromP(p);
  }

  // 12. Data quiet
  const dataQuiet =
    !arrived1 &&
    stale1 !== null &&
    stale1 > cfg.alerts.dataQuietAfterMin &&
    minutesBetween(now, eta1) <= cfg.alerts.dataQuietWindowMin;

  // 13. Reasons
  const reasons: string[] = [];
  if (arrived1) {
    reasons.push(
      `First train arrived at ${trip.interchange}${arrived1.delayMin > 0 ? ` ${Math.round(arrived1.delayMin)} min late` : ' on time'}.`,
    );
  } else if (latest1) {
    const ago = Math.round(stale1 ?? 0);
    const when = `reported ${ago} min ago at ${latest1.stationCode}`;
    reasons.push(
      d1 > 0
        ? `First train is ${Math.round(d1)} min late (${when}).`
        : `First train is on time (${when}).`,
    );
  } else {
    reasons.push('First train is on time (no report yet).');
  }
  if (fogLevel >= 2 && !arrived1) {
    const vis = visibilityM !== null ? ` (~${Math.round(visibilityM)} m)` : '';
    reasons.push(
      `${FOG_LABELS[fogLevel]} fog ahead${vis} may add ~${Math.round(growth * R1)} min.`,
    );
  }
  if (departed2) {
    reasons.push(`Second train left ${trip.interchange}.`);
  } else if (fresh2 && latest2 && latest2.delayMin > 0) {
    reasons.push(`Second train is also ${Math.round(latest2.delayMin)} min late (fresh report).`);
  } else if (fresh2) {
    reasons.push('Second train is on time (fresh report).');
  } else {
    reasons.push('No fresh report for the second train, so we assume it leaves on time.');
  }
  if (dataQuiet && stale1 !== null) {
    reasons.splice(1, 0, `No update from the first train for ${Math.round(stale1)} min.`);
  }
  if (!departed2) {
    reasons.push(
      `Changing platforms at ${trip.interchange} takes ~${W} min ${PROFILE_PHRASE[trip.profile]}${platformKnown ? ` (platform ${platformObs?.platform ?? ''})` : ' (platform not announced yet)'}.`,
    );
  }

  // 14. Output
  return {
    tripId: trip.tripId,
    evaluatedAt: toIso(now),
    state,
    pConnect: Math.round(p * 100) / 100,
    eta1: toIso(eta1),
    etd2: toIso(etd2),
    walkMin: W,
    slackMin: Math.round(slack),
    sigmaMin: Math.round(sigma * 10) / 10,
    staleness: {
      leg1Min: stale1 === null ? null : Math.round(stale1),
      leg2Min: stale2 === null ? null : Math.round(stale2),
    },
    fogLevel,
    dataQuiet,
    reasons: reasons.slice(0, 4),
  };
}
