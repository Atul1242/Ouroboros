# PRD — Ouroboros (Fog Mode)

> **Ouroboros** — the serpent that holds its own tail. Every check on your trip schedules the next one (EventBridge Scheduler), a loop that never lets go of your connection, even in fog.
> Name decided 19 Dec 2026 (see `MEMORY.md` → ADR-009).

| Field | Value |
|---|---|
| Hackathon | WeMakeDevs × AWS **Winter Hacks 2026** (online, India) |
| Problem statement | **Fog Mode** (official idea #1) |
| Suggested AWS stack | EventBridge, Lambda, DynamoDB, SNS |
| Clock | Thu 17 Dec 08:00 IST → **Sun 20 Dec, form closes at midnight IST** |
| Our internal code freeze | **Sun 20 Dec 18:00 IST** (video + writeup after that) |
| Doc owner | Team lead · Status: **v1.0 — approved for build** |

---

## 1. Problem

You're travelling home on **two trains**. The first one is running late in fog. Will you make the second?

Every December–January, dense fog in North India slows trains by **30 minutes to 6–8 hours**. Through late December 2025, news outlets reported **50+ trains** at a time running late into Delhi, with delays of up to six to eight hours ([The Week, 22 Dec 2025](https://www.theweek.in/news/india/2025/12/22/dense-fog-in-delhi-disrupts-over-50-trains-stranded-passengers-endure-cold-weather.html); [AIR, 23 Dec 2025](https://www.newsonair.gov.in/dense-fog-disrupts-flights-and-trains-in-delhi-ncr-2); [Asianet, Dec 2025](https://newsable.asianetnews.com/amp/india/dense-fog-in-delhi-halts-trains-passengers-face-up-to-8hour-delays-articleshow-yg5ihir)). Counts vary by day and source; treat as approximate.

Passengers on **two separate tickets** (very common — direct trains sell out in the holiday rush) carry all the risk:

- If you miss leg 2, that ticket is usually wasted and you may be stuck at a big junction at night in the cold.
- Existing "where is my train" apps show **one train at a time**. Nobody answers the real question: *"given both trains, the platform walk, and how stale the data is — should I worry, and what do I do?"*
- Live data is **patchy**: a train in fog may not report a station for 30–60 minutes. A naive app either panics (false alarms) or stays silent until it's too late.

### The hard part (from the brief)
> Deciding **when** to send an alert when train updates are **patchy** and the **time it takes to change platforms varies**.

This is the heart of the product. Our answer is the **Confidence-Aware Alert Engine** (§6).

---

## 2. Who it's for (Idea & Impact — judging criterion 1)

### Primary persona — "Aman, going home for winter break"
- 2nd-year student in Chandigarh, going home to Prayagraj on 22 Dec.
- Leg 1: Chandigarh → **New Delhi** (arrives 13:40). Leg 2: New Delhi → Prayagraj (departs 15:10). 90 minutes looked safe when he booked.
- New Delhi has 16 platforms and two sides (Paharganj / Ajmeri Gate). With a heavy bag, crossing the foot-overbridge takes 12–20 minutes.
- He wants **one clear signal**: *fine / watch it / you're at risk — here's your next train*. He does not want 20 notifications.

### Secondary personas
| Persona | Need |
|---|---|
| **Parent at home** ("Mummy wants to know") | Receives the same alerts by email; knows whether to expect a late arrival or a change of plan. |
| **Elderly / mobility-limited traveller** | Needs longer transfer buffers; alerts earlier because they cannot sprint across a bridge. |
| **Migrant workers going home for the season** | Low-bandwidth, simple language; (stretch) Hindi copy. |

### Why *this season*
Fog season (Dec–Feb) overlaps with winter breaks, weddings and New Year travel — the busiest connecting-train weeks of the year. Fog Mode is useful **exactly now**, and it's shareable: *"Add my trip, mom gets the alerts too."*

### Impact we claim (honest)
- Earlier, calmer decisions: an alert at the **last useful moment** to act (rebook, inform family, pick a backup train), not after the train has left.
- Fewer false alarms than a naive "delay > buffer" rule, because both trains' delays, data staleness and personal walking time are modelled.
- We do **not** claim live national coverage (see §9 Data reality).

---

## 3. Goals and non-goals

### Goals (must ship)
1. **G1 — Enter a two-leg trip in under 60 seconds**, no sign-up.
2. **G2 — Live connection-risk status** for the trip, updated automatically, with a plain-language "why".
3. **G3 — Smart alerts** by email (Amazon SNS) when the connection becomes at risk, *only when it matters* (hysteresis, cooldown, de-escalation "you're back on track").
4. **G4 — Next services**: when at risk, show the next 2–3 trains from the interchange to the destination, each with its own chance.
5. **G5 — Fog Replay**: a deterministic, time-accelerated replay of a realistic foggy journey so anyone (judges!) can watch the whole story in 2 minutes.
6. **G6 — Runs on AWS**: EventBridge (Scheduler + bus + rule), Lambda, DynamoDB, SNS, API Gateway, S3 + CloudFront, CloudWatch — all deployed with AWS CDK.

### Non-goals (explicitly out of scope for the hackathon)
- Ticket booking / PNR integration / payments.
- Nationwide live data for every Indian train (no official free API exists — §9).
- SMS to Indian numbers (requires TRAI DLT registration — §9).
- User accounts / login (trip link + secret token instead).
- Native mobile apps. (Responsive web only.)
- 3+ leg journeys (data model supports N legs; UI and engine ship with 2).

---

## 4. User stories and acceptance criteria

| ID | As a… | I want… | Acceptance criteria | Priority |
|---|---|---|---|---|
| US-1 | traveller | to enter leg 1 (train, from, interchange) and leg 2 (train, interchange, to) and the date | Train-number autocomplete from seed timetable; interchange auto-filled from leg 1; invalid combos (leg 2 departs before leg 1 arrives on schedule) blocked with a clear message; ≤ 60 s for a first-time user | P0 |
| US-2 | traveller | to tell the app how fast I can change platforms | 3 choices: *Travelling light* / *With luggage* / *Need extra time (elderly, mobility, kids)*. Default: *With luggage* | P0 |
| US-3 | traveller | to see at a glance if my connection is OK | One status pill (On track / Watch / At risk / Likely missed / Missed / Connected) + chance %, + "Last heard from train X: N min ago" | P0 |
| US-4 | traveller | to understand *why* | "Why" panel: leg 1 ETA, leg 2 expected departure, walk time, slack, data freshness, fog level — each in one line | P0 |
| US-5 | traveller / parent | to get an email when risk changes in a way that matters | SNS email; ≤ 1 alert per 15 min except escalation to Likely missed / Missed; max 5 alerts per trip; "back on track" sent at most once | P0 |
| US-6 | traveller | to see my next options if I'll miss it | Next 3 services interchange → destination after (ETA1 + walk), with departure, arrival, current delay and their own chance | P0 |
| US-7 | judge / demo viewer | to replay a real-feeling foggy journey fast | "Try Fog Replay" button on home; picks scenario; 1-click speeds 10×/30×; Step +5 min; same engine and same AWS path as live mode | P0 |
| US-8 | traveller | to share my trip with family | Copy read-only link; "Add another email" for alerts | P1 |
| US-9 | traveller | to stop alerts | "Stop watching" button in the app (edit token); every email carries SNS's own unsubscribe link | P0 |
| US-10 | traveller | the app to be honest when data is missing | "Data gone quiet" state: when no update > 30 min and transfer < 60 min, we say so and show the conservative estimate | P0 |
| US-11 | traveller | Hindi labels | Language toggle EN / हिं for key UI strings and email | P2 |
| US-12 | traveller | browser push notifications | Web Push in addition to email | P2 |

P0 = must ship for judging · P1 = should · P2 = only if time remains.

---

## 5. Functional requirements

### FR-1 Trip creation
- Inputs: journey date, leg 1 (train no., boarding station, interchange station), leg 2 (train no., interchange, destination), transfer profile, ≥ 1 email (optional — app works without alerts).
- Output: `tripId` (ULID), `viewToken` (shareable read-only), `editToken` (stored in browser localStorage; required for edits/stop).
- Validation: stations exist on the trains' routes in the right order; same interchange for both legs (v1; different-station interchanges like NDLS→NZM are P2 via a walk/metro time table).
- On create: write trip to DynamoDB, subscribe email(s) to SNS with a filter policy, schedule the first evaluation.

### FR-2 Monitoring loop
- An **evaluation** fetches the latest observations for both trains, weather/visibility for the next route segment, runs the risk engine, persists an evaluation record, and decides whether to emit an alert.
- **Adaptive cadence** (see Architecture §5): every 15 min when the transfer is far away, every 2 min when it is close, more often in dense fog.
- Monitoring stops automatically: when leg 2 departs (Connected / Missed), 2 h after leg-2 scheduled departure, or on "Stop watching".

### FR-3 Risk engine
Pure function: `(tripSnapshot, now) → Assessment`. Deterministic, unit-tested, no AWS imports. Specified in §6.

### FR-4 Alert policy
Separate pure function: `(previousAlertState, assessmentHistory, now) → AlertDecision`. Specified in §6.4.

### FR-5 Alternatives
Query seed timetable for trains serving interchange → destination departing after `ETA1 + walk`, sorted by arrival at destination; return top 3 with current status and chance.

### FR-6 Fog Replay
- Scenarios are JSON files of **observation events** with timestamps relative to the journey (incl. gaps, delay jumps, platform changes, leg-2 also running late).
- A trip in `REPLAY` mode uses a **virtual clock**: `simNow = scenarioStart + (realNow − replayStartedAt) × speed`. Step buttons shift the offset.
- Replay goes through the **same** API, EventBridge, Lambda, DynamoDB and SNS path as live mode. Only the observation source differs (`ReplayProvider` vs live provider).

### FR-7 Trip page
- Status pill, chance %, timeline of both legs, walk time, "why" panel, freshness indicators, alerts history, alternatives, controls (share, stop, replay controls in replay mode).
- Auto-refresh by polling `GET /trips/{id}` every 15 s (replay: 3 s). No WebSockets in v1.

---

## 6. The Confidence-Aware Alert Engine (our answer to "the hard part")

### 6.1 Principles
1. **Bad news counts immediately; good news must be fresh.** A reported increase in leg-1 delay is used at once. A reported delay on leg 2 (which would *help* the connection) only counts if it is recent (≤ 20 min) — because trains make up time, and we'd rather warn than strand someone.
2. **Uncertainty grows with silence.** The longer since the last report, the wider the error band, so the *chance* drops even if the point estimate doesn't change.
3. **Fog makes it worse, and it compounds.** Low visibility along the remaining route adds expected delay growth and extra uncertainty.
4. **Walking time is personal and station-specific.** Station complexity × traveller profile, plus a penalty when the platform isn't announced yet.
5. **Alert at the last useful moment, never too late, never twice for the same thing.** Hysteresis, cooldowns, and an "actionable deadline".
6. **Always explain.** Every number in an alert is traceable in the "why" panel.

### 6.2 Inputs per evaluation
| Symbol | Meaning | Source |
|---|---|---|
| `S1a` | leg-1 scheduled arrival at interchange | timetable |
| `d1`, `t1` | leg-1 last reported delay (min) and when it was reported | provider |
| `R1` | leg-1 remaining running minutes to interchange | timetable + last position |
| `S2d` | leg-2 scheduled departure from interchange | timetable |
| `d2`, `t2` | leg-2 last reported delay and report time (may be null) | provider |
| `V` | min forecast visibility (m) on the remaining leg-1 route, next 3 h | Open-Meteo |
| `W` | walk/transfer time (min) | station profile × traveller profile |

### 6.3 Model (v1 — heuristic, tunable, documented)
```
fogLevel   = V < 50 m → DENSE (3) | < 200 m → THICK (2) | < 1000 m → MODERATE (1) | else CLEAR (0)
growth     = [0, 0.05, 0.12, 0.25][fogLevel]        # extra delay per minute still to run
stale1     = now − t1   (minutes)

ETA1       = S1a + d1 + growth × R1
σ1         = 3 + 0.25 × min(stale1, 90) + 2 × fogLevel × sqrt(R1 / 60)

d2_eff     = (t2 != null and now − t2 ≤ 20 min) ? d2 × 0.8 : 0   # good news must be fresh, and is discounted
ETD2       = S2d + d2_eff
σ2         = d2_eff > 0 ? 3 + 0.1 × d2_eff : 1

W          = stationBase[interchange] × profileMultiplier + (platformKnown ? 0 : 5)
             profileMultiplier: light 0.8 · luggage 1.0 · extra-time 1.6

slack      = ETD2 − (ETA1 + W)
σ          = sqrt(σ1² + σ2²)
pConnect   = Φ(slack / σ)          # normal CDF
```
Hard overrides: leg 2 reported departed and leg 1 not arrived → **MISSED**. Leg 1 arrived and `now + W ≤ ETD2` → **pConnect ≥ 0.95**. Both arrived/departed in order → **CONNECTED**.

All constants live in one config file (`packages/core/src/config.ts`) and are covered by tests. We will say in the video that they are heuristic defaults, tuned on scenarios, and would be fitted on historical data in production.

### 6.4 States and alert policy
| State | Rule | Colour |
|---|---|---|
| ON_TRACK | p ≥ 0.85 | green |
| WATCH | 0.60 ≤ p < 0.85 | amber |
| AT_RISK | 0.30 ≤ p < 0.60 | orange |
| LIKELY_MISSED | p < 0.30 | red |
| MISSED | hard override | dark red |
| CONNECTED | hard override | green check |
| DATA_QUIET (flag, not a state) | stale1 > 30 min and transfer within 60 min | dashed outline |

**Send an alert when** (all evaluated by the pure `decideAlert` function):
1. **Escalation** to AT_RISK or worse, and it is **confirmed**: the same-or-worse state in 2 consecutive evaluations, **or** p dropped ≥ 0.25 in one evaluation, **or** we're inside the actionable deadline (scheduled transfer − 30 min).
2. Escalation to LIKELY_MISSED or MISSED → send immediately (bypasses cooldown).
3. **De-escalation** ("good news"): only if we previously sent an AT_RISK+ alert, and ON_TRACK holds for 2 consecutive evaluations. Sent at most once per trip.
4. **Data gone quiet**: once per trip, if the DATA_QUIET flag appears and state ≥ WATCH.
5. **Never**: more than one non-critical alert per 15 min; more than 5 alerts per trip; the same `(state, stateVersion)` twice (DynamoDB conditional write = idempotency).

Every alert contains: status, chance, one-line reason, leg-1 ETA, walk time, next 3 alternatives (if AT_RISK+), "last heard from train" time, link to trip page (SNS appends its own unsubscribe link).

### 6.5 Why this beats the naive rule
Naive: `alert if d1 > (S2d − S1a − 10)`. It ignores: leg 2 also being late (common in fog → false alarms), stale data (silent failure), personal walking time, and repeats alerts every poll. Our engine handles all four, and the Fog Replay scenarios demonstrate each one (see `PHASES.md` → test scenarios).

---

## 7. Non-functional requirements
| Area | Requirement |
|---|---|
| Latency | `GET /trips/{id}` p95 < 500 ms; evaluation < 3 s; alert delivered < 60 s after the deciding evaluation |
| Availability | Best effort (single region `ap-south-1`); safety-net reconciler catches missed schedules within 5 min |
| Cost | Fits Free Tier / credits; AWS Budget alarm at USD 5 and 20 |
| Security | No accounts; unguessable ULIDs + 128-bit edit token (hashed in DB); least-privilege IAM per Lambda; no secrets in repo; CORS restricted to our CloudFront domain |
| Privacy | Store only emails needed for alerts; delete trip data 7 days after journey (DynamoDB TTL); no tracking analytics |
| Accessibility | WCAG 2.1 AA contrast; status never by colour alone (icon + text); keyboard navigable; 44 px touch targets |
| Mobile | Designed for a 360 px phone on a cold platform with one hand (see `DESIGN.md`) |
| Observability | Structured JSON logs (Powertools), one CloudWatch dashboard, alarms on Lambda errors / DLQ depth |
| Honesty | UI badge on every trip: *Live data* / *Fog Replay (simulated)* |

---

## 8. Success metrics
**For judging (what we will show):**
- End-to-end: create trip → EventBridge runs evaluations → risk changes → **real email arrives** (shown on camera).
- 4 replay scenarios pass with expected alert counts (unit + integration tests in CI).
- A first-time user creates a trip in < 60 s (hallway test with one non-team friend — record the time).

**Product metrics (if this went to production):** false-alarm rate (alerts where user still connected), missed-warning rate (missed connections with no AT_RISK alert ≥ 20 min before), median warning lead time, alerts per trip.

---

## 9. Data reality and constraints (read this before building)
| Topic | Finding | Decision |
|---|---|---|
| Indian Railways live data | No official free public API. NTES is a website. Third parties exist (e.g. [RailRadar](https://railradar.in/docs) claims a free tier of ~300 req/day — unverified), others are scrapers with ToS risk. | **Provider adapter pattern.** Ship `ReplayProvider` (default, deterministic). Add `RailRadarProvider` behind a feature flag **only if** a key works in Phase 2. Never scrape NTES. |
| Static timetable | [datameet/railways](https://github.com/datameet/railways) — CC0, stations with coordinates, older (~2016) schedules. | Use datameet for **station names/coords**. Hand-curate a small **seed timetable** for 2–3 fog corridors (Delhi hub) with times labelled "illustrative". Credit sources in README. |
| Fog / visibility | [Open-Meteo](https://open-meteo.com/) — free, no key, non-commercial, CC BY 4.0 (attribution required), hourly `visibility`. | Use it live, cache per grid cell for 30 min in DynamoDB. Replay scenarios embed their own visibility. |
| SMS in India | SNS SMS to Indian numbers needs TRAI **DLT** entity + template registration ([AWS docs](https://docs.aws.amazon.com/sms-voice/latest/userguide/registrations-sms-senderid-india-support.html)) — not doable in 1 day. | **Email via SNS** in v1. Architecture keeps SMS one config change away (documented as roadmap). |
| Hackathon rules | Public repo at submission; video ≤ 3 min on YouTube (public/unlisted); writeup must list AI coding tools; history must match event dates; deployed or local judged equally. | Repo private while building → public before submit (checklist in `PHASES.md`). |

---

## 10. Risks
| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| No live data provider works | High | Med | Replay mode is first-class, honest, and still exercises the full AWS path |
| AWS account / credits delay | Med | High | Start account + CDK bootstrap in Phase 0; LocalStack/SAM local as fallback for dev |
| SNS email lands in spam / confirmation step confuses viewers | Med | Med | Pre-confirm demo inbox; show confirmation step once in video; in-app alert feed mirrors every alert |
| EventBridge Scheduler quirks | Low | Med | Idempotent evaluator + 5-min reconciler rule as safety net |
| Over-scoping | High | High | P0 list is frozen; anything else goes to `MEMORY.md` → Parking lot |
| Video runs long / unclear | Med | High | Script written in Phase 4 *before* recording; 2 takes max |

---

## 11. Release plan
- **v1 (hackathon, 20 Dec)**: P0 stories, email alerts, Fog Replay, CDK deploy, public repo, video.
- **v1.1 (roadmap slide)**: live provider, SMS via DLT, Web Push, Hindi, different-station interchanges, learned delay model from logged observations, PNR import.

## 12. Glossary
- **Interchange** — station where you change trains.
- **Walk / transfer time (W)** — time to get from arrival platform to departure platform.
- **Slack** — minutes to spare after arrival + walk before leg 2 leaves.
- **Staleness** — minutes since the last real report about a train.
- **Evaluation** — one run of the risk engine for one trip.
- **Fog Replay** — a recorded/simulated journey played on a virtual clock.
