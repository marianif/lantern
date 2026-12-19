# Lantern — Build

## Status (19 Dec 2026)

- **V2 product direction adopted** (ADR 0001): local desktop IDE, macOS-first, flat Notion-style workbench, read-only current build; agentic editing is the next evolution.
- **V2.0 foundation is built and verified** — `specs/0023-lantern-v2-foundation.md` (status `verified`). The read-only workbench lives in `app/` with Tauri 2.13.1 + Monaco 0.58 and opens **Story Room** against its real local Trail code map. No Electron fallback was needed.
- **V2.1a reading surfaces are built and verified** — `specs/0024-lantern-v2-reading-surfaces.md` (status `verified`): Component zoom boundary board, deterministic Flow proposals/user traces, Map / Sequence / Data flow / Narrative lenses, and Stop/Proof with real files, highlighted spans and stale-anchor revalidation.
- **Next slice:** V2.1b language intelligence & scoped guide is a `pending` row in `specs/README.md` (LSP, terminal/PTY UI, optional local CLI narration + scoped Ask with loading/failed/answer states). V2.2 and V2.3 stay pending rows.
- **Legacy M0–M20** VS Code extension is complete and verified in specs `0001`–`0022` against Trackly; its code still lives in `src/` and `webview/` for history/reuse but is not extended. `0009` (Claude Code/Gemini CLI) remains pending; `0019` onboarding is dropped (superseded by V2).
- Test target for V2: **Story Room** (`~/Developer/storyroom`, Python/FastAPI + React/TS), not Trackly. Ensure its Trail map is in sync before real runs; while behind, the app shows the `behind` banner and never presents the old graph as current.

## Stack (implemented in V2.0 / reserved for later)

| Layer | Choice | Notes |
|---|---|---|
| Desktop shell | **Tauri 2.13.1 + Rust (edition 2024)** | Implemented. **Electron 45** was the measured fallback; Tauri passed the shell spike (release 13.1 MiB `.app`, cold launch 1.5 s, warm 0.4 s, idle ~96 MB RSS) so no Electron shell was built. |
| UI | **React 19.3.1 + TypeScript 7.1 + Vite 8.4** | Implemented; flat Notion tokens from `docs/03-editor.md` in `app/src/styles.css`; no VS Code webview constraints. |
| Editor | **Monaco 0.58 + @monaco-editor/react 4.7** | Implemented, lazily loaded shared chunk (`MonacoCode`); paired `lantern-dark` / `lantern-light` themes; basic tokenization and read-only models. V2.1a adds Stop/Proof span highlight (whole-line decoration + line-gutter marker + reversed selection scrolled to the start) and anchor revalidation against the real file. LSP hover/definition/diagnostics arrive with V2.1b. |
| Dialogs | **tauri-plugin-dialog 2.9** | Implemented native folder picker (`dialog:allow-open` capability); the browser dev preview falls back to a path dialog. |
| Code intelligence | LSP child processes | Pending V2.1b: Python (basedpyright/ruff) and TypeScript first; no LSP server is connected in V2.1a. |
| Terminal / run | xterm.js + PTY | Pending V2.1b: collapsible bottom panel, not part of the learning flow. Shell process + PTY spawn probe already passed in the V2.0 spike; footbar Terminal/Problems/Output anchors show the V2.1b toast. |
| Code map | **Trail local CLI + `wiring.json`** | Implemented in the Rust bridge: `trail status --json` for freshness, direct snapshot read (`graphStamp` = first 16 hex of SHA-256), `trail build` only on explicit refresh. No new graph engine. |
| Local storage | **App-local JSON `state.json`** (V2.0) | Implemented in Tauri `app_data_dir()` for settings + recent repos. Flow selection/lens/step are in-memory UI state; no flow is persisted as data (proposals are recomputed from the snapshot). SQLite is introduced when coverage/history/narration records need it (V2.1b/V2.2). No accounts/provider keys. |
| Optional agent | local CLI adapter | Pending V2.1b; V2.0–V2.1a only detects installed CLI names in Settings and never launches one. V2.1a Flow/Narrative claims are deterministic `derived` prose, not AI narration. |
| Tests | **Vitest 5 + Cargo unit tests + shell smoke** | Implemented: `app/src/**/*.test.ts` (pure territory/state/files/palette + `flow.test.ts` covering proposals, cycles, user flows, sequence, narrative stale drop, highlight bounds, component boundary and node connections), Rust tests in `src-tauri/src/lib.rs` (real Story Room snapshot, path guard, long-lived child, PTY probe), `app/scripts/shell-smoke.mjs` launch probe, browser dev smoke via the dev-only bridge. No Playwright dependency yet; a real UI runner can be added in V2.1b. |

## Repo layout (implemented)

- `app/` — V2 desktop workbench:
  - `app/src/` React/TypeScript UI: `App.tsx`, `styles.css`, `components/` (Welcome, Syncing, TopBar, Rail, Sidebar with System/Files/Flow, Overview, ComponentZoom, FlowView + FlowInspector, StopView with StopStage/StopInspector, Inspector with Overview/File inspectors, FilesView, MonacoCode, SettingsModal, Palette, OpenFolderDialog), `model/` (pure trail/territory/component/flow/state/files/palette helpers + Vitest tests), `api/bridge.ts` (Tauri `invoke` with dev-only HTTP fallback), `types.ts`.
  - `app/src-tauri/` Tauri Rust shell: `src/lib.rs` commands `open_repo`, `refresh_code_map`, `read_repo_file`, `get_app_state`, `set_app_state`, `detect_local_agents`; `tauri.conf.json`, `capabilities/default.json`, `icons/`.
  - `app/scripts/dev-bridge.ts` — Vite dev-server middleware that mirrors the Rust commands for browser preview and UI smoke; never shipped in the desktop bundle.
  - `app/scripts/shell-smoke.mjs` — launches the `.app` binary, waits for `LANTERN_PAGE_LOADED`, samples RSS, reports bundle size and stops it.
  - `app/scripts/icon.svg` + `src-tauri/icons/` — generated Lantern app icon set.
- `docs/` — V2 truth (this file set) + `docs/adr/`.
- `specs/` — work log; 0001–0022 legacy verified; 0023, 0024 verified; V2.1b, V2.2, V2.3 pending rows.
- `design/lantern-v2/README.md` — design reference note; live prototype source in the Open Design project `Lantern V2`.
- Legacy `src/`, `webview/`, `tests/` remain until removed/archived after V2 stabilises; do not mix their state types into `app/`.

## V2 milestones

- **V2.0 Foundation (verified, spec 0023):** Tauri + React/Vite shell, Monaco read-only Files, flat Notion tokens (dark default + light + system, reduced motion), Welcome/Syncing/Territory Overview from the real Trail graph, `In sync` / `Behind` / `Unavailable` states with local refresh, Settings modal, ⌘K palette with planned-destination toasts, local JSON state, read-only boundary.
- **V2.1a Reading surfaces (verified, spec 0024):** Component zoom boundary board, deterministic Flow proposals + user traces, Map / Sequence / Data flow / Narrative lenses (same steps; deterministic anchored Narrative `derived`), Stop/Proof with real files, highlighted spans, connections, blast-radius preview card and stale-anchor revalidation; Flow enabled in palette and `⌘2`; Files `Open flow` wired.
- **V2.1b Language intelligence & scoped guide (pending):** LSP hover/definition/diagnostics child process, terminal/PTY UI (`xterm.js`), optional local CLI narration and scoped Ask with anchor validation, claim-anchored loading/failed/answer states.
- **V2.2 Coverage, change, history, blast radius (pending):** data models/derived rules from `docs/02-model.md`, Coverage overlay, syllabus/chapters/staleness, Change entry/diff, History & why, Blast radius/scenarios/leaf.
- **V2.3 Agentic editing evaluation (pending, evolution):** plan schema, impact preview, approval, checkpoint, apply, tests/diff, map refresh, decision record — only after V2.0–V2.2 validate real use.

## Legacy extension milestones (verified; history)

M0–M20 produced the VS Code extension: Trail adapter/validation (M0–M2), agent tour/ask (M3–M4), model selection and Codex backend (M5–M6), learning paths/teach-back (M9–M10), file tour and enrichment (M11–M12), spaced review (M13), entry-point discovery (M14), glossary/syntax note (M15), interface redesign and right-side entry points (M16–M17), Lumen UI restyle and theme tokens (M18–M19), Choose a path V2 (M20). Details: `specs/0001`–`0022`. M6b Claude Code/Gemini native adapters remain pending; M7/M8 were dropped; M21 onboarding is dropped.

## Verification gates for V2 slices

- From `app/`: `npm run typecheck`, `npm test`, `npm run build`; from `app/src-tauri/`: `cargo test`; desktop smoke via `npm run tauri:build` (debug) or `npm run tauri:release` (release) + `npm run smoke:shell`.
- App smoke on Story Room: open repo, read Trail status/snapshot, render Overview parts/edges/entry candidates/hotspots with provenance; verify no invented structure; check behind/unavailable states; verify `trail build` refresh updates the snapshot.
- Files view opens a real source file read-only in Monaco with real line count; other files open in tabs.
- Flow/Stop smoke on Story Room: proposals and user traces come only from resolved `calls` paths; all four lenses keep the same steps/order; selecting a step opens Stop/Proof with the real file and highlighted span; Previous/Next and `←`/`→` move steps; Component zoom board and breadcrumb round-trips work; malformed spans/out-of-file anchors hide prose.
- Theme switch and Settings persist across restart; palette ⌘K navigates, filters and planned entries show milestone toasts; no dead destinations.
- Layout: dark + light at 1440×900, 1280×800, 1024×640; no horizontal page scroll; keyboard focus visible; reduced motion respected.
- Local-only check: no network/API keys/accounts introduced; runs with no agent configured.
- For agentic slices only (later): checkpoint/rollback, approval gate, test evidence, no silent edits.

## Risks / notes

- Tauri uses macOS WKWebView; V2.0 verified layout and Monaco rendering in both the release shell and the browser dev preview. V2.1a keeps Monaco in its own lazy chunk shared by Files and Stop (main bundle ~335 kB; Monaco chunk ~4.1 MB). WKWebView-specific regressions still need re-checking when LSP/PTY land in V2.1b.
- Trail graph can be behind code; the app shows `behind` and never draws stale structure as current. Exact changed-file listing waits for the coverage/change slice; V2.0 names the caveat honestly.
- Monaco currently ships as a lazily loaded 4.1 MB chunk (all basic languages) + workers; release `.app` is 13.1 MiB and loads it only when Files or Stop opens (Stop/Proof and Files share the chunk via `MonacoCode`). Tree-shaking languages can wait until real usage justifies it.
- Existing legacy extension docs were replaced in the V2 docs pass; their truth lives only in verified specs 0001–0022 and the `docs/03-editor.md`/`01-flow.md` rewrite history.
