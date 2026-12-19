# Phase 5 playbook: Video, writeup, go public, submit

**Window:** Sun 15:00 → 21:00 IST (writeup and script can start earlier) · **Owner:** D leads, lead submits · **Exit gate:** **M4 at 21:00**: form submitted with a public repo, a YouTube link (≤ 3:00) and the writeup. Hard stop 23:30.

Judging reminder: there is **no live demo**. The video is what the judges see. It must show **what it does, who it's for, and where AWS fits**, with AWS **on screen**.

---

## 5.1 Demo video · D (+ everyone) · ~2 h

### 5.1.1 Prepare (Sun 15:00, 20 min)
- **Script** below, read aloud once with a timer; cut words until it fits in 2:45.
- **Accounts and data:** use the `demo` stage; the demo inbox is open in a separate browser profile with confirmed subscriptions; pre-create nothing (we create it live on screen).
- **Screen:** 1920×1080, browser zoom 125%, bookmarks bar hidden, notifications off (Windows Focus / macOS Do Not Disturb), a clean desktop, and no AWS account ID visible (crop or blur in the edit).
- **Phone frame:** record the mobile flow with Chrome DevTools device mode (iPhone 12 Pro / Pixel 7), or a real phone via screen mirroring.
- **Tools:** OBS Studio or the Windows Game Bar (Win+Alt+R) to record; edit in Clipchamp/DaVinci Resolve/CapCut, or with the **OrionEdits** tools available in Claude (captions, pause trimming).
- **Audio:** a quiet room, a phone or headset mic, one person narrates. Captions on (judges may watch muted).

### 5.1.2 Script (target 2:45, hard limit 3:00)
| Time | On screen | Narration (keep it this short) | Criterion |
|---|---|---|---|
| 0:00–0:15 | Fog photo or stock clip of a Delhi platform → two ticket cards: CDG→NDLS 13:40, NDLS→PRYJ 15:10 | "Winter break. Two trains home. Thick fog, and the first train is late. Will you make the second one?" | Idea |
| 0:15–0:30 | Home page in a phone frame → "Add my trip" → form filled in ~15 s (speed up 2×) | "Enter both trains. No sign-up. Tell us if you're carrying luggage." | Usability |
| 0:30–1:15 | Try Fog Replay → fog-classic at 30×; the status moves Watch → **At risk**; cut to the demo inbox: the **email arrives**; back: the Why sheet opens; the next trains are listed | "Ouroboros watches both trains. When your connection is really at risk, and not before, you get an email with the reason and your next train." | Execution |
| 1:15–1:45 | Split screen: both-late (no alert, "your second train is late too") · gone-quiet ("No update for 34 min") | "Fog delays both trains, so we don't cry wolf. And when a train goes quiet, we say so, instead of pretending." | **The hard part** |
| 1:45–2:25 | Architecture diagram (animated highlight) → console: EventBridge Scheduler schedules list, DynamoDB items, EventBridge rule, SNS topic, CloudWatch dashboard | "Every check schedules the next one with EventBridge Scheduler, like the serpent holding its own tail. It checks more often as your transfer gets close. Lambda runs the engine, DynamoDB remembers, EventBridge and SNS deliver the alert. All deployed with AWS CDK." | Built on AWS |
| 2:25–2:45 | Roadmap card + team names + repo URL | "Next: live train feeds, SMS, Hindi. We're <team>. Thanks for watching." | Impact |

### 5.1.3 Record (Sun 16:00–17:30)
- Record **each row as a separate clip**; max 2 takes each.
- Record the console clips **after** a replay run, so the schedules, items and metrics are populated.
- Keep the raw clips out of git (`*.mp4` is gitignored).

### 5.1.4 Edit and upload (Sun 18:00–19:30)
1. Assemble the clips; add captions; music low (royalty-free) or none.
2. Check the length is **≤ 3:00** (aim 2:45). Export 1080p MP4.
3. Upload to YouTube as **Unlisted** (or Public). Title: `Ouroboros: Fog Mode | WeMakeDevs × AWS Winter Hacks 2026`. Description: the one-line pitch, the repo URL, the AWS services list.
4. **Open the link in a signed-out/incognito browser** and play it through. (A rule requirement.)

## 5.2 Writeup · D · 45 min (can start Sun 12:00)
File `docs/WRITEUP.md` (also paste it into the form). Template:
```markdown
# Ouroboros: never lose your connection, even in fog
## The problem
(3–4 lines: two separate tickets, North Indian fog, patchy updates, the stranded-at-a-junction cost.)
## Who it's for
(Aman the student + parents + elderly travellers; why this season.)
## What it does
- Enter both legs in under a minute, no sign-up
- Live chance of making the connection, with the reason
- Email at the last useful moment + your next trains
- Fog Replay: watch a whole foggy journey in two minutes
## The hard part: when to alert
(5 bullets: bad news immediately / good news must be fresh; silence widens uncertainty; fog compounds; walk time is personal; confirmation + cooldown + one "back on track".)
## How it's built and where AWS fits
(Diagram + the services table from ARCHITECTURE §2. Mention CDK + Powertools as AWS open-source tools.)
## Data honesty
(Replay scenarios vs live data; sources and licences; times are illustrative.)
## What's next
## AI tools we used
(From MEMORY.md §8: tool, what for, who.)
## Team
```

## 5.3 Pre-publication scrub → public · lead · 30 min (Sun 19:30)
1. **Secrets scan** (Docker is installed):
   ```powershell
   docker run --rm -v "${PWD}:/repo" zricethezav/gitleaks:latest detect --source /repo --verbose
   ```
   Must report no leaks. Also skim `git log -p` for anything personal.
2. **Delete `docs/MEMORY.md` §11 (PRIVATE)**: account ID, API URLs that reveal the account, personal emails. Search for anything else: `git grep -nE "[0-9]{12}|@gmail\.com|asatu"`.
3. **History check:** if anything private was ever committed, **rotate it first**, then rewrite history (`git filter-repo`) *before* going public. Ask the team before rewriting.
4. **LICENSE**: the team picks (MIT suggested) → add a `LICENSE` file.
5. **Repo metadata:**
   ```powershell
   gh repo edit Atul1242/Ouroboros --description "Fog Mode: confidence-aware train connection alerts on AWS (WeMakeDevs x AWS Winter Hacks 2026)" --homepage "<demo CloudFront URL>" --add-topic aws,eventbridge,lambda,dynamodb,sns,aws-cdk,winter-hacks
   ```
6. **Go public:**
   ```powershell
   gh repo edit Atul1242/Ouroboros --visibility public --accept-visibility-change-consequences
   ```
7. Open the repo in a signed-out browser: README renders, the GIF plays, the links work.
8. **Now enable branch protection** on `main` (Settings → Branches/Rulesets: require PR + 1 review + status check `check`).

## 5.4 Submit → **M4** · lead · 15 min (by 21:00)
- [ ] All members registered; student verification started or done
- [ ] Public repo URL
- [ ] YouTube URL, plays signed-out, ≤ 3:00, shows the AWS console
- [ ] Writeup pasted, with the **AI tools used** section
- [ ] Deployed URL (optional but nice)
- [ ] Submitted via the hackathon form on the Winter Hacks page **once per team**
- [ ] Screenshot of the confirmation in the team chat

## 5.5 After submission
- Keep the `demo` stack running until results; `cdk destroy` the `dev` stack now to save credits.
- Don't push to `main` after the deadline unless the rules allow it (judging may look at the commit dates).
- Optional: an AWS Builder Center article about the alert engine.
