import { ENGINE_CONFIG } from './config.js';
import { delayGrowthPerRunMin, FOG_LABELS, fogLevelFromVisibility } from './fog.js';
import { addMinutes, clamp, minutesBetween, normalCdf, toIso } from './math.js';
import { walkMinutes } from './transfer.js';
import type { Assessment, Observation, RiskState, TransferProfile, Trip } from './types.js';

export interface AssessInput {
  trip: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'>;
  /** Any order; observations with `at > now` are ignored (replay safety). */
  leg1Obs: Observation[];
  leg2Obs: Observation[];
  /** Minimum forecast visibility (metres) on the remaining leg-1 route over the next ~3 h. */
  visibilityM: number | null;
  stationWalkBaseMin: number | undefined;
  now: Date;
}

const PROFILE_LABEL: Record<TransferProfile, string> = {
  LIGHT: 'light luggage',
  LUGGAGE: 'luggage',
  EXTRA_TIME: 'extra transfer time',
};

function roundTo(x: number, decimals: number): number {
  const f = 10 ** decimals;
  return Math.round(x * f) / f;
}

function visibleSorted(obs: readonly Observation[], nowMs: number): Observation[] {
  return obs
    .filter((o) => Date.parse(o.at) <= nowMs)
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

function stateFromP(p: number): RiskState {
  if (p >= ENGINE_CONFIG.states.onTrackMin) return 'ON_TRACK';
  if (p >= ENGINE_CONFIG.states.watchMin) return 'WATCH';
  if (p >= ENGINE_CONFIG.states.atRiskMin) return 'AT_RISK';
  return 'LIKELY_MISSED';
}

export function assess(input: AssessInput): Assessment {
  const { trip, visibilityM, stationWalkBaseMin, now } = input;
  const nowMs = now.getTime();
  const [leg1, leg2] = trip.legs;
  const { interchange } = trip;

  // 1. Visible observations (ascending by report time; never mutate input arrays).
  const vis1 = visibleSorted(input.leg1Obs, nowMs);
  const vis2 = visibleSorted(input.leg2Obs, nowMs);
  const latest1 = vis1[vis1.length - 1];
  const latest2 = vis2[vis2.length - 1];

  // 2. Hard facts at the interchange.
  const arrived1 = vis1.find((o) => o.event === 'ARRIVED' && o.stationCode === interchange);
  const departed2 = vis2.find((o) => o.event === 'DEPARTED' && o.stationCode === interchange);

  // 3. Scheduled boundary times.
  const s1a = leg1.schedArr;
  const s2d = leg2.schedDep;

  // 4. Leg 1 delay and staleness.
  const d1 = latest1?.delayMin ?? 0;
  const lastHeard1 = latest1?.at ?? (nowMs >= Date.parse(leg1.schedDep) ? leg1.schedDep : null);
  const stale1 = lastHeard1 !== null ? Math.max(0, minutesBetween(lastHeard1, now)) : null;

  // 5. Fog level and delay growth rate.
  const fogLevel = fogLevelFromVisibility(visibilityM);
  const growth = delayGrowthPerRunMin(fogLevel);

  // 6. ETA1 and σ1.
  let eta1: Date;
  let sigma1: number;
  let r1 = 0;
  if (arrived1) {
    eta1 = new Date(Date.parse(arrived1.at));
    sigma1 = 0;
  } else {
    const predicted = addMinutes(s1a, d1);
    r1 = Math.max(0, minutesBetween(now, predicted));
    const projected = addMinutes(predicted, growth * r1);
    eta1 = projected.getTime() > nowMs ? projected : new Date(nowMs);
    sigma1 =
      ENGINE_CONFIG.sigma.baseMin +
      ENGINE_CONFIG.sigma.perStaleMin * Math.min(stale1 ?? 0, ENGINE_CONFIG.sigma.staleCapMin) +
      ENGINE_CONFIG.sigma.fogPerLevel * fogLevel * Math.sqrt(r1 / 60);
  }

  // 7. Leg 2 ETD and σ2.
  const stale2 = latest2 ? Math.max(0, minutesBetween(latest2.at, now)) : null;
  let etd2: Date;
  let sigma2: number;
  let fresh2 = false;
  if (departed2) {
    etd2 = new Date(Date.parse(departed2.at));
    sigma2 = 0;
  } else {
    fresh2 =
      latest2 !== undefined && stale2 !== null && stale2 <= ENGINE_CONFIG.leg2.freshWithinMin;
    const d2eff = fresh2 && latest2 ? latest2.delayMin * ENGINE_CONFIG.leg2.delayDiscount : 0;
    etd2 = addMinutes(s2d, d2eff);
    sigma2 =
      d2eff > 0
        ? ENGINE_CONFIG.leg2.sigmaBaseMin + ENGINE_CONFIG.leg2.sigmaPerDelayMin * d2eff
        : ENGINE_CONFIG.leg2.sigmaOnTimeMin;
  }

  // 8. Platform walk time.
  const platformKnown = vis2.some((o) => o.platform !== undefined && o.platform.length > 0);
  const walkMin = walkMinutes({
    stationBaseMin: stationWalkBaseMin,
    profile: trip.profile,
    platformKnown,
  });

  // 9. Slack, combined uncertainty, and connection probability.
  const slack = minutesBetween(addMinutes(eta1, walkMin), etd2);
  const sigma = Math.max(0.5, Math.sqrt(sigma1 * sigma1 + sigma2 * sigma2));
  let p = clamp(normalCdf(slack / sigma), 0, 1);

  // 10. Hard overrides.
  let state: RiskState | undefined;
  if (departed2 && !arrived1) {
    state = 'MISSED';
    p = 0;
  } else if (departed2 && arrived1) {
    if (Date.parse(arrived1.at) <= Date.parse(departed2.at)) {
      state = 'CONNECTED';
      p = 1;
    } else {
      state = 'MISSED';
      p = 0;
    }
  } else if (arrived1 && !departed2 && addMinutes(now, walkMin).getTime() <= etd2.getTime()) {
    p = Math.max(p, 0.95);
  }

  // 11. State from probability (if no hard override).
  state ??= stateFromP(p);

  // 12. Data quiet indicator.
  const dataQuiet =
    !arrived1 &&
    stale1 !== null &&
    stale1 > ENGINE_CONFIG.alerts.dataQuietAfterMin &&
    minutesBetween(now, eta1) <= ENGINE_CONFIG.alerts.dataQuietWindowMin;

  // 13. Plain-English reasons (max 4, most important first).
  const reasons: string[] = [];
  if (arrived1) {
    reasons.push(`First train arrived at ${interchange}.`);
  } else if (d1 > 0) {
    if (latest1 && stale1 !== null) {
      reasons.push(
        `First train is ${Math.round(d1)} min late (reported ${Math.round(stale1)} min ago at ${latest1.stationCode}).`,
      );
    } else {
      reasons.push(`First train is ${Math.round(d1)} min late.`);
    }
  } else {
    reasons.push('First train is on time.');
  }

  if (dataQuiet && stale1 !== null) {
    reasons.push(`No update from the first train for ${Math.round(stale1)} min.`);
  }

  if (!arrived1 && fogLevel >= 2 && r1 > 0) {
    const extraFogMin = Math.round(growth * r1);
    const visText = visibilityM !== null ? ` (~${Math.round(visibilityM)} m)` : '';
    reasons.push(`${FOG_LABELS[fogLevel]} fog ahead${visText} may add ~${extraFogMin} min.`);
  }

  if (departed2) {
    reasons.push(`Second train has departed from ${interchange}.`);
  } else if (fresh2 && latest2 && latest2.delayMin > 0) {
    reasons.push(`Second train is also ${Math.round(latest2.delayMin)} min late (fresh report).`);
  } else if (latest2 && !fresh2) {
    reasons.push('No fresh report for the second train, so we assume it leaves on time.');
  }

  if (reasons.length < 4 && !arrived1) {
    const platText = platformKnown ? '' : ' (platform not announced yet)';
    reasons.push(
      `Changing platforms at ${interchange} takes ~${walkMin} min with ${PROFILE_LABEL[trip.profile]}${platText}.`,
    );
  }

  return {
    tripId: trip.tripId,
    evaluatedAt: toIso(now),
    state,
    pConnect: roundTo(p, 2),
    eta1: toIso(eta1),
    etd2: toIso(etd2),
    walkMin: Math.round(walkMin),
    slackMin: Math.round(slack),
    sigmaMin: roundTo(sigma, 1),
    staleness: {
      leg1Min: stale1 === null ? null : Math.round(stale1),
      leg2Min: stale2 === null ? null : Math.round(stale2),
    },
    fogLevel,
    dataQuiet,
    reasons: reasons.slice(0, 4),
  };
}
