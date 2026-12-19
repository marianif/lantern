# 0023 — Lantern V2 foundation: read-only desktop workbench

Status: approved
Milestone: V2.0
Covers: `PRODUCT.md` (V2 positioning, current phase), `docs/adr/0001-standalone-desktop-ide.md`, `docs/01-flow.md` (§1–4.1, frame, palette), `docs/02-model.md` (§1–2 Territory/app state), `docs/03-editor.md` (§1–2, tokens, frame, copy basic), `docs/04-agent.md` (§1 Trail, no-agent state), `docs/05-build.md` (V2.0, stack, planned layout), `README.md`
Next step: Start build mode — scaffold `app/` and run the Tauri vs Electron spike on Story Room.

## Goal

Prove the V2 foundation end to end: a local desktop app with our own flat Notion-style workbench that opens a real Trail-indexed repository (Story Room), renders a truthful Territory Overview from the local code map, and stays useful with no AI agent. This is the base every read-only surface and the later agentic evolution builds on.

## Scope

- New `app/` project: **Tauri 2.13 + Rust** shell (or **Electron 45** fallback if the measured spike fails), React 19 + TypeScript + Vite UI, **Monaco** code stage.
- Theme token layer from `docs/03-editor.md`: flat Notion dark default + light + system, typography, spacing, radii, no colored left-border accents, reduced-motion support.
- Workbench frame: top bar (repo/branch, code-map status, breadcrumb, Coverage pill, palette trigger, theme, Settings), rail with active states and Changes badge, mode-specific sidebar (start with System; basic Files tree), stage, contextual inspector shell, footbar (terminal/problems/output anchors, code-map node count, guide status, read-only).
- **Welcome** layer (local recent repos, `Open folder…`, no account/cloud) and **Syncing** layer with honest steps/skip.
- **Territory Overview** home: derived components/parts, dependencies, entry points, hotspots/unknowns summary, provenance chips, anchored inspector; title/description/change-entry placeholder only when a change model is absent (no fake changes in V2.0).
- Open a local folder; read Trail graph/status; show `In sync`, `Behind`, `Unavailable` truthfully; refresh code map on demand.
- **Files** basics: read-only file tree and open file in Monaco (no editing, no terminal/LSP yet); basic file facts in inspector.
- **Settings** modal shell with working Dark/Light/System theme, motion toggle, support-folder toggle; local guide section shows `No local agent connected`; code-map status + refresh; local data notice. Persist settings/recent repo locally (SQLite or app-local store).
- **⌘K palette** shell with grouped destinations to implemented V2.0 surfaces and a clear “not built yet” handling for later destinations rather than dead links.
- Read-only boundary enforced: no file writes, no command execution, no provider keys/accounts; app works with no agent.
- **Shell spike** (T1) on macOS: measure cold start, idle RAM, bundle size, child-process spawn/PTY readiness, LSP readiness (spawn a dummy/language server), window/file-dialog behaviour; pick Tauri or fall back to Electron 45 and record evidence in Findings.

## Out of scope

- Full V2.1 reading surfaces: component zoom, Flow and its Map/Sequence/Data-flow/Narrative lenses, Stop/Proof with real LSP spans, Ask scoped, narration loading/failed states. (`docs/01-flow.md` §4.2–4.5; later slice.)
- Full V2.2 derived surfaces: Coverage overlay, territory syllabus/chapters/staleness, Change entry/diff, History & why, Blast radius/scenarios/leaf. (`docs/01-flow.md` §4.6–4.8; later slice.)
- Agentic editing and any code-writing agent; evolution only (`docs/04-agent.md` §3).
- LSP servers, xterm/PTY terminal implementation, rapid full-repo search; reserved in stack, built with V2.1.
- VS Code extension changes; legacy code stays untouched.
- Provider keys/accounts/cloud sync, web or mobile, extension marketplace, theming beyond the two themes + system.

## Contract delta

New V2 truth from docs pass: `PRODUCT.md`, `docs/adr/0001-standalone-desktop-ide.md`, `docs/01-flow.md`, `docs/02-model.md`, `docs/03-editor.md`, `docs/04-agent.md`, `docs/05-build.md`, `README.md` updated; `design/handoff/ide-overview.md` superseded; V2 design reference note added. `specs/README.md`: 0023 active, 0019 dropped.

New app location and outputs: `app/` with `app/src/`, `app/src-tauri/` (or Electron main if fallback); theme tokens from `docs/03-editor.md`; Trail adapter boundary in Rust/sidecar; local app store for settings/recent repos. No legacy extension state types reused.

## Approach

- Scaffold `app/` with Vite + React + TypeScript; add Tauri 2.13 Rust shell; keep a thin shell-adapter interface so Electron fallback is a shell swap (file, dialog, process, window APIs).
- Build the token CSS layer and base components first (flat Notion dark/light), then the frame (topbar/rail/sidebar/stage/inspector/footbar) and layers (Welcome/Syncing) using mocked states.
- Implement Rust commands: choose/open folder, list repo files, read file text, run `trail status` (no writes to user repo), load/parse Trail wiring snapshot (`graphStamp`, nodes/edges) or show unavailable; derive TerritoryModel minimum (parts, edges, entry points, hotspots) deterministically with provenance.
- Wire React state/router for V2.0 surfaces: welcome → syncing → overview, files, settings modal, palette; theme/state store local; no dead links (later destinations show “planned in V2.x” toast/hidden).
- Spike Tauri first (minimum two shell surfaces + one file read + one process call + one LSP/PTY spawn check on Story Room); measure and switch to Electron only if criteria fail. Record numbers and decision in Findings.

## Tasks

- [ ] T1 — Shell spike: scaffold `app/` Tauri 2.13 shell, open Story Room, spawn `trail status`, spawn a long-lived process (dummy PTY/LSP probe); measure cold start, idle RAM, bundle size, compare with Electron 45 fallback criteria; record decision.
- [ ] T2 — Design tokens + base components + workbench frame; dark/light/system; no colored left-border accents; 1440/1280/1024 layout rules.
- [ ] T3 — Welcome/Syncing layers, local recent repo store, `Open folder…`; Settings modal shell (theme/motion/support toggles persisted); guide unavailable state.
- [ ] T4 — Trail adapter + TerritoryModel minimum + Territory Overview with real Story Room data; code-map statuses/refresh; provenance; inspector; ⌘K palette; basic Files tree + read-only Monaco file view.
- [ ] T5 — Tests (state/navigation, Trail parsing/derivations, token smoke), build, Story Room manual smoke, light/dark screenshots at three breakpoints; docs fold-back and commit.

## Verification

- `app` typecheck, unit tests (Vitest), build, and desktop smoke pass.
- Open Story Room: `trail status` reports in sync; Overview renders real derived parts/edges/entry points/hotspots with `graph`/`derived` provenance; no invented nodes; behind/unavailable states reproducible.
- Files view opens `routes.py` read-only in Monaco with real line count; no editing controls.
- Theme switch and Settings persist across restart; palette ⌘K navigates and filters; no dead destinations.
- Layout checks at 1440×900, 1280×800, 1024×640 in dark and light; no horizontal page overflow; focus visible; reduced motion respected.
- No network calls, accounts, provider keys, or file writes to the user's repo; app usable with no agent.
- Tauri vs Electron numbers recorded in Findings (cold start, idle RAM, bundle, process/LSP spawn success).

## Findings

- (to append during work)
