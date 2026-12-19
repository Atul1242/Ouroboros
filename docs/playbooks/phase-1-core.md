# Phase 1 playbook: Core engine + data

**Window:** Sat 18:00 → 23:30 IST · **Owner:** A (engine), D (data + scenarios) · **Exit gate:** `npm test` green, including the 4 scenario tests; `npm run simulate -- fog-classic` prints a sensible timeline.

This is **the hard part** of the brief (PRD §6). It's pure TypeScript in `packages/core` with no AWS, no React, and no wall-clock reads (`now` is always an argument). ESLint blocks violations.

**Conventions for every file here**
- Times in and out are ISO strings or `Date`. Use helpers from `math.ts` and never hand-roll minute maths.
- Round only at the end of `assess()` (integers for minutes, 2 dp for `pConnect`, 1 dp for `sigmaMin`).
- Every exported function gets tests in `packages/core/test/<file>.test.ts`.
- Constants come from `ENGINE_CONFIG` (`config.ts`). If you change one, update the scenario expectations and write why in `MEMORY.md`.
- Export everything new from `packages/core/src/index.ts`.

Suggested branch per task: `feat/core-<name>`. Small PRs, merge in this order: 1.1 → 1.3 → 1.2 → 1.8 → 1.4 → 1.5 → 1.6 → 1.7 → 1.9 → 1.10.

---

## 1.1 `math.ts` · A · 20 min
```ts
export const MINUTE_MS = 60_000;
/** Standard normal CDF Φ(z). Abramowitz & Stegun 7.1.26 erf approximation (|error| < 1.5e-7). */
export function normalCdf(z: number): number;
export function clamp(x: number, lo: number, hi: number): number;
/** (b − a) in minutes; positive when b is later. Accepts Date or ISO string. */
export function minutesBetween(a: Date | string, b: Date | string): number;
export function addMinutes(t: Date | string, minutes: number): Date;
export function toIso(d: Date): string; // always UTC, e.g. 2026-12-22T08:10:00.000Z
```
Also move `MINUTE_MS` out of `clock.ts` and import it from here.

Tests: `normalCdf(0)` = 0.5 (±1e-6); `normalCdf(1.96)` ≈ 0.975 (±1e-3); `normalCdf(-1.96)` ≈ 0.025; `normalCdf(8)` > 0.9999; `normalCdf(-8)` < 0.0001; monotonic over −5…5; `minutesBetween('…10:00Z','…10:30Z')` = 30 and works with `+05:30` offsets; `clamp` edges.

## 1.2 `transfer.ts` · A · 20 min
```ts
export interface WalkInput {
  stationBaseMin: number | undefined; // from station profile; undefined → ENGINE_CONFIG.transfer.defaultStationBaseMin (8)
  profile: TransferProfile;
  platformKnown: boolean;
}
/** ceil(base × profileMultiplier) + (platformKnown ? 0 : platformUnknownPenaltyMin) */
export function walkMinutes(input: WalkInput): number;
```
Tests (NDLS base 15): LUGGAGE + known → **15**; LUGGAGE + unknown → **20**; LIGHT + known → **12**; EXTRA_TIME + known → **24**; EXTRA_TIME + unknown → **29**; unknown station + LUGGAGE + known → **8**.

## 1.3 `fog.ts` · A · 15 min
```ts
export const FOG_LABELS = ['Clear', 'Moderate', 'Thick', 'Dense'] as const;
/** null (unknown) → ENGINE_CONFIG.fog.unknownLevel (1, conservative). */
export function fogLevelFromVisibility(metres: number | null): FogLevel;
export function delayGrowthPerRunMin(level: FogLevel): number;
```
Boundary tests: 0 → 3; 49 → 3; **50 → 2**; 199 → 2; **200 → 1**; 999 → 1; **1000 → 0**; 24 000 → 0; null → 1. Growth: `[0, 0.05, 0.12, 0.25]`.

## 1.4 `riskEngine.ts`: `assess()` · A · 90 min
```ts
export interface AssessInput {
  trip: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'>;
  leg1Obs: Observation[];          // any order; may include future items (replay), ignore at > now
  leg2Obs: Observation[];
  visibilityM: number | null;      // min forecast visibility on the remaining leg-1 route, next 3 h
  stationWalkBaseMin: number | undefined;
  now: Date;
}
export function assess(input: AssessInput): Assessment;
```

**Algorithm (implement exactly in this order; it mirrors PRD §6.3)**
1. **Visible observations:** keep `obs.at <= now` and sort ascending. `latest1` / `latest2` = last items (may be undefined).
2. **Facts:** `arrived1` = a leg-1 obs with `event === 'ARRIVED'` and `stationCode === interchange`. `departed2` = a leg-2 obs with `event === 'DEPARTED'` and `stationCode === interchange`.
3. **Schedule:** `S1a = legs[0].schedArr`, `S2d = legs[1].schedDep`.
4. **Leg 1:** `d1 = latest1?.delayMin ?? 0`. `lastHeard1 = latest1?.at ?? (now >= legs[0].schedDep ? legs[0].schedDep : null)`. `stale1 = lastHeard1 ? minutesBetween(lastHeard1, now) : null`.
5. **Fog:** `fogLevel = fogLevelFromVisibility(visibilityM)`, `growth = delayGrowthPerRunMin(fogLevel)`.
6. **ETA1:**
   - if `arrived1`: `ETA1 = arrived1.at`, `σ1 = 0`, `R1 = 0`
   - else: `predicted = S1a + d1`; `R1 = max(0, minutesBetween(now, predicted))`; `ETA1 = max(now, predicted + growth × R1)`;
     `σ1 = sigma.baseMin + sigma.perStaleMin × min(stale1 ?? 0, sigma.staleCapMin) + sigma.fogPerLevel × fogLevel × sqrt(R1 / 60)`
7. **Leg 2:** `stale2` like `stale1` but from `latest2?.at` only (null if no report).
   - if `departed2`: `ETD2 = departed2.at`, `σ2 = 0`
   - else: `fresh = latest2 && stale2 <= leg2.freshWithinMin`; `d2eff = fresh ? latest2.delayMin × leg2.delayDiscount : 0`; `ETD2 = S2d + d2eff`; `σ2 = d2eff > 0 ? leg2.sigmaBaseMin + leg2.sigmaPerDelayMin × d2eff : leg2.sigmaOnTimeMin`
8. **Walk:** `platformKnown = leg2Obs (visible) has any obs with a platform`; `W = walkMinutes({ stationBaseMin, profile, platformKnown })`.
9. **Chance:** `slack = minutesBetween(ETA1 + W, ETD2)`; `σ = max(0.5, sqrt(σ1² + σ2²))`; `p = normalCdf(slack / σ)`.
10. **Hard overrides:**
    - `departed2 && !arrived1` → state **MISSED**, p = 0
    - `departed2 && arrived1` → `arrived1.at <= departed2.at` ? **CONNECTED** (p = 1) : **MISSED** (p = 0)
    - `arrived1 && !departed2 && now + W <= ETD2` → `p = max(p, 0.95)`
11. **State** (if no override): p ≥ 0.85 ON_TRACK · ≥ 0.60 WATCH · ≥ 0.30 AT_RISK · else LIKELY_MISSED.
12. **Data quiet:** `!arrived1 && stale1 !== null && stale1 > alerts.dataQuietAfterMin && minutesBetween(now, ETA1) <= alerts.dataQuietWindowMin`.
13. **Reasons** (max 4, most important first, plain English, used in emails and the Why panel):
    - leg-1 delay: `"First train is 74 min late (reported 12 min ago at PNP)."` / `"First train is on time."`
    - fog when level ≥ 2: `"Thick fog ahead (~150 m) may add ~14 min."`
    - leg 2: `"Second train is also 56 min late (fresh report)."` or `"No fresh report for the second train, so we assume it leaves on time."`
    - walk: `"Changing platforms at NDLS takes ~20 min with luggage (platform not announced yet)."`
    - data quiet: `"No update from the first train for 34 min."`
14. **Output:** `Assessment` with ISO UTC strings; minutes rounded to integers, `pConnect` to 2 dp, `sigmaMin` to 1 dp; `staleness` rounded or null.

**Test cases (write all 20; fixtures in `test/fixtures.ts`)**
Base fixture: leg 1 CDG→NDLS sched arr 13:40 IST; leg 2 NDLS→PRYJ sched dep 15:10 IST (90 min gap); NDLS base 15; LUGGAGE; clear sky (visibility 20 000); now = 12:00 IST.
| # | Setup | Expect |
|---|---|---|
| 1 | both on time, fresh reports, platform known | ON_TRACK, p ≥ 0.99 |
| 2 | leg 1 +60 (fresh), platform known (W = 15) | slack 15 → ON_TRACK |
| 3 | leg 1 +72 fresh, platform known | slack ≈ 3 → WATCH (0.6–0.85) |
| 4 | leg 1 +80 fresh, platform known | slack ≈ −5 → LIKELY_MISSED |
| 5 | as #3 but report 60 min old | p lower than #3; state AT_RISK |
| 6 | property: same input, staleness 0 → 90 | p never increases |
| 7 | visibility 40 m, R1 > 60 | ETA1 later than clear-sky case by ≈ 0.25 × R1 |
| 8 | visibility null | fogLevel 1 |
| 9 | leg 1 +80, leg 2 +70 reported 5 min ago | fresh good news → ON_TRACK or WATCH |
| 10 | as #9 but leg-2 report 45 min old | ignored → LIKELY_MISSED |
| 11 | platform unknown vs known | walkMin differs by 5; p lower when unknown |
| 12 | property: LIGHT ≥ LUGGAGE ≥ EXTRA_TIME in p | monotonic |
| 13 | leg 1 ARRIVED at NDLS, now + W ≤ ETD2 | p ≥ 0.95 |
| 14 | leg 2 DEPARTED, leg 1 not arrived | MISSED, p = 0 |
| 15 | leg 1 arrived 14:50, leg 2 departed 15:12 | CONNECTED, p = 1 |
| 16 | an observation with `at` > now | ignored (same result as without it) |
| 17 | no observations, now before leg-1 departure | stale null, d1 = 0, ON_TRACK |
| 18 | no observations, now = sched dep + 40 min | stale1 = 40, σ wider than #17-style fresh case |
| 19 | stale1 = 35, ETA1 in 45 min | dataQuiet = true; and false when stale1 = 20 |
| 20 | purity | same input → deep-equal output; input arrays not mutated (`Object.freeze` them) |

## 1.5 `alertPolicy.ts`: `decideAlert()` · A · 75 min
```ts
export interface SentAlert { kind: AlertKind; sentAt: IsoTimestamp; stateVersion: number }
export interface DecideAlertInput {
  tripId: string;
  history: Assessment[];           // oldest → newest; last = current evaluation
  sent: SentAlert[];               // alerts already sent for this trip, oldest → newest
  scheduledTransferAt: IsoTimestamp; // legs[1].schedDep
  now: Date;
}
export function stateVersion(history: Assessment[]): number; // 1 + number of state changes
export function decideAlert(input: DecideAlertInput): AlertDecision;
```
**Rules, evaluated in order (the first match decides):**
1. No history → `{ send: false, reason: 'no evaluations yet' }`.
2. `sent.length >= maxPerTrip` → suppress `'max alerts per trip reached'`.
3. Define the **episode**: the alerts sent after the last `BACK_ON_TRACK` (or all, if none). `cur` = last assessment, `prev` = the one before (may be undefined).
4. `cur.state === 'MISSED'` and no MISSED sent → **MISSED** (critical: ignores cooldown).
5. `cur.state === 'LIKELY_MISSED'` and the episode has no LIKELY_MISSED/MISSED → **LIKELY_MISSED** (critical).
6. `cur.state === 'AT_RISK'` and the episode has no AT_RISK+ alert:
   - confirmed if `prev` severity ≥ AT_RISK, **or** `prev.pConnect − cur.pConnect >= suddenDropP`, **or** `minutesBetween(now, scheduledTransferAt) <= actionableDeadlineMin`
   - confirmed → **AT_RISK** (non-critical); not confirmed → suppress `'awaiting confirmation'`
7. `cur.state === 'ON_TRACK' && prev?.state === 'ON_TRACK'`, the episode contains an AT_RISK+ alert, and **no** BACK_ON_TRACK was ever sent → **BACK_ON_TRACK** (non-critical).
8. `cur.dataQuiet`, severity ≥ WATCH, and no DATA_QUIET ever sent → **DATA_QUIET** (non-critical).
9. Otherwise → suppress `'nothing new to say'`.

**Cooldown** applies to non-critical decisions only: if the last sent alert was less than `cooldownMin` (15) ago → suppress `'cooldown'`.
**dedupeKey** = `` `${tripId}#${kind}#${stateVersion(history)}` ``. `reason` is always non-empty, whether sending or suppressing.

**Test cases (16)**
| # | History (states, oldest→newest) | Sent | Expect |
|---|---|---|---|
| 1 | [] | [] | no send |
| 2 | WATCH, AT_RISK (p .70→.55), transfer in 2 h | [] | suppress "awaiting confirmation" |
| 3 | WATCH, AT_RISK, AT_RISK | [] | AT_RISK; key `trip#AT_RISK#3` |
| 4 | ON_TRACK(.90), AT_RISK(.50) | [] | AT_RISK (sudden drop ≥ .25) |
| 5 | WATCH, AT_RISK, transfer in 25 min | [] | AT_RISK (deadline) |
| 6 | AT_RISK ×3 | AT_RISK | no send |
| 7 | AT_RISK, LIKELY_MISSED | AT_RISK 5 min ago | LIKELY_MISSED (bypasses cooldown) |
| 8 | …, MISSED | AT_RISK, LIKELY_MISSED | MISSED; then again with MISSED in sent → no send |
| 9 | AT_RISK, WATCH, ON_TRACK, ON_TRACK | AT_RISK 30 min ago | BACK_ON_TRACK |
| 10 | ON_TRACK, ON_TRACK | [] | no BACK_ON_TRACK (never alerted) |
| 11 | BACK_ON_TRACK already sent; later AT_RISK, AT_RISK | AT_RISK, BACK_ON_TRACK | AT_RISK again (new episode, new key) |
| 12 | WATCH with dataQuiet | [] | DATA_QUIET |
| 13 | WATCH with dataQuiet | DATA_QUIET | no send |
| 14 | ON_TRACK with dataQuiet | [] | no send |
| 15 | WATCH dataQuiet | AT_RISK 10 min ago | suppress "cooldown" |
| 16 | any | 5 alerts | suppress "max alerts per trip reached" |

## 1.6 `cadence.ts` · A · 15 min
```ts
/** Minutes (virtual) until the next evaluation, or null when monitoring should stop. */
export function nextCheckDelayMin(a: Assessment, now: Date): number | null;
/** True when the trip is over: CONNECTED/MISSED, or now > legs[1].schedDep + 120 min. */
export function isTripFinished(a: Assessment, trip: Pick<Trip, 'legs'>, now: Date): boolean;
```
Formula (ARCHITECTURE §5.2): `m = minutesBetween(now, eta1)`; `delay = clamp(m / 6, 2, 15)`; fog ≥ 2 → `max(2, delay / 2)`; severity ≥ AT_RISK → `min(delay, 3)`; round up to an integer. Returns null for CONNECTED / MISSED.
Tests: ETA in 120 min, clear → 15; in 30 min → 5; in 6 min → 2; fog 2 with ETA in 60 min → 5; AT_RISK with ETA in 120 min → 3; MISSED → null; finished after S2d + 121 min.

## 1.7 `alternatives.ts` · A · 40 min
```ts
export interface ResolvedStop { code: StationCode; arr: IsoTimestamp | null; dep: IsoTimestamp | null }
export interface ResolvedTrain { trainNo: TrainNo; name: string; stops: ResolvedStop[] }
export interface FindAlternativesInput {
  trains: ResolvedTrain[];
  from: StationCode;               // the interchange
  to: StationCode;                 // final destination
  earliestDep: IsoTimestamp;       // ETA1 + walk
  excludeTrainNo: TrainNo;         // the booked leg-2 train
  latestDelayMin: (trainNo: TrainNo) => number | null; // fresh delay if known
  sigmaMin: number;                // uncertainty of earliestDep (use the assessment's σ)
  limit?: number;                  // default 3
}
export function findAlternatives(input: FindAlternativesInput): Alternative[];
```
Logic: keep trains that call at `from` (with `dep`) **before** `to` (with `arr`), excluding `excludeTrainNo`. `expectedDep = dep + (delay ?? 0)`. Keep if `expectedDep >= earliestDep − 10 min`. `pConnect = normalCdf(minutesBetween(earliestDep, expectedDep) / max(σ, 1))`. Sort by expected arrival at `to`. Return the first `limit`.
Tests: filters the wrong direction; excludes the booked train; skips trains not calling at `to`; sorts by arrival; applies the delay; p near 0.5 when `expectedDep == earliestDep`; respects `limit`.

## 1.8 Seed timetable + loader · D · 60 min
Files in `packages/data/src/`:
- `timetable.json`, format (times are **IST wall-clock**, `day` = days after the train's first departure):
  ```json
  {
    "note": "Illustrative timetable for the hackathon demo. Verify against NTES/IRCTC before claiming real times.",
    "trains": [
      { "trainNo": "12046", "name": "…", "stops": [
        { "code": "CDG", "arr": null, "dep": "10:00", "day": 0 },
        { "code": "UMB", "arr": "10:45", "dep": "10:47", "day": 0 },
        { "code": "NDLS", "arr": "13:40", "dep": null, "day": 0 }
      ]}
    ]
  }
  ```
- `timetable.ts`: a zod schema for the file (validate at import; throw on bad data), plus:
  ```ts
  export function listTrains(): TrainSummary[];                        // for autocomplete
  export function getTrain(trainNo: TrainNo): RawTrain | undefined;
  /** Converts IST HH:MM + day into UTC ISO for a journey date (date of the train's first departure). */
  export function resolveTrain(trainNo: TrainNo, journeyDate: string): ResolvedTrain | undefined;
  export function resolveLeg(trainNo: TrainNo, from: StationCode, to: StationCode, journeyDate: string, seq: 1 | 2): Leg | undefined;
  ```
- `stations.ts`: move `STATION_PROFILES` here and add every station used by the timetable, with coordinates from **datameet/railways** (CC0; credit in README) and the walk base.

**Content (minimum):**
- **Corridor A:** a CDG → NDLS train arriving ~13:40 (stops CDG, UMB, KKDE, PNP, SNP, NDLS) · an NDLS → PRYJ train departing ~15:10 (stops NDLS, GZB, ALJN, CNB, PRYJ) · **3 more** NDLS → PRYJ trains later that day (alternatives).
- **Corridor B:** an ASR → NDLS train arriving ~12:30 · an NDLS → LKO train departing ~14:00 · **3 more** NDLS → LKO trains.
- Train numbers must be 5 digits (contract). **Preferred:** real trains, with times checked against the public timetable by D (15 min). **Fallback:** use `99xxx` numbers and names ending "(illustrative)". Either way, the file's `note` and the UI say the times are illustrative.

Tests (`packages/data/test/timetable.test.ts`): the file validates; every stop code exists in `stations.ts`; stops are in time order; `resolveTrain('…','2026-12-22')` returns `13:40 IST` as `08:10Z`; `day: 1` rolls over to the next date; `resolveLeg` returns undefined when `from` is after `to`.

## 1.9 Fog Replay scenarios · D · 60 min
Files: `packages/data/src/scenarios/<id>.json` + `scenarios.ts` (zod schema, `listScenarios()`, `getScenario(id)`). Timestamps may use `+05:30` for readability; the loader normalizes to UTC.
```json
{
  "id": "fog-classic",
  "title": "Thick fog, delay keeps growing",
  "story": "Aman's Chandigarh train loses time in fog; his Prayagraj train leaves on time.",
  "journeyDate": "2026-12-22",
  "simEpoch": "2026-12-22T09:50:00+05:30",
  "profile": "LUGGAGE",
  "legs": [ { "trainNo": "…", "from": "CDG", "to": "NDLS" }, { "trainNo": "…", "from": "NDLS", "to": "PRYJ" } ],
  "visibility": [ { "from": "2026-12-22T09:50:00+05:30", "metres": 150 } ],
  "observations": [ { "trainNo": "…", "at": "2026-12-22T10:05:00+05:30", "stationCode": "CDG", "event": "DEPARTED", "delayMin": 5, "source": "REPLAY" } ],
  "expect": {
    "statesInOrder": ["ON_TRACK", "AT_RISK", "LIKELY_MISSED", "MISSED"],
    "finalState": "MISSED",
    "alertsInOrder": ["AT_RISK", "LIKELY_MISSED", "MISSED"],
    "alertsNever": ["BACK_ON_TRACK"]
  }
}
```
`statesInOrder` is a **subsequence** check (extra WATCH steps in between are fine). `alertsInOrder` is exact.

**The four stories** (leg 1 sched arr NDLS 13:40, leg 2 sched dep 15:10, IST):
| id | Leg-1 reports (delay) | Leg-2 reports | Visibility | Expect |
|---|---|---|---|---|
| `fog-classic` | 10:05 +5 · 10:50 +15 · 11:40 +30 · 12:35 +55 · 13:30 +80 · ARRIVED 15:05 +85 | 14:30 platform 12, +0 · DEPARTED 15:10 | 150 m | states ON_TRACK → AT_RISK → LIKELY_MISSED → MISSED; alerts AT_RISK, LIKELY_MISSED, MISSED |
| `both-late` | same as fog-classic | every 15 min from 11:30: +40 rising to +80; platform at 14:20; DEPARTED 16:30 | 150 m | stays ON_TRACK/WATCH; **no** AT_RISK/LIKELY_MISSED/MISSED alert; final CONNECTED |
| `gone-quiet` | 10:05 +5 · 10:50 +20 · 11:40 +30 · 12:30 +40 · *silence* · 13:35 +50 · ARRIVED 14:35 +55 | 14:00 platform 8, +0 · DEPARTED 15:10 | 80 m | DATA_QUIET exactly once; final CONNECTED; never MISSED |
| `recovery` | 10:05 +20 · 11:00 +55 · 12:00 +70 · 12:30 +60 · 13:00 +45 · 13:20 +35 · ARRIVED 14:10 +30 | 13:30 platform 5 · DEPARTED 15:10 | 600 m | alerts AT_RISK then BACK_ON_TRACK (once); final CONNECTED |

If the engine disagrees with a story, first decide whether the **story** or the **constants** are wrong, fix that one, and log it in `MEMORY.md` §7.

## 1.10 `simulate()` + scenario tests + CLI · A + D · 45 min
`packages/core/src/simulate.ts` (pure):
```ts
export interface SimulateInput {
  trip: Pick<Trip, 'tripId' | 'legs' | 'interchange' | 'profile'>;
  observations: Observation[];
  visibilityAt: (t: Date) => number | null;
  stationWalkBaseMin: number | undefined;
  start: Date; end: Date;
  stepMin?: number;                // default: use nextCheckDelayMin (like production)
}
export interface SimStep { at: IsoTimestamp; assessment: Assessment; decision: AlertDecision }
export function simulate(input: SimulateInput): SimStep[];
```
It loops `now` from `start` to `end`, calls `assess` → `decideAlert` (feeding back the history and sent alerts) → advances by `stepMin ?? nextCheckDelayMin`, and stops when `isTripFinished`.

`packages/data/test/scenarios.test.ts`: for each scenario, resolve legs from the timetable, run `simulate`, then assert `statesInOrder` (subsequence), `finalState`, `alertsInOrder` (exact), `alertsNever`. **Run each scenario twice: with `stepMin: 3` and with production cadence. Both must pass** (this catches cadence-dependent behaviour).

CLI `scripts/simulate.ts` (root script `"simulate": "tsx scripts/simulate.ts"`): prints one row per step:
```
IST    state          p     ETA1   walk  slack  σ     alert
12:35  AT_RISK        0.54  14:49  20    1      9.8   (awaiting confirmation)
12:38  AT_RISK        0.51  14:50  20    0      9.6   AT_RISK ✉
```
Screenshot it for the README; it's also a good 5-second shot for the video.

---

## Phase 1 exit checklist (stand-up at 23:30)
- [ ] 1.1–1.7 merged with the listed tests
- [ ] 1.8 timetable validates, both corridors present, illustrative note in place
- [ ] 1.9 four scenarios committed
- [ ] 1.10 all scenario tests pass with both step modes; CLI prints a table
- [ ] Coverage for `packages/core` ≥ 90% lines (`npx vitest run --coverage --project @ouroboros/core` after adding `@vitest/coverage-v8`)
- [ ] Any constant changes logged in `MEMORY.md`
- [ ] B told that the real engine is merged, so the stub in the evaluator can be swapped
