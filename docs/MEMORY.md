# Memory — shared project brain

The single place for **context, decisions, assumptions, open questions and learnings**. Humans and AI assistants: read this before starting a task; append to it when you decide or learn something. Newest entries at the top of each section. Keep entries short and dated (IST).

---

## 1. Context in 60 seconds
- **Event:** WeMakeDevs × AWS Winter Hacks 2026 — online, India, 17–20 Dec 2026. Form closes **midnight IST Sun 20 Dec**. Teams of 1–4, students in India.
- **Problem picked:** *Fog Mode* — two-leg train trip, first train late in fog → warn if the connection is at risk + suggest next service. Hard part: *when* to alert with patchy updates and variable platform-change time.
- **Our product:** *Ouroboros* — confidence-aware connection watcher with Fog Replay. See `PRD.md`.
- **Judging:** Idea & impact · Built on AWS (mandatory for prizes) · Design & usability · Execution (working > complete) · 3-min recorded video (no live demo).
- **Submission:** public repo + YouTube video ≤ 3 min + writeup (problem, build, where AWS fits, **AI tools used**).
- **Prizes:** 1st USD 3,000 credits; 2nd–8th USD 1,000 credits each. Separate Amazon interview fast-track for top 10 students (2027/2028 grads).
- **Competition:** a GitHub search on 19 Dec found **10+ public "fog-mode" repos** from other teams, most with the same 4 services and SNS email. → We must win on **the engine's honesty (staleness, both-trains-late, personal walk time, hysteresis), the UX, and the video**, not on the service list.

## 2. Team (fill in)
| Person | Name | GitHub | Owns (see PHASES.md §0) |
|---|---|---|---|
| P1 (lead) | Atul | Atul1242 | AWS account + backend, freeze, submission |
| P2 | Harish | Harish-bit0 | Core engine + data, then pure backend pieces, scenario QA, README, writeup |
| P3 | Chaitanya | ShelarChaitanya | Web UI, frontend stack, hallway test, video |

## 3. Decision log (ADRs)
Format: **ADR-NNN — title** · date · status · context → decision → consequences.

**ADR-014 — Local mode as the demo fallback** · 20 Dec 12:40 · Accepted
Context: two Free-plan accounts (ours and Harish's) are both locked by organization SCPs, and the AWS team couldn't be reached in time. Decision: `npm run local:api` runs the **same** api/evaluator/notifier handlers in one Node process (`LOCAL_MODE=1`), with in-process stand-ins for EventBridge Scheduler (timers), the event bus (async call), SNS email (terminal + `local-outbox/*.txt`) and DynamoDB (in-memory copy of the single-table design, or DynamoDB Local via `DYNAMODB_ENDPOINT`). The CDK stacks are unchanged and were proven on real AWS on 20 Dec 00:45 (Scheduler chain + SNS publish). Consequence: the demo runs anywhere with Node; deploying to AWS is one `cdk deploy` once an account is unblocked. The rules judge local and deployed builds equally.

**ADR-013 — Move to a fresh Free-plan AWS account** · 20 Dec 12:10 · Superseded by ADR-014 (the new account was locked the same way)
Context: the original account is locked by an organization SCP we can't remove. Decision: redeploy every stack (pure CDK) into a new Free-plan account under profile `ouroboros-new`. Consequence: about 15 min to redeploy; email subscribers must confirm again once.

**ADR-012 — Zero-cost AWS: new account on the Free plan** · 19 Dec 23:15 · Accepted
Context: the team won't pay anything. Decision: a new AWS account on the **Free plan** (no charges possible unless upgraded), USD 100 sign-up credit + up to USD 100 from console activities. No NAT/EC2/RDS; everything serverless and pay-per-request. Never upgrade to Paid. Consequence: if a service turns out to be blocked on the Free plan, we find out at the first deploy and switch (fallback for Scheduler: ADR-003 sweeper rule).

**ADR-011 — Replay-only for v1 (team of 3)** · 19 Dec 22:50 · Accepted
Context: 3 people, ~22 h left, timeline already ~5 h behind. Decision: skip the live-data spike (0.8) and live provider (2.12). Form-created trips are LIVE but schedule-only, with an honest "live feed not connected yet" note; Fog Replay demonstrates the engine. Consequence: saves ~2 h on the critical path; the provider adapter interface stays, so live data is a roadmap item.

**ADR-010 — Same-origin `/api` behind CloudFront** · 19 Dec · Accepted
Context: the frontend needs the API URL and the API needs the frontend origin for CORS, which creates a cross-stack cycle. Decision: every API route lives under `/api/*`; CloudFront proxies `/api/*` to API Gateway (no caching) and serves the SPA from S3; in dev, Vite proxies `/api` to `VITE_API_PROXY_TARGET`. Consequence: no CORS in production, no build-time API URL, one origin to share. SPA fallback uses a CloudFront Function (not `errorResponses`, which would also rewrite API 404s).

**ADR-009 — Project and repo name: Ouroboros** · 19 Dec · Accepted
Context: team chose the name. Decision: product, repo (`Atul1242/Ouroboros`) and AWS resource prefix (`ouroboros-<stage>-…`) all use *Ouroboros*. Story for the video: the serpent holding its own tail = the evaluator that schedules its own next check via EventBridge Scheduler. The lead's local folder is still named `pakad-fog-mode` (harmless).

**ADR-008 — Poll trip API every 15 s (3 s in replay)** · 19 Dec · Accepted
Context: need live-ish UI. Decision: React Query polling. Consequence: simple; small cost; WebSockets is roadmap.

**ADR-007 — Frontend on S3 + CloudFront via CDK** · 19 Dec · Accepted
Context: one-command deploy. Alternative Amplify Hosting is equivalent; switch if CDK frontend stack fights us. Local build is acceptable to judges as last resort.

**ADR-006 — No user accounts** · 19 Dec · Accepted
Context: 60-second onboarding target. Decision: ULID trip id + view token + edit token (hashed). Consequence: lose cross-device "my trips" list — fine for v1.

**ADR-005 — Replay provider first; live provider optional** · 19 Dec · Accepted
Context: no official free Indian Railways live API; scraping NTES is a ToS/legal risk. Decision: deterministic `ReplayProvider` is first-class and labelled "Simulated"; `RailRadarProvider` only if a legal key works by Phase 2. Consequence: demo is reliable and honest; we explain the adapter in the video.

**ADR-004 — Email alerts via SNS (no SMS in v1)** · 19 Dec · Accepted
Context: SNS SMS to India needs TRAI DLT entity + template registration. Decision: SNS email with per-trip filter policy. Consequence: email confirmation step; SMS = config + registration later.

**ADR-003 — EventBridge Scheduler (per-trip, self-rescheduling) + 5-min reconciler rule** · 19 Dec · Accepted
Context: need adaptive evaluation cadence. Decision: evaluator creates its next one-time schedule (`ActionAfterCompletion: DELETE`) via SDK at runtime; reconciler rule as safety net. Fallback if Scheduler blocks us > 60 min: single `rate(1 minute)` rule sweeper over GSI1. Note: one community post claims CloudFormation lacked `ActionAfterCompletion` on `AWS::Scheduler::Schedule` — irrelevant because we create schedules with the SDK, not CFN.

**ADR-002 — AWS CDK (TypeScript) for IaC** · 19 Dec · Accepted

**ADR-001 — TypeScript end-to-end, npm workspaces monorepo, Node 24 (`nodejs24.x`, arm64)** · 19 Dec · Accepted
Context: Node 24 installed locally; Lambda supports `nodejs24.x` since Nov 2025. One language for web, Lambda, CDK, shared contracts.

## 4. Assumptions (validate or kill)
| # | Assumption | How to validate | Status |
|---|---|---|---|
| AS-1 | Users accept email alerts (vs SMS/WhatsApp) for a hackathon v1 | ask 3 friends | open |
| AS-2 | Heuristic constants in PRD §6.3 produce sensible states for all 4 scenarios | scenario tests | open |
| AS-3 | Walk time at NDLS 12–20 min with luggage | ask anyone who's changed trains at NDLS; adjust station profile | open |
| AS-4 | Open-Meteo `visibility` is available for North India hourly | one real call in Phase 2 | open |
| AS-5 | SNS email confirmation won't confuse viewers | show it once in the video | open |
| AS-6 | Judges value honest simulation over flaky "live" data | — (bet) | accepted |

## 5. Open questions
- [x] Final product name → **Ouroboros** (ADR-009).
- [ ] Licence for the public repo — MIT? (team decision before going public)
- [ ] Who owns the AWS account and pays if credits run out? (keep budget alarm)
- [ ] Will we attempt the RailRadar spike (Phase 0.8)? Who?
- [ ] Hindi copy: anyone fluent willing to review strings?

## 6. Parking lot (good ideas, NOT for v1)
- WhatsApp / SMS (DLT) channel as another EventBridge rule target
- PNR import to auto-fill legs
- Different-station interchanges (NDLS ↔ NZM / ANVT) with metro/auto time
- Learn delay growth from logged observations (DynamoDB → S3 → Athena) instead of heuristic constants
- "Wait or switch?" recommendation with ticket-cost awareness
- Crowd-sourced "platform announced" reports from users at the station
- Station walk-time map per platform pair
- Amazon Bedrock to turn the "why" into a friendly voice note in Hindi (only if it doesn't distract from the core)

## 7. Learnings / gotchas (append as you hit them)
- *(20 Dec 14:00)* Extras built: **Open-Meteo** visibility for LIVE trips (4 route points, 30-min cache in DynamoDB / memory, `null` → moderate fog), **reconciler** (5-min rule; skips paused replays; restarts with a new seq so it can't fork a chain), **observability** (4 Lambda error alarms + DLQ alarm → ops SNS topic `-c opsEmail=...`, log-based metrics EvaluationsRun / AlertsSent / SchedulesRecovered, dashboard `Ouroboros-<stage>`). End-to-end API audit: all 4 scenarios match their expectations and stop as DONE; 24 edge cases pass.
- *(20 Dec)* The trip view now carries `replay: {speed, paused}`; speed buttons also resume. Email confirmation is cached on the trip once true.
- *(20 Dec 12:00)* **The original AWS account is blocked.** It was created *inside* an AWS Organization whose SCP (IDs in `docs/private/aws.md`) now denies Lambda, DynamoDB writes, SNS, EventBridge, Scheduler, S3, CloudFormation and API Gateway. Nobody can sign in to the management account, so we're moving to a fresh Free-plan account (ADR-013). **Sign up only through "Create an AWS account".**
- *(20 Dec)* Replay story tuning (P2's engine; constants unchanged): **fog-classic** leg 1 arrives 15:20 +100 (a 15:05 arrival counts as CONNECTED under the "arrived ≤ departed" override) and gains reports at 14:00/14:30/15:00, so DATA_QUIET doesn't fire during LIKELY_MISSED. **gone-quiet** 12:30 report is +45 and the post-silence report is at 13:45, so WATCH + the data-quiet window are reachable. **recovery** 12:00 report is +63, so it peaks at AT_RISK and not LIKELY_MISSED. Playbook test #3's key is `#2` for WATCH, AT_RISK, AT_RISK; the test uses ON_TRACK, WATCH, AT_RISK, AT_RISK → `#3`.
- *(20 Dec)* The web keeps replay speed/paused state locally (`TripViewResponse` doesn't carry it), and finds second trains by loading each train's detail (fine for the ~10-train demo catalog). Both are roadmap items.
- *(20 Dec 00:45)* **Backend pipeline live on `dev`** (stub engine): API → DynamoDB → EventBridge Scheduler (one-time, self-deleting) → evaluator → custom bus → rule → notifier → SNS. **EventBridge Scheduler, custom buses, SNS and SQS all work on the Free plan.** Zero errors, DLQ empty.
- *(20 Dec)* At **30× replay** each wake-up jumps 30–60 virtual minutes (Scheduler's 1-minute floor), so a state like AT_RISK can be skipped. **Use 10× for the demo video**, plus the `+5 min` step button for precise moments.
- *(20 Dec)* SNS email subscribers get nothing until they click **Confirm subscription** in AWS's email (check spam). Confirm the demo inbox before recording.
- *(20 Dec)* **For P2:** to switch the backend to the real engine, change `services/functions/src/engine.ts` to re-export from `@ouroboros/core` (signatures in the phase-1 playbook); point `services/functions/src/catalog.ts` at the seed timetable and replace `stubs/scenarios.ts` with `@ouroboros/data` scenarios. `email/render.ts` is yours to polish (task 4.4).
- *(19 Dec 23:45)* **M0 reached.** AWS account on the **Free plan** (confirmed via `aws freetier get-account-plan-state`: `FREE`, USD 100 credit). Budgets, CDK bootstrap, DynamoDB, Lambda (Node 24 arm64) and HTTP API all work on the Free plan. EventBridge Scheduler, SNS and CloudFront are still to be confirmed in Phase 2/3.
- *(19 Dec)* CDK prints `AI agent detected` on stderr when run by an assistant; it's informational, not an error.
- *(19 Dec)* TypeScript is pinned to **~6.0** — `latest` is 7.x, but typescript-eslint 8.x only supports `<6.1`. Don't bump without checking.
- *(19 Dec)* `infra` is a **CommonJS** package (no `"type": "module"`) because aws-cdk-lib is CJS; every other workspace is ESM. Lambdas are bundled to ESM (`index.mjs`) with a `createRequire` banner.
- *(19 Dec)* Internal packages export TypeScript source directly (`exports: ./src/index.ts`); Vite, Vitest and esbuild compile them — no build step for packages.
- *(19 Dec)* npm 11 warns that esbuild's install script isn't in `allowScripts`; bundling still works (platform binary comes from optional deps).
- *(19 Dec)* First CDK synth in a test takes ~8 s (cold aws-cdk-lib load) → infra `testTimeout` is 30 s.
- *(19 Dec)* AWS CLI and CDK are not installed on the lead's laptop yet — Phase 0.4.
- EventBridge Scheduler `at()` expressions are UTC unless `ScheduleExpressionTimezone` is set; minimum granularity 1 minute.
- SNS email is **plain text** — design emails as text.
- Open-Meteo free tier is non-commercial and needs CC BY 4.0 attribution (footer).

## 8. AI tools used (required in writeup — keep updated)
| Tool | Used for | By |
|---|---|---|
| Claude Code (Claude Opus) | research, PRD/architecture/plan docs, repo setup | lead |
| Antigravity (Gemini) | P3 repo analysis, UI/a11y polish, local verification, GitHub PR guidance | Chaitanya (P3) |

## 9. Research sources
- Hackathon overview & rules: https://www.wemakedevs.org/aws/winter · https://www.wemakedevs.org/aws/winter/rules · https://www.wemakedevs.org/aws/rules
- Fog delay news (Dec 2025): The Week 22 Dec 2025; AIR (newsonair.gov.in) 23 & 28–30 Dec 2025; Asianet (up to 8 h delays)
- Indian Railways data: datameet/railways (CC0, stations + older schedules) · RailRadar docs (railradar.in/docs, vendor claims free tier) · no official NTES API
- Weather: open-meteo.com (free non-commercial, CC BY 4.0, hourly visibility)
- AWS: EventBridge Scheduler delete-after-completion (AWS Compute Blog, 2023) · Lambda Node.js 24 runtime (Nov 2025) · SNS/End User Messaging India DLT requirements (AWS docs)

## 10. Changelog of planning docs
- 19 Dec 2026 ~22:50 IST — Re-planned for a team of 3 (PHASES.md §0): roles P1/P2/P3, hour-by-hour plan, rebased milestones (M1 Sun 11:00, M2 Sun 14:00), cuts, ADR-011.
- 19 Dec 2026 ~17:30 IST — PHASES.md became an overview + status board + dependency map; step-by-step playbooks added in `docs/playbooks/` (phase 0–5). ADR-010 (`/api` same-origin). Email stop link replaced by SNS's built-in unsubscribe link.
- 19 Dec 2026 ~16:30 IST — v1.0 of PRD, ARCHITECTURE, RULES, PHASES, DESIGN, MEMORY created.

---

## 11. 🔒 Private details
Account ID, API URLs and alert emails live in **`docs/private/aws.md`**, which is gitignored, so they never enter git history. Ask the lead for a copy. Nothing private goes in this file.
