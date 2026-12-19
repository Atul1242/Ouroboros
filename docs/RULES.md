# Rules — how we work

These rules exist so four people (and their AI assistants) can ship one working product in ~30 hours without stepping on each other. **If a rule blocks shipping, say so in the team chat and we change the rule here — don't silently ignore it.**

---

## 0. The five non-negotiables
1. **Working beats complete.** One P0 feature end-to-end on AWS beats five half-done features. (Judging criterion 4.)
2. **`main` is always deployable.** Never push broken code to `main`. Never force-push `main`.
3. **No secrets in git. Ever.** Not in code, not in docs, not in commit history. If one leaks: rotate it first, then tell the team.
4. **The core stays pure.** `packages/core` imports nothing from AWS, React or Node I/O.
5. **Honesty in the product and the video.** Simulated data is labelled simulated. Heuristic numbers are called heuristic. AI tools used are listed in the writeup (hackathon rule).

---

## 1. Hackathon compliance (from the official rules, Dec 2026)
- [ ] All code written **during the event** (17–20 Dec). No copying old projects. Commit history must show it.
- [ ] Third-party code/data is **credited with a compatible licence** (README → Credits). Includes: datameet (CC0), Open-Meteo (CC BY 4.0 — attribution required in UI footer), any icon set, any snippet.
- [ ] Repo is **public** at submission time.
- [ ] Video ≤ **3:00**, on **YouTube** (public or unlisted), opens in a signed-out browser, and **shows AWS on screen** (console / architecture), not only in the writeup.
- [ ] Writeup covers **problem, build, where AWS fits**, and **lists AI coding tools used**.
- [ ] Every team member registered individually; student verification done on AWS Builder Center.
- [ ] One submission per team, before **midnight IST, Sun 20 Dec** (we target 21:00 IST).

---

## 2. Git workflow
- **Trunk-based with short-lived branches.** Branch from `main`, merge back within hours, not days.
- Branch names: `feat/<area>-<short>` · `fix/<area>-<short>` · `chore/...` · `docs/...`
  e.g. `feat/core-alert-policy`, `feat/web-trip-page`, `fix/fn-scheduler-time`.
- **Conventional Commits**: `feat(core): add staleness term to sigma` · `fix(web): status pill contrast` · `docs: update phases`. Scopes: `core, data, contracts, fn, infra, web, docs, ci`.
- Small commits. Commit messages in English, present tense.
- **Pull requests** to `main` for everything except `docs/*` typo fixes.
  - 1 approval required (any teammate). For `packages/core` changes, the core owner reviews.
  - CI must be green (lint, typecheck, test, cdk synth).
  - Use the PR template. Include a screenshot/GIF for UI changes.
  - **Squash merge**, delete branch.
- Rebase on `main` before merging if behind. Resolve conflicts locally, not in the GitHub UI, for code files.
- Tags: `v0.1-skeleton`, `v0.5-e2e`, `v1.0-submission` (the commit judged).

## 3. Ownership (CODEOWNERS-style; adjust names in `MEMORY.md`)
| Area | Owner | Backup |
|---|---|---|
| `packages/core`, `packages/data` (engine, scenarios) | **Dev A** | Dev B |
| `services/functions`, `infra` (AWS) | **Dev B** | Dev A |
| `apps/web` (UI) | **Dev C** | Dev D |
| `packages/contracts` | Dev B (API) + Dev C (UI) jointly | — |
| Demo video, writeup, README, test scenarios, QA | **Dev D** | everyone |
Owners decide in their area; cross-area changes need the owner's review.

---

## 4. Code standards
### TypeScript
- `strict: true`, `noUncheckedIndexedAccess: true`. No `any` (use `unknown` + zod/narrowing). No `// @ts-ignore` without a comment explaining why.
- ESM everywhere. Node 24 locally and in Lambda.
- **Time:** store and transmit **UTC ISO-8601**; convert to IST (`Asia/Kolkata`) only in the UI and emails. Never `new Date()` inside `packages/core` — pass `now` in (testability, replay).
- **Money/time math:** minutes as integers where possible; round only for display.
- Prefer small pure functions; functions > 60 lines need a reason.
- Names: `camelCase` vars/functions, `PascalCase` types/components, `SCREAMING_SNAKE` constants, file names `camelCase.ts` / `PascalCase.tsx` for components.
- No default exports (except React lazy routes if needed).
- Errors: throw typed errors in adapters (`ProviderError`, `NotFoundError`, `ValidationError`); map to HTTP in one place (`api` handler).

### Formatting & lint
- Prettier (2 spaces, single quotes, trailing commas, 100 cols) + ESLint (typescript-eslint recommended, react-hooks). Run `npm run lint:fix` before pushing.

### React (apps/web)
- Function components + hooks. State: React Query for server state, `useState`/`useReducer` for local. No Redux.
- Tailwind with design tokens from `DESIGN.md` (no ad-hoc hex values in components).
- Every interactive element: accessible name, visible focus ring, 44 px target.
- Copy lives in `apps/web/src/copy/en.ts` (and `hi.ts` if we get there) — no hard-coded user-facing strings in components.

### Lambda (services/functions)
- Handlers are thin: parse → call core/adapters → map result. Business rules belong in `core`.
- Use Powertools Logger/Metrics/Tracer. **Never `console.log`** in Lambda code.
- Always log `tripId` and the alert decision reason.
- Timeouts on every outbound call (3 s). No unbounded retries.
- AWS SDK v3 clients created **outside** the handler (connection reuse).

### Infrastructure (infra)
- Everything in CDK. **No console clicking** for app resources. (Exceptions: account creation, budget alarm, SNS email confirmation, SSM secrets values.)
- Every resource name includes the stage: `ouroboros-<stage>-...`.
- `RemovalPolicy.DESTROY` for dev; `RETAIN` for the `demo` table.
- Least-privilege grants via CDK `grant*` methods; no `*` actions or resources in hand-written policies.
- Tag all resources: `project=ouroboros`, `stage=<stage>`, `owner=team`.

---

## 5. Testing rules
| Layer | Tool | Must-have |
|---|---|---|
| `core` | Vitest | Unit tests for every exported function; **the 4 replay scenarios run as tests** with expected state sequence + alert count. Coverage target 90% lines for `core`. |
| `functions` | Vitest + `aws-sdk-client-mock` | Each handler: happy path + one failure path; notifier idempotency test |
| `infra` | CDK assertions | Snapshot-free fine-grained assertions: table has TTL, GSI1 exists, scheduler role can only invoke evaluator |
| `web` | Vitest + Testing Library | Trip form validation; status pill renders every state with text + icon |
| E2E | `scripts/smoke.ts` | Against deployed stage: create replay trip → step clock → assert state + alert record exists |

- A bug fix comes with a test that fails before the fix.
- Tests never call real AWS or real HTTP (except the smoke script).
- Don't change engine constants without updating scenario expectations **and** noting why in `MEMORY.md`.

---

## 6. Definition of Done (per task)
- [ ] Works end-to-end in `dev` stage (or locally for pure core work)
- [ ] Tests added/updated and green in CI
- [ ] Lint + typecheck clean
- [ ] No secrets, no `console.log`, no commented-out code blocks
- [ ] Docs updated if behaviour/contract changed (`ARCHITECTURE.md`, `contracts`, `MEMORY.md`)
- [ ] UI: checked at 360 px and 1280 px, keyboard-only, and in the "data quiet" + error states
- [ ] PR reviewed and squash-merged

---

## 7. Security & privacy rules
- AWS credentials only via `aws configure sso` or named profiles on your machine. **Never** paste keys into chat, code, issues or AI prompts.
- Use your own IAM user/role with MFA; root account only for billing setup.
- Third-party API keys → SSM Parameter Store (SecureString), read at cold start.
- Don't log full emails or tokens. Mask (`a***@gmail.com`).
- Use test/team inboxes for demos, not personal emails of friends without asking.
- Before making the repo public: run the **pre-publication checklist** in `PHASES.md` §Phase 5.

## 8. AI-assistant rules (Claude Code, Copilot, ChatGPT, etc.)
- AI is a teammate, not an owner: **you** are accountable for every line you merge. Read it, run it, test it.
- Give the assistant `CLAUDE.md` + the relevant doc section as context; ask it to follow `RULES.md`.
- Don't let it invent APIs or AWS features — verify against official docs.
- Never paste secrets, credentials or teammates' personal data into a prompt.
- Log which tools you used in `MEMORY.md` → "AI tools used" (needed for the writeup).

## 9. Communication
- One team chat channel (WhatsApp/Discord). Pin: repo link, deployed URLs, current phase, who owns what.
- **Stand-ups (5 min)** at each phase boundary (see `PHASES.md`): what's done, what's next, what's blocked.
- Blocked > 30 min → ask. Blocked > 60 min → cut scope (move to Parking lot in `MEMORY.md`).
- Decisions that change the PRD/architecture → write them in `MEMORY.md` → Decision log **before** coding them.
- Sleep is a feature. Nobody codes 30 hours straight; tired commits break `main`.

## 10. Scope control
- The P0 list in `PRD.md` §4 is **frozen**. New ideas go to `MEMORY.md` → Parking lot.
- A P1/P2 item starts only after all P0 items are working on the `dev` stage.
- **Code freeze: Sun 20 Dec 18:00 IST.** After freeze: only fixes for bugs visible in the demo, docs, and video.
