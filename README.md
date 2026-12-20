# Ouroboros — never lose your connection, even in fog

> WeMakeDevs × AWS **Winter Hacks 2026** · Problem statement: **Fog Mode**

You're taking two trains home and the first one is running late in fog. Ouroboros watches both legs of your trip, works out the real chance you'll make the connection (allowing for patchy train updates, fog ahead, and how long *you* take to change platforms), and emails you at the last useful moment with your next train options.

**Status:** feature-complete; runs locally (`npm run local:api` + `npm run dev`) and deploys to AWS with CDK. Previously: Phase 0 scaffold done (monorepo, contracts v0, `/health` Lambda, CDK Data + Backend stacks, web shell, CI). Next: Phase 1–3 in parallel. See [`docs/PHASES.md`](docs/PHASES.md).

## Docs
| Doc | What's inside |
|---|---|
| [PRD](docs/PRD.md) | Problem, personas, user stories, the alert engine spec, scope, risks |
| [Architecture](docs/ARCHITECTURE.md) | AWS design, data model, API, events, security, observability |
| [Rules](docs/RULES.md) | How we work: git, code standards, testing, DoD, hackathon compliance |
| [Phases](docs/PHASES.md) | Timeline, milestones, **status board**, dependency map, cut order |
| [Playbooks](docs/playbooks/) | Step-by-step guide per phase: files, signatures, test cases, commands, done-when |
| [Design](docs/DESIGN.md) | UX, screens, design tokens, copy, accessibility |
| [Memory](docs/MEMORY.md) | Decisions (ADRs), assumptions, open questions, learnings |

## Built on AWS
EventBridge Scheduler · EventBridge (bus + rules) · Lambda · DynamoDB · SNS · API Gateway · S3 + CloudFront · SQS · CloudWatch · AWS CDK · Powertools for AWS Lambda.

## Quick start (local, no AWS account needed)
Requires Node 24 (`.nvmrc`).
```bash
npm ci
npm run local:api      # terminal 1: API + scheduler + event bus + email outbox on http://localhost:3001
# terminal 2: point the web app at it, then start it
echo VITE_API_PROXY_TARGET=http://localhost:3001 > apps/web/.env.local
npm run dev            # http://localhost:5173 → "Try Fog Replay"
```
Alert emails appear in terminal 1 and as files in `local-outbox/`. `npm run simulate -- fog-classic` prints the engine's decisions for a scenario.

## Deploy to AWS
```bash
npm run build -w @ouroboros/web
cd infra && npx cdk deploy --all -c stage=dev --profile <your-profile>
```
Creates DynamoDB, 3 Lambdas, EventBridge Scheduler + bus + rule, SNS, SQS, API Gateway, S3 + CloudFront. Details: `docs/playbooks/phase-0-setup.md`.

## Checks
```bash
npm run check          # format, lint, typecheck, 160+ tests, cdk synth (same as CI)
```

## Repo layout
| Path | What |
|---|---|
| `packages/core` | Pure domain: types, engine config, virtual clock (risk engine + alert policy land in Phase 1) |
| `packages/contracts` | zod schemas for the API and EventBridge events, shared by web and Lambdas |
| `packages/data` | Station profiles, seed timetable and Fog Replay scenarios |
| `services/functions` | Lambda handlers (`api` today; evaluator, notifier, reconciler in Phase 2) |
| `infra` | AWS CDK app: `Ouroboros-<stage>-Data`, `Ouroboros-<stage>-Backend` |
| `apps/web` | React 19 + Vite + Tailwind v4 SPA |

## Credits
- Station data: [datameet/railways](https://github.com/datameet/railways) (CC0)
- Weather/visibility: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- AI coding tools used: see [docs/MEMORY.md §8](docs/MEMORY.md)
