# Phase 2 playbook: AWS backend

**Window:** Sat 18:00 → Sun 02:00 IST · **Owner:** B · **Exit gate:** **M1 at Sat 23:59**: a replay trip created with `curl` → EventBridge Scheduler fires the evaluator → state changes → a **real SNS email arrives**. Then 2.7–2.11.

Rules that matter most here (`RULES.md` §4): handlers stay thin, business rules live in `@ouroboros/core`, Powertools for logs and metrics, never `console.log`, SDK clients created **outside** the handler, 3 s timeouts on outbound calls, least-privilege CDK grants, every resource named `ouroboros-<stage>-…`.

**Don't wait for Phase 1.** Until `assess()` and `decideAlert()` are merged, use the stub (2.5 step 1). Until the timetable lands, use 2 hard-coded catalog trains.

---

## 2.0 Dependencies · 5 min
```powershell
npm i -w @ouroboros/functions @aws-sdk/client-dynamodb @aws-sdk/lib-dynamodb @aws-sdk/client-sns @aws-sdk/client-scheduler @aws-sdk/client-eventbridge @aws-sdk/client-lambda @aws-lambda-powertools/metrics @aws-lambda-powertools/tracer ulid zod
npm i -D -w @ouroboros/functions aws-sdk-client-mock
```
Target file layout:
```
services/functions/src/
  env.ts                    # zod-validated env, read once
  http.ts                   # json(), problem() (exists)
  observability.ts          # shared Logger, Metrics, Tracer
  adapters/
    keys.ts                 # all DynamoDB key builders
    dynamoRepo.ts           # every table read/write
    tokens.ts               # view/edit tokens
    sns.ts                  # subscribe, publish, confirmation status
    scheduler.ts            # scheduleNextCheck, deleteTripSchedules
    events.ts               # publishRiskChanged
    openMeteo.ts            # visibility with cache
    providers/{index,replay,railradar}.ts
  email/render.ts           # subject + plain-text body
  stubs/engine.ts           # temporary, deleted when Phase 1 merges
  handlers/{api,evaluator,notifier,reconciler}.ts
```

## 2.1 Keys + DynamoDB repository · 60 min
**`keys.ts`** (single source of truth for ARCHITECTURE §6):
```ts
export const tripPk = (id: string) => `TRIP#${id}`;
export const META = 'META';
export const legSk = (seq: 1 | 2) => `LEG#${seq}`;
export const evalSk = (iso: string) => `EVAL#${iso}`;
export const alertSk = (dedupeKey: string) => `ALERT#${dedupeKey}`;
export const trainPk = (trainNo: string, date: string) => `TRAIN#${trainNo}#${date}`;
export const obsSk = (iso: string, station: string) => `OBS#${iso}#${station}`;
export const wxPk = (lat: number, lon: number) => `WX#${(Math.round(lat * 4) / 4).toFixed(2)}#${(Math.round(lon * 4) / 4).toFixed(2)}`;
export const hourSk = (isoHour: string) => `HOUR#${isoHour}`;
export const ACTIVE = 'ACTIVE'; // GSI1PK for active trips; GSI1SK = nextCheckAt
export const ttlAfterJourney = (journeyDate: string, days = 7) => Math.floor(Date.parse(`${journeyDate}T00:00:00+05:30`) / 1000) + days * 86_400;
```
**`dynamoRepo.ts`** (use `DynamoDBDocumentClient` with `removeUndefinedValues: true`):
| Function | DynamoDB call |
|---|---|
| `createTrip(trip, legs, { editTokenHash, viewToken, subscribers })` | `TransactWrite`: META (+ `GSI1PK=ACTIVE`, `GSI1SK=nextCheckAt`, `expiresAt`) + LEG#1 + LEG#2, each with `attribute_not_exists(PK)` |
| `getTripBundle(tripId)` | `Query PK=TRIP#id` with `ScanIndexForward=false` → meta, legs, last 20 evals, all alerts (split by SK prefix) |
| `putEvaluation(tripId, assessment, expiresAt)` | `Put EVAL#<evaluatedAt>` |
| `tryClaimAlert(tripId, dedupeKey, kind, expiresAt)` → `boolean` | `Put ALERT#key` with `ConditionExpression: attribute_not_exists(PK)`; return false on `ConditionalCheckFailedException` |
| `markAlertSent(tripId, dedupeKey, snsMessageId)` | `Update status=SENT, sentAt, snsMessageId` |
| `updateTripClock(tripId, clock)` | `Update clock` |
| `updateSchedule(tripId, nextCheckAt, seq)` | `Update nextCheckAt, GSI1SK, scheduleSeq` |
| `finishTrip(tripId, status)` | `Update status`, `REMOVE GSI1PK, GSI1SK` (leaves the sparse index) |
| `putObservations(obs[], date)` | `BatchWrite` OBS items (TTL date + 3 d) |
| `getLatestObservations(trainNo, date, limit = 20)` | `Query PK=TRAIN#…, begins_with(SK,'OBS#')`, desc |
| `getWeather(pk, hourSk)` / `putWeather(…)` | `Get` / `Put` (TTL 6 h) |
| `listOverdueActive(beforeIso)` | `Query GSI1 PK=ACTIVE, SK <= beforeIso` |

Tests (`aws-sdk-client-mock`): `createTrip` sends one TransactWrite with 3 puts and the conditions; `tryClaimAlert` returns false on a conditional failure; `getTripBundle` splits items by prefix correctly.

## 2.2 API routes · 90 min
All routes live under **`/api`** (ADR-010: CloudFront serves the web app and proxies `/api/*`, so the browser sees one origin and needs no CORS in production).

| Route | Auth | Behaviour |
|---|---|---|
| `GET /api/health` | none | exists |
| `GET /api/catalog/trains?q=` | none | search the timetable by number/name prefix, max 10 → `{ trainNo, name, from, to }[]` |
| `GET /api/catalog/trains/{trainNo}` | none | the stops for a train |
| `GET /api/scenarios` | none | `listScenarios()` → `{ id, title, story }[]` |
| `POST /api/trips` | none | validate with `CreateTripRequestSchema` → resolve legs from the timetable (400 if unknown or wrong order) → `tripId = ulid()`, tokens → clock (`LIVE`, or `REPLAY` with `simEpoch` from the scenario, `startedAt = now`, `speed = 10`, `offsetMin = 0`) → `createTrip` → subscribe emails (2.3) → `scheduleNextCheck(now + 1 min)` (2.4) → **201** `CreateTripResponse` |
| `GET /api/trips/{id}?t=<viewToken>` | view **or** edit token | bundle → `TripViewResponse` (validate with the schema before returning; mask emails; `virtualNow`) |
| `POST /api/trips/{id}/subscribers` | `x-edit-token` | add an email (max 3 total) |
| `POST /api/trips/{id}/replay` | `x-edit-token` | REPLAY only; `speed` / `step` / `pause` / `resume` → update clock → **invoke the evaluator synchronously** (`InvocationType: RequestResponse`) → return the fresh `TripViewResponse` |
| `POST /api/trips/{id}/evaluate` | `x-edit-token` | invoke the evaluator synchronously; for debugging and the demo |
| `DELETE /api/trips/{id}` | `x-edit-token` | `deleteTripSchedules`, unsubscribe, `finishTrip(STOPPED)` → 204 |

Implementation steps:
1. **`tokens.ts`**: `newToken() = randomBytes(16).toString('base64url')`; `hashToken(t) = sha256 hex`; `verifyToken(raw, hash)` with `timingSafeEqual` (compare equal-length buffers). The **edit** token is stored as a hash only. The **view** token is read-only and is stored as-is, so the notifier can put the trip link in emails.
2. **Routing:** keep the `routes` table keyed by `event.routeKey`; path params from `event.pathParameters`; parse JSON bodies safely (400 on invalid JSON).
3. **Validation errors** → `problem(400, 'Invalid request', …, errors)` mapping zod issues to `{ path: issue.path.join('.'), message }`.
4. **Errors:** `NotFoundError` → 404, `ForbiddenError` (bad token) → 403, `ConflictError` → 409, anything else → 500 (logged).
5. **Replay clock maths** (core `clock.ts`): pause → `pausedAt = now`; resume → `startedAt += (now − pausedAt)`, clear `pausedAt`; speed change → re-base first (`simEpoch = virtualNow`, `startedAt = now`, `offsetMin = 0`), then set `speed`; step → `offsetMin += value`.
6. **CDK:** add each route in `backend-stack.ts` with `httpApi.addRoutes({ path: '/api/trips/{tripId}', methods: [...] })`; change `/health` to `/api/health` (update the stack and handler tests).

Tests: create (happy path, unknown train → 400, legs not meeting → 400); get with a wrong token → 403; replay step returns an updated `virtualNow`; every response parses with its contract schema.

## 2.3 SNS email subscriptions · 30 min
**CDK:** `new sns.Topic(this, 'TripAlerts', { topicName: resourceName(stage,'trip-alerts') })`; grant the api `sns:Subscribe`, `sns:Unsubscribe`, `sns:GetSubscriptionAttributes`; grant the notifier `topic.grantPublish`.
**`sns.ts`:**
```ts
subscribeEmail(tripId, email): Promise<string /* subscriptionArn or 'pending confirmation' */>
// Subscribe({ TopicArn, Protocol: 'email', Endpoint: email, ReturnSubscriptionArn: true,
//   Attributes: { FilterPolicyScope: 'MessageAttributes', FilterPolicy: JSON.stringify({ tripId: [tripId] }) } })
isConfirmed(subscriptionArn): Promise<boolean>   // GetSubscriptionAttributes → PendingConfirmation === 'false'
publishAlert(tripId, subject, body): Promise<string /* MessageId */>
// Publish({ TopicArn, Subject (≤ 100 chars, no newlines), Message: body,
//   MessageAttributes: { tripId: { DataType: 'String', StringValue: tripId } } })
unsubscribe(subscriptionArn)
```
Store `{ emailMasked, subscriptionArn }` on the trip META. Mask as `a***@gmail.com`.
**Check by hand:** create a trip with your email → the "AWS Notification – Subscription Confirmation" email arrives → click Confirm.
> Use a **demo inbox** the team controls for recordings. Confirm it once, before recording.

## 2.4 Scheduler · 45 min
**CDK:**
```ts
const group = new scheduler.CfnScheduleGroup(this, 'Schedules', { name: resourceName(stage, 'trips') });
const schedulerRole = new iam.Role(this, 'SchedulerRole', { assumedBy: new iam.ServicePrincipal('scheduler.amazonaws.com') });
evaluatorFn.grantInvoke(schedulerRole);
// Let api + evaluator manage schedules in this group only, and pass only this role:
const scheduleArn = `arn:aws:scheduler:${this.region}:${this.account}:schedule/${group.name}/*`;
for (const fn of [apiFn, evaluatorFn]) {
  fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['scheduler:CreateSchedule', 'scheduler:DeleteSchedule', 'scheduler:GetSchedule'], resources: [scheduleArn] }));
  fn.addToRolePolicy(new iam.PolicyStatement({ actions: ['scheduler:ListSchedules'], resources: ['*'] })); // ListSchedules doesn't support resource scoping
  schedulerRole.grantPassRole(fn.grantPrincipal);
}
```
Env for api + evaluator: `SCHEDULE_GROUP`, `SCHEDULER_ROLE_ARN`, `EVALUATOR_ARN`.
**`scheduler.ts`:**
```ts
export async function scheduleNextCheck(tripId: string, atReal: Date, seq: number): Promise<void> {
  // Name ≤ 64 chars: "trip-" + 26-char ULID + "-" + seq
  await client.send(new CreateScheduleCommand({
    Name: `trip-${tripId}-${seq}`,
    GroupName: env.SCHEDULE_GROUP,
    ScheduleExpression: `at(${atReal.toISOString().slice(0, 19)})`, // yyyy-mm-ddThh:mm:ss
    ScheduleExpressionTimezone: 'UTC',
    FlexibleTimeWindow: { Mode: 'OFF' },
    ActionAfterCompletion: 'DELETE',
    Target: {
      Arn: env.EVALUATOR_ARN,
      RoleArn: env.SCHEDULER_ROLE_ARN,
      Input: JSON.stringify({ tripId, seq }),
      RetryPolicy: { MaximumRetryAttempts: 2, MaximumEventAgeInSeconds: 300 },
      DeadLetterConfig: { Arn: env.DLQ_ARN },
    },
  }));
  // ConflictException (name already exists) → treat as success: idempotent.
}
export async function deleteTripSchedules(tripId: string): Promise<void>; // ListSchedules(GroupName, NamePrefix `trip-${tripId}`) → DeleteSchedule each
```
**Gotchas:** `at()` times are UTC here because we set the timezone; the minimum gap is 1 minute (round `atReal` **up** to the next whole minute, at least now + 1 min). The scheduler role needs `sqs:SendMessage` on the DLQ (`dlq.grantSendMessages(schedulerRole)`).
**Fallback (ADR-003)**, if this blocks for more than 60 min: an `events.Rule` with `rate(1 minute)` → a sweeper that runs `listOverdueActive(now)` and evaluates each trip. Log the switch in `MEMORY.md`.

## 2.5 Evaluator · 60 min
**Step 1, the stub (until Phase 1 merges):** `stubs/engine.ts` exports `assess`/`decideAlert`/`nextCheckDelayMin` with the same signatures: WATCH for 2 calls, then AT_RISK with `send: true` on the 3rd. Import the engine **only** through `src/engine.ts`, which re-exports either the stub or `@ouroboros/core`, so the swap is a one-line change.

**Handler `evaluator.ts`** (input: `{ tripId, seq? }`):
```text
1  bundle = repo.getTripBundle(tripId);  if missing or status != ACTIVE → log + return
2  now = virtualNow(trip.clock, new Date())
3  provider = getProvider(trip)  → leg1Obs, leg2Obs  (LIVE: also repo.putObservations for history)
4  visibilityM = REPLAY ? scenario visibility at now : openMeteo.minVisibility(points on the remaining leg-1 route, now, 3 h)
5  assessment = assess({ trip, leg1Obs, leg2Obs, visibilityM, stationWalkBaseMin, now })
6  repo.putEvaluation(...)
7  decision = decideAlert({ tripId, history: [...bundle.evals (oldest→newest), assessment], sent: bundle.alerts, scheduledTransferAt: legs[1].schedDep, now })
8  logger.info('evaluated', { tripId, mode, state, pConnect, decision })      // always log the decision reason
   metrics: EvaluationsRun, AlertsSuppressed{reason} or (event published)
9  if decision.send → events.publishRiskChanged({ version:'1', tripId, kind, dedupeKey, mode, assessment, alternatives: findAlternatives(...) })
10 if isTripFinished(assessment, trip, now) → repo.finishTrip(tripId, 'DONE'); return
11 delayVirtual = nextCheckDelayMin(assessment, now) ?? stop
   delayReal = toRealDelayMin(trip.clock, delayVirtual)      // replay speed aware; ≥ 1 min
   nextAt = ceilToMinute(realNow + delayReal); seq = (trip.scheduleSeq ?? 0) + 1
   scheduler.scheduleNextCheck(tripId, nextAt, seq); repo.updateSchedule(tripId, nextAt, seq)
   (Paused replay trips: don't reschedule; resume re-evaluates and reschedules.)
```
**CDK:** `ouroboros-<stage>-evaluator`, timeout 20 s, memory 512, `table.grantReadWriteData`, `bus.grantPutEventsTo`, async `retryAttempts: 2` + `onFailure: new destinations.SqsDestination(dlq)`; the api gets `evaluatorFn.grantInvoke(apiFn)` for synchronous replay steps.
**Idempotency:** two runs for the same tick are harmless. Duplicate eval items are fine, alerts are deduped by `tryClaimAlert`, and schedule names conflict-safely.

## 2.6 Event bus + notifier → **M1** · 60 min
**CDK:**
```ts
const bus = new events.EventBus(this, 'Bus', { eventBusName: resourceName(stage, 'events') });
new events.Rule(this, 'RiskChangedRule', {
  eventBus: bus,
  eventPattern: { source: ['ouroboros.evaluator'], detailType: ['ConnectionRiskChanged'] },
  targets: [new targets.LambdaFunction(notifierFn, { deadLetterQueue: dlq, retryAttempts: 2 })],
});
```
**`events.ts`:** `PutEvents({ Entries: [{ EventBusName, Source: EVENT_SOURCE_EVALUATOR, DetailType: DETAIL_TYPE_RISK_CHANGED, Detail: JSON.stringify(detail) }] })`. Throw if `FailedEntryCount > 0`.
**`notifier.ts`:**
1. Parse `event.detail` with `ConnectionRiskChangedDetailSchema` (unknown fields allowed).
2. `tryClaimAlert(tripId, dedupeKey, kind)`. If false → log `'duplicate alert suppressed'` and return.
3. `{ subject, body } = renderEmail(detail, links)`. Link: `${APP_URL}/trip/${tripId}?t=<viewToken>`. There's no stop link of our own: SNS appends its own **unsubscribe** link to every email, and "Stop watching" for the whole trip lives in the app (it needs the edit token). The view token is read from the trip META (stored as-is because it's read-only; DynamoDB encrypts at rest).
4. `publishAlert(tripId, subject, body)` → `markAlertSent(…, messageId)`; metric `AlertsSent{kind}`.

**`email/render.ts`** follows `DESIGN.md` §3.5: subject prefixes `⚠ At risk:` / `✖ Likely missed:` / `✖ Missed:` / `✓ Back on track:` / `… Data gone quiet:`; IST 24-hour times via `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })`; a mode footer (*Fog Replay (simulated)* / *Live data*). Snapshot-test one email per kind.

**M1 test (record the terminal; it's video material):**
Put the request body in `scripts/fixtures/create-replay-trip.json` (avoids quote-escaping problems in PowerShell):
```json
{ "journeyDate": "2026-12-22",
  "legs": [ { "trainNo": "<leg1>", "from": "CDG", "to": "NDLS" }, { "trainNo": "<leg2>", "from": "NDLS", "to": "PRYJ" } ],
  "emails": ["<demo-inbox>"], "mode": "REPLAY", "scenarioId": "fog-classic" }
```
```powershell
$API = "https://<id>.execute-api.ap-south-1.amazonaws.com"
curl.exe -s -X POST "$API/api/trips" -H "content-type: application/json" -d "@scripts/fixtures/create-replay-trip.json"
```
Confirm the SNS subscription email, then speed up time (body file `scripts/fixtures/speed-30.json` = `{ "action": "speed", "value": 30 }`):
```powershell
curl.exe -s -X POST "$API/api/trips/<tripId>/replay" -H "content-type: application/json" -H "x-edit-token: <editToken>" -d "@scripts/fixtures/speed-30.json"
```
Watch it in CloudWatch Logs (`/aws/lambda/ouroboros-dev-evaluator`) and in EventBridge Scheduler (group `ouroboros-dev-trips`). **Done when:** the AT_RISK email lands in the demo inbox. Post "M1 ✅" in chat.

## 2.7 Open-Meteo adapter · 30 min (B, or A if free)
```ts
export async function minVisibility(points: { lat: number; lon: number }[], from: Date, hours = 3): Promise<number | null>;
```
- URL per point: `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&hourly=visibility&forecast_days=2&timezone=UTC`
- `fetch(url, { signal: AbortSignal.timeout(3000) })`; read `hourly.time[]` + `hourly.visibility[]` (metres); take the min over `[from, from + hours]`.
- Cache per point and hour in DynamoDB (`WX#…`, TTL 6 h); use the cache if fresher than 30 min.
- Points = the stations on leg 1 still ahead of the last reported station, plus the interchange (max 4 points).
- On any failure → return the last cached value, else `null` (the engine treats null as MODERATE). Metric `ProviderErrors{provider:'open-meteo'}`.
- Licence: CC BY 4.0, attribution in the web footer (done) and the README.
Tests: parses a recorded sample response (`test/fixtures/open-meteo.json`); picks the min in the window; timeout → null.

## 2.8 Reconciler · 30 min
`reconciler.ts`: `listOverdueActive(now − 3 min)` → for each trip, `Invoke` the evaluator with `InvocationType: 'Event'` → metric `ScheduleRecovered`. **CDK:** `new events.Rule(this,'ReconcileRule',{ schedule: events.Schedule.rate(Duration.minutes(5)), targets:[new targets.LambdaFunction(reconcilerFn)] })`; grant table read + `evaluatorFn.grantInvoke(reconcilerFn)`.
**Test by hand:** delete a trip's pending schedule in the console → within 5 min the trip keeps evaluating.

## 2.9 DLQ, alarms, dashboard · 40 min
New `observability-stack.ts` (`Ouroboros-<stage>-Observability`), or a section in Backend if short on time:
- `dlq = new sqs.Queue(…, { queueName: resourceName(stage,'dlq'), retentionPeriod: Duration.days(4) })` (create it in Backend, since the targets reference it)
- Ops topic `ouroboros-<stage>-ops` with the lead's email subscribed
- Alarms → ops topic: each function `metricErrors() > 0` over 5 min; `dlq.metricApproximateNumberOfMessagesVisible() > 0`
- Dashboard `Ouroboros-<stage>`: Lambda invocations/errors/duration (4 functions), custom metrics `EvaluationsRun`, `AlertsSent`, `AlertsSuppressed`, `ScheduleRecovered`, DLQ depth, API 4xx/5xx/latency
- Powertools `Metrics` namespace `Ouroboros`, dimension `stage`

## 2.10 Replay + evaluate routes · 30 min
Covered in 2.2; this task is making them work end-to-end with the synchronous evaluator. Check that `step +5` changes `virtualNow` by exactly 5 min and that the returned view already contains the new assessment.

## 2.11 Smoke test · 30 min (B or D)
`scripts/smoke.ts` (root script `"smoke": "tsx scripts/smoke.ts"`, takes `API_URL` and `DEMO_EMAIL` from env):
1. `GET /api/health` → 200
2. `POST /api/trips` (REPLAY `fog-classic`) → 201
3. Loop: `POST /replay {step: 15}` until the view's state is `MISSED` or 30 steps
4. Assert: the states seen include AT_RISK and LIKELY_MISSED; `alerts` contains AT_RISK (the email may still be pending confirmation, but the alert record must exist)
5. `DELETE /api/trips/{id}` → 204
Print a pass/fail table. Run it before every deploy to `demo`.

## 2.12 Live provider (only if ADR-011 = yes) · 60 min
`providers/railradar.ts` implements `ObservationProvider`. The key comes from SSM `/ouroboros/<stage>/railradar-api-key` (read once at cold start; grant `ssm:GetParameter` on that one parameter only). Map vendor fields → `Observation` (`source: 'RAILRADAR'`), with a 3 s timeout and errors → `[]` + metric. Enable with env `LIVE_PROVIDER=railradar`. Respect the free-tier limit: cache per train for 2 min in DynamoDB (`TRAIN#` items double as the cache).

---

## Env vars per function
| Var | api | evaluator | notifier | reconciler |
|---|---|---|---|---|
| `STAGE`, `TABLE_NAME`, `POWERTOOLS_*` | ✓ | ✓ | ✓ | ✓ |
| `TOPIC_ARN` | ✓ | | ✓ | |
| `SCHEDULE_GROUP`, `SCHEDULER_ROLE_ARN`, `EVALUATOR_ARN`, `DLQ_ARN` | ✓ | ✓ | | ✓ (`EVALUATOR_ARN`) |
| `EVENT_BUS_NAME` | | ✓ | | |
| `APP_URL` (CloudFront URL, or `http://localhost:5173` in dev) | | | ✓ | |
| `LIVE_PROVIDER` | | ✓ | | |
Validate them in `env.ts` with zod at cold start so a missing var fails loudly.

## Phase 2 exit checklist
- [ ] **M1**: email received from a replay trip, driven by EventBridge Scheduler (screenshot in chat)
- [ ] Stub swapped for the real engine once Phase 1 merged
- [ ] All `/api` routes return contract-valid bodies (tests)
- [ ] Reconciler recovers a deleted schedule
- [ ] DLQ + alarms + dashboard deployed
- [ ] `npm run smoke` green against `dev`
- [ ] `cdk diff` shows no wildcard IAM actions other than the documented `scheduler:ListSchedules`
