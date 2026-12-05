# Project memory

## Product intent & audience

- "Daily Circuit" — a puzzle game built for Devvit (Reddit) Playtest distribution; Vite + React framework.
- Campaign-style puzzles with daily routes, a solver, puzzle generator, sectors, training levels, victory cards, and audio. Server routes exist (Devvit backend).
- Playtesting on Reddit is the deployment target; GitHub push handled by the user locally (repo not connected in this environment).

## Brand personality & voice

- Playful, game-show-adjacent tone: a character named "Spark" delivers speech lines; "streak chips" and rank bar gamify progress.
- Assistant messaging to the user is concise, status-report style with checklists.

## Visual design & UX direction

- Single vertical column layout, max 520px wide, full screen height, no page scrolling — on all viewports (390×844, 375×667, 900×720, 1280×800).
- The circuit board is the hero: scales to the largest square that fits; tiles remain square and touch-friendly; drag-painting on the board must not scroll the page on mobile.
- Vertical stack order: header → title + streak chips → stats HUD with rank bar → Spark speech strip → board with status footer → parts tray (Conduit / Corner / Splitter / Eraser) → Undo / Reset / Hint row.
- Board polish applied: touch drag-painting uses pointer capture + position math (not hover events); tile gaps and voltage labels (5V/+5V) scale with grid size (roomier on 7×7, tighter/shrunk text on 8×8+).
- Avoid: three-column sidebar layouts, mission/card/key UI rules (removed as stale CSS). All stale mobile board caps (e.g. 420px shrink on small phones) removed.
- Four viewports are untested visually (no browser in environment) — worth checking in Playtest.

## Decisions, constraints & rationale

- Game logic (rules, solver, puzzles, generator, sectors, audio, victory cards, server routes) is frozen/untouched; UI-only refactor.
- Verification gate before "done": zero-error build, passing type check, passing lint, all 15 tests green (solver, campaign levels, daily routes, rules, generator, training level).
- Old sidebar CSS removed at the stylesheet level so nothing conflicts with the new layout.
- Touch input on the board uses the standard pointer-capture approach for cross-device reliability.

## Open questions & assumptions

- Visual correctness across the four target viewports is assumed from layout math, not confirmed — needs a Playtest look; touch drag-painting fix also needs a real-device check.
- Repo has no git remote here; user must push to GitHub locally or connect the repo.