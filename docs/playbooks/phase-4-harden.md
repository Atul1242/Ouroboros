# Phase 4 playbook: Integrate, harden, polish

**Window:** Sun 08:00 → 18:00 IST · **Owner:** everyone (D runs QA) · **Exit gate:** **M3 at 18:00**: `v1.0-submission` tagged, `demo` stage deployed from that tag, smoke test green, video-critical paths bug-free.

Principle: from now on, **fix what a judge would see** in a 3-minute video or a 5-minute poke at the app. Nothing else.

Morning stand-up at 08:00: re-read the status board, decide cuts now (`PHASES.md` §5), assign 4.x tasks.

---

## 4.1 Scenario acceptance on `dev` · D · 45 min
For each scenario, from the UI (Home → Try Fog Replay), at 30×, with the demo inbox subscribed:
1. Note every state shown and every email received (subject + time).
2. Compare against the table and mark pass/fail. Screenshot the trip page at the key moment.
3. Any failure → an issue with the label `scenario`, assigned to A (engine) or B (pipeline). Re-run after the fix.

| Scenario | States must include (in order) | Final | Emails (exact, in order) | Pass |
|---|---|---|---|---|
| fog-classic | ON_TRACK → AT_RISK → LIKELY_MISSED → MISSED | MISSED | AT_RISK, LIKELY_MISSED, MISSED | |
| both-late | ON_TRACK/WATCH only | CONNECTED | none of AT_RISK / LIKELY_MISSED / MISSED | |
| gone-quiet | a state with the data-quiet outline | CONNECTED | DATA_QUIET once (AT_RISK allowed) | |
| recovery | AT_RISK → … → ON_TRACK | CONNECTED | AT_RISK, BACK_ON_TRACK | |

Also check: emails show IST times; the alternatives in the LIKELY_MISSED email match the trip page; no duplicate emails (open the notifier logs and look for `duplicate alert suppressed`, which is fine and expected sometimes).

## 4.2 Hallway test · D + C · 45 min
1. Find **one person outside the team** (a hostel mate or family member). Give them a phone with the CloudFront URL and say only: *"You're going home on two trains. Use this."* Don't help.
2. Time how long it takes to create a trip. Note every hesitation, wrong tap and question, word for word.
3. Then: *"Now try Fog Replay."* Then: *"What does this screen tell you?"* (on an AT_RISK trip). Note if they mention the chance, the reason and the next train.
4. Fix the **top 3** confusions only (usually labels and copy). Record the time and quotes in `MEMORY.md`. They're useful lines for the video ("A first-time user set up a trip in 41 seconds").

## 4.3 Accessibility pass · C · 30 min
- Run **Lighthouse** (Chrome DevTools → Lighthouse → Mobile → Accessibility) on `/`, `/new` and a trip page; target ≥ 95. Fix the flagged contrast and label issues.
- Keyboard only: Tab through the form → submit → trip page → Why → replay bar. Focus must always be visible (lamp ring).
- Screen reader smoke test (NVDA on Windows / VoiceOver on Mac): the status change is announced; icons aren't read as gibberish.
- Zoom 200% and a 320 px width: nothing overlaps or gets cut off.
- Optional: run the `design:accessibility-review` skill on the trip page for a second opinion.

## 4.4 Email copy review · D · 20 min
Trigger each kind once (replay scenarios cover all 5). For each email check: subject ≤ 60 visible characters and starts with the status; first line = outcome; times in IST; the next options are listed; the mode footer is present; it reads calmly. Fix in `services/functions/src/email/render.ts` + snapshots.

## 4.5 Error-path matrix · B + C · 45 min
| Case | How to trigger | Expected |
|---|---|---|
| Unknown train | type `99999` in the form | inline field error, no request sent |
| Legs in the wrong order | change the second train so it leaves before the arrival | submit disabled + reason line |
| Past date | date = yesterday | field error |
| Invalid JSON / extra field | `curl.exe` with a bad body | 400 ProblemDetails |
| Wrong token | open the trip with `?t=wrong` | 403 → ErrorState "This link doesn't work" |
| API down | `VITE_API_PROXY_TARGET` pointing at a dead host | ErrorState + retry, footer "Service unreachable" |
| Provider timeout | set `LIVE_PROVIDER` to an unreachable URL (dev only) | data ages honestly, `ProviderErrors` metric |
| Open-Meteo down | block in a unit test | engine gets `null` → fog level 1, no crash |
| Evaluator throws | force an error via an env flag on dev | async retry ×2 → DLQ message → alarm email |
| Duplicate evaluation | invoke the evaluator twice for one tick | one alert record, one email |
| Lost schedule | delete a pending schedule | reconciler recovers in ≤ 5 min |
Each row: pass/fail + a link to the fix PR.

## 4.6 Performance · C · 20 min
- Lighthouse mobile Performance ≥ 90 on the CloudFront URL.
- JS ≤ 180 KB gzip initial (check the `vite build` output); lazy-load `/dev/components` and `/replay` if needed.
- Trip GET p95 < 500 ms (CloudWatch → API latency metric).
- Fonts are self-hosted (no Google Fonts request). No images on the critical path.

## 4.7 README + architecture image · D · 45 min
README sections, in order:
1. One-line pitch + a GIF (15 s of replay at 30×; record with ScreenToGif or the Claude in Chrome GIF tool)
2. Who it's for and why now (3 lines)
3. **How it decides when to alert** (the hard part): 5 bullets from PRD §6.1 + the CLI simulate screenshot
4. **Architecture**: exported PNG of the ARCHITECTURE §2 diagram (draw.io or the Mermaid live editor) + the "AWS services and why" table
5. Try it: the live URL + "Try Fog Replay"
6. Run locally / deploy (commands from the Phase 0 playbook)
7. Data honesty: replay vs live, sources and licences
8. Roadmap
9. Credits (datameet CC0, Open-Meteo CC BY 4.0, lucide ISC, Inter OFL) + **AI tools used**
10. Team
Keep any account IDs out of screenshots.

## 4.8 Freeze → **M3** · B · 30 min (at 18:00 sharp)
```powershell
git checkout main
git pull
npm ci
npm run check
git tag -a v1.0-submission -m "Winter Hacks 2026 submission"
git push origin v1.0-submission
npm run build -w @ouroboros/web
cd infra
npx cdk deploy --all -c stage=demo --profile ouroboros-dev
```
Then:
1. Set `APP_URL` for `demo` to its CloudFront URL (Phase 3 §3.7 note) and redeploy if it changed.
2. Subscribe the demo inbox to a `demo` replay trip and confirm it.
3. `API_URL=<demo api> DEMO_EMAIL=<inbox> npm run smoke` → green.
4. Post "M3 ✅ <demo CloudFront URL>" in chat.
5. **After freeze:** only fixes for bugs visible in the video, plus docs. Each one needs its own PR and a re-tag (`v1.0.1-submission`) + redeploy + smoke.

---

## Phase 4 exit checklist
- [ ] 4.1 all four scenarios pass on `dev` (table filled)
- [ ] 4.2 hallway test done, top-3 fixes merged, time recorded
- [ ] 4.3 a11y ≥ 95 on 3 pages
- [ ] 4.5 matrix filled; no red rows on video paths
- [ ] 4.7 README complete
- [ ] 4.8 tag pushed, `demo` deployed, smoke green
