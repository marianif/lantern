# Lantern — Build

## Status (19 Dec 2026)

- **V2 product direction adopted** (ADR 0001): local desktop IDE, macOS-first, flat Notion-style workbench, read-only current build; agentic editing is the next evolution.
- **Active slice:** `specs/0023-lantern-v2-foundation.md` — V2.0 read-only workbench foundation (Tauri + Monaco).
- **Legacy M0–M20** VS Code extension is complete and verified in specs `0001`–`0022` against Trackly; its code still lives in `src/` and `webview/` for history/reuse but is not extended. `0009` (Claude Code/Gemini CLI) remains pending; `0019` onboarding is dropped (superseded by V2).
- Test target for V2: **Story Room** (`~/Developer/storyroom`, Python/FastAPI + React/TS), not Trackly. Ensure its Trail map is in sync (`trail map`) before real runs; a behind graph must show the `behind` state, not auto-invent.

## Stack (confirmed / proposed)

| Layer | Choice | Notes |
|---|---|---|
| Desktop shell | **Tauri 2.13 + Rust** | macOS-first; **Electron 45** is the measured fallback if process/PTY/LSP/packaging/performance spike fails. Decision recorded in the foundation spec. |
| UI | React 19 + TypeScript + Vite | same web stack; tokens/components in `docs/03-editor.md`; no VS Code webview constraints. |
| Editor | **Monaco** | confirmed (not CodeMirror); paired flat light/dark theme; diff support. |
| Code intelligence | LSP child processes | Python (basedpyright/ruff) and TypeScript first; hover/definition/diagnostics. |
| Terminal / run | xterm.js + PTY | collapsible bottom panel; not part of learning flow. |
| Code map | Trail local CLI/graph | adapter boundary; graphStamp/freshness; no new graph engine. |
| Local storage | SQLite app data | recent repos, settings, coverage, cache; no accounts/provider keys. |
| Optional agent | local CLI adapter | OpenCode / Codex / Claude Code etc; narration only in current build. |
| Tests | Vitest + Playwright (or shell-specific smoke) | UI logic, state transitions, layout smoke; host smoke on Story Room. |

## Planned repo layout

- `app/` — new V2 desktop workbench:
  - `app/src/` React/TypeScript UI (shell, surfaces, state, tokens);
  - `app/src-tauri/` Tauri Rust shell (window, file access, child processes, PTY/LSP/trail/agents bridges, SQLite);
  - `app/tests/` unit/UI tests and host smoke.
- `docs/` — V2 truth (this file set) + `docs/adr/`.
- `specs/` — work log; 0001–0022 legacy verified; 0023 active; future V2 rows pending.
- `design/lantern-v2` (optional snapshot) — exported design reference; live source in the Open Design project `Lantern V2`.
- Legacy `src/`, `webview/`, `tests/` remain until removed/archived after V2 build stabilises; do not mix their state types into `app/`.

## V2 milestones

- **V2.0 Foundation (active, spec 0023):** Tauri + React/Vite shell, Monaco code stage, theme tokens (flat Notion, dark default + light), Welcome/Syncing/Territory Overview, opening Story Room, Trail code-map status/sync, Files free-reading basics, Settings modal shell, ⌘K palette, read-only boundary. Tooling spike picks Tauri or falls back to Electron by measured evidence.
- **V2.1 Reading surfaces (pending):** Component zoom, Flow + Map/Sequence/Data flow/Narrative lenses, Stop/Proof with real Monaco spans, LSP, Ask scoped, all honest states (behind, unavailable, no-agent, stale, loading, failed, answer).
- **V2.2 Coverage, change, history, blast radius (pending):** data models/derived rules from `docs/02-model.md`, Coverage overlay, syllabus/chapters/staleness, Change entry/diff, History & why, Blast radius/scenarios/leaf.
- **V2.3 Agentic editing evaluation (pending, evolution):** plan schema, impact preview, approval, checkpoint, apply, tests/diff, map refresh, decision record — only after V2.0–V2.2 validate real use.

## Legacy extension milestones (verified; history)

M0–M20 produced the VS Code extension: Trail adapter/validation (M0–M2), agent tour/ask (M3–M4), model selection and Codex backend (M5–M6), learning paths/teach-back (M9–M10), file tour and enrichment (M11–M12), spaced review (M13), entry-point discovery (M14), glossary/syntax note (M15), interface redesign and right-side entry points (M16–M17), Lumen UI restyle and theme tokens (M18–M19), Choose a path V2 (M20). Details: `specs/0001`–`0022`. M6b Claude Code/Gemini native adapters remain pending; M7/M8 were dropped; M21 onboarding is dropped.

## Verification gates for V2 slices

- `npm run typecheck`, `npm test`, UI/app build pass.
- App smoke on Story Room: open repo, sync code map, render Overview/Component/Flow/Stop, verify provenance and anchors against the real Trail snapshot; no invented structure.
- Layout: dark + light at 1440×900, 1280×800, 1024×640; no horizontal page scroll; keyboard focus visible; reduced motion respected.
- Local-only check: no network/API keys/accounts introduced; runs with no agent configured.
- For agentic slices only (later): checkpoint/rollback, approval gate, test evidence, no silent edits.

## Risks / notes

- Tauri system WebView (WKWebView) vs Chromium differences; prototype spike decides before committing to a shell.
- Trail graph can be behind code; the app must show `behind` and never draw stale structure as current.
- Monaco/LSP/PTY are heavy child processes; measure startup and RAM in the spike.
- Existing legacy extension docs were replaced in this pass; their truth lives only in verified specs 0001–0022 and the `docs/03-editor.md`/`01-flow.md` rewrite history.
