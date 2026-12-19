# Lantern — map-first local IDE

**Lantern is a local desktop IDE that keeps a whole codebase understandable while people and agents work on it.** The system territory — parts, boundaries, entry points, flows, history, coverage — is the persistent surface; code, flows and agents are lenses on it.

> **Status (19 Dec 2026):** Lantern V2 product direction adopted (ADR 0001). **V2.0 (spec 0023), V2.1a reading surfaces (spec 0024) and V2.1b language intelligence, terminal & scoped guide (spec 0025) are built and verified** — read-only local desktop workbench with Tauri 2.13 + Monaco in `app/`. Territory, Component zoom, Flow with four lenses, Stop/Proof, LSP diagnostics/hover/definition, a local PTY terminal with Problems panel and the optional Codex CLI read-only scoped guide all run on the real local Trail map. The next slice is **V2.2** (coverage/syllabus, change/history, blast radius) as a pending row in `specs/README.md`; V2.3 remains pending. The older VS Code extension (M0–M20) is **legacy history** in `specs/0001`–`0022` and the existing `src/` / `webview/` code.

## What it is

- A **map-first local IDE**: Territory Overview is the home, not a chat or a landing page. Zoom coherently: Territory → Component → Flow → Stop/Proof → Coverage overlay.
- **Read-only first**: understand, navigate, verify evidence, inspect change entry/diff, history & why, blast radius and territory syllabus. The guide never edits your code in this phase.
- **Honest by construction**: graph decides structure, optional local AI narrates with anchors only. Behind map, unavailable map, no agent, stale claim, loading, failure, empty history and zero dependents are explicit states.
- **Local-first, agent-agnostic, no accounts or keys in Lantern.** Works fully with no agent configured.
- **Education is implicit and explicit**, not the whole identity: students, new hires and agent-native developers share the same surface.

**Next evolution (north star, not current contract):** map-first agentic editing — select an object, agent returns a plan, the map previews impact and risks, you approve in a local checkpoint, tests/diff run, the code map and coverage refresh, a decision record stays on the code. See `PRODUCT.md` and `docs/04-agent.md`.

## Run the app (V2.0 + V2.1a + V2.1b)

The read-only workbench lives in `app/` (Tauri 2.13 + Rust shell, React 19 + TypeScript + Vite, Monaco 0.58). It uses the local `trail` CLI for `trail status` / `trail build` and reads `.trail/cache/.graph/wiring.json`; no accounts, provider keys or network services.

```bash
cd app
npm install
npm run dev              # browser preview with the dev-only local bridge
npm run tauri:dev        # native desktop app in development
npm run tauri:build      # debug .app bundle
npm run tauri:release    # release .app bundle
npm test                 # Vitest model tests
npm run typecheck
cd src-tauri && cargo test   # Rust bridge, LSP, PTY and guide tests

# optional local language servers for LSP (not bundled; dev smoke uses app/.tools)
npm install --prefix .tools pyright typescript-language-server typescript
# optional live Pyright smoke against Story Room
cd src-tauri && LANTERN_PYRIGHT_LANGESERVER="$PWD/../.tools/node_modules/.bin/pyright-langserver" cargo test live_pyright -- --ignored
```

What the app does now:

- **V2.0:** Welcome with local recent repositories, native folder picker, honest Syncing layer, **Territory Overview** derived live from the Trail code map (parts, cross-part edges, entry candidates, hotspots, unresolved edges, `derived` / `graph` provenance), `In sync` / `Behind` / `Unavailable` states with local **Refresh code map**, **Files** read-only tree + Monaco tabs + file facts, **Settings** modal (Dark/Light/System, reduce motion, support folders, refresh on open, local guide status + CLI detection, local data notice) and **⌘K palette**.
- **V2.1a:** **Component zoom** with a three-column boundary board (`Used by` · `Inside` · `Depends on`) and per-symbol `Trace`; **Flow** proposals and user-traced flows derived deterministically from resolved `calls` paths, with four linked lenses **Map / Sequence / Data flow / Narrative**; **Stop/Proof** opens the real file in read-only Monaco at the highlighted span with `Flow` / `Previous` / `Next` / `Open file`, deterministic anchored explanation, resolved callers/callees and a planned Blast radius preview card. `Open flow` in Files works; palette Flow and `⌘2` are live; `←`/`→` move steps in Stop. Narrative in V2.1a is graph-derived `derived` prose, not AI.
- **V2.1b:** **Language intelligence (LSP)** on Python and TypeScript/JS files — local Pyright / typescript-language-server diagnostics appear as Monaco squiggles, in the inspector's Language intelligence section and in the **Problems** panel; cursor-scoped **Hover** and **Definition** buttons show real server results (or honest unavailable/empty states). **Bottom panel:** Terminal opens a local user-typed PTY shell in xterm.js (desktop app; browser preview explains the desktop-only boundary); Problems lists active-file diagnostics with a count badge. **Optional scoped guide:** when Codex CLI is found, inspector Ask boxes are enabled for the selected part/flow/stop/file; context and an anchor allow-list are built locally, Codex runs with `--sandbox read-only` and a strict JSON schema, and only claims with validated anchors are shown (`narrated` chip + anchor chips). Loading skeleton, follow-up input, `Narration unavailable` on failure/invalid output/zero anchored claims, and clearing on scope/repo/graph-stamp change are implemented. No keys/accounts stored; no agent launch when guide is off.
- Everything is read-only: no source edits, no code-writing agent. The terminal accepts only what the user types; the guide runs read-only and has no terminal control.

`app/` layout: `src/` UI and pure models (`model/territory.ts`, `model/component.ts`, `model/flow.ts`, `model/lsp.ts`, `model/guide.ts`), `src-tauri/` Rust commands (`lib.rs`, `lsp.rs`, `terminal.rs`, `guide.rs`) and unit tests, `scripts/dev-bridge.ts` dev-only browser bridge (mirrors LSP and guide; terminal is desktop-only), `scripts/shell-smoke.mjs` release/debug launch probe. Test target is Story Room (`~/Developer/storyroom`).

## Design prototype

The full interactive mock lives in the local **Open Design** project `Lantern V2`:

- `index.html` — integrated walkthrough: Welcome → Syncing → Overview → Component/History → Flow & lenses → Stop/Blast radius → Coverage/Syllabus → Change entry/Diff → Files → Settings; 30 destinations in the ⌘K palette.
- `design-system.html`, `brand-brief.md`, `states.html`, `chrome.html`, `change-entry.html`, `history-why.html`, `blast-radius.html`, `multi-rep.html`, `coverage-syllabus.html`.

It is static HTML/JS with sample data from **Story Room** (`~/Developer/storyroom`): no accounts, no backend, no network, no real repository touched. Design truth for implementation: `docs/03-editor.md`. Design reference: [design/lantern-v2/README.md](design/lantern-v2/README.md).

## V2 stack

**Implemented in V2.0–V2.1b:** Tauri 2.13.1 + Rust (edition 2024; Electron 45 was the measured fallback but Tauri passed the spike) · React 19.3.1 + TypeScript 7.1 + Vite 8.4 · Monaco 0.58 via `@monaco-editor/react` (lazy shared chunk, span highlight, LSP markers) · LSP child processes (`pyright-langserver`, `typescript-language-server`; not bundled) · xterm.js 6 + `portable-pty` 0.9 desktop terminal · optional Codex CLI read-only scoped guide (`codex exec --sandbox read-only`) · tauri-plugin-dialog 2.9 · app-local JSON state in the Tauri app-data directory · Trail local code map · deterministic graph-derived flow/proof models and narrative. **Reserved for later slices:** SQLite store, derived coverage/change/history/blast-radius models (V2.2), agentic editing (V2.3). See `docs/05-build.md`.

App location: `app/` (`app/src/` UI, `app/src-tauri/` Rust shell). Legacy extension code in `src/` + `webview/` is not extended.

## Truth documents

| Topic | File |
|---|---|
| What/why, audience, principles, success, risks | [PRODUCT.md](PRODUCT.md) |
| Hard-to-reverse decision: standalone desktop IDE | [docs/adr/0001-standalone-desktop-ide.md](docs/adr/0001-standalone-desktop-ide.md) |
| Flows, surfaces, honest states | [docs/01-flow.md](docs/01-flow.md) |
| Territory, coverage, change, history, blast radius models | [docs/02-model.md](docs/02-model.md) |
| Visual language, tokens, workbench layout, copy, accessibility | [docs/03-editor.md](docs/03-editor.md) |
| Trail integration, optional local guide, future editing boundary | [docs/04-agent.md](docs/04-agent.md) |
| Stack, repo layout, milestones, verification | [docs/05-build.md](docs/05-build.md) |
| Spec workflow, index, verified V2.0–V2.1b slices, pending V2.2 | [specs/README.md](specs/README.md) |

## Verify a real repository

Use **Story Room** (`~/Developer/storyroom`, Python/FastAPI + React/TS), not Trackly:

```bash
cd ~/Developer/storyroom
trail status        # code map should be in sync before real runs
trail map --json --no-refresh | head
```

If the code map is behind, Lantern must show `Code map · Behind`, not present old structure as current. Legacy Trackly was used for the verified M0–M20 extension specs; those references stay in `specs/`.

## History

M0–M20 built and verified the VS Code extension (Trail adapter, tours, ask, learning paths, file tour, spaced review, entry points, glossary, Lumen UI, theme tokens, Choose a path V2). That work is preserved in `specs/0001`–`0022` and legacy `src/`/`webview/`. `0009` (Claude Code/Gemini CLI legacy adapters) is still pending; `0019` onboarding was dropped because V2 supersedes it.

## Language

Everything in the repository is English: code, docs, specs, prompts, UI copy, tests. Italian exists only in live conversation with the owner.
