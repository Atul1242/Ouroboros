# Phase 3 playbook: Web UI

**Window:** Sat 18:00 → Sun 12:00 IST (sleep in between) · **Owner:** C (+ D for copy and QA) · **Exit gate:** **M2**: on `dev`, a first-time user creates a trip and sees live status, the Why panel and alternatives; Fog Replay runs from the home page.

Read `DESIGN.md` first; it's the spec for every screen. Rules: tokens only (no raw hex), every string in `src/copy/en.ts`, 44 px targets, status always shown as icon + word (never colour alone), every API response parsed with its `@ouroboros/contracts` schema.

Build against **mocks** until the real API is up (task 3.8). The mocks use the same contracts, so the switch is a config change.

---

## 3.1 Plumbing: router, data layer, mocks, `/api` proxy · 45 min
1. Dependencies:
   ```powershell
   npm i -w @ouroboros/web @tanstack/react-query
   npm i -D -w @ouroboros/web msw
   npx msw init apps/web/public --save
   ```
2. **Same-origin API (ADR-010).** The app always calls relative `/api/...`. In dev, Vite proxies it. In `vite.config.ts`:
   ```ts
   server: { port: 5173, strictPort: true,
     proxy: process.env.VITE_API_PROXY_TARGET ? { '/api': { target: process.env.VITE_API_PROXY_TARGET, changeOrigin: true } } : undefined },
   ```
   (Use `loadEnv(mode, process.cwd(), '')` to read `apps/web/.env.local`.) In production, CloudFront routes `/api/*` to API Gateway (3.7).
3. `src/lib/api.ts`: a small `request<T>(path, schema, init?)` that sets `content-type`, adds `x-edit-token` when given, throws a typed `ApiError` built from `ProblemDetails` on non-2xx, and returns `schema.parse(json)`. Functions: `getHealth`, `searchTrains(q)`, `getTrain(no)`, `listScenarios()`, `createTrip(body)`, `getTrip(id, viewToken)`, `replayAction(id, editToken, body)`, `addSubscriber(...)`, `stopTrip(...)`.
4. `src/lib/queries.ts`: React Query hooks:
   - `useTrip(id, viewToken)`: `refetchInterval: (q) => q.state.data?.status !== 'ACTIVE' ? false : q.state.data.mode === 'REPLAY' ? 3000 : 15000`, `refetchOnWindowFocus: true`
   - `useCreateTrip()`, `useReplayAction(id)` (on success: `queryClient.setQueryData(['trip', id], view)`), `useTrainSearch(q)` (enabled when `q.length >= 2`, debounced 200 ms), `useScenarios()`
5. `src/lib/tripStore.ts`: localStorage helpers keyed `ouroboros:trip:<id>` → `{ editToken, viewToken, createdAt }`, plus `listMyTrips()` for a "Your trips" list on Home (P1, optional).
6. **Mocks** `src/mocks/{handlers,fixtures,browser}.ts`: MSW handlers for every route, with fixtures typed as `TripViewResponse` etc. Include one fixture **per risk state** plus a data-quiet one. A tiny in-memory replay mock advances the state on each `step` call. Start the worker in `main.tsx` only when `import.meta.env.VITE_USE_MOCKS === 'true'`.
7. Routes in `App.tsx`: `/`, `/new`, `/trip/:tripId`, `/replay`, `/dev/components` (dev only), `*`.
8. Wrap the app in `QueryClientProvider` (`retry: 1`, `staleTime: 5_000`).

**Done when:** `VITE_USE_MOCKS=true npm run dev` loads `/trip/mock-at-risk` with data from the mock.

## 3.2 Shared components · 60 min
Build these in `src/components/` and show every variant on `/dev/components` (that's also your screenshot page):
| Component | Props (types from contracts/core) | Notes |
|---|---|---|
| `StatusPill` | `state: RiskState; quiet?: boolean; size?: 'md' \| 'lg'` | Icon + word from `src/lib/stateMeta.ts` (DESIGN §4.3). Dashed outline when `quiet`. |
| `ChancePercent` | `p: number` | `42% chance you make it`; count-up animation, off under reduced motion |
| `FreshnessChip` | `minutesAgo: number \| null` | `Last heard: 12 min ago`; 3 dots: ≤ 10 green, ≤ 30 amber, > 30 grey dashed; `null` → "No report yet" |
| `WalkChip` | `walkMin, platformKnown, station` | `🚶 15 min walk` + "platform not announced" hint |
| `LegTimeline` | `legs: [LegView, LegView]; assessment` | Two rows, progress dot, delay badge `+74`, sched → expected times in IST |
| `WhySheet` | `assessment, legs, profile` | Bottom sheet on mobile, side panel ≥ 1024 px; the 5 lines from DESIGN §3.4 |
| `AlternativeCard` | `alt: AlternativeDto` | `12276 dep 16:25 · 91% ✓` |
| `AlertHistory` | `alerts: AlertView[]` | Time, kind, "email ✓" |
| `ReplayBar` | `speed, paused, onAction` | Sticky bottom; ⏯, 10×, 30×, +5 min; `SimulatedBadge` |
| `SegmentedControl` | generic options | For the transfer profile; arrow-key navigation |
| `TrainCombobox` | `value, onChange, filter?` | ARIA combobox pattern; shows `number · name` |
| `StationSelect` | `stops, value, onChange, after?` | Only stops valid for the chosen train and direction |
| `EmailListInput` | `emails, onChange, max=3` | |
| `ConfirmEmailBanner` | `subscribers` | Shown while any email is unconfirmed |
| `EmptyState`, `ErrorState`, `Skeleton`, `Footer` | | `ErrorState` shows `ProblemDetails.title/detail` + retry |

`src/lib/format.ts`: `formatIst(iso) → "14:54"`, `formatIstDate(iso) → "Tue 22 Dec"`, `formatDelay(min) → "+74"`, `formatChance(p) → "42%"`; all via `Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', … })`. Unit-test the formats.

**Done when:** `/dev/components` shows all 6 states + quiet at 360 px and 1280 px, keyboard-navigable.

## 3.3 New-trip form `/new` · 90 min
Layout from DESIGN §3.2: a single scrollable page in 4 sections.
1. **Journey date**: native `<input type="date">`, default tomorrow (IST), min today.
2. **First train**: `TrainCombobox` → `StationSelect` "From" (stops of that train) → `StationSelect` "Change at" (stops **after** From). Show the scheduled arrival as soon as it's chosen.
3. **Second train**: `TrainCombobox` filtered to trains that call at the interchange (`GET /api/catalog/trains/{no}` to check) → "To" (stops after the interchange). Show the scheduled departure and the **gap**: `✓ 90 min to change trains` / `⚠ Only 12 min` / `✖ Leaves before you arrive`.
4. **Transfer profile**: `SegmentedControl`: Travelling light / With luggage (default) / Need extra time.
5. **Alerts**: `EmailListInput` (optional) + helper text "We'll send one confirmation email from AWS."
6. **Submit**: `Start watching my trip →`. Disabled with a reason line until valid. On submit → `createTrip` → save tokens in `tripStore` → navigate to `/trip/:id?t=<viewToken>`.
7. **Validation:** client-side with the same `CreateTripRequestSchema`; map server `ProblemDetails.errors[].path` back to fields; focus the first invalid field; errors linked with `aria-describedby`.
8. **Copy for edge cases:** unknown train ("We couldn't find train 12O46. Check the number: letter O vs zero?"), date in the past, the same train twice.

Tests: happy path (mocked) navigates to the trip page; the gap warning appears; the submit reason line shows for an invalid order; the email limit is 3.
**Done when:** a teammate who hasn't seen it completes the form in < 60 s.

## 3.4 Trip page `/trip/:tripId` · 120 min
Data: `useTrip(id, t)` where `t` comes from the URL `?t=` or `tripStore`. With no token at all → `ErrorState` "This link is missing its access code."
Layout (DESIGN §3.3; two columns ≥ 1024 px):
1. `SimulatedBadge` (REPLAY only)
2. **Hero:** `StatusPill size=lg` + `ChancePercent` + `reasons[0]` + `FreshnessChip` + `[Why?]`. Wrap it in `aria-live="polite"` (assertive for LIKELY_MISSED/MISSED) so a state change is announced.
3. `LegTimeline` + `WalkChip`
4. **Your next options**: `AlternativeCard` × up to 3 (only when severity ≥ AT_RISK, or always on desktop)
5. `AlertHistory`
6. **Actions:** Share (copy view link, P1), Stop watching (confirm dialog → `DELETE` → state STOPPED)
7. `ConfirmEmailBanner` at the top while subscriptions are pending
8. **Loading** → `Skeleton` with the hero shape. **Error** → `ErrorState` with retry. **No assessment yet** → "Checking your trains… first update in about a minute."
9. **Terminal states:** CONNECTED → "You made it" + stop polling. MISSED → the alternatives become the main content.
10. **Motion:** 200 ms cross-fade on state change; respect `prefers-reduced-motion`.

Tests: renders every state fixture with icon + text; quiet outline; the alternatives section is hidden on ON_TRACK at mobile width; polling stops when DONE.

## 3.5 Fog Replay `/replay` + replay bar · 45 min
1. `/replay`: list `useScenarios()` as 4 cards (title + one-line story). One tap → `createTrip({ mode: 'REPLAY', scenarioId, legs from the scenario, journeyDate, emails: [] })` → navigate to the trip page. Optional email field: "Get the alert emails too".
2. On the trip page in REPLAY mode, `ReplayBar` (sticky bottom; a top toolbar on desktop): ⏯ pause/resume · `10×` `30×` · `+5 min` · current virtual time `Sim 12:38`. Every action → `useReplayAction` → the returned view replaces the cache instantly.
3. Home's "Try Fog Replay" goes to `/replay`; for the video, add a direct `/replay?start=fog-classic` that auto-creates.

## 3.6 Empty, error and confirmation states · 30 min (C + D)
Check each one and screenshot it: no trips yet (Home), API unreachable, 404 trip, 403 bad token, unconfirmed email banner, trip STOPPED, trip DONE, provider data quiet. D reviews every string against DESIGN §6 (outcome → reason → action).

## 3.7 Frontend stack: S3 + CloudFront + `/api/*` proxy · 45 min (B or C)
New `infra/lib/frontend-stack.ts` → stack `Ouroboros-<stage>-Frontend`, props `{ config, httpApi }`:
```ts
const bucket = new s3.Bucket(this, 'Site', { blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL, enforceSSL: true,
  removalPolicy: RemovalPolicy.DESTROY, autoDeleteObjects: true });
const spaRewrite = new cloudfront.Function(this, 'SpaRewrite', { code: cloudfront.FunctionCode.fromInline(`
function handler(event) { var r = event.request; if (!r.uri.includes('.')) { r.uri = '/index.html'; } return r; }`) });
const apiDomain = `${props.httpApi.apiId}.execute-api.${this.region}.amazonaws.com`;
const dist = new cloudfront.Distribution(this, 'Cdn', {
  defaultRootObject: 'index.html',
  defaultBehavior: { origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    functionAssociations: [{ function: spaRewrite, eventType: cloudfront.FunctionEventType.VIEWER_REQUEST }] },
  additionalBehaviors: { '/api/*': { origin: new origins.HttpOrigin(apiDomain),
    allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
    cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
    originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY } },
  priceClass: cloudfront.PriceClass.PRICE_CLASS_200, // includes India edge locations
});
new s3deploy.BucketDeployment(this, 'Deploy', { sources: [s3deploy.Source.asset(path.join(REPO_ROOT, 'apps/web/dist'))],
  destinationBucket: bucket, distribution: dist, distributionPaths: ['/*'] });
new CfnOutput(this, 'SiteUrl', { value: `https://${dist.distributionDomainName}` });
```
- **Why a CloudFront Function and not `errorResponses`:** custom error responses apply to the whole distribution and would turn API 404s into `index.html`.
- Deploy order: `npm run build -w @ouroboros/web` → `cd infra; npx cdk deploy --all -c stage=dev --profile ouroboros-dev`.
- Set the notifier's `APP_URL` to the `SiteUrl` (pass the distribution domain into the Backend stack via context or SSM to avoid a cross-stack cycle; simplest: after the first deploy, put the URL in `infra/lib/config.ts` per stage).
- Add CDK assertions: bucket blocks public access; the `/api/*` behaviour uses CachingDisabled.

**Done when:** `https://<cloudfront>/` loads on a phone over mobile data, and `https://<cloudfront>/api/health` returns JSON.

## 3.8 Switch to the real API → **M2** · 30 min
1. Local: `apps/web/.env.local` → `VITE_USE_MOCKS=false`, `VITE_API_PROXY_TARGET=<ApiUrl>`.
2. Walk through: Home → `/new` → create a LIVE trip on tomorrow's date → trip page shows "Checking your trains…" then an assessment.
3. Home → Try Fog Replay → `fog-classic` → 30× → watch WATCH → AT_RISK → LIKELY_MISSED; the alert appears in the history; the email arrives.
4. Fix contract drift if any schema parse fails (the console shows the zod error path).
5. Deploy the frontend (3.7) and repeat step 3 on the CloudFront URL from a phone.
**Done when:** step 5 works. Post "M2 ✅".

## 3.9 P1: Share + extra email · 30 min
Share → `navigator.share` when available, else copy the view link to the clipboard + toast. "Add family email" → `POST /subscribers`.

## 3.10 P2 (only after M2): Hindi, Web Push
Hindi: `src/copy/hi.ts` with the same keys + an EN/हिं toggle stored in localStorage + Noto Sans Devanagari. Web Push: skip unless everything else is done.

---

## Phase 3 exit checklist
- [ ] `/dev/components` screenshot set (360 + 1280) committed to `docs/screenshots/`
- [ ] Form → trip page works on the real API; replay works end-to-end on CloudFront
- [ ] All states, including quiet/error/empty, have been seen
- [ ] Keyboard-only run of form + replay bar
- [ ] Lighthouse mobile run noted (fixes in Phase 4)
- [ ] `npm run check` green
