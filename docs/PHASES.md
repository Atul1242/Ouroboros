# Phases: build plan, status board and dependencies

**Plan written:** Sat 19 Dec 2026, 16:30 IST · **Re-planned for a team of 3:** Sat 19 Dec, 22:50 IST (see §0) · **Form closes:** Sun 20 Dec, midnight IST · **Our submit target:** Sun 20 Dec **21:30 IST** · **Code freeze:** Sun 20 Dec **18:00 IST**

This file is the **overview**. Each phase has a step-by-step **playbook** with exact files, function signatures, test cases, commands and "done when" checks:

| Phase | Playbook | Window (IST) | Lead |
|---|---|---|---|
| 0: Setup | [playbooks/phase-0-setup.md](playbooks/phase-0-setup.md) | Sat 15:30 → 18:00 | Lead + B |
| 1: Core engine + data | [playbooks/phase-1-core.md](playbooks/phase-1-core.md) | Sat 18:00 → 23:30 | A (+ D) |
| 2: AWS backend | [playbooks/phase-2-backend.md](playbooks/phase-2-backend.md) | Sat 18:00 → Sun 02:00 | B |
| 3: Web UI | [playbooks/phase-3-web.md](playbooks/phase-3-web.md) | Sat 18:00 → Sun 12:00 | C (+ D) |
| 4: Integrate & harden | [playbooks/phase-4-harden.md](playbooks/phase-4-harden.md) | Sun 08:00 → 18:00 | everyone |
| 5: Video, writeup, ship | [playbooks/phase-5-ship.md](playbooks/phase-5-ship.md) | Sun 15:00 → 21:00 | D (+ everyone) |

**Roles** (`RULES.md` §3): **A** = core engine & data · **B** = AWS backend & infra · **C** = web UI · **D** = QA, scenarios, video, writeup.
**We are 3 → §0 below is the plan we follow.** In the status board, read **B = P1**, **A = P2**, **C = P3**; D's tasks are assigned in §0.3.

---

## 0. Team-of-3 plan (re-planned Sat 22:50 IST: the original timeline slipped ~5 h)

### 0.1 Who does what
| Person | Owns | Why this split |
|---|---|---|
| **P1: Atul (lead)** | AWS account + **backend** (Phase 0 AWS tasks, Phase 2), freeze/deploy, going public, submission | Holds the AWS account; the backend is the critical path (M1), so the person with access drives it |
| **P2** | **Core engine + data** (Phase 1), then backend pieces that are pure code: email rendering, Open-Meteo adapter, reconciler, smoke script, then scenario QA + README + writeup | The engine is self-contained and testable without AWS; once it's done (~03:00) P2 takes load off P1 |
| **P3** | **Web UI** (Phase 3) on mocks, then the frontend CDK stack, then hallway test, accessibility, and **video recording + editing** | UI and video are both about what the judges see; one person keeps them consistent |

Every person works only in their own folders (P1: `services/`, `infra/`; P2: `packages/core`, `packages/data`, `scripts/`, `services/functions/src/email` + `adapters/openMeteo.ts` by agreement; P3: `apps/web`, `infra/lib/frontend-stack.ts`). `packages/contracts` changes: announce in chat first, tiny PRs.

### 0.2 Hour-by-hour (IST)
| Time | P1: Atul (AWS + backend) | P2 (engine + data) | P3 (web + video) |
|---|---|---|---|
| **Sat 23:00–00:00** | 0.2 add P2/P3 as collaborators · 0.3 AWS account, MFA, budgets · 0.4 CLI + bootstrap · 0.7b deploy `/api/health` → **M0** | clone, `npm ci`, `npm run check` · 1.1 math · 1.3 fog · 1.2 transfer | clone, `npm run check` · 3.1 React Query + MSW mocks + routes |
| **Sun 00:00–03:00** | 2.0 deps · 2.1 Dynamo repo · 2.4 Scheduler · stub engine · start 2.2 API | 1.8 timetable · 1.4 `assess()` · 1.5 `decideAlert()` · 1.6 cadence → tell P1 "engine merged" | 3.2 components (`/dev/components`) · 3.4 trip page on mocks |
| **03:00–08:00** | 😴 sleep | 😴 sleep | 😴 sleep |
| **08:00–11:00** | 2.2 API · 2.3 SNS · 2.5 evaluator (real engine) · 2.6 bus + notifier → **M1 (11:00)** | 1.9 scenarios · 1.10 simulate + scenario tests · 1.7 alternatives · email `render.ts` (hand to P1) | 3.3 form · 3.5 replay picker + bar · 3.6 states |
| **11:00–14:00** | 2.10 replay routes end-to-end · deploy · help P3 wire up | 2.7 Open-Meteo adapter · 2.8 reconciler · 2.11 smoke script | 3.7 frontend stack (CloudFront + `/api` proxy) · 3.8 real API → **M2 (14:00)** |
| **14:00–18:00** | 4.5 error paths (backend rows) · fixes · **4.8 freeze 18:00 → M3** | 4.1 scenario acceptance on `dev` · constant tuning · 4.7 README · 5.2 writeup draft | 4.2 hallway test · 4.3 a11y · top-3 fixes · record UI clips for the video as soon as M2 is reached |
| **18:00–21:30** | AWS console clips · 5.3 scrub + go public · **5.4 submit (21:30) → M4** | CLI `simulate` clip · finish writeup (+ AI tools list) · proof-read everything | 5.1 assemble + edit + upload video (≤ 3:00), check it plays signed-out |

### 0.3 Rebased milestones (they replace the times in §2)
**M0** Sun 00:00 ✅ · **M1** Sun 11:00 (pipeline ✅ Sun 00:45 with the stub engine; inbox delivery waits on the SNS confirmation click) · **M2** Sun 14:00 · **M3** freeze Sun 18:00 (unchanged) · **M4** submit Sun 21:30, hard stop 23:30.
D's tasks for a team of 3: 0.1 → everyone · 1.8, 1.9, 4.1, 4.4, 4.7, 5.2 → **P2** · 3.6 copy, 4.2, 5.1 → **P3** · 2.11 → **P2** · 3.7 → **P3**.

### 0.4 Cuts for a team of 3 (decided now, so nobody spends time on them)
- ✂️ 0.8 live-data spike and 2.12 live provider → **replay-only** (ADR-005 already allows it). The "Add my trip" form still creates a live trip showing the schedule, with an honest note: "Live train feed not connected yet; try Fog Replay to see alerts in action."
- ✂️ 2.9 → one alarm on Lambda errors only; show CloudWatch Logs in the video instead of a dashboard.
- ✂️ 3.9 share link / extra emails, 3.10 Hindi / Web Push, 4.6 beyond a single Lighthouse run.
- Next to cut if M1 slips past 12:00: 2.8 reconciler → then 3.7 (record the video from local dev).

### 0.5 How we go fast
1. **Never wait on each other.** Contracts are already merged; P3 builds on MSW mocks, P1 builds on the stub engine, and P2 needs no AWS at all.
2. **Use the playbooks as prompts.** In Claude Code (or any AI assistant) inside the repo: *"Read CLAUDE.md and docs/playbooks/phase-1-core.md. Implement task 1.4 exactly as specified, including all listed tests. Run npm run check, then commit on a branch and open a PR."* Then **read the diff** before merging.
3. **Two parallel lanes per person when tasks don't share files** (e.g. P2: engine in one session, timetable JSON in another; P3: components in one, form in another). Use separate git worktrees or branches; never two sessions on the same file.
4. **Tiny PRs, merged within 15 minutes.** CI is the gate; any free teammate reviews. Rebase on `main` before merging.
5. **Fixed check-ins only** (5 min in chat): 00:00, 03:00, 08:00, 11:00, 14:00, 18:00. Format in §6. Outside those, message only when blocked.
6. **Blocked 30 min → ask. 60 min → cut** (§5 cut order) and write it in `MEMORY.md`.
7. **Sleep 03:00–08:00 is part of the plan.** Tired commits break `main`, and the video needs clear heads.

---

## 1. Timeline

```
Sat 19 Dec                                      Sun 20 Dec
15:30  18:00        23:30   02:00     08:00        12:00          18:00   21:00  23:59
  |-P0-|                                                            |       |
  |    |--P1 core (A)----|                                          |       |
  |    |--P2 AWS backend (B)---------|                              |       |
  |    |--P3 web UI on mocks (C)-----|  sleep  |--P3 wire to API----|       |
  |    |              M1 ◆ (23:59)                  M2 ◆ (12:00)              |
  |    |                                   |--P4 integrate & harden--◆ M3 FREEZE
  |    |                                                    |--P5 video & writeup--◆ M4 SUBMIT
```

**Sleep plan:** everyone sleeps at least 5 hours. Suggested: A and C sleep 00:30→06:30, B sleeps 02:30→08:00, D sleeps 23:30→06:00 (D is fresh for QA and the video on Sunday).

## 2. Milestones (go / no-go gates)
| ◆ | When | Gate: all must be true | If missed |
|---|---|---|---|
| **M0 Skeleton** | ~~Sat 18:00~~ **Sun 00:00** | Scaffold merged ✅ · CI green ✅ · AWS account + budgets · `GET /api/health` answers on the deployed `dev` stage | Keep coding locally; B and the lead finish AWS setup in parallel. Don't block A or C. |
| **M1 Heartbeat** | ~~Sat 23:59~~ **Sun 11:00** | A replay trip created by `curl` → EventBridge Scheduler runs the evaluator → state changes → **a real SNS email arrives** | **Top priority.** Everyone helps B. Use the fallback sweeper (ADR-003) if Scheduler is the blocker. |
| **M2 Usable** | ~~Sun 12:00~~ **Sun 14:00** | The UI creates a trip, shows status, why panel and alternatives on `dev`. All 4 scenarios behave as specified. | Cut P1/P2 items now (cut order §5). |
| **M3 Freeze** | Sun 18:00 | `v1.0-submission` tagged, `demo` stage deployed, smoke test green | Freeze anyway; record the video with what works. |
| **M4 Submitted** | ~~Sun 21:00~~ **Sun 21:30** | Public repo, YouTube video, writeup, form submitted, screenshot in team chat | Hard stop 23:30. Submit whatever exists. |

---

## 3. Status board
Update this table whenever you start or finish a task (small docs commits straight to `main` are fine).
Legend: ✅ done · 🟡 in progress · ⬜ not started · ⛔ blocked · ✂️ cut

| ID | Task | Owner | Est | Depends on | Status |
|---|---|---|---|---|---|
| 0.1 | Everyone registered + student verification started | all | 15m | none | ⬜ |
| 0.2 | Collaborators added, team table filled | lead | 10m | none | ⬜ |
| 0.3 | AWS account, MFA, budgets, team access | lead/B | 40m | none | ✅ |
| 0.4 | AWS CLI v2 + profile + `cdk bootstrap` | B | 20m | 0.3 | ✅ |
| 0.5 | Monorepo scaffold | A+C | n/a | none | ✅ |
| 0.6 | CI workflow | B | n/a | 0.5 | ✅ |
| 0.7 | CDK Data + Backend stacks, `/health` Lambda | B | n/a | 0.5 | ✅ |
| 0.7b | First deploy to `dev`, `curl /api/health` | B | 20m | 0.4 | ✅ |
| 0.8 | Live-data spike (RailRadar), time-boxed | D | 45m | none | ✂️ (team of 3) |
| 0.9 | Contracts v0 | B+C | n/a | 0.5 | ✅ |
| 1.1 | `math.ts` normal CDF + helpers | A | 20m | 0.5 | ✅ |
| 1.2 | `transfer.ts` walk time | A | 20m | 1.1 | ✅ |
| 1.3 | `fog.ts` visibility → level | A | 15m | none | ✅ |
| 1.4 | `riskEngine.ts` `assess()` | A | 90m | 1.1–1.3 | ✅ |
| 1.5 | `alertPolicy.ts` `decideAlert()` | A | 75m | 1.4 types | ✅ |
| 1.6 | `cadence.ts` `nextCheckDelayMin()` | A | 15m | 1.4 types | ✅ |
| 1.7 | `alternatives.ts` | A | 40m | 1.1, 1.8 | ✅ |
| 1.8 | Seed timetable + loader | D | 60m | none | ✅ |
| 1.9 | 4 replay scenarios (JSON) | D | 60m | 1.8 | ✅ |
| 1.10 | `simulate()` + scenario tests + CLI | A+D | 45m | 1.4, 1.5, 1.9 | ✅ |
| 2.1 | AWS SDK deps, keys, Dynamo repository | B | 60m | 0.7 | ✅ |
| 2.2 | API routes (trips CRUD, catalog, tokens) | B | 90m | 2.1, 1.8 (stub ok) | ✅ |
| 2.3 | SNS topic + email subscribe w/ filter policy | B | 30m | 2.2 | ✅ |
| 2.4 | Scheduler group, role, `scheduleNextCheck()` | B | 45m | 2.1 | ✅ |
| 2.5 | Evaluator Lambda | B | 60m | 2.4, 1.4–1.6 (stub until merged) | ✅ |
| 2.6 | Event bus + rule + notifier Lambda (**M1**) | B | 60m | 2.3, 2.5 | ✅ |
| 2.7 | Open-Meteo adapter + cache | **P2** | 30m | 2.1 | ⬜ |
| 2.8 | Reconciler Lambda + 5-min rule | **P2** | 30m | 2.5 | ⬜ |
| 2.9 | DLQ, alarms, dashboard (Observability stack) | B | 40m | 2.6 | ⬜ |
| 2.10 | Replay controls + force-evaluate routes | B | 30m | 2.5 | ✅ |
| 2.11 | `scripts/smoke.ts` E2E | **P2** | 30m | 2.6, 2.10 | ⬜ |
| 2.12 | Live provider (only if 0.8 succeeded) | B/A | 60m | 0.8, 2.5 | ✂️ (team of 3) |
| 3.1 | Router, React Query, MSW mocks, `/api` proxy | C | 45m | 0.9 | ✅ |
| 3.2 | Shared components (pill, chips, skeleton…) | C | 60m | 3.1 | ✅ |
| 3.3 | New-trip form | C | 90m | 3.2, catalog mock | ✅ |
| 3.4 | Trip page (hero, timeline, why, alts, alerts) | C | 120m | 3.2 | ✅ |
| 3.5 | Fog Replay picker + replay bar | C | 45m | 3.4 | ✅ |
| 3.6 | Empty, loading, error, confirm-email states | C+D | 30m | 3.4 | ✅ |
| 3.7 | Frontend stack (S3 + CloudFront + `/api/*` proxy) | **P3** | 45m | 2.2 | ✅ |
| 3.8 | Switch mocks → real API on `dev` (**M2**) | C | 30m | 2.6, 3.7 | ⬜ |
| 3.9 | P1: share link, add email | C | 30m | 3.8 | ⬜ |
| 3.10 | P2: Hindi, Web Push | C | n/a | M2 | ⬜ |
| 4.1 | Scenario acceptance on `dev` | D | 45m | M2 | ⬜ |
| 4.2 | Hallway test + fixes | D+C | 45m | M2 | ⬜ |
| 4.3 | Accessibility pass | C | 30m | M2 | ⬜ |
| 4.4 | Email copy review | D | 20m | 2.6 | ⬜ |
| 4.5 | Error-path matrix | B+C | 45m | M2 | ⬜ |
| 4.6 | Performance + Lighthouse | C | 20m | 3.7 | ⬜ |
| 4.7 | README + architecture image | D | 45m | none | ⬜ |
| 4.8 | Freeze: tag, deploy `demo`, smoke (**M3**) | B | 30m | all P0 | ⬜ |
| 5.1 | Record + edit video | D (+all) | 2h | M3 | ⬜ |
| 5.2 | Writeup | D | 45m | none | ⬜ |
| 5.3 | Pre-publication scrub, go public | lead | 30m | M3 | ⬜ |
| 5.4 | Submit form (**M4**) | lead | 15m | 5.1–5.3 | ⬜ |

---

## 4. Dependency map and stubs

```mermaid
flowchart LR
  subgraph A[Core: A]
    T1[1.1 math] --> T2[1.2 transfer]
    T3[1.3 fog] --> T4[1.4 assess]
    T1 --> T4
    T2 --> T4
    T4 --> T5[1.5 decideAlert]
    T4 --> T6[1.6 cadence]
    T5 --> T10[1.10 scenario tests]
  end
  subgraph D[Data: D]
    T8[1.8 timetable] --> T9[1.9 scenarios] --> T10
    T8 --> T7[1.7 alternatives]
  end
  subgraph B[AWS: B]
    B1[2.1 repo] --> B2[2.2 API] --> B3[2.3 SNS]
    B1 --> B4[2.4 scheduler] --> B5[2.5 evaluator] --> B6[2.6 notifier ◆M1]
    B3 --> B6
  end
  subgraph C[Web: C]
    C1[3.1 shell+mocks] --> C3[3.3 form] --> C8[3.8 real API ◆M2]
    C1 --> C4[3.4 trip page] --> C8
  end
  T4 -.stub until merged.-> B5
  T5 -.stub until merged.-> B5
  T8 -.catalog.-> B2
  B2 -.contract.-> C1
  B6 --> C8
```

**Stubs let nobody wait on anybody:**
| Waiting on | Use this until it lands | Who writes the stub |
|---|---|---|
| `assess()` / `decideAlert()` (1.4 / 1.5) | `services/functions/src/stubs/engine.ts`: returns a fixed `WATCH` assessment and `{ send: true, kind: 'AT_RISK' }` on the 3rd call, so the M1 email path can be tested | B (10 min) |
| Seed timetable (1.8) | 2 hard-coded trains in the API catalog route | B |
| Real API (2.x) | MSW handlers in `apps/web/src/mocks/` with fixtures typed by `@ouroboros/contracts` | C |
| Scenarios (1.9) | `fog-classic` drafted first (D), the other three follow | D |

**Merge order that keeps `main` green:** 1.1–1.3 → 1.8 → 1.4 → 1.5/1.6 → 1.9 → 1.10. In parallel: 2.1 → 2.4 → 2.2 → 2.3 → 2.5 (stub) → 2.6 → swap stub for real engine → 2.7 → 2.8 → 2.10 → 2.9. In parallel: 3.1 → 3.2 → 3.4 → 3.3 → 3.5 → 3.6 → 3.7 → 3.8.

**Critical path:** 0.3 → 0.4 → 0.7b → 2.1 → 2.4 → 2.5 → 2.6 (M1) → 3.8 (M2) → 4.8 (M3) → 5.1 → 5.4 (M4). AWS access is the first link: do 0.3 now.

---

## 5. If we fall behind: cut order (cut from the top)
1. P2 items: Hindi, Web Push (3.10)
2. Live provider (2.12). Replay-only is fine and honest.
3. Share link / multiple emails (3.9)
4. Observability stack beyond one alarm (2.9). Show CloudWatch Logs in the video instead.
5. Reconciler (2.8). Keep the idempotent evaluator and mention the reconciler as roadmap.
6. CloudFront hosting (3.7). Run the web app locally for the video; the rules allow local builds.

**Never cut:** the risk engine, EventBridge-driven evaluations, SNS email, Fog Replay, the video.

## 6. Phase boundary stand-up (5 minutes, in team chat)
At 18:00, 23:30, 08:00, 12:00 and 18:00 each person posts:
```
Done: <task ids>   Next: <task ids>   Blocked: <what / who can unblock>   Status board updated: yes/no
```
