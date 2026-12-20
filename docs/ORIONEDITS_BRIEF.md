# OrionEdits brief: paste this into the Director chat

**How to use it:** open OrionEdits → new project → import every clip and `VO.m4a` (Assets panel, top left) → open the Director chat → copy everything inside the box below → paste → send. Then review and send short follow-ups (see the end of this file).

```
Make our hackathon demo video from these files. It's judged by WeMakeDevs × AWS judges who watch it once on YouTube, often muted.

FORMAT: 16:9, 1920x1080, 30 fps. Final length 2:40–2:55, never over 3:00. Straight cuts only.

FILES:
- VO.m4a = the narration. It is the spine of the video: keep every line in order, keep the best take of any repeated line, remove fumbles, tighten pauses to about 0.35 s (calm pace).
- C01_form.mp4 = filling in the trip form.
- C02_fog_classic.mp4 = main replay story (browser left, terminal right where alert emails print).
- C03_both_late.mp4 = replay where both trains are late and NO alert fires.
- C04_gone_quiet.mp4 = replay where the first train stops reporting.
- C05_simulate.mp4 = terminal table of the engine's decisions (optional extra shot).
- C06_code.mp4 = scrolling the AWS CDK code.
- C07_aws_proof.mp4 = terminal table of the real AWS run from CloudWatch Logs.
- Any other clip (phone view, own fog footage) is optional b-roll.
The screen recordings are long; use only the moments listed below and cut all waiting.

PICTURE FOR EACH NARRATION LINE (in order):
1. "December twenty-second. Delhi. Visibility: fifty metres." -> dark misty background, kinetic type building: 22 Dec · Delhi · Visibility 50 m.
2. "Aman has two train tickets home…" -> type card: AMAN, 20 · going home for winter break.
3. "His first train reaches New Delhi at one-forty…" -> two ticket cards: "99101 Chandigarh → New Delhi · arr 13:40" and "99201 New Delhi → Prayagraj · dep 15:10", with a "90 min" chip between them.
4. "Every winter, fog makes dozens of trains…" -> big number "50+ trains late into Delhi" with a small line "news reports, Dec 2025", then a card "New Delhi · 16 platforms · night · cold".
5. "…will I make my connection?" -> text card with that question.
6. "So we built Ouroboros." -> logo/title card "Ouroboros" (a ring-shaped mark).
7. "Aman enters both trains…" -> C01: train 99101, Chandigarh, New Delhi auto-selected with "8 connecting trains", train 99201 to Prayagraj, "✓ 90 min to change trains", "With luggage".
8. "Let's live his afternoon, thirty times faster." -> C02 start, the "SIMULATED · FOG REPLAY" badge visible.
9. "At first, all good… fifty-five minutes late… thirteen minutes." -> C02: green On track, then the delay badge rising to +55; gentle punch-in on "Last heard: 13 min ago".
10. "A normal app would just compare two times…" -> C02: the "How we worked it out" panel; punch in on its lines.
11. "Fifty-five percent. At risk." -> C02: punch-in on the orange "At risk" status with the percentage; one soft notification ding here.
12. "So Aman, and his parents, get one calm email…" -> C02: the alert email printing in the terminal and the "Your next options" list (3 trains).
13. "An hour later it's clear he'll miss it…" -> C02: Likely missed / Missed status with the next options.
14. "The hard part isn't sending alerts. It's knowing when not to." -> text card: "The hard part: knowing when NOT to alert".
15. "In fog, the second train is often late too…" -> C03: status stays On track while the first train is very late; the reason line "Second train is also … min late (fresh report)"; terminal quiet.
16. "And when a train goes quiet…" -> C04: dashed outline and "No update from the first train for … min".
17. "The name comes from the serpent…" -> motion graphic of the architecture as a LOOP: Web app -> API (Lambda) -> DynamoDB -> EventBridge Scheduler ⟲ Evaluator (Lambda) -> EventBridge bus -> Notifier (Lambda) -> SNS email. Animate the Scheduler⟲Evaluator loop like a ring.
18. "AWS Lambda runs the engine…" -> C06 code shots with labels popping in: AWS Lambda · DynamoDB · EventBridge · SNS · CloudWatch · AWS CDK.
19. "Here it is running on AWS…" -> C07 table; punch in on the "next check scheduled" rows and the "SNS email sent" rows. Small footer text for the whole beat: "Real AWS run, 20 Dec 00:02 IST · CloudWatch Logs · demo screens run the same code locally".
20. "Aman isn't stranded at midnight…" -> ticket card "99203 · dep 16:25 ✓" and "Parents notified ✓".
21. "Next: live train feeds, SMS, and Hindi." -> three roadmap chips.
22. "Ouroboros. Never lose your connection, even in fog." -> end card: Ouroboros · "Never lose your connection, even in fog" · github.com/Atul1242/Ouroboros · Atul · Harish · Chaitanya.

CAPTIONS: clean and readable ("simple" or "cinematic" style), bottom centre, sized so they never cover the part of the app being talked about.

SOUND: one low, calm-but-tense ambient music bed under everything, well below the voice; soft wind ambience only in the cold open; one soft whoosh on the logo card; one soft ding at line 11. No other effects.

RULES: Only use words and numbers from the narration or this brief on screen; don't invent facts. Keep the "Simulated · Fog Replay" badge visible whenever replay screens are on. If any frame shows a 12-digit AWS account ID, an email address or a token, crop or blur it. Use the OrionEdits house style for graphics (calm, premium, not flashy).

When done, review the whole cut (first 3 seconds, every graphic, the last frame, total length under 3:00) and tell me the final length.
```

## Follow-ups you can send after the first cut
- "Make the captions a bit smaller and lower."
- "The video is X seconds over 3:00: tighten the pauses and shorten the cold open."
- "Hold the At risk moment one second longer."
- "Music is too loud under the voice; lower it."
- "Show the email in the terminal bigger (punch in more)."

## Export
Export MP4, 1080p. Watch it once end to end. Upload to YouTube as **Unlisted**, title: *Ouroboros: Fog Mode | WeMakeDevs × AWS Winter Hacks 2026*. Open the link in a signed-out (incognito) window to check it plays. Send the link to Atul for the submission form.
