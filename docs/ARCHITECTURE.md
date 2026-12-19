# Architecture — Ouroboros (Fog Mode)

Status: **v1.0 — approved for build** · Region: **ap-south-1 (Mumbai)** · IaC: **AWS CDK (TypeScript)**

Read `PRD.md` first. This doc explains *how* we build it; `RULES.md` explains *how we work*.

---

## 1. Architecture principles
1. **Pure domain core, thin adapters (hexagonal).** The risk engine and alert policy are pure TypeScript in `packages/core` with zero AWS imports. Lambdas are thin wrappers. This lets us unit-test the hard part in milliseconds and demo it without AWS.
2. **Event-driven, not polling loops.** Time-based work is triggered by **EventBridge Scheduler**; state changes are published as domain events on an **EventBridge custom bus**; notifications are a separate consumer. Producers don't know about consumers.
3. **Idempotent everywhere.** Every Lambda can be retried or invoked twice without double alerts (DynamoDB conditional writes keyed by state version).
4. **One table, access patterns first** (DynamoDB single-table design).
5. **Same path for Live and Replay.** Replay only swaps the observation provider and the clock. If the demo works, the product works.
6. **Serverless, pay-per-use, Free-Tier friendly.** No servers, no VPC, no NAT gateway.
7. **Everything in code.** `cdk deploy` builds the whole thing; nothing clicked in the console except account setup and the budget alarm.

---

## 2. System context

```mermaid
flowchart LR
  U[Traveller / family<br/>phone browser] -->|HTTPS| CF[CloudFront<br/>S3 SPA + /api/* proxy]
  CF -->|/api/*| APIGW[API Gateway HTTP API]
  APIGW --> API[Lambda: api]
  API --> DDB[(DynamoDB<br/>ouroboros-main)]
  API --> SCH[EventBridge Scheduler<br/>one-time schedules]
  API --> SNS[(SNS topic<br/>trip-alerts)]
  SCH -->|at time T| EVAL[Lambda: evaluator]
  RULE[EventBridge rule<br/>rate 5 min] --> RECON[Lambda: reconciler]
  RECON --> DDB
  RECON --> EVAL
  EVAL --> DDB
  EVAL --> PROV{{Observation provider<br/>Replay / Live}}
  EVAL --> WX[Open-Meteo<br/>visibility]
  EVAL --> SCH
  EVAL -->|ConnectionRiskChanged| BUS[EventBridge bus<br/>ouroboros-events]
  BUS -->|rule: alert-worthy| NOTIFY[Lambda: notifier]
  NOTIFY --> DDB
  NOTIFY --> SNS
  SNS -->|email| U
  EVAL -. failures .-> DLQ[(SQS DLQ)]
  NOTIFY -. failures .-> DLQ
```

### AWS services and *why* each one (this table goes in the writeup and video)
| Service | Role | Why this and not something else |
|---|---|---|
| **Amazon EventBridge Scheduler** | One-time schedule per trip for the *next* evaluation; the evaluator re-schedules itself (adaptive cadence) | Precise per-trip timing without scanning the table; `ActionAfterCompletion: DELETE` cleans up; scales to millions of schedules |
| **Amazon EventBridge (rule)** | `rate(5 minutes)` safety-net reconciler | Catches trips whose schedule was lost/failed; belt and braces |
| **Amazon EventBridge (custom bus)** | `ConnectionRiskChanged` domain events → notifier | Decouples "deciding" from "telling"; new channels (SMS, push, WhatsApp) = new rule, no evaluator change |
| **AWS Lambda** (nodejs24.x, arm64) | `api`, `evaluator`, `notifier`, `reconciler` | Event-driven, zero idle cost, Graviton is cheaper |
| **Amazon DynamoDB** (on-demand) | Trips, legs, observations, evaluations, alerts, weather cache, idempotency | Single-digit-ms reads, TTL for privacy, conditional writes for exactly-once alerts |
| **Amazon SNS** | Email alerts with per-trip **subscription filter policies** | One topic, many subscribers; email works in India without DLT; SMS later |
| **Amazon API Gateway** (HTTP API) | Public REST API | Cheaper/simpler than REST API; built-in CORS + throttling |
| **Amazon S3 + CloudFront** | Host the React SPA and proxy `/api/*` to API Gateway (ADR-010) | HTTPS, CDN with India edges, one origin → no CORS; one CDK construct (Amplify Hosting is an equivalent alternative) |
| **Amazon SQS** | Dead-letter queue for async Lambda failures | No silent failures |
| **Amazon CloudWatch** | Logs, metrics (EMF), one dashboard, alarms | Show it in the video for "Built on AWS" depth |
| **AWS Budgets** | USD 5 / 20 alerts | Protect credits |
| **AWS CDK** (open source) | Infrastructure as code | Same language as app; testable; reviewable in PRs |
| **Powertools for AWS Lambda (TypeScript)** (open source) | Logger, Metrics, Tracer, Idempotency, Parser | AWS open-source project → explicitly counts for judging criterion 2 |

---

## 3. Repository layout (npm workspaces monorepo)

```
ouroboros/
├─ apps/
│  └─ web/                    # React 19 + Vite + TypeScript + Tailwind SPA
├─ packages/
│  ├─ core/                   # PURE domain: types, risk engine, alert policy, alternatives, clock
│  │  ├─ src/{types,riskEngine,alertPolicy,alternatives,transfer,fog,clock,config}.ts
│  │  └─ test/                # vitest: unit + scenario tests
│  ├─ data/                   # seed timetable, station profiles, replay scenarios (JSON) + loaders
│  └─ contracts/              # zod schemas for API + events (shared by web, services, tests)
├─ services/
│  └─ functions/              # Lambda handlers (thin): api, evaluator, notifier, reconciler
│     ├─ src/handlers/*.ts
│     ├─ src/adapters/        # dynamo repo, sns, scheduler, eventbridge, openMeteo, providers/
│     └─ test/                # handler tests with aws-sdk-client-mock
├─ infra/                     # AWS CDK app (stacks: Data, Backend, Frontend, Observability)
├─ docs/                      # PRD, ARCHITECTURE, RULES, PHASES, DESIGN, MEMORY
├─ scripts/                   # seed, replay helpers, smoke test
├─ .github/workflows/ci.yml   # lint + typecheck + test on PR
└─ package.json               # workspaces, root scripts
```

Dependency direction (enforced in review): `web → contracts, core` · `functions → core, contracts, data` · `core → (nothing)` · `infra → functions (bundles them)`.

---

## 4. Domain model (`packages/core/src/types.ts`)

```ts
type StationCode = string;            // "NDLS"
type TrainNo = string;                // "12418"
type ISO = string;                    // UTC ISO-8601 timestamp

type TransferProfile = 'LIGHT' | 'LUGGAGE' | 'EXTRA_TIME';
type ClockMode = 'LIVE' | 'REPLAY';

interface Leg {
  seq: 1 | 2;
  trainNo: TrainNo;
  from: StationCode;
  to: StationCode;
  schedDep: ISO;                      // at `from`
  schedArr: ISO;                      // at `to`
}

interface Trip {
  tripId: string;                     // ULID
  journeyDate: string;                // YYYY-MM-DD (IST)
  legs: [Leg, Leg];
  interchange: StationCode;           // legs[0].to === legs[1].from (v1)
  profile: TransferProfile;
  clock: { mode: 'LIVE' }
       | { mode: 'REPLAY'; scenarioId: string; simEpoch: ISO; startedAt: ISO; speed: number; offsetMin: number; pausedAt?: ISO };
  status: 'ACTIVE' | 'DONE' | 'STOPPED';
  nextCheckAt: ISO;
  createdAt: ISO;
}

interface Observation {               // one report about one train
  trainNo: TrainNo;
  at: ISO;                            // when the report was produced (NOT when we fetched it)
  stationCode: StationCode;           // last station reported
  event: 'DEPARTED' | 'ARRIVED' | 'PASSED' | 'ESTIMATE';
  delayMin: number;
  platform?: string;                  // platform at interchange if announced
  source: 'REPLAY' | 'RAILRADAR' | 'MANUAL';
}

type RiskState = 'ON_TRACK' | 'WATCH' | 'AT_RISK' | 'LIKELY_MISSED' | 'MISSED' | 'CONNECTED';

interface Assessment {
  tripId: string;
  evaluatedAt: ISO;                   // virtual "now"
  state: RiskState;
  pConnect: number;                   // 0..1
  eta1: ISO; etd2: ISO;
  walkMin: number; slackMin: number; sigmaMin: number;
  staleness: { leg1Min: number | null; leg2Min: number | null };
  fogLevel: 0 | 1 | 2 | 3;
  dataQuiet: boolean;
  reasons: string[];                  // human-readable, ordered by importance
}

interface AlertDecision {
  send: boolean;
  kind?: 'AT_RISK' | 'LIKELY_MISSED' | 'MISSED' | 'BACK_ON_TRACK' | 'DATA_QUIET';
  reason: string;                     // why sent / why suppressed (logged either way)
  dedupeKey?: string;                 // `${tripId}#${kind}#${stateVersion}`
}
```

Core functions (all pure, all tested):
- `assess(trip, obs1[], obs2[], visibilityM, stationProfile, now): Assessment`
- `decideAlert(history: Assessment[], alertLog: AlertRecord[], now): AlertDecision`
- `nextCheckDelay(assessment, now): minutes` (adaptive cadence)
- `findAlternatives(timetable, interchange, destination, earliestDep, liveObs): Alternative[]`
- `virtualNow(trip.clock, realNow): Date`

---

## 5. Key flows

### 5.1 Create trip
```mermaid
sequenceDiagram
  participant W as Web
  participant A as api λ
  participant D as DynamoDB
  participant S as SNS
  participant X as Scheduler
  W->>A: POST /trips {legs, profile, emails, mode}
  A->>A: validate (zod) + resolve timetable
  A->>D: TransactWrite TRIP META + LEG#1 + LEG#2
  A->>S: Subscribe(email, filterPolicy {tripId:[id]})
  A->>X: CreateSchedule at(now+1m) → evaluator {tripId}
  A-->>W: 201 {tripId, viewToken, editToken}
```

### 5.2 Evaluate (the heartbeat)
1. Scheduler invokes `evaluator` with `{tripId, scheduledFor}`.
2. Load trip + last N evaluations + alert log (one `Query` on `PK=TRIP#id`).
3. `now = virtualNow(trip.clock)`.
4. Fetch observations from provider (Replay: events with `at ≤ now`; Live: provider API, then persisted as `OBS#` items).
5. Fetch visibility (Open-Meteo, cached 30 min per 0.25° grid cell; Replay: from scenario).
6. `assessment = assess(...)`; write `EVAL#<ts>` item.
7. `decision = decideAlert(...)`. If `decision.send` → `PutEvents` `ConnectionRiskChanged` to bus.
8. If trip finished → mark `DONE`, no new schedule. Else → `CreateSchedule` at `now + nextCheckDelay(...)` (real-time converted for replay speed) and update `nextCheckAt`.

**Adaptive cadence:**
```
minutesToTransfer = (ETA1 − now)
delay = clamp(minutesToTransfer / 6, 2, 15)
if fogLevel ≥ 2: delay = max(2, delay / 2)
if state ≥ AT_RISK: delay = min(delay, 3)
replay: realDelay = max(1 min, delay / speed)   # Scheduler granularity is 1 min
```

### 5.3 Notify
EventBridge rule on `ouroboros-events`: `source = "ouroboros.evaluator"`, `detail-type = "ConnectionRiskChanged"` → `notifier`:
1. `PutItem ALERT#<dedupeKey>` with `attribute_not_exists(PK)` → if it already exists, stop (exactly-once).
2. Render email text (plain text; SNS email doesn't render HTML).
3. `Publish` to SNS topic with `MessageAttributes.tripId` → only that trip's subscribers receive it.
4. Mark alert `SENT` with SNS `MessageId`.

### 5.4 Reconcile (safety net)
Every 5 min: `Query GSI1 (status=ACTIVE, nextCheckAt ≤ now − 3 min)` → invoke `evaluator` async for each overdue trip and log `ScheduleRecovered` metric.

### 5.5 Replay controls
`POST /trips/{id}/replay {action: 'speed'|'step'|'pause', value}` → updates `clock` and **invokes evaluator synchronously** so the UI updates immediately. That's what makes a 2-minute demo possible.

---

## 6. DynamoDB single-table design — table `ouroboros-main`
On-demand capacity · PITR on · TTL attribute `expiresAt` · Streams off (not needed in v1).

| Entity | PK | SK | Notable attributes | TTL |
|---|---|---|---|---|
| Trip meta | `TRIP#<tripId>` | `META` | profile, clock, status, nextCheckAt, editTokenHash, emailsMasked, GSI1PK/GSI1SK | journey + 7 d |
| Leg | `TRIP#<tripId>` | `LEG#1` / `LEG#2` | trainNo, from, to, schedDep, schedArr | journey + 7 d |
| Evaluation | `TRIP#<tripId>` | `EVAL#<isoTs>` | full Assessment | journey + 7 d |
| Alert | `TRIP#<tripId>` | `ALERT#<dedupeKey>` | kind, status, snsMessageId, sentAt | journey + 7 d |
| Observation | `TRAIN#<trainNo>#<date>` | `OBS#<isoTs>#<station>` | event, delayMin, platform, source | date + 3 d |
| Weather cache | `WX#<lat2>#<lon2>` | `HOUR#<isoHour>` | visibilityM, fetchedAt | 6 h |

**GSI1** (sparse, only ACTIVE trips): `GSI1PK = "ACTIVE"`, `GSI1SK = nextCheckAt` → reconciler query. Hot-partition concern is irrelevant at hackathon scale; production would shard `ACTIVE#<0-9>`.

Access patterns:
| # | Pattern | How |
|---|---|---|
| A1 | Get full trip view | `Query PK=TRIP#id` (meta, legs, last evals, alerts) — `ScanIndexForward=false`, limit |
| A2 | Latest observations for a train | `Query PK=TRAIN#no#date, SK begins_with OBS#`, desc, limit 20 |
| A3 | Overdue active trips | `Query GSI1 PK=ACTIVE, SK ≤ now−3m` |
| A4 | Exactly-once alert | `PutItem ALERT#key` with `attribute_not_exists(PK)` |
| A5 | Weather cache | `GetItem WX#cell / HOUR#h` |

Static data (timetable, station profiles, scenarios) is **bundled JSON** in the Lambda (`packages/data`), not in DynamoDB — it's read-only, small, and versioned with code.

---

## 7. API contract (HTTP API, JSON, zod-validated in `packages/contracts`)
All paths below are served under the **`/api` prefix** (e.g. `GET /api/health`, `POST /api/trips`); CloudFront forwards `/api/*` unchanged (ADR-010).

| Method | Path | Auth | Purpose |
|---|---|---|---|
| GET | `/health` | none | liveness |
| GET | `/catalog/trains?q=` | none | train autocomplete (seed timetable) |
| GET | `/catalog/trains/{trainNo}` | none | stops of a train |
| GET | `/scenarios` | none | list Fog Replay scenarios |
| POST | `/trips` | none (rate-limited) | create trip (live or replay) → `{tripId, viewToken, editToken}` |
| GET | `/trips/{tripId}?t=<viewToken>` | view token | trip + latest assessment + alerts + alternatives |
| POST | `/trips/{tripId}/subscribers` | edit token (header `x-edit-token`) | add email |
| POST | `/trips/{tripId}/replay` | edit token | speed / step / pause (replay mode only) |
| POST | `/trips/{tripId}/evaluate` | edit token | force evaluation now (debug + demo) |
| DELETE | `/trips/{tripId}` | edit token | stop watching (delete schedule, unsubscribe) |

Errors: RFC 7807-style `{type, title, detail, status}`. Throttling: 20 rps burst / 10 rps steady at the stage.

### Domain event — `ConnectionRiskChanged` (EventBridge `detail`)
```json
{
  "version": "1",
  "tripId": "01J...",
  "kind": "AT_RISK",
  "dedupeKey": "01J...#AT_RISK#3",
  "assessment": { "state": "AT_RISK", "pConnect": 0.42, "eta1": "...", "etd2": "...", "walkMin": 15, "slackMin": 4, "reasons": ["..."] },
  "alternatives": [{ "trainNo": "...", "dep": "...", "arr": "...", "pConnect": 0.9 }],
  "mode": "REPLAY"
}
```
Event schema is versioned; consumers must ignore unknown fields.

---

## 8. Observation providers (adapter interface)

```ts
interface ObservationProvider {
  name: 'REPLAY' | 'RAILRADAR';
  latest(trainNo: TrainNo, journeyDate: string, now: Date): Promise<Observation[]>;
}
```
- `ReplayProvider` — reads `packages/data/scenarios/<id>.json`, returns events with `at ≤ now`. Deterministic.
- `RailRadarProvider` — optional, feature-flagged by env `LIVE_PROVIDER=railradar` + API key in **SSM Parameter Store (SecureString)**. Maps vendor payload → `Observation`. Only built if Phase 2 spike succeeds.
- Never scrape NTES or any site whose terms forbid it.

**Replay scenarios (ship all four; each is also a test fixture):**
| ID | Story | Expected behaviour |
|---|---|---|
| `fog-classic` | Leg 1 delay grows 5 → 85 min in thick fog; leg 2 on time | AT_RISK alert (confirmed) → LIKELY_MISSED alert with alternatives → MISSED alert |
| `both-late` | Leg 1 +80 min, but leg 2 also +70 min (fresh reports) | Stays WATCH; **no** alert (naive rule would false-alarm) |
| `gone-quiet` | Leg 1 stops reporting for 50 min near transfer | DATA_QUIET alert once; chance falls as staleness grows |
| `recovery` | Leg 1 at risk, then makes up time | AT_RISK alert → BACK_ON_TRACK sent exactly once |

---

## 9. Security
- **IAM least privilege** per function (CDK grants: `table.grantReadWriteData(evaluator)`, `topic.grantPublish(notifier)` etc.; scheduler role can only invoke `evaluator`).
- **Tokens:** `editToken` = 128-bit random, stored as SHA-256 hash; compared in constant time. `viewToken` separate so sharing doesn't grant edit.
- **Input validation** with zod at the edge; reject unknown fields.
- **CORS:** not needed in production: the browser only talks to the CloudFront origin, which proxies `/api/*` (ADR-010). The API keeps a CORS rule for `http://localhost:5173` only.
- **Secrets:** SSM Parameter Store SecureString; never in env files committed to git; `.env.example` only.
- **Email abuse:** max 3 emails per trip; API throttling; SNS confirmation is required by AWS anyway (prevents spamming strangers).
- **PII:** emails masked in API responses (`a***@gmail.com`); TTL deletes everything 7 days after the journey.
- **Dependencies:** `npm audit --omit=dev` in CI; Dependabot on.

---

## 10. Observability
- **Powertools Logger** — JSON logs with `tripId`, `mode`, `state`, `pConnect`, `decision.reason` on every evaluation (the "why we did / didn't alert" is always logged).
- **Powertools Metrics (EMF)** — `EvaluationsRun`, `AlertsSent{kind}`, `AlertsSuppressed{reason}`, `ScheduleRecovered`, `ProviderErrors`, `EvaluationLatency`.
- **CloudWatch dashboard** `Ouroboros-Ops` (show 5 seconds of it in the video).
- **Alarms:** any Lambda `Errors > 0` over 5 min, DLQ `ApproximateNumberOfMessagesVisible > 0` → SNS ops topic (team email).
- **X-Ray** tracing via Powertools Tracer (cheap at our volume; great architecture screenshot).

---

## 11. Environments and deployment
| Stage | Purpose | How |
|---|---|---|
| `local` | Core + web dev | `npm run dev` (web against deployed `dev` API or MSW mocks); `vitest` for core |
| `dev` | Shared team stack | `npx cdk deploy --all -c stage=dev` from any teammate with credentials |
| `demo` | Frozen stack for video + judges | Deployed from `main` at code freeze; never redeployed during recording |

CDK stacks: `Ouroboros-<stage>-Data` (table), `Ouroboros-<stage>-Backend` (lambdas, bus, rules, scheduler group, SNS, API, DLQ), `Ouroboros-<stage>-Frontend` (S3, CloudFront, BucketDeployment of `apps/web/dist`), `Ouroboros-<stage>-Observability` (dashboard, alarms).

**Bundling:** `NodejsFunction` (esbuild), `runtime: NODEJS_24_X`, `architecture: ARM_64`, `memorySize: 512`, `timeout: 10s` (api) / `20s` (evaluator).

**CI (GitHub Actions):** on PR → `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npx cdk synth`. Deployment is manual from a laptop (no long-lived AWS keys in GitHub for the hackathon; OIDC role is a roadmap item).

---

## 12. Cost estimate (hackathon scale)
~100 trips × ~60 evaluations = 6k Lambda invocations, ~20k DynamoDB requests, ~6k scheduler invocations, < 200 emails. All well inside Free Tier/credits — effectively **USD 0–1**. CloudFront and S3 negligible. Budget alarm at USD 5 anyway.

---

## 13. Failure modes
| Failure | Effect | Handling |
|---|---|---|
| Provider down / times out (3 s) | No new obs | Use last known obs; staleness grows → chance falls honestly; `ProviderErrors` metric |
| Open-Meteo down | No visibility | Assume last cached fogLevel, else MODERATE (conservative) |
| Scheduler invocation lost | Trip stops updating | Reconciler picks it up within 5 min |
| Evaluator runs twice | Duplicate eval items | Harmless; alerts deduped by conditional write |
| SNS email unconfirmed | User gets nothing | UI shows "Confirm the email we sent you" banner until confirmed (poll `ListSubscriptionsByTopic` filtered by trip, cached) |
| Lambda error | Async retry ×2 then DLQ | Alarm → team email |

---

## 14. Decisions log (ADR summary — details in `MEMORY.md`)
| ADR | Decision | Alternatives considered |
|---|---|---|
| 001 | TypeScript end-to-end (web, Lambda, CDK) | Python Lambdas — split language slows a 4-person 1.5-day team |
| 002 | AWS CDK over SAM | SAM is fine; CDK gives typed constructs, one language, L2 for Scheduler/Bus |
| 003 | EventBridge Scheduler per trip + 5-min reconciler | Single 1-min sweeper rule — simpler but scans and can't do adaptive cadence precisely |
| 004 | Email via SNS, not SMS | SMS to India needs DLT registration |
| 005 | Replay provider first, live provider optional | Scraping NTES — ToS/legal risk, unreliable |
| 006 | No auth; view/edit tokens | Cognito — adds friction for a 60-second flow |
| 007 | S3 + CloudFront via CDK | Amplify Hosting — equally good; CDK keeps everything in one deploy |
| 008 | Polling the trip API (15 s) instead of WebSockets | API Gateway WebSockets / AppSync — more moving parts for little demo value |
| 010 | Same-origin `/api/*` through CloudFront | Separate API domain + CORS — creates a cross-stack dependency cycle |
