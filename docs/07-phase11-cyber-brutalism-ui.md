# Phase 11 — Cyber Brutalism Sharp-Edge UI System (`v2.4.0`)

## Design Inspiration & Direction

Inspired by the Cyber Brutalism aesthetic (`Cyber Brutalism Web Design`, Dee7 Studio), CodeArena IDE now uses an industrial-futuristic, razor-sharp developer interface across every route:

- **Strict 0px Sharp Geometry:** Every button, card, modal, badge, input, dropdown, status indicator, progress bar, and scrollbar enforces `border-radius: 0px` (both by removing all Tailwind `rounded-*` utilities across `client/src/**/*.tsx` and via a global CSS safeguard in `client/src/styles/tokens.css`).
- **Palette (Default Theme `orbit-aurora` — Cyber Volt):**
  - Obsidian pitch canvas `#050607`, matte steel surfaces `#0b0d10` / `#12161b`
  - 1px structural hairline grid borders `#1e242c` / `#343e4c`
  - Acid-volt neon lime primary accent `#c8ff00` with jet-black contrast `#050607`
  - Cyber cyan `#00f0ff` and crimson `#ff3b5c` telemetry highlights
  - 3 additional synchronized dark themes (`Tokyo Brutal`, `Mocha Grid`, `Matrix Terminal`), all synced 1:1 with Monaco Editor.
- **Typography & Micro-Details:**
  - `Space Grotesk` display headings + `JetBrains Mono` uppercase technical labels, `/01`–`/06` section indices, live `SYS_TIME` clock, corner registration brackets (`.co-corner-frame`), exposed hairline grid canvas (`.co-hero-canvas` / `.co-app-canvas`), and diagonal acid-volt hazard footer trim (`.co-hazard-stripe`).
- **Zero Backend Risk:** Strictly frontend-only (`client/` + `docs/`). Zero edits to `server/`, `shared/`, `runner/`, `terminal-service/`, or `.env`.

## Test Cases

- `TC-P11-01`: `tokens.css` enforces `--co-radius: 0px`, global `border-radius: 0px !important;`, and acid-volt `#c8ff00` default accent.
- `TC-P11-02`: Automated scan over every `.tsx` file in `client/src/` confirms `0` `rounded` / `rounded-*` utility classes remain.
- Existing suites (`TC-P10-01`..`TC-P10-04`, extension runtime, official docs, full backend/shared/runner tests) remain 100% green.
