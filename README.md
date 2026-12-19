# Lantern — map-first local IDE

**Lantern is a local desktop IDE that keeps a whole codebase understandable while people and agents work on it.** The system territory — parts, boundaries, entry points, flows, history, coverage — is the persistent surface; code, flows and agents are lenses on it.

> **Status (19 Dec 2026):** Lantern V2 product direction adopted (ADR 0001). **V2.0 foundation is built and verified** — read-only local desktop workbench with Tauri 2.13 + Monaco in `app/` (`specs/0023-lantern-v2-foundation.md`, status `verified`). The interactive design prototype lives in Open Design; the next slice (reading surfaces: Flow, Stop/Proof, scoped Ask) is a pending V2.1 row in `specs/README.md`. The older VS Code extension (M0–M20) is **legacy history** in `specs/0001`–`0022` and the existing `src/` / `webview/` code.

## What it is

- A **map-first local IDE**: Territory Overview is the home, not a chat or a landing page. Zoom coherently: Territory → Component → Flow → Stop/Proof → Coverage overlay.
- **Read-only first**: understand, navigate, verify evidence, inspect change entry/diff, history & why, blast radius and territory syllabus. The guide never edits your code in this phase.
- **Honest by construction**: graph decides structure, optional local AI narrates with anchors only. Behind map, unavailable map, no agent, stale claim, loading, failure, empty history and zero dependents are explicit states.
- **Local-first, agent-agnostic, no accounts or keys in Lantern.** Works fully with no agent configured.
- **Education is implicit and explicit**, not the whole identity: students, new hires and agent-native developers share the same surface.

**Next evolution (north star, not current contract):** map-first agentic editing — select an object, agent returns a plan, the map previews impact and risks, you approve in a local checkpoint, tests/diff run, the code map and coverage refresh, a decision record stays on the code. See `PRODUCT.md` and `docs/04-agent.md`.

## Run the V2.0 app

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
cd src-tauri && cargo test   # Rust bridge tests, includes real Story Room smoke when present
```

What V2.0 does: Welcome with local recent repositories, native folder picker, honest Syncing layer, **Territory Overview** derived live from the Trail code map (parts, cross-part edges, entry candidates, hotspots, unresolved edges, `derived` / `graph` provenance), `In sync` / `Behind` / `Unavailable` code-map states with local **Refresh code map**, **Files** read-only tree + Monaco tabs + file facts, **Settings** modal (Dark/Light/System, reduce motion, support folders, refresh on open, local guide status + CLI detection, local data notice) and **⌘K palette** with planned destinations labelled `V2.1` / `V2.2`. Everything is read-only: no file edits, no code-writing agent, no terminal/LSP yet.

`app/` layout: `src/` UI and pure model (`model/territory.ts`), `src-tauri/` Rust commands and unit tests, `scripts/dev-bridge.ts` dev-only browser bridge, `scripts/shell-smoke.mjs` release/debug launch probe. Test target is Story Room (`~/Developer/storyroom`).

## Design prototype

The full interactive mock lives in the local **Open Design** project `Lantern V2`:

- `index.html` — integrated walkthrough: Welcome → Syncing → Overview → Component/History → Flow & lenses → Stop/Blast radius → Coverage/Syllabus → Change entry/Diff → Files → Settings; 30 destinations in the ⌘K palette.
- `design-system.html`, `brand-brief.md`, `states.html`, `chrome.html`, `change-entry.html`, `history-why.html`, `blast-radius.html`, `multi-rep.html`, `coverage-syllabus.html`.

It is static HTML/JS with sample data from **Story Room** (`~/Developer/storyroom`): no accounts, no backend, no network, no real repository touched. Design truth for implementation: `docs/03-editor.md`. Design reference: [design/lantern-v2/README.md](design/lantern-v2/README.md).

## V2 stack

**Implemented in V2.0:** Tauri 2.13.1 + Rust (edition 2024; Electron 45 was the measured fallback but Tauri passed the spike) · React 19.3.1 + TypeScript 7.1 + Vite 8.4 · Monaco 0.58 via `@monaco-editor/react` · tauri-plugin-dialog 2.9 · app-local JSON state in the Tauri app-data directory · Trail local code map. **Reserved for later slices:** LSP child processes, xterm.js + PTY terminal, SQLite store, optional local CLI narration (V2.1), derived coverage/change/history/blast-radius models (V2.2), agentic editing (V2.3). See `docs/05-build.md`.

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
| Spec workflow, index, verified V2.0 slice, pending V2.1 | [specs/README.md](specs/README.md) |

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
