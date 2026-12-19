# 0023 — Lantern V2 foundation: read-only desktop workbench

Status: verified
Milestone: V2.0
Covers: `PRODUCT.md` (V2 positioning, current phase), `docs/adr/0001-standalone-desktop-ide.md`, `docs/01-flow.md` (§1–4.1, frame, palette), `docs/02-model.md` (§1–2 Territory/app state), `docs/03-editor.md` (§1–2, tokens, frame, copy basic), `docs/04-agent.md` (§1 Trail, no-agent state), `docs/05-build.md` (V2.0, stack, planned layout), `README.md`
Next step: None for V2.0 — verified. V2.1 reading surfaces is a pending row; write its spec when work starts.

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

- [x] T1 — Shell spike: scaffold `app/` Tauri 2.13 shell, open Story Room, spawn `trail status`, spawn a long-lived process (dummy PTY/LSP probe); measure cold start, idle RAM, bundle size, compare with Electron 45 fallback criteria; record decision.
- [x] T2 — Design tokens + base components + workbench frame; dark/light/system; no colored left-border accents; 1440/1280/1024 layout rules.
- [x] T3 — Welcome/Syncing layers, local recent repo store, `Open folder…`; Settings modal shell (theme/motion/support toggles persisted); guide unavailable state.
- [x] T4 — Trail adapter + TerritoryModel minimum + Territory Overview with real Story Room data; code-map statuses/refresh; provenance; inspector; ⌘K palette; basic Files tree + read-only Monaco file view.
- [x] T5 — Tests (state/navigation, Trail parsing/derivations, token smoke), build, Story Room manual smoke, light/dark screenshots at three breakpoints; docs fold-back and commit.

## Verification

- `app` typecheck, unit tests (Vitest), build, and desktop smoke pass.
- Open Story Room: `trail status` reports in sync; Overview renders real derived parts/edges/entry points/hotspots with `graph`/`derived` provenance; no invented nodes; behind/unavailable states reproducible.
- Files view opens `routes.py` read-only in Monaco with real line count; no editing controls.
- Theme switch and Settings persist across restart; palette ⌘K navigates and filters; no dead destinations.
- Layout checks at 1440×900, 1280×800, 1024×640 in dark and light; no horizontal page overflow; focus visible; reduced motion respected.
- No network calls, accounts, provider keys, or file writes to the user's repo; app usable with no agent.
- Tauri vs Electron numbers recorded in Findings (cold start, idle RAM, bundle, process/LSP spawn success).

## Findings

- 2026-12-19 — **Shell spike (T1): Tauri 2.13.1 + Rust 1.100.1 (edition 2024) passed on macOS 26.7 (arm64); Electron 45 fallback was not built.** Release bundle `Lantern.app` is **13.11 MiB**; cold launch to page loaded **1,517 ms**, warm launch **384–430 ms**, idle RSS **95.6–96.8 MB** (debug bundle 34.65 MiB). `trail status --json` and `trail build` spawn correctly from the Rust bridge (it resolves the nvm-installed Trail binary and prepends its directory to `PATH`). Long-lived child (`sleep 30` + kill) and PTY probe via `/usr/bin/script -q /dev/null /bin/sh -c 'echo PTY_OK'` pass as Cargo tests. The native window renders Welcome at 1440×900 (screenshot checked); release app at `app/src-tauri/target/release/bundle/macos/Lantern.app`.
- 2026-12-19 — **Story Room real snapshot after Refresh code map:** 112 files, 1,444 nodes, 3,981 edges, 516 unresolved/external edges, graph stamp `a2d7729b6b513e9d`. Seven derived parts: apps/api, apps/web, packages, packages/binder, packages/operators, scripts, tests. Six resolved cross-part links: scripts→packages/operators 59, tests→packages/operators 49, tests→packages/binder 41, apps/api→packages/binder 17, scripts→packages/binder 13, tests→scripts 4. `apps/web` ↔ `apps/api` has no resolved static edge (HTTP is not a call edge); the Overview reports 0 outgoing/incoming for `apps/web` rather than inventing one. Refreshing updated Story Room's `.trail` cache to 1,444 nodes.
- 2026-12-19 — **Browser dev smoke (Vite dev server + dev-only bridge):** Story Room and a no-map temp repo. Verified Welcome, Syncing (transient), Overview behind/in-sync/unavailable, part selection, Connections jump, Entry candidates → Open file, Files tabs/close/support file, Show in System map, ⌘K palette filter/Enter/Esc, planned toasts (Coverage, Changes, Flow, Blast radius, Open flow), Settings (Dark/Light, Reduce motion, support folders, Refresh on open, Detect local agents), theme persistence across reload. Layout checked at 1440×900, 1280×800 and 1024×640 in dark and light: no horizontal page overflow; 1024 widths are sidebar 184 / inspector 264 / stage 528. Console errors: 0. `routes.py` opens read-only in Monaco at 1,625 lines / 66 KB; support test file 254 lines / 9.2 KB.
- 2026-12-19 — **Build decisions vs design docs:** (a) at narrow widths panels compress instead of hiding the sidebar at ≤1360 so Files tree + inspector stay usable at 1024 (`docs/03-editor.md` updated); (b) the Syncing layer has no Skip because sync is one real local read, not a timed fake wait (`docs/01-flow.md` updated); (c) V2.0 storage is app-data `state.json`; SQLite deferred; (d) `refreshOnOpen` works; `coverageOverlayOnOpen` persists but only applies in V2.2 and its helper says so; (e) `detect_local_agents` only reports PATH hits and never connects/runs a CLI; (f) the Changes rail badge uses the real working-tree entry count from `git status --porcelain` (hidden at 0), and no change callout is drawn on Overview without a change model; (g) entry candidates are filename-rule candidates only — route handlers are not enumerated in V2.0; (h) the Tauri production bundle has no network calls; the `/__lantern/*` bridge exists only in `vite dev`.
- 2026-12-19 — **Verification:** `npm run typecheck` pass; `npm test` 9/9; `cargo test` 7/7 (real Story Room snapshot/read, path traversal rejection, long-lived child, PTY probe, language map, home path, agent detection); `npm run build` pass; `npx tauri build --debug --bundles app` and `npx tauri build --bundles app` pass; release shell smoke pass. No editing controls in Files; no network/account/provider-key surface.
