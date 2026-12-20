# Ouroboros: never lose your connection, even in fog

*WeMakeDevs × AWS Winter Hacks 2026 · Problem statement: Fog Mode*

## The problem
Every December–January, dense fog in North India delays trains by hours (news reports in late December 2025 counted 50+ trains at a time running late into Delhi, some by six to eight hours). Students going home for winter break often travel on **two separate tickets**, because direct trains sell out. If the first train is late, the second ticket is wasted, and you can be stranded at a big junction at night in the cold. Live-status apps show one train at a time. Nobody answers the real question: *given both trains, the platform walk and how old the data is, should I worry, and what do I do?*

## Who it's for
- **Aman, a student** going Chandigarh → New Delhi → Prayagraj for winter break, with a heavy bag and 90 minutes to change trains at a 16-platform station.
- **His parents**, who get the same alerts by email.
- **Elderly or mobility-limited travellers**, who need longer transfer buffers and earlier warnings.

## What it does
- Enter both legs of the trip in under a minute, with no sign-up.
- See a live **chance of making the connection**, with the reason in plain words.
- Get an **email at the last useful moment**, with the next trains you could take, and at most a handful of alerts per trip (Fog Replay today; live trips show status in the app until a live train feed is connected).
- **Fog Replay**: watch a whole foggy journey in about two minutes (four scenarios, clearly labelled as simulated).

## The hard part: deciding *when* to alert
1. **Bad news counts immediately; good news must be fresh.** A reported delay on the first train is used at once. A delay on the second train (which would *help* you) only counts if it was reported in the last 20 minutes, and it's discounted, because trains make up time.
2. **Silence widens uncertainty.** The longer a train hasn't reported, the wider the error band, so the chance falls honestly even when the estimate doesn't change. If data goes quiet near the change, we say so.
3. **Fog compounds.** Low visibility on the remaining route (from Open-Meteo) adds expected delay and extra uncertainty.
4. **Walking time is personal.** Station size × traveller profile (light / luggage / extra time), plus a penalty until the platform is announced.
5. **Alert once, at the right time.** An escalation must be confirmed (two checks in a row, a sudden drop, or the transfer being close). There's a cooldown, a cap per trip, and exactly one "back on track" message. Every alert is deduplicated by a conditional DynamoDB write.

The **both-late** replay shows why this matters: fog delays *both* trains. A naive "delay > buffer" rule would raise a false alarm, while Ouroboros stays calm and you connect.

## How it's built and where AWS fits
Ouroboros is named after the serpent holding its own tail: **every check on your trip schedules the next one.**

| AWS service | What it does in Ouroboros |
|---|---|
| **Amazon EventBridge Scheduler** | One-time, self-deleting schedule per trip. The evaluator schedules its own next run, more often as the transfer gets close or the fog thickens |
| **Amazon EventBridge** (custom bus + rules) | `ConnectionRiskChanged` events decouple deciding from notifying; a 5-minute rule runs the safety-net reconciler that restarts any trip whose schedule was lost |
| **AWS Lambda** (Node.js 24, Graviton) | `api`, `evaluator` (the engine), `notifier`, `reconciler` |
| **Amazon DynamoDB** | Single-table design: trips, legs, evaluations, exactly-once alert records, weather cache, TTL for privacy |
| **Amazon SNS** | Email alerts, filtered to each trip (every trip asks for its own confirmation, so nobody can enrol someone else's address) |
| **Amazon API Gateway** (HTTP API) | Public REST API with throttling |
| **Amazon S3 + CloudFront** | Hosts the web app and proxies `/api/*`, so the browser sees one origin |
| **Amazon SQS** | Dead-letter queue, so no failure is silent |
| **Amazon CloudWatch** | Error alarms on every Lambda and the DLQ, log-based metrics (evaluations, alerts sent, schedules recovered), a dashboard |
| **AWS CDK** (open source) | All infrastructure as typed, tested code |
| **Powertools for AWS Lambda** (open source) | Structured logging |

The risk engine is pure TypeScript with no AWS imports. 170 tests cover it, including the four replay scenarios (also run end to end through the API). Live trips also get forecast visibility along the route from Open-Meteo, cached for 30 minutes.

**Deployment honesty:** the stack was deployed to AWS and verified end to end on 20 Dec 2026 at 00:02 IST. EventBridge Scheduler woke the evaluator five times on its own, and the alerts went through EventBridge to SNS as emails; `scripts/aws-proof.ps1` prints that run from CloudWatch Logs. On the morning of the deadline, our Free-plan AWS accounts were restricted by an organization policy we couldn't remove in time. So the demo runs in **local mode**: the *same* Lambda handlers in one Node process, with in-process stand-ins for Scheduler, the event bus and SNS. `cdk deploy` puts it back on AWS unchanged.

## Try it
- **Browser demo:** https://atul1242.github.io/Ouroboros/ (the real engine and Fog Replay stories run in your browser; alerts appear in an on-page inbox).
- **Run the full app locally:** `npm ci`, `npm run local:api`, `npm run dev` (see README).
- **Deploy to AWS:** `cdk deploy` (see README).

## Data honesty
- Live Indian Railways data has no official free API, so v1 uses **Fog Replay** scenarios. The provider interface is ready for a live feed.
- Train numbers (99xxx) and times are **illustrative**.
- Station coordinates come from datameet/railways (CC0). Weather is from Open-Meteo (CC BY 4.0).

## What's next
Live train feed, SMS via India's DLT registration, Hindi, PNR import, and learning delay growth from logged observations.

## AI tools we used
- **Claude Code** (Anthropic): research, planning docs, scaffolding, backend, engine, web UI, tests and debugging, with every change reviewed by the team.
- **OrionEdits** (Director AI editor): assembling and captioning the demo video from our own recordings and narration.
- **Antigravity** (Gemini): repo analysis, UI and accessibility polish, local verification (Chaitanya).
- *(Harish: add any tools you used.)*

## Team
Atul (P1: AWS + backend) · Harish (P2: engine + data) · Chaitanya (P3: web + video)
