# CLAUDE.md — instructions for AI assistants on this repo

Project: **Ouroboros (Fog Mode)** for WeMakeDevs × AWS Winter Hacks 2026. Deadline: midnight IST, Sun 20 Dec 2026.

Before any task, read:
1. `docs/MEMORY.md` — current decisions, open questions, gotchas
2. `docs/RULES.md` — how we work (must follow)
3. The section of `docs/PRD.md` / `docs/ARCHITECTURE.md` / `docs/DESIGN.md` relevant to the task
4. `docs/PHASES.md` — status board and dependencies; then the matching `docs/playbooks/phase-N-*.md` for the task you're on (follow its signatures and test lists). Don't build out-of-phase or out-of-scope items.

Hard rules:
- `packages/core` is pure TypeScript: no AWS SDK, no React, no `new Date()` (take `now` as an argument).
- No secrets in code, docs or prompts. Config via SSM / `.env` (gitignored).
- Times in UTC ISO internally; IST only in UI and emails.
- Lambda logging via Powertools Logger, never `console.log`.
- Every behaviour change to the risk engine or alert policy needs scenario tests updated.
- P0 scope in `PRD.md` §4 is frozen; put new ideas in `MEMORY.md` → Parking lot.
- When you make a decision or learn a gotcha, append it to `docs/MEMORY.md`.
- Conventional Commits; small PRs to `main`.
