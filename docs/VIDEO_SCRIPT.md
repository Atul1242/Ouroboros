# Demo video: "Aman's Ninety Minutes"

**Target 2:45 (hard limit 3:00) · 16:9, 1920×1080, 30 fps · YouTube (unlisted) · English narration, burned-in captions**

Logline: *A student going home for winter break has two train tickets and one problem: fog. Ouroboros tells him, early and calmly, whether he'll make his connection, and what to do if he won't.*

What the judges must take away (the 5 criteria):
| Criterion | Where the video proves it |
|---|---|
| Idea & impact | 0:00–0:35: Aman, real fog season, the stranded-at-midnight stakes |
| Design & usability | 0:35–0:55: a first-time user sets up a trip in ~20 s |
| Execution | 0:55–1:45: the replay runs live, the email arrives, the next trains appear |
| The hard part | 1:45–2:05: both-late (no false alarm) and gone-quiet (honest silence) |
| Built on AWS | 2:05–2:35: architecture, CDK code, the real AWS run in CloudWatch Logs |

---

## 1. The script (picture + narration)

Narration ≈ 380 words ≈ 2:45 at a calm 140 words/minute. *Italic lines are on-screen text, not spoken.*

| # | Time | Picture | Narration (read this) |
|---|---|---|---|
| 1 | 0:00–0:08 | **Cold open.** Dark misty background, kinetic type builds line by line: *22 Dec · Delhi · Visibility 50 m*. Soft wind/fog ambience | "December twenty-second. Delhi. Visibility: fifty metres." |
| 2 | 0:08–0:14 | Type resolves into **AMAN, 20**, "going home for winter break" | "Aman has two train tickets home for winter break, and one problem: fog." |
| 3 | 0:14–0:26 | **Two ticket cards** slide in: *99101 Chandigarh → New Delhi · arr 13:40* and *99201 New Delhi → Prayagraj · dep 15:10*; a **"90 min"** chip pops between them | "His first train reaches New Delhi at one-forty. His second leaves for Prayagraj at three-ten. Ninety minutes. Plenty of time… in summer." |
| 4 | 0:26–0:38 | **Big number:** *50+ trains late into Delhi* (small source line: *news reports, Dec 2025*). Then a station card: *New Delhi · 16 platforms · night · cold* | "Every winter, fog makes dozens of trains into Delhi run hours late. Miss the second train, and that ticket is gone. You're stuck at a sixteen-platform station, at night, in the cold." |
| 5 | 0:38–0:43 | Text: *"Will I make my connection?"* | "And no app answers the one question that matters: will I make my connection?" |
| 6 | 0:43–0:46 | **Logo card:** serpent ring + *Ouroboros* | "So we built Ouroboros." |
| 7 | 0:46–1:00 | **Screen: the trip form (clip C01).** 99101 → Chandigarh → *New Delhi · 8 connecting trains* auto-selected → 99201 to Prayagraj → *✓ 90 min to change trains* → **With luggage** → email | "Aman enters both trains. No sign-up. It suggests New Delhi, where eight trains connect, shows he has ninety minutes, and asks one more thing: is he carrying luggage?" |
| 8 | 1:00–1:05 | **Screen: Fog Replay starts at 30× (C02).** *SIMULATED · FOG REPLAY* badge visible | "Let's live his afternoon, thirty times faster." |
| 9 | 1:05–1:15 | Status **On track 100%** → delay badge climbs **+15 → +30 → +55**; **punch-in** on *Last heard: 13 min ago* | "At first, all good. Then the fog thickens. At twelve-forty his train is fifty-five minutes late, and it hasn't reported for thirteen minutes." |
| 10 | 1:15–1:27 | **Why panel** open: fog ahead, 20-min walk, spare time ± uncertainty. Highlight each line as it's said | "A normal app would just compare two times. Ouroboros adds what's actually happening: thick fog ahead, how long the train has been silent, and a twenty-minute walk across New Delhi with a bag." |
| 11 | 1:27–1:31 | **Punch-in** on the orange pill **⚠ At risk · 55%** + soft "ding" | "Fifty-five percent. At risk." |
| 12 | 1:31–1:41 | **Split:** the email printing in the terminal (left) + **Your next options** (right): 99203 16:25 · 99205 17:40 · 99207 20:15 | "So Aman, and his parents, get one calm email, with the reason, and three trains he could still take." |
| 13 | 1:41–1:48 | Status jumps to **Likely missed**, then **Missed**; options stay on screen | "An hour later it's clear he'll miss it. But by then, he already has a plan B." |
| 14 | 1:48–1:53 | Text card: *The hard part: knowing when NOT to alert* | "The hard part isn't sending alerts. It's knowing when not to." |
| 15 | 1:53–2:01 | **Screen: both-late (C03).** Reason line *"Second train is also … min late (fresh report)"*; status stays **On track**; terminal: no email | "In fog, the second train is often late too. When fresh reports say so, Ouroboros stays calm. No false alarm." |
| 16 | 2:01–2:06 | **Screen: gone-quiet (C04).** Dashed outline, *"No update from the first train for … min"* | "And when a train goes quiet, we say so, instead of pretending to know." |
| 17 | 2:06–2:18 | **Architecture motion graphic** (a loop): API → DynamoDB → **EventBridge Scheduler ⟲ evaluator** → EventBridge bus → notifier → SNS email; the ⟲ loop animates like a serpent ring | "The name comes from the serpent that eats its own tail. Every check on a trip schedules the next one with Amazon EventBridge Scheduler, faster as the change gets closer." |
| 18 | 2:18–2:28 | **Quick cuts (C06):** CDK code (`backend-stack.ts`), the dashboard/alarms code, the engine; labels pop: *AWS Lambda · DynamoDB · EventBridge · SNS · CloudWatch · AWS CDK* | "AWS Lambda runs the engine. DynamoDB remembers every trip. EventBridge and SNS deliver the alert. CloudWatch watches it all, and the whole stack is AWS CDK code." |
| 19 | 2:28–2:34 | **The real AWS run (C07):** `aws-proof.ps1` table; highlight the *next check scheduled* rows and the two *SNS email sent* rows. Small footer: *Real AWS run, 20 Dec 00:02 IST · CloudWatch Logs · demo screens run the same code locally* | "Here it is running on AWS: the trip waking itself up, and the emails going out." |
| 20 | 2:34–2:41 | Back to Aman: ticket card for **99203 · 16:25** with a ✓; text: *Parents: notified ✓* | "Aman isn't stranded at midnight. He's on the next train, and his mum knows." |
| 21 | 2:41–2:45 | Roadmap chips: *Live train feeds · SMS · Hindi* | "Next: live train feeds, SMS, and Hindi." |
| 22 | 2:45–2:52 | **End card:** logo + *Ouroboros: never lose your connection, even in fog* + *github.com/Atul1242/Ouroboros* + team: *Atul · Harish · Chaitanya* | "Ouroboros. Never lose your connection, even in fog." |

### Narration only (to read into the mic)
> December twenty-second. Delhi. Visibility: fifty metres.
> Aman has two train tickets home for winter break, and one problem: fog.
> His first train reaches New Delhi at one-forty. His second leaves for Prayagraj at three-ten. Ninety minutes. Plenty of time… in summer.
> Every winter, fog makes dozens of trains into Delhi run hours late. Miss the second train, and that ticket is gone. You're stuck at a sixteen-platform station, at night, in the cold.
> And no app answers the one question that matters: will I make my connection?
> So we built Ouroboros.
> Aman enters both trains. No sign-up. It suggests New Delhi, where eight trains connect, shows he has ninety minutes, and asks one more thing: is he carrying luggage?
> Let's live his afternoon, thirty times faster.
> At first, all good. Then the fog thickens. At twelve-forty his train is fifty-five minutes late, and it hasn't reported for thirteen minutes.
> A normal app would just compare two times. Ouroboros adds what's actually happening: thick fog ahead, how long the train has been silent, and a twenty-minute walk across New Delhi with a bag.
> Fifty-five percent. At risk.
> So Aman, and his parents, get one calm email, with the reason, and three trains he could still take.
> An hour later it's clear he'll miss it. But by then, he already has a plan B.
> The hard part isn't sending alerts. It's knowing when not to.
> In fog, the second train is often late too. When fresh reports say so, Ouroboros stays calm. No false alarm.
> And when a train goes quiet, we say so, instead of pretending to know.
> The name comes from the serpent that eats its own tail. Every check on a trip schedules the next one with Amazon EventBridge Scheduler, faster as the change gets closer.
> AWS Lambda runs the engine. DynamoDB remembers every trip. EventBridge and SNS deliver the alert. CloudWatch watches it all, and the whole stack is AWS CDK code.
> Here it is running on AWS: the trip waking itself up, and the emails going out.
> Aman isn't stranded at midnight. He's on the next train, and his mum knows.
> Next: live train feeds, SMS, and Hindi.
> Ouroboros. Never lose your connection, even in fog.

Honesty rules for the video: replay delays are **simulated** (the badge stays visible), train numbers are **illustrative**, and the AWS segment shows the **real** AWS run from CloudWatch. Never show an account ID (the proof script hides them; crop or blur anything else).

---

## 2. Recording (≈ 45 min, one person at the laptop + one reading the voiceover)

### Setup (5 min)
- **Start the app:** `npm run local:api` (terminal 1) and `npm run dev` (terminal 2). Open **http://localhost:5173** in **Chrome**, not inside the Claude window.
- **Screen:** display at 1920×1080 if possible; Chrome **full screen (F11)** for app clips; zoom **110%**; bookmarks bar hidden; one tab only.
- **Quiet the PC:** Windows **Focus / Do not disturb ON**; close WhatsApp and email; hide desktop icons.
- **Terminal for clips:** Windows Terminal, font size **18**, dark theme, window ~40% width.
- **Recorder (free):** **Windows Game Bar** (`Win + Alt + R` start/stop; files land in *Videos\Captures*), or **OBS Studio** (Display Capture, 1920×1080, 30 fps, MP4). Record **no microphone** on screen clips; the voiceover is separate.
- **Mouse:** slow, deliberate moves; pause 1 s on everything the narration mentions. Long raw clips are fine; we cut them in the edit.
- Put every file in **`C:\Users\asatu\Videos\ouroboros-demo\`** with the names below.

### Screen clips
| File | Length (raw) | Exactly what to do |
|---|---|---|
| `C01_form.mp4` | ~60 s | Home → **Add my trip** → type **99101**, Enter → From **Chandigarh** → (New Delhi is auto-picked, *8 connecting trains*) → second train: type **Prayagraj**, pick **99201** → To **Prayagraj** → wait on *✓ 90 min to change trains* → tap **With luggage** → type an email → stop *before* pressing Start |
| `C02_fog_classic.mp4` | ~6 min | Arrange **Chrome left 60% + terminal 1 (API) right 40%**. Go to **/replay** → tap **"Thick fog, delay keeps growing"** → press **30×**. When it turns **At risk**, open **Why?** / *How we worked it out* and move the mouse over each line, then over *Your next options*. Keep recording until **Missed**. Use **+5 min** if a stretch is slow |
| `C03_both_late.mp4` | ~90 s | Same layout. **/replay** → **"Fog delays both trains"** → **30×**. Hover the reason *"Second train is also … late (fresh report)"*. Show the terminal staying quiet (no email) |
| `C04_gone_quiet.mp4` | ~90 s | **/replay** → **"The train goes quiet"** → 30× (+5 min to reach ~13:30) until *"No update from the first train…"* and the dashed outline appear |
| `C05_simulate.mp4` | ~15 s | Terminal: `npm run simulate -- fog-classic` and let the table print (optional extra shot) |
| `C06_code.mp4` | ~30 s | VS Code (or GitHub in the browser): slowly scroll `infra/lib/backend-stack.ts` (the Scheduler/bus/SNS part), then `infra/lib/observability.ts` (alarms + dashboard), then the top of `packages/core/src/riskEngine.ts` |
| `C07_aws_proof.mp4` | ~20 s | PowerShell in the repo: `.\scripts\aws-proof.ps1` and let the table print; scroll so the *next check scheduled* and *SNS email sent* rows are visible |
| `C08_phone.mp4` *(optional)* | ~20 s | Chrome DevTools → device toolbar → iPhone 14 Pro, a trip page at At risk: proves it works on a phone |
| `B01_fog.mp4` *(optional)* | any | Your **own** phone footage of fog, a station or a train. Never someone else's video |

### Voiceover: `VO.m4a` (10 min)
- The calmest-voiced teammate reads the narration above **in one take**, in a quiet room (closet or under a blanket works), **phone 20 cm from the mouth**, Windows **Sound Recorder** or the phone's voice recorder.
- Read slowly; leave a **1-second pause between lines**; if you stumble, **pause and repeat the whole line** (the editor keeps the best take automatically).
- Aim for 2:40–2:50 of speech.

---

## 3. The edit (OrionEdits, done by Claude once the files are in the folder)

1. **Project:** new 16:9, 1920×1080 project "Ouroboros demo"; import all files.
2. **Voice first:** transcribe `VO.m4a`, keep the best take of every repeated line, remove fumbles, tighten pauses to ~0.35 s for a calm pace. The voice is the spine of the timeline.
3. **Picture on the voice, beat by beat (table above):** trim each screen clip to the exact moment the narration names; cut the long replay waits; straight cuts only.
4. **Motion graphics** (house style, built in the editor's graphics engine):
   - cold-open kinetic type (beats 1–2)
   - two ticket cards + the "90 min" chip (beat 3)
   - big number "50+" (beat 4)
   - logo card (6)
   - the hard-part title (14)
   - the **architecture loop** (17, using the process/steps graphic)
   - AWS service labels (18)
   - "plan B" ticket ✓ (20)
   - end card with team lower-third (22)
5. **Camera:** gentle punch-ins on "Last heard 13 min ago", the **At risk 55%** pill, the email, and the two "SNS email sent" log rows.
6. **Captions:** a clean, readable style (**`simple`** or **`cinematic`**), bottom-centre, sized so they never cover the UI being discussed. Judges often watch muted.
7. **Sound:** low calm-tense ambient music under everything (ducked under the voice); a soft fog ambience in the cold open; one gentle notification "ding" when the email arrives; one soft whoosh on the logo. Nothing else.
8. **Review:** the editor's self-check, then frames across the whole video (first 3 seconds, every graphic, last frame), the transcript read top to bottom, and the length under **3:00**.
9. **Export** MP4 1080p → upload to YouTube as **Unlisted**, title *Ouroboros: Fog Mode | WeMakeDevs × AWS Winter Hacks 2026* → open the link signed-out to check it plays.

## 4. Final checklist
- [ ] Under 3:00
- [ ] "Simulated / Fog Replay" visible whenever replay delays are on screen
- [ ] No account IDs, emails or tokens readable anywhere (pause and check every frame with a terminal or URL)
- [ ] AWS appears **on screen** (architecture, CDK code, CloudWatch run), as the rules require
- [ ] Captions readable on a phone
- [ ] YouTube link opens in a signed-out browser
