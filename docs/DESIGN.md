# Design — Ouroboros (Fog Mode)

Judging criterion 3: *"Would someone who isn't on your team know what to do with it?"* Every decision below serves that.

---

## 1. Design principles
1. **One glance, one answer.** The top of the trip page answers *"Will I make it?"* in ≤ 2 seconds: a status word, a chance, one sentence.
2. **Calm, not alarming.** Fog is stressful. Use plain words ("You may miss your connection"), not sirens. Red only when it's truly likely missed.
3. **Honest about uncertainty.** Show *how fresh* the data is next to every estimate. Never hide that a train has gone quiet.
4. **Built for a cold platform.** One hand, gloves, a cracked phone screen, glare, a weak 3G signal: big targets, high contrast, small payloads.
5. **Explain every number.** Tap "Why?" → each input in one line.
6. **No sign-up wall.** First value in < 60 seconds.

---

## 2. Information architecture
```
/                Home — value prop + [Add my trip] + [Try Fog Replay]
/new             Trip form (single page, 3 sections)
/trip/:id        Trip page (status, timeline, why, alternatives, alerts, controls)
/replay          Scenario picker → creates a replay trip → /trip/:id
```
No nav bar beyond a logo (→ Home) and a small "How it works" link. Four routes total.

---

## 3. Key screens (mobile-first, 360 px)

### 3.1 Home
```
┌──────────────────────────────┐
│ ◐ Ouroboros                      │
│                              │
│ Two trains home.             │
│ Fog on the line.             │
│ We'll tell you if you'll     │
│ make your connection.        │
│                              │
│ [ Add my trip  →           ] │  primary
│ [ Try Fog Replay (2 min)   ] │  secondary
│                              │
│ How it works ▸ 3 steps       │
│ ① Enter both trains          │
│ ② We watch them in fog       │
│ ③ Email if it's at risk +    │
│    your next train           │
│ ──────────────────────────── │
│ Weather: Open-Meteo · Data…  │
└──────────────────────────────┘
```

### 3.2 New trip (one scrollable page, progressive)
```
Journey date      [ Tue 22 Dec ▾ ]

FIRST TRAIN
Train             [ 12046  Chandigarh–New Delhi Shatabdi ▾ ]
From              [ Chandigarh (CDG) ▾ ]
Change at         [ New Delhi (NDLS) ▾ ]   arrives 13:40

SECOND TRAIN
Train             [ 12418  Prayagraj Express ▾ ]   (only trains via NDLS)
To                [ Prayagraj Jn (PRYJ) ▾ ]       departs 15:10
                  ✓ 90 min to change trains

HOW FAST CAN YOU CHANGE PLATFORMS?
( Travelling light ) ( With luggage ● ) ( Need extra time )

ALERTS (optional)
Email             [ you@example.com          ]  + add family
                  We'll send one confirmation email from AWS.

[ Start watching my trip → ]
```
Rules: interchange auto-fills from leg 1 and filters leg-2 trains; times shown as soon as a train is picked; the CTA stays disabled with a reason line until valid ("Second train leaves before the first arrives").

> Train names and times above are **illustrative** — the real values come from the seed timetable.

### 3.3 Trip page — the hero
```
┌──────────────────────────────┐
│ SIMULATED · Fog Replay  30×  │  badge (only in replay)
│                              │
│  ⚠ AT RISK                   │  pill: icon + word + colour
│  42% chance you make it      │
│  First train is 74 min late  │  one-line top reason
│  and fog is thick ahead.     │
│                              │
│  Last heard: 12 min ago ·●○○ │  freshness chip
│  [ Why? ]                    │
├──────────────────────────────┤
│ CDG ━━━━━━━●━━━━━ NDLS       │  leg 1 progress, delay badge +74
│ arr 13:40 → now ~14:54       │
│        🚶 15 min walk         │  walk chip (platform 3 → 12?)
│ NDLS ○━━━━━━━━━━━ PRYJ       │  leg 2
│ dep 15:10 · on time          │
├──────────────────────────────┤
│ YOUR NEXT OPTIONS            │  shown at AT_RISK+
│ ▸ 12276 dep 16:25 · 91% ✓    │
│ ▸ 14218 dep 17:40 · 97% ✓    │
├──────────────────────────────┤
│ ALERTS SENT                  │
│ 14:31 At risk → email ✓      │
├──────────────────────────────┤
│ [Share] [Stop watching]      │
│ ⏯  10× 30×  +5 min           │  replay bar (sticky bottom)
└──────────────────────────────┘
```

### 3.4 "Why?" sheet (bottom sheet)
```
First train ETA      14:54   (+74 min, reported 12 min ago at Panipat)
Fog ahead            Thick (~150 m) → may add ~8 min
Walk at New Delhi    15 min  (big station, with luggage, platform not announced)
Second train         15:10   (no fresh delay report — we assume on time)
Spare time           1 min ± 14 min
→ 42% chance
```
This sheet *is* the answer to "the hard part" — make it beautiful and readable. It will be on screen in the video.

### 3.5 Email (plain text — SNS email does not render HTML)
```
Subject: ⚠ At risk: your 15:10 connection at New Delhi

Your connection at New Delhi may be missed (42% chance you make it).

• First train 12046 is ~74 min late (reported 12 min ago).
• Expected arrival 14:54 · Walk ~15 min · Second train leaves 15:10.
• Thick fog ahead on the route.

Next options from New Delhi to Prayagraj:
  12276  dep 16:25  (91% chance)
  14218  dep 17:40  (97% chance)

Live status: https://<domain>/trip/<id>?t=<view>
(SNS adds its own "unsubscribe" link below this footer.)

— Ouroboros · Fog Replay (simulated) / Live data
```
Subject lines by kind: `⚠ At risk:` · `✖ Likely missed:` · `✓ Back on track:` · `… Data gone quiet:` · `✖ Missed:`. All times IST, 24-hour clock.

---

## 4. Visual system (design tokens)

### 4.1 Mood
"Winter morning at a North Indian station": soft fog greys, a deep night-blue, sodium-lamp amber. Quiet surfaces, one strong status colour at a time.

### 4.2 Colour tokens (Tailwind `theme.extend.colors`)
| Token | Hex | Use |
|---|---|---|
| `fog-50` | `#F5F7F9` | page background |
| `fog-100` | `#E9EDF1` | cards, sheets |
| `fog-300` | `#C5CED7` | borders, dividers |
| `fog-600` | `#5B6875` | secondary text (≥ 4.5:1 on fog-50) |
| `ink-900` | `#0F1B2A` | primary text, header (night-blue) |
| `lamp-500` | `#E8A33D` | brand accent, focus ring |
| `state-ontrack` | `#1F7A4D` | ON_TRACK, CONNECTED |
| `state-watch` | `#9A6B00` | WATCH (text) on `#FFF4D6` bg |
| `state-risk` | `#B4500F` | AT_RISK on `#FFE8D9` bg |
| `state-missed` | `#B42318` | LIKELY_MISSED / MISSED on `#FDE7E5` bg |
| `state-quiet` | `#5B6875` | DATA_QUIET dashed outline |

All state text/background pairs must pass **WCAG AA 4.5:1** — verify with a contrast checker when implementing and adjust hex values if needed (record changes here).

### 4.3 State → visual mapping (never colour alone)
| State | Icon | Word | Pill |
|---|---|---|---|
| ON_TRACK | ✓ check | On track | green |
| WATCH | ◔ eye/clock | Keep an eye on it | amber |
| AT_RISK | ⚠ triangle | At risk | orange |
| LIKELY_MISSED | ✖ circle-x | Likely missed | red |
| MISSED | ✖ circle-x (filled) | Missed — next options below | red filled |
| CONNECTED | ✓✓ double check | You made it | green filled |
| DATA_QUIET | ⋯ dashed ring | "No update for 34 min" | dashed outline added to any state |

### 4.4 Typography
- **Inter** (UI) via `@fontsource-variable/inter`, self-hosted (no Google Fonts call). Hindi fallback **Noto Sans Devanagari** (only if P2 Hindi ships).
- Tabular numbers (`font-variant-numeric: tabular-nums`) for all times and percentages.
- Scale: hero status 28/32 semibold · chance 20/28 · body 16/24 · meta 14/20. Never below 14 px.

### 4.5 Spacing, shape, elevation
- 4-px grid; card padding 16; section gap 24.
- Radius: 12 cards, 999 pills, 10 inputs/buttons.
- Elevation: borders over shadows; one soft shadow for the bottom sheet only.

### 4.6 Motion
- Status change: 200 ms cross-fade + subtle 1.0→1.03→1.0 pill scale. Number changes animate (count) over 300 ms.
- Leg progress dot moves smoothly between polls.
- Respect `prefers-reduced-motion` → no scale, no count-up.
- No looping animations except the tiny "live" pulse on the freshness dot.

### 4.7 Iconography
`lucide-react` (ISC licence — credit in README). 20 px default, 24 px in pills.

---

## 5. Components (build list for `apps/web/src/components`)
`StatusHero`, `StatusPill`, `ChancePercent`, `FreshnessChip`, `LegTimeline`, `WalkChip`, `WhySheet`, `AlternativeCard`, `AlertHistory`, `ReplayBar`, `SimulatedBadge`, `TrainCombobox`, `StationSelect`, `SegmentedControl`, `EmailListInput`, `ConfirmEmailBanner`, `EmptyState`, `ErrorState`, `Skeleton`, `Footer`.
Each component: props typed from `packages/contracts`; story-like demo route `/dev/components` (dev only) to screenshot all states fast.

---

## 6. UX copy guidelines
- Second person, present tense, short: "You may miss your connection." not "The connection is predicted to be at risk."
- Lead with the outcome, then the reason, then the action.
- Numbers: chance as whole %, times as `HH:MM` IST, durations as "15 min".
- Never blame ("Your train is late" ✓, "Indian Railways failed" ✗).
- Uncertainty words map to states: *On track · Keep an eye on it · At risk · Likely missed*.
- Error messages say what to do: "We couldn't find train 12O46 — check the number (letter O vs zero?)".

---

## 7. Accessibility checklist
- [ ] Contrast AA for all text and state pills
- [ ] Status announced via `aria-live="polite"` when it changes (assertive only for LIKELY_MISSED/MISSED)
- [ ] Every icon has text or `aria-label`
- [ ] Keyboard: full form + replay controls; visible `lamp-500` focus ring
- [ ] Touch targets ≥ 44 × 44 px
- [ ] Works at 200% zoom and 320 px width
- [ ] Reduced motion respected
- [ ] Form errors linked with `aria-describedby`

## 8. Responsive behaviour
- **< 640 px:** single column (primary target).
- **≥ 1024 px:** two columns on trip page — left: hero + timeline; right: why panel (always open) + alternatives + alerts. Replay bar becomes a top toolbar. This is the layout we record for the video (with a phone-frame recording of the form flow).

## 9. Performance budget
JS ≤ 180 KB gzip initial; first load on Fast 3G < 3 s; trip poll payload < 8 KB; images: none on critical path (SVG logo only).

## 10. Design QA before freeze
- [ ] 5-second test on Home with a non-team person: can they say what it does?
- [ ] 60-second test: can they create a trip?
- [ ] Every state screenshotted at 360 px and 1280 px (also used in README)
- [ ] Copy read aloud once — anything that sounds robotic gets rewritten

> Tip for the build: Claude skills `impeccable`, `ui-ux-pro-max` and `design:accessibility-review` are available to the team for polish and audits in Phase 3–4.
