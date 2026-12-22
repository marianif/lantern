# Lantern — map-first local IDE

**Lantern is a local desktop IDE that keeps a whole codebase understandable while people and agents work on it.** The system territory — parts, boundaries, entry points, flows, history, coverage — is the persistent surface; code, flows and agents are lenses on it.

> **Status (20 Dec 2026):** Lantern V2 product direction adopted (ADR 0001). **V2.0 (spec 0023), V2.1a reading surfaces (spec 0024), V2.1b language intelligence, terminal & scoped guide (spec 0025) and V2.2 coverage, change, history & blast radius (spec 0026) are built and verified** — the read-only local desktop workbench with Tauri 2.13 + Monaco in `app/`. Territory, Component zoom, Flow with four lenses, Stop/Proof, LSP diagnostics/hover/definition, a local PTY terminal with Problems panel, the optional Codex CLI read-only scoped guide, and the derived V2.2 surfaces (Coverage overlay + territory syllabus/chapters/staleness, Change entry + diff proof, History & why, Blast radius/scenarios/leaf) all run on the real local Trail map and local git/docs. The read-only phase V2.0–V2.2 is complete; **V2.2c OpenCode ACP interactive agent (spec 0027) is built and verified**: OpenCode is the primary local agent provider via `opencode acp`, shown in the right-dock `Inspector · Agent` tab, with scoped Ask via a dedicated ACP session and a read-only boundary (plan mode + child `OPENCODE_CONFIG_CONTENT` denying shell/edit/web/subagent + ACP permission rejection). **Overview V3 — System reading (spec 0028) is built and verified**: a bounded Trail digest (visible manifest) feeds a dedicated read-only ACP session that returns validated reading JSON (title, summary, human areas with roles, evidence-anchored links, orientation); human areas are stored per repo keyed by graph stamp, drive the Overview system map, area inspector, Syllabus and Coverage, and work with human-labelled deterministic derived areas when OpenCode is off or no reading exists. **Overview V3.1 — human-first simplification (spec 0029) is built and verified**: removed the redundant `Links between areas` strip, Overview Entry candidates/Hotspots panels, area-inspector Links/Evidence files and Component zoom/part inspector while keeping the System map, reading, orientation, coverage, scoped Ask, Flow/Stop, History, Blast radius, Files and Agent. **Overview V3.2 — home cleanup, shell reading control & language icons (spec 0030) is built and verified**: reading status/digest/regenerate moved from the home to a top-bar reading pill + popover and Settings → System reading; home stat tiles and info strip removed; language icons inline with the repo name; search button removed from the left rail. **Overview V3.3 — shell fixes + dynamic Area guide (spec 0031) is built and verified**: right dock `Agent · Inspector` (Agent default, slim area Inspector), clickable repo switcher, collapsible sidebar closed by default, dynamic Area guide for the selected map area (brief, Good to know, flexible start steps, Made with, Around it, Your reading, Open chapter + Ask → Inspector), system reading path when nothing is selected, extended reading JSON. **Git area in the shell (spec 0033) is built and verified**: rail `Git` opens a collapsible sidebar with `Changes · Commits · Decisions` tabs; `Commits` is a local commit tree (last 40 across local branches, tags and HEAD; lanes, ref chips, merges) and clicking a commit opens its changed `A/M/D/R` files and the selected file's real unified diff via `read_commit_file_diff` (read-only, local, binary/rename/merge-aware); Change entry/diff proof and ADR decision records live in the same sidebar; slim commit inspector; card-heavy History overview retired; System map untouched. **Change entry v2 (spec 0034) is built and verified**: Git › Changes sidebar is the single file list with `A/M/D/R` status badges; Change entry overview follows `What of <repo> changed` with four honest stats (`files changed`, `diff size`, `parts touched`, `safe to skim` — no coverage impact/claims stale), `What you need to understand` unit rows with agent-narrated titles/descriptions plus deterministic files/spans/order/counts (`Open →`), and a `Safe to skim` summary whose `show N files` focuses the sidebar group; Diff proof is single-pane full-width. Explicit `Narrate changes` calls read-only OpenCode ACP with a bounded diff digest, strict id-anchored JSON validation, per-unit deterministic fallback, `narrated`/`derived` provenance, stale/error/agent-off states and in-memory fingerprint cache; no backend changes. Decision-check path-existence limits are documented; Spec visualizer and the right-side `Guide · Change` panel are recorded as future evolutions. **System journey compass & area card (spec 0035) is built and verified**: the System map is untouched; the sidebar on Overview is a context path compass (`Where you are` / `What next`, max 3 verified steps — Area / Flow / Concept — from a fresh reading or code-map facts, no saved state and no coverage marks) and `Open area →` opens the area card (`area` view: provenance + languages, brief + Good to know only when fresh, How it connects, What’s inside with files and entry points, flows, concepts). Orientation cards and the Overview Area guide are retired (Coverage overlay keeps the Area guide); the Inspector for areas is only the scoped Ask. **Next pending**: evolutions V3.4 terminal tab + icon tabs, Plugin API/community plugins, Guided codebase tour, Spec visualizer, Change guide panel (`Guide · Change`, possible); V2.3a/V2.3b agentic editing postponed. The older VS Code extension (M0–M20) is **legacy history** in `specs/0001`–`0022` and the existing `src/` / `webview/` code.

## What it is

- A **map-first local IDE**: Territory Overview is the home, not a chat or a landing page. Zoom coherently: Territory → Component → Flow → Stop/Proof → Coverage overlay.
- **Read-only first**: understand, navigate, verify evidence, inspect change entry/diff, history & why, blast radius and territory syllabus. The guide never edits your code in this phase.
- **Honest by construction**: graph decides structure, optional local AI narrates with anchors only. Behind map, unavailable map, no agent, stale claim, loading, failure, empty history and zero dependents are explicit states.
- **Local-first, agent-agnostic, no accounts or keys in Lantern.** Works fully with no agent configured.
- **Education is implicit and explicit**, not the whole identity: students, new hires and agent-native developers share the same surface.

**Next evolution (north star, not current contract):** map-first agentic editing — select an object, agent returns a plan, the map previews impact and risks, you approve in a local checkpoint, tests/diff run, the code map and coverage refresh, a decision record stays on the code. See `PRODUCT.md` and `docs/04-agent.md`.

## Run the app (V2.0–V2.2 + V2.2c agent)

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
- **V2.1a + V2.1b (Component zoom retired in spec 0029):** **Flow** proposals and user-traced flows derived deterministically from resolved `calls` paths, with four linked lenses **Map / Sequence / Data flow / Narrative**; **Stop/Proof** opens the real file in read-only Monaco at the highlighted span with `Flow` / `Previous` / `Next` / `Open file`, deterministic anchored explanation, resolved callers/callees and a live **What depends on this?** card (callers, callees, tests, `Open blast radius`). `Open flow` in Files works; palette Flow and `⌘2` are live; `←`/`→` move steps in Stop. Narrative in V2.1a is graph-derived `derived` prose, not AI.
- **V2.1b:** **Language intelligence (LSP)** on Python and TypeScript/JS files — local Pyright / typescript-language-server diagnostics appear as Monaco squiggles, in the inspector's Language intelligence section and in the **Problems** panel; cursor-scoped **Hover** and **Definition** buttons show real server results (or honest unavailable/empty states). **Bottom panel:** Terminal opens a local user-typed PTY shell in xterm.js (desktop app; browser preview explains the desktop-only boundary); Problems lists active-file diagnostics with a count badge. **Optional scoped guide (V2.1b history; superseded by the V2.2c OpenCode ACP path):** the original V2.1b guide used Codex CLI in a read-only sandbox; the current primary provider is OpenCode ACP as described under V2.2c. Scoped Ask boxes now create a dedicated ACP session, build context and an anchor allow-list locally, and show only claims with validated anchors (`narrated` chip + anchor chips); invalid output/zero anchored claims show `Anchored answer unavailable`. No keys/accounts stored; no agent launch when the agent is off.
- **V2.2:** **Coverage overlay & territory syllabus** — top-bar/rail/`⌘3` overlay over Overview with part tags, local progress stored in app-state JSON, derived 6-chapter/13-concept Story Room syllabus, chapter concepts with graph anchors, advisory prerequisites, mark-covered and refresh actions, and anchor-hash **staleness** that names expired concepts without resetting progress (next chapter prioritizes revalidation; `Refresh chapter` clears stale). **Change entry & diff proof** — read-only `git status` + per-file diffs (including untracked files) grouped into derived units (`New boundary`, `State shape`, `Consumer`, `Fix / small`) + `Safe to skim`, with a flat unified diff proof; no approve/merge/edit controls. **History & why** — `docs/adr/*.md` records and recent commits, decision view (quote, body, timeline, referenced paths), commit evidence (files, impact cards, diff), live current-tree **Still true?** checks (`agrees`/`contradicts`/`unknown`), and honest `No recorded rationale here` / `No generated story` when no ADR exists. **Blast radius, break scenarios & leaf** — resolved callers/callees/indirect callers/tests/flows, three what-if scenarios (`Return shape`, `Request & signature`, `Remove`) with `breaks`/`fails`/`safe` rows and flow strip, zero-link leaf state with rings, three possible meanings and an explicit no-dead-code verdict; reachable from Stop, palette and the sidebar Leaf check. No runtime simulation.
- **V2.2c (verified):** **OpenCode ACP interactive agent** — right-dock tabs `Inspector · Agent`; `opencode acp` primary provider (generic ACP registry; model selector from ACP configOptions; local per-repo thread store under app-data; `New`/`Clear`; manual current-object context chip). Streaming transcript, tool calls, visible read-only permission denials (plan mode + child config denying edit/shell/web/subagent tools + ACP rejection), clickable verified citations. Scoped Ask in inspectors runs through a dedicated ACP session with claim+anchor validation; Codex one-shot is retired from primary surfaces. Local OpenCode config (including OpenCode Go) supplies auth/models; Lantern stores no keys.
- **Overview V3.1 (verified):** **human-first simplification** — removed the `Links between areas` chip strip, Overview Entry candidates/Hotspots, area-inspector Links/Evidence files and Component zoom + part inspector; System map cards/connectors stay; Flow part labels static; Files `Show in System map` selects the containing area.
- **Overview V3.2 (verified):** **home cleanup + shell controls** — reading bar removed from home (top-bar reading pill/popover + Settings `System reading` with Digest and Read again/Read system), 4 stat tiles and info strip removed, language icons inline with repo name in top bar, rail search removed.
- **Overview V3.3 (verified):** **shell fixes + Area guide** — right dock `Agent · Inspector` with Agent active by default and slim area Inspector; repo switcher from the top-bar pill; collapsible left sidebar closed by default; dynamic Area guide (What it is, Where to start with flexible steps, Made with, Around it, Your reading, `Open chapter` + `Ask about this area`) or system reading path when nothing is selected; reading JSON extended with `description`, `goodToKnow`, validated `startHere`.
- **System journey & area card (spec 0035, verified):** **path compass** in the sidebar on Overview / area card (`Where you are` + `What next`, max 3 steps — Area / Flow / Concept — with `from agent reading` / `from code-map facts` source; context only, no coverage marks, no persisted progress; `Open area →` when an area is selected); **area card** (`area` view) as stage subject: provenance chip (`agent reading` / `stale reading` / `derived area`) + languages, brief + `Good to know` only for a fresh reading, `How it connects` from validated links, `What’s inside` with stacked Files and entry points (reading file steps first with reasons, entry basenames first, max 6, `N more files in Files →`), Flows through this area (max 4) and Concepts and chapters (max 4), empty groups hidden; Orientation cards and the Overview Area guide retired; Inspector for areas only the scoped Ask; breadcrumb `System › repo › <Area>` back to Overview keeping the selection.
- Everything is read-only: no source edits, no code-writing agent. The terminal accepts only what the user types; the agent runs in plan mode with write/execute permission requests denied and has no terminal control. **Overview V3 — System reading** is implemented: the Overview opens on a human system reading (agent reading when generated, deterministic derived areas otherwise) across Overview, System sidebar, Syllabus and Coverage. **Next iteration (pending): V2.3 agentic editing** evaluation.

`app/` layout: `src/` UI and pure models (`model/territory.ts`, `model/reading.ts`, `model/areas.ts`, `model/component.ts`, `model/flow.ts`, `model/coverage.ts`, `model/changes.ts`, `model/changeNarration.ts`, `model/journey.ts`, `model/history.ts`, `model/commitGraph.ts`, `model/blast.ts`, `model/agent.ts`, `model/lsp.ts`, `model/guide.ts`) plus scene components (`Overview`, `CoverageViews`, `ChangesViews`, `GitViews`, `HistoryViews`, `BlastViews`, `AgentPanel`), `src-tauri/` Rust commands (`lib.rs`, `reading.rs`, `lsp.rs`, `terminal.rs`, `acp.rs`, dormant `guide.rs`, `vcs.rs`) and unit tests, `scripts/dev-bridge.ts` dev-only browser bridge (mirrors LSP, ACP agent queue, reading digest/store, VCS reads; terminal is desktop-only), `scripts/shell-smoke.mjs` release/debug launch probe. Test target is Story Room (`~/Developer/storyroom`).

## Design prototype

The full interactive mock lives in the local **Open Design** project `Lantern V2`:

- `index.html` — integrated walkthrough: Welcome → Syncing → Overview → Component/History → Flow & lenses → Stop/Blast radius → Coverage/Syllabus → Change entry/Diff → Files → Settings; 30 destinations in the ⌘K palette.
- `design-system.html`, `brand-brief.md`, `states.html`, `chrome.html`, `change-entry.html`, `history-why.html`, `blast-radius.html`, `multi-rep.html`, `coverage-syllabus.html`, `area-journey.html` (system journey compass, area card, slim inspector; implemented reference for spec 0035).

It is static HTML/JS with sample data from **Story Room** (`~/Developer/storyroom`): no accounts, no backend, no network, no real repository touched. Design truth for implementation: `docs/03-editor.md`. Design reference: [design/lantern-v2/README.md](design/lantern-v2/README.md).

## V2 stack

**Implemented in V2.0–V2.2:** Tauri 2.13.1 + Rust (edition 2024; Electron 45 was the measured fallback but Tauri passed the spike) · React 19.3.1 + TypeScript 7.1 + Vite 8.4 · Monaco 0.58 via `@monaco-editor/react` (lazy shared chunk, span highlight, LSP markers) · LSP child processes (`pyright-langserver`, `typescript-language-server`; not bundled) · xterm.js 6 + `portable-pty` 0.9 desktop terminal · optional Codex CLI read-only scoped guide (`codex exec --sandbox read-only`) · tauri-plugin-dialog 2.9 · app-local JSON state in the Tauri app-data directory (settings, recent repos, local coverage progress) · Trail local code map · read-only git/docs readers (`vcs.rs`) · deterministic coverage/syllabus, change-unit/diff, history-check and flow/stop/blast radius models. **Reserved for later slices:** agentic editing (V2.3) and any persistent SQLite store if real usage calls for it. See `docs/05-build.md`.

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
| Spec workflow, index, verified V2.0–V2.2c and Overview V3 slices, pending V2.3 | [specs/README.md](specs/README.md) |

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
