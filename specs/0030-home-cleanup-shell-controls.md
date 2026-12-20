# 0030 — Home cleanup, shell reading control & language icons (Overview V3.2)

Status: verified
Milestone: Overview V3.2 — home cleanup + shell reading control + language icons
Summary: Removes the last non-primary blocks from the Overview home — the reading bar, the four stat tiles and the unresolved/languages/no-dead-code info strip — by moving system-reading status, digest manifest and Read again/Read system into a compact top-bar reading pill with a popover and a `System reading` section in Settings. Language icons now sit inline with the repository name in the top bar (Python, React/TSX, TypeScript on Story Room), and the duplicate search button leaves the left rail (the top-bar `Jump to… ⌘K` palette trigger stays). The System map, orientation, coverage and Ask are unchanged.
Covers: `docs/01-flow.md` §3 top bar/rail, §4.1 Overview, §4.10 Settings, §4.16 trigger, §5 reading states, §6; `docs/02-model.md` views/local state note; `docs/03-editor.md` Overview/Settings rows, reading-control/top-bar design notes, design artifacts; `docs/05-build.md` Overview V3.2 milestone; `PRODUCT.md`; `README.md`; `design/lantern-v2/README.md`; `specs/README.md`.
Next step: None for 0030 — verified. Next pending iterations are **V2.3a — Change plan & impact preview (read-only)** and **V2.3b — Approved apply, checkpoint & verification** (`specs/README.md`).

## Goal

The home still carried shell/configuration chrome and non-primary facts: the reading bar (model, generated time, Digest, Read again), four technical stat tiles (areas, files, symbols/nodes, edges/unresolved), the info strip (unresolved edges, languages tags, no-dead-code verdict) and a duplicate search button in the left rail. Move reading controls into Settings plus a compact, usable top-bar control; drop the stat tiles and info strip; replace the language tags with attractive inline language icons next to the repo name; keep exactly one search entry in the top bar. The System map (the user asked not to touch it) and everything else stay.

## Scope

- **System reading out of the home (`Overview`):**
  - Removed the reading bar panel, the `Reading is stale` banner, and all reading props/controls (`readingPhase`, `readingError`, `readingDigest`, `agentReady`, `onGenerateReading`, `onOpenSettings`) from `Overview`. Home keeps title/lede from the stored reading (if any), System map, Orientation, Change entry callout, coverage overlay pieces when active and the support note.
  - New `ReadingControl` in `app/src/components/ReadingControl.tsx`, rendered in the top-bar actions before `Coverage`: compact `reading-pill` (`Derived areas`, `Agent reading`, `Reading stale`, `Reading…` with status dot/amber stale/busy pulse) that opens a right-aligned popover (`role=dialog`) with: provenance chip, model + generated time + areas/links, stale note with old → current graph stamp, `Digest` toggle (8-tile manifest + provenance/truncation note), `Read again` (disabled if OpenCode off with `OpenCode ACP is off` note) or `Read system` when derived, `Open Settings` when agent off, error note with `Try again`, and an `Open Settings` footer link. Closes on outside click/Escape/close button; busy state shows spinner + digest summary when available. At ≤1220 px the pill label collapses like other top-bar pills (dot + title/aria remain); the popover fits all viewports.
  - Shared `ReadingManifest` (also used by Settings) with 8 compact tiles (files, path groups, map dirs, outlines, repo docs, learnings, hotspots, chars / 28k budget) and the truncation note; labels shortened so no tile clips in 4 columns.
  - `SettingsModal` gains a `System reading` section after `Reading`: status line (Agent reading ready / Reading is stale / Derived areas — no agent reading yet / OpenCode ACP is off / Reading the system…), model/time/areas/links or digest summary, `Digest` toggle + manifest, `Read again` / `Read system`, stale note, busy note, error note with `Try again`. Footer copy updated to `Lantern V2 · Read-only`.
- **Home stat tiles removed:** the 4-tile `.stat-row` on Overview (system areas, files in the code map, symbols/nodes, edges/unresolved) is gone. Stats remain available on Coverage/Syllabus/other surfaces and in the digest manifest.
- **Info strip removed + language icons:** the `.info-strip` block (unresolved/external edges, languages in the code map, no dead-code verdict) is gone from Overview. New `LanguageIcons` (`app/src/components/LanguageIcons.tsx`) renders inline glyphs inside the top-bar repository pill right after the repo name: Python two-tone snake SVG, React/TSX atom SVG, TypeScript `TS` badge, plus JS/Rust/Go/neutral badges for other languages; graph meta languages are preferred (`snapshot.graph.meta.languages`, e.g. Python, React / TSX, TypeScript on Story Room) falling back to derived territory languages. Each icon has tooltip + `role=img` aria-label; group has `aria-label`.
- **Search moved out of the left rail:** removed the search/command button and `onPalette` prop from `Rail`; the existing top-bar `Jump to… ⌘K` search trigger remains the single search/palette entry (`onPalette` still wired in `TopBar`).
- **Unchanged:** System map panel (cards, role columns, connectors, links-out counts, mapped-files footer), Orientation, area inspector (facts, coverage, scoped Ask), Change entry callout, coverage overlay banner, Flow/Stop, Coverage/Syllabus, History, Blast radius, Files, Agent panel, workspace layout.
- **Verification:** typecheck, Vitest, Cargo, production build; Playwright smoke (home clean, top-bar reading popover derived → Read system → Agent reading → Digest → Read again, Settings System reading + digest, top-bar search opens palette, no rail search, stale state via graph stamp edit with no home banner and notes in popover/Settings, 3 language icons); responsive/theme matrix 1440/1280/1024 dark/light (zero overflow/offenders/clipped tiles); Tauri debug/release + shell smoke; dev stores cleaned; Story Room untouched.

## Out of scope

- Touching the System map visuals or moving its content.
- Removing other Overview elements (change callout, orientation, system map footer, support note).
- V2.3a/V2.3b agentic editing.
- Updating the static Open Design `overview-v3.html` study to the post-0029/0030 state (kept as historical design study; noted in docs).

## Verification

- `npm run typecheck` — pass. `npm test` — **53/53 passed** across 9 files. `cargo test` — **29 passed, 0 failed, 2 ignored** in 1.56 s.
- `npm run build` — pass (1.50 s): main JS **538.61 kB** (gzip 147.89), +4.0 kB vs 534.58 for `ReadingControl`/`LanguageIcons` after removing the home blocks; lazy chunks unchanged.
- `npm run tauri:build` — pass, debug **37.76 MiB**; `npm run tauri:release` — pass, release **14.03 MiB**; `npm run smoke:shell` — launched **1,549 ms**, idle RSS **96.7 MB**, `LANTERN_PAGE_LOADED`.
- **Playwright smoke** (Vite dev bridge + fake reading ACP, 1440×900, 5 steps all pass, zero page/console errors):
  - Home: `.reading-bar-panel` 0, `.stat-row` 0, `.info-strip` 0, no `system areas` text, System map connector present, 3 orientation cards; reading pill `Derived areas`; repo pill language icons `Python`, `TypeScript` (first run using derived territory languages); rail search button 0, top-bar search trigger 1, rail buttons 5.
  - Top-bar reading control: popover derived copy → `Read system` → pill `Agent reading`; popover agent copy `OpenCode Go / deepseek-v4.1-flash · generated just now · 6 areas · 5 links`; `Digest` opens 8 manifest tiles; `Read again` present; close works; home still has no reading bar.
  - Settings: `System reading` section `Agent reading ready · OpenCode Go / deepseek-v4.1-flash · generated just now · 6 areas · 5 links`, Digest toggles 8 tiles.
  - Top-bar search trigger opens palette, Escape closes; rail has no search.
  - Stale (stored graphStamp edited to `oldstamp00000000`, reload): home has no stale banner; pill `Reading stale` (amber class); popover note `Reading is stale … oldstamp00000000 → d94c3d7fc95adae3`; Settings stale note present.
- **Responsive/theme matrix** 1440×900, 1280×800, 1024×640 dark+light: zero overflow/offender/out-of-bounds on top bar, actions, breadcrumb, repo pill, stage, inspector, sidebar, right dock, reading popover, settings modal; zero clipped manifest tiles; language icons present (graph meta `Python`, `React / TSX`, `TypeScript`) at all sizes; reading pill label visible at 1440/1280 and collapsed to dot at 1024 like other top-bar pills; zero page/console errors.
- Story Room source untouched (`?? .vscode/settings.json`); `.lantern-dev-reading`, `.lantern-dev-agent`, `.lantern-dev-state.json` cleaned before close.

## Findings

- 2026-12-20 — User direction: the reading bar belongs in Settings and in a compact top-shell control, never on the home; stat tiles are non-primary info; the info strip is removed completely with language icons inline next to the repo name; search leaves the left rail for the top bar. Implemented as a top-bar reading pill + popover (`ReadingControl`) plus a Settings `System reading` section sharing one `ReadingManifest`; `LanguageIcons` inside the repo pill; rail search button removed (top-bar `Jump to… ⌘K` already existed).
- 2026-12-20 — Story Room territory languages dedupe `tsx` into `typescript`; the top bar reads `snapshot.graph.meta.languages` first so the graph's `python / tsx / typescript` produces three distinct icons. `ReadingManifest` tile labels were shortened (files, outlines, `of 28k chars`) so 4-column tiles in the 380 px popover / Settings column never clip; responsive check reports zero clipped tiles.
- 2026-12-20 — Docs folded back: `specs/0030-home-cleanup-shell-controls.md` (verified), `specs/README.md` (0030 verified), `docs/01-flow.md`, `docs/02-model.md`, `docs/03-editor.md`, `docs/05-build.md`, `PRODUCT.md`, `README.md`, `design/lantern-v2/README.md`.
