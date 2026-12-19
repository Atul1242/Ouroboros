# Ouroboros — never lose your connection, even in fog

> WeMakeDevs × AWS **Winter Hacks 2026** · Problem statement: **Fog Mode**

You're taking two trains home and the first one is running late in fog. Ouroboros watches both legs of your trip, works out the real chance you'll make the connection (allowing for patchy train updates, fog ahead, and how long *you* take to change platforms), and emails you at the last useful moment with your next train options.

**Status:** 🛠 planning done, build in progress (Phase 0). See [`docs/PHASES.md`](docs/PHASES.md).

## Docs
| Doc | What's inside |
|---|---|
| [PRD](docs/PRD.md) | Problem, personas, user stories, the alert engine spec, scope, risks |
| [Architecture](docs/ARCHITECTURE.md) | AWS design, data model, API, events, security, observability |
| [Rules](docs/RULES.md) | How we work: git, code standards, testing, DoD, hackathon compliance |
| [Phases](docs/PHASES.md) | Hour-by-hour plan, milestones, video script, submission checklist |
| [Design](docs/DESIGN.md) | UX, screens, design tokens, copy, accessibility |
| [Memory](docs/MEMORY.md) | Decisions (ADRs), assumptions, open questions, learnings |

## Built on AWS
EventBridge Scheduler · EventBridge (bus + rules) · Lambda · DynamoDB · SNS · API Gateway · S3 + CloudFront · SQS · CloudWatch · AWS CDK · Powertools for AWS Lambda.

## Quick start (after Phase 0 scaffold lands)
```bash
npm ci
npm test
npm run dev            # web on http://localhost:5173
npx cdk deploy --all -c stage=dev   # needs AWS credentials
```

## Credits
- Station data: [datameet/railways](https://github.com/datameet/railways) (CC0)
- Weather/visibility: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- AI coding tools used: see [docs/MEMORY.md §8](docs/MEMORY.md)
