# Ouroboros: never lose your connection, even in fog

> WeMakeDevs × AWS **Winter Hacks 2026** · Problem statement: **Fog Mode**
>
> ▶️ **Try it in your browser:** https://atul1242.github.io/Ouroboros/ (browser demo, simulated data) · 🎬 **Demo video:** _link coming soon_ · 📄 **Writeup:** [docs/WRITEUP.md](docs/WRITEUP.md)

You're taking two trains home for winter break, and the first one is running late in North Indian fog. Will you make the second? **Ouroboros** watches both legs of your trip and works out the *real* chance you'll make the connection. It allows for patchy train updates, the fog ahead, and how long *you* need to change platforms. It emails you (and your family) at the last useful moment, with the next trains you could still take.

## What it does
- **Add a trip in under a minute, no sign-up:** pick two trains; it suggests the change station with the most connections, shows your gap, and asks whether you're carrying luggage.
- **A live chance of connecting, with the reason:** "At risk · 55%: first train 55 min late, last heard 13 min ago, thick fog ahead, 20 min walk at New Delhi."
- **One calm email when it matters**, plus your next 3 trains. No spam: escalations are confirmed, alerts never repeat, and there's one "back on track".
- **Fog Replay:** watch a whole foggy journey in two minutes (four stories, clearly labelled *Simulated*).

## The hard part: deciding *when* to alert
1. **Bad news counts at once; good news must be fresh.** A late first train counts immediately. A late *second* train (which helps you) only counts if it was reported in the last 20 minutes, and it's discounted.
2. **Silence widens uncertainty.** The longer a train hasn't reported, the less sure we are, so the chance falls honestly. If it goes quiet near the change, we say so.
3. **Fog compounds.** Forecast visibility along the rest of the route (Open-Meteo) adds expected delay and uncertainty.
4. **Walking time is personal:** station size × your profile, plus extra minutes until the platform is announced.
5. **Alert once, at the right time:** confirm escalations, cool down, cap per trip, deduplicate with a conditional DynamoDB write.

The **both-late** replay shows why: fog delays *both* trains, a naive "delay > buffer" rule would raise a false alarm, and Ouroboros stays calm.

## Built on AWS
Every check on a trip **schedules its own next check** (the serpent eating its own tail), more often as the change gets close.

```mermaid
flowchart LR
  W[Web app<br/>S3 + CloudFront] -->|/api/*| A[API Gateway<br/>HTTP API]
  A --> L1[λ api]
  L1 --> D[(DynamoDB<br/>single table)]
  L1 --> S[EventBridge Scheduler]
  S -->|at time T| E[λ evaluator<br/>risk engine]
  E -->|schedules next check| S
  E --> D
  E -->|ConnectionRiskChanged| B[EventBridge bus]
  B --> N[λ notifier]
  N --> SNS[Amazon SNS<br/>email]
  R[EventBridge rule<br/>every 5 min] --> RC[λ reconciler] --> E
  E -. failures .-> Q[(SQS DLQ)]
  CW[CloudWatch alarms<br/>+ dashboard] -. watches .-> E
```

| Service | Role |
|---|---|
| **Amazon EventBridge Scheduler** | One-time, self-deleting schedule per trip; adaptive cadence |
| **Amazon EventBridge** (bus + rules) | Decouples deciding from notifying; 5-minute safety-net reconciler |
| **AWS Lambda** (Node.js 24, arm64) | `api`, `evaluator`, `notifier`, `reconciler` |
| **Amazon DynamoDB** | Trips, evaluations, exactly-once alerts, weather cache; TTL for privacy |
| **Amazon SNS** | Email alerts, filtered per trip |
| **Amazon API Gateway** (HTTP API) | Public REST API with throttling |
| **Amazon S3 + CloudFront** | Web app + `/api/*` proxy (one origin, no CORS) |
| **Amazon SQS** | Dead-letter queue |
| **Amazon CloudWatch** | Error and DLQ alarms, log-based metrics, dashboard |
| **AWS CDK** (open source) | All infrastructure as tested TypeScript |
| **Powertools for AWS Lambda** (open source) | Structured logging |

**Deployment, honestly:** the stack was deployed to AWS (ap-south-1) and verified end to end on 20 Dec 2026 at 00:02 IST: EventBridge Scheduler woke the evaluator five times on its own, and SNS sent the alert emails. `scripts/aws-proof.ps1` prints that run from CloudWatch Logs. On deadline day our Free-plan AWS accounts were restricted by an organization policy we couldn't lift in time, so the demo runs in **local mode**: the *same* Lambda handlers in one Node process, with in-process stand-ins for Scheduler, the event bus and SNS. `cdk deploy` puts it back on AWS unchanged.

## Browser demo (GitHub Pages)
**https://atul1242.github.io/Ouroboros/** runs the *real* engine and the four Fog Replay stories entirely in your browser (`VITE_DEMO_MODE`): the same API calls are answered in-page, the Scheduler loop is replayed check by check, and alert emails land in an on-page **Demo inbox** instead of SNS. Tests check that every story gives exactly the same alerts and ending as the backend. It's published by `.github/workflows/pages.yml` on every push to `main`.

## Run it locally (no AWS account needed)
Requires **Node 24** (`.nvmrc`).
```bash
npm ci
npm run local:api      # terminal 1: API + scheduler + event bus + email outbox on http://localhost:3001
```
Terminal 2: point the web app at the API, then start it.
```bash
echo VITE_API_PROXY_TARGET=http://localhost:3001 > apps/web/.env.local     # macOS / Linux / Git Bash
npm run dev            # http://localhost:5173 → "Try Fog Replay"
```
On Windows PowerShell, create the env file with:
```powershell
Set-Content -Path apps/web/.env.local -Value "VITE_API_PROXY_TARGET=http://localhost:3001" -Encoding utf8
```
Alert emails print in terminal 1 and are saved in `local-outbox/`. `npm run simulate -- fog-classic` prints the engine's decision at every step of a story.

## Deploy to AWS
```bash
npm run build -w @ouroboros/web
cd infra && npx cdk bootstrap --profile <profile>
npx cdk deploy --all -c stage=demo -c opsEmail=<you@example.com> --profile <profile>
```
Then set `appUrl` for the stage in `infra/lib/config.ts` to the `SiteUrl` output (so emails link to the site) and deploy once more. Everything is serverless and pay-per-request; it fits the AWS Free Tier.

## Tests and checks
```bash
npm run check          # format, lint, typecheck, 170 tests, cdk synth (same as CI)
```
The four Fog Replay stories run as tests in two step modes, and through the real API path.

## Repo layout
| Path | What |
|---|---|
| `packages/core` | Pure TypeScript engine: risk model, alert policy, cadence, alternatives, simulator (no AWS imports) |
| `packages/contracts` | zod schemas for the API and EventBridge events, shared by web and Lambdas |
| `packages/data` | Illustrative timetable (99xxx trains), 16 stations, 4 Fog Replay scenarios |
| `services/functions` | Lambda handlers + adapters (DynamoDB, Scheduler, EventBridge, SNS, Open-Meteo) + local mode |
| `infra` | AWS CDK app: Data, Backend (incl. observability), Frontend stacks |
| `apps/web` | React 19 + Vite + Tailwind v4 web app |
| `docs` | PRD, architecture, rules, phases + playbooks, design, decisions, writeup, video script |

## Data honesty
- Indian Railways has no official free live API, so delays in Fog Replay are **simulated** (always labelled). The engine has a provider slot for a live feed (roadmap: RailRadar's free tier).
- Train numbers **99xxx** and their times are **illustrative**.

## Credits
- Station coordinates: [datameet/railways](https://github.com/datameet/railways) (CC0)
- Weather/visibility: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0)
- Icons: [Lucide](https://lucide.dev/) (ISC) · Font: [Inter](https://rsms.me/inter/) (OFL)
- AWS CDK (Apache-2.0) · Powertools for AWS Lambda (MIT-0)
- AI coding tools used: see [docs/WRITEUP.md](docs/WRITEUP.md#ai-tools-we-used)

## Team
Atul (AWS + backend) · Harish (engine + data) · Chaitanya (web + video)

## License
[MIT](LICENSE)
