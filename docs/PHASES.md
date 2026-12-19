# Phases — build plan and timeline

**Now:** Sat 19 Dec 2026, ~15:30 IST · **Form closes:** Sun 20 Dec, midnight IST · **Our submit target:** Sun 20 Dec **21:00 IST** (3 h buffer).

Roles (see `RULES.md` §3): **A** = core engine & data · **B** = AWS backend & infra · **C** = web UI · **D** = QA, scenarios, demo video, writeup. With fewer people, merge roles: 3 people → D's work split between A and C; 2 people → A+D and B+C.

```
Sat 19 Dec                              Sun 20 Dec
15:30  18:00      23:59   02:00  08:00     12:00     18:00   21:00  23:59
  |P0|---P1 core-----|                                   |        |
  |  |---P2 AWS backend-------|                          |        |
  |  |---P3 web UI (mocks)--------|--- P3 wire to API ---|        |
  |  |              M1      sleep    |--P4 integrate & harden-----|FREEZE
  |  |                                          |--P5 video & writeup--|SUBMIT
```

Milestones:
- **M0 — Skeleton (Sat 18:00):** repo builds, CI green, AWS bootstrapped, `GET /health` deployed.
- **M1 — Heartbeat (Sat 23:59):** a replay trip created by `curl` → EventBridge Scheduler runs evaluator → state changes → **real SNS email arrives**. *This is the most important milestone. If it slips, everything else waits.*
- **M2 — Usable (Sun 12:00):** UI creates a trip and shows live status, why panel, alternatives; all 4 scenarios behave correctly on `dev`.
- **M3 — Freeze (Sun 18:00):** `demo` stage deployed from tag `v1.0-submission`.
- **M4 — Submitted (Sun 21:00):** public repo, YouTube video, writeup, form submitted.

---

## Phase 0 — Setup (Sat 15:30 → 18:00) · everyone
| # | Task | Owner | Done when |
|---|---|---|---|
| 0.1 | Every member registered on WeMakeDevs + AWS Builder Center profile with student verification started | all | screenshots in team chat |
| 0.2 | Repo created (private), teammates added as collaborators, branch protection on `main` (PR + 1 review + CI) | lead | teammates can push branches |
| 0.3 | AWS account ready, credits applied, **Budget alarms USD 5 / 20**, IAM Identity Center or IAM users with MFA for each member, region `ap-south-1` | B | `aws sts get-caller-identity` works for each member |
| 0.4 | Install AWS CLI v2; `npx cdk --version`; `npx cdk bootstrap aws://<acct>/ap-south-1` | B | bootstrap stack exists |
| 0.5 | Monorepo scaffold: npm workspaces, TS configs, ESLint/Prettier, Vitest, `apps/web` (Vite React TS + Tailwind), `packages/{core,data,contracts}`, `services/functions`, `infra` | A + C | `npm ci && npm run build && npm test` green |
| 0.6 | CI workflow `.github/workflows/ci.yml` (lint, typecheck, test, cdk synth) | B | green check on first PR |
| 0.7 | CDK skeleton: Data stack (table + GSI + TTL), Backend stack with `api` λ + HTTP API `/health` | B | `curl $API/health` → 200 on `dev` |
| 0.8 | Spike (time-box 45 min): can we get a RailRadar (or other legal) key and one live response? | D | yes → note in MEMORY; no → replay-only, move on |
| 0.9 | Agree contracts v0 (`packages/contracts`: Trip, Assessment, API DTOs) | B + C | merged |

**Exit:** M0.

---

## Phase 1 — Core engine + data (Sat 18:00 → 23:00) · A (+ D for scenarios)
| # | Task | Done when |
|---|---|---|
| 1.1 | `types.ts`, `config.ts` (all constants from PRD §6.3) | merged |
| 1.2 | `transfer.ts`: station base walk times (NDLS 15, LKO 10, CNB 12, ALD/PRYJ 10, default 8) × profile + platform-unknown penalty | tests |
| 1.3 | `fog.ts`: visibility → fogLevel, growth | tests |
| 1.4 | `riskEngine.ts` → `assess()` incl. hard overrides, staleness, fresh-good-news rule, reasons[] | ≥ 15 unit tests |
| 1.5 | `alertPolicy.ts` → `decideAlert()` incl. confirmation, cooldown, max 5, back-on-track once, data-quiet once, dedupeKey | ≥ 12 unit tests |
| 1.6 | `cadence.ts` → `nextCheckDelay()`; `clock.ts` → `virtualNow()` | tests |
| 1.7 | `alternatives.ts` → `findAlternatives()` | tests |
| 1.8 | `packages/data`: seed timetable (2–3 corridors through **NDLS**, e.g. Chandigarh→NDLS→Prayagraj, Amritsar→NDLS→Lucknow, plus 3–4 onward trains each for alternatives), station profiles, datameet station coords subset | loaders typed + validated by zod at build |
| 1.9 | 4 replay scenarios (`fog-classic`, `both-late`, `gone-quiet`, `recovery`) | D writes JSON |
| 1.10 | **Scenario tests:** run each scenario minute-by-minute through `assess` + `decideAlert`; assert state sequence + alert kinds/count | all green |

**Exit:** `npm test -w packages/core` green; a CLI script `npm run simulate -- fog-classic` prints the state timeline (nice for the video, too).

---

## Phase 2 — AWS backend (Sat 18:00 → Sun 02:00) · B
| # | Task | Done when |
|---|---|---|
| 2.1 | DynamoDB repository adapter (trip view query, put eval, conditional alert put, obs, weather cache) | handler tests |
| 2.2 | `api` λ: routes from ARCHITECTURE §7, zod validation, token hashing, RFC 7807 errors | `curl` create + get works on `dev` |
| 2.3 | SNS topic + subscribe with filter policy `{tripId:[id]}` on create; masked emails | confirmation email received |
| 2.4 | Scheduler group `ouroboros-<stage>`, scheduler IAM role, `createNextSchedule()` adapter (`at(...)` UTC, `ActionAfterCompletion: DELETE`, flexible window OFF) | schedule visible in console, fires |
| 2.5 | `evaluator` λ: load → provider → weather → assess → persist → decide → PutEvents → reschedule; ReplayProvider wired | logs show state per run |
| 2.6 | EventBridge bus `ouroboros-<stage>-events` + rule → `notifier` λ (idempotent alert put → SNS publish w/ `tripId` attribute) | **M1 email arrives** |
| 2.7 | Open-Meteo adapter (3 s timeout, cache, fallback MODERATE) | unit test + one real call logged |
| 2.8 | Reconciler λ + `rate(5 minutes)` rule + GSI1 query | delete a schedule manually → trip recovers |
| 2.9 | DLQ (SQS) on async invocations; alarms; dashboard (Observability stack) | dashboard visible |
| 2.10 | `POST /replay` (speed/step/pause → sync evaluate) and `POST /evaluate` | step button flow works via curl |
| 2.11 | `scripts/smoke.ts` E2E against `dev` | passes |
| 2.12 | (Only if 0.8 succeeded) `RailRadarProvider` behind `LIVE_PROVIDER` flag | one live trip shows real obs |

**Exit:** M1 by Sat 23:59. If 2.4 fights back for > 60 min → fall back to ADR-003 alternative (1-min rule sweeper) and record it in MEMORY.

---

## Phase 3 — Web UI (Sat 18:00 → Sun 12:00) · C (+ D for copy/QA)
Follow `DESIGN.md`. Build against **MSW mocks** generated from `packages/contracts` until the API is up, then switch base URL.
| # | Task | Done when |
|---|---|---|
| 3.1 | App shell, routing (`/`, `/new`, `/trip/:id`, `/replay`), design tokens, fonts, footer with Open-Meteo + datameet credit | renders on 360 px |
| 3.2 | Home: one-sentence value prop, **Add my trip** primary CTA, **Try Fog Replay** secondary | 5-second test passes |
| 3.3 | Trip form: date, leg 1 train autocomplete → station pickers, interchange auto-filled, leg 2, transfer profile segmented control, email(s); inline validation | create in < 60 s |
| 3.4 | Trip page: status hero (pill + chance + one-line reason), dual-leg timeline, walk chip, freshness chips, Why panel, alerts list, alternatives cards, share/stop | all 6 states + data-quiet render |
| 3.5 | Replay controls bar: play/pause, 10×/30×, +5 min, "Simulated" badge, scenario picker | demo-able |
| 3.6 | "Confirm your email" banner; empty, loading (skeleton), error states | screenshot each |
| 3.7 | Deploy via Frontend stack (S3 + CloudFront) | public HTTPS URL works on a phone |
| 3.8 | (P1) Share link; add another email | — |
| 3.9 | (P2) Hindi toggle; Web Push | only after M2 |

**Exit:** M2 by Sun 12:00.

---

## Phase 4 — Integrate, harden, polish (Sun 08:00 → 18:00) · everyone
| # | Task | Owner |
|---|---|---|
| 4.1 | Run all 4 scenarios end-to-end on `dev`; record expected vs actual in table below | D |
| 4.2 | Hallway test: 1 non-team person creates a trip on their phone without help; time it; fix the top 3 confusions | D + C |
| 4.3 | Accessibility pass (contrast, focus, screen-reader labels for status) | C |
| 4.4 | Email copy review — short, calm, actionable; IST times; unsubscribe link | D |
| 4.5 | Error paths: provider timeout, unknown train, past date, invalid order, API down | B + C |
| 4.6 | Performance: trip GET < 500 ms p95; Lighthouse mobile ≥ 90 perf / ≥ 95 a11y | C |
| 4.7 | README: what, who, architecture diagram, AWS services table, run locally, deploy, credits, AI tools used | D |
| 4.8 | **Code freeze 18:00**, tag `v1.0-submission`, deploy `demo` stage, smoke test | B |

### Scenario acceptance table (fill in during 4.1)
| Scenario | Expected states | Expected alerts | Actual | Pass |
|---|---|---|---|---|
| fog-classic | ON_TRACK → WATCH → AT_RISK → LIKELY_MISSED → MISSED | AT_RISK, LIKELY_MISSED (2) | | |
| both-late | ON_TRACK → WATCH → ON_TRACK/WATCH → CONNECTED | none (0) | | |
| gone-quiet | ON_TRACK → WATCH (+data quiet) → … | DATA_QUIET (1) (+AT_RISK if chance drops) | | |
| recovery | ON_TRACK → AT_RISK → WATCH → ON_TRACK → CONNECTED | AT_RISK, BACK_ON_TRACK (2) | | |

---

## Phase 5 — Demo video, writeup, publish (Sun 15:00 → 21:00) · D leads, everyone reviews

### 5.1 Video script (≤ 3:00 — aim 2:45)
| Time | Shot | Say (short) | Criterion |
|---|---|---|---|
| 0:00–0:20 | Fog footage/photo of a Delhi platform → Aman's two tickets | "Two trains home. Fog. First one's late. Will you make the second?" | 1 Idea |
| 0:20–0:35 | Home → Add trip on a phone frame, done in ~20 s | "Enter both legs. No sign-up." | 3 Usability |
| 0:35–1:20 | Fog Replay `fog-classic` at 30×: status moves Watch → At risk; **email lands** on a real inbox; alternatives shown | "We alert at the last useful moment — and tell you the next train." | 4 Execution |
| 1:20–1:50 | `both-late` and `gone-quiet` quick cuts | "Fog delays both trains — no false alarm. When data goes quiet, we say so." | **The hard part** |
| 1:50–2:30 | Architecture diagram → AWS console: Scheduler schedules, DynamoDB items, EventBridge rule, SNS, CloudWatch dashboard | "EventBridge Scheduler wakes each trip on an adaptive clock; Lambda decides; DynamoDB remembers; EventBridge + SNS tell you." | 2 Built on AWS |
| 2:30–2:45 | Roadmap + team | "Next: live feeds, SMS via DLT, Hindi." | 1 Impact |

Recording rules: 1080p, browser zoom 125%, phone frame for UI, no notifications on screen, a demo inbox pre-confirmed, captions on, music low. Max 2 takes per segment; edit in any editor.

### 5.2 Writeup outline
1. Problem & who it's for (3–4 lines) · 2. What it does (bullets) · 3. The hard part & our engine (short) · 4. Architecture + **where AWS fits** (services table) · 5. Data honesty (replay vs live, sources & licences) · 6. What's next · 7. **AI coding tools used** · 8. Team.

### 5.3 Pre-publication checklist (before making the repo public)
- [ ] `git log -p | grep -iE "AKIA|secret|password|token|apikey"` → nothing real
- [ ] Run `gitleaks detect` (or `npx secretlint "**/*"`) → clean
- [ ] No `.env`, `cdk.context.json` with account IDs, personal emails, phone numbers in tracked files
- [ ] Remove/redact `docs/MEMORY.md` → "Private" section (account IDs, personal contacts) — keep the rest, it shows our process
- [ ] AWS account ID not in README/screenshots (blur in video too)
- [ ] LICENSE file added (MIT suggested — team decision)
- [ ] Credits section complete
- [ ] Repo description, topics (`aws`, `eventbridge`, `lambda`, `dynamodb`, `sns`, `winter-hacks`), demo URL, video link
- [ ] Switch visibility to **public**; open the repo in a signed-out browser

### 5.4 Submission checklist
- [ ] Public repo URL · [ ] YouTube link (public/unlisted, opens signed-out) · [ ] Writeup · [ ] AI tools listed · [ ] All members verified · [ ] Submitted by **21:00 IST** · [ ] Screenshot of confirmation in team chat

### 5.5 After submission (Mon+)
- Keep `demo` stack running until results; then `cdk destroy` dev/demo to save credits.
- Optional: AWS Builder Center article about the engine (good for the Amazon fast-track visibility).

---

## If we fall behind — cut order (cut from the top)
1. P2 items (Hindi, Web Push)
2. Live provider adapter (replay-only is fine and honest)
3. Share link / multiple emails
4. Reconciler (keep the idempotent evaluator; mention reconciler as roadmap)
5. CloudFront hosting → run web locally for the video (rules allow local builds)
**Never cut:** the risk engine, EventBridge-driven evaluations, SNS email, Fog Replay, the video.
