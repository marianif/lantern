# Lantern — Product

> Name: **Lantern** (repo `~/Developer/lantern`).
> Status: **Lantern V2 direction adopted 19 Dec 2026** (ADR 0001). **V2.0 (spec 0023), V2.1a reading surfaces (spec 0024) and V2.1b language intelligence, terminal & scoped guide (spec 0025) are built and verified** in `app/` (Tauri 2.13 + Monaco 0.58). V2.2 coverage/change/history/blast radius and V2.3 agentic editing remain pending rows in `specs/README.md`. The VS Code extension M0–M20 is legacy history kept in verified specs.
>
> **Answers:** what the product is, the problem, for whom, what the current build does and does not do, principles, success, risks.
> **Does not answer:** flows (`docs/01-flow.md`), data contract (`docs/02-model.md`), workbench design (`docs/03-editor.md`), agent and Trail integration (`docs/04-agent.md`), build plan (`docs/05-build.md`).

## In one line

**Lantern is a local desktop IDE that keeps a whole system understandable while people and agents work on it.** The system territory is the persistent surface; code, flows and agents are lenses on it.

## Problem

Developers now work in two incomplete places. Classic IDEs give a powerful editor and a file tree, but the system map in the sidebar is ignored the moment real work starts. Agent-first interfaces (OpenCode, Claude Code, Codex and similar) are fast, but terminal-first: they lose the shape of the codebase, its boundaries, history and blast radius.

Meanwhile explanation is free — every coding agent explains a codebase — and comprehension is not. Code changes faster than anyone can keep the whole system in their head. The scarce skill is knowing **what changed, what depends on it, what is stale, and what can safely be done next**.

## Thesis

**Map-first development.** The territory (parts, boundaries, entry points, state ownership, flows, history, coverage) is the primary surface. Agents and editing happen inside that context instead of beside it. In the current phase Lantern reads and explains a real repository with verified provenance; in the next evolution the same map constrains and previews agent-made changes.

Education is an implicit and explicit capability of the product — orientation, anchored explanation, coverage and guided chapters — not the whole identity. A student, a new hire and an agent-native developer use the same surface.

## For whom

- **Primary (current and next):** developers working on a real local repository with a local coding agent, who want to keep the system in view while agents help.
- **Also served directly:** students and career-switchers reading a real codebase; new hires onboarding; mentors and educators using the guided chapters.
- **Local-first, one person at a time.** No accounts, cloud sync, logins or provider keys inside Lantern. Local CLI agents are optional.
- **Not for:** absolute beginners learning syntax; generic course catalogues; team dashboards or surveillance; hosted API-key management.

## What the current phase (V2 read-only workbench) does

### Built and verified now (V2.0 + V2.1a + V2.1b, `app/`)

1. **Local desktop app**, macOS-first, with its own flat Notion-style workbench (dark default + light + system theme, reduced motion). Tauri 2.13 + Rust shell, React 19 + TypeScript + Vite, Monaco 0.58. Not a VS Code plugin or fork (Electron 45 fallback not needed).
2. **Welcome** with local recent repositories and native `Open folder…`; opening a folder enters an honest **Syncing** state (three labelled read steps, no fake wait) and then the workbench.
3. **Territory Overview** — the home: parts derived by path grouping, resolved cross-part dependencies, entry candidates (filename rules), hotspots and unresolved-edge unknowns from the real local Trail code map, with `graph` / `derived` provenance and a selected-part inspector.
4. **Honest freshness** — `Code map · In sync`, `Behind` (amber banner, expandable `What may be stale?`, local `Refresh code map` running `trail build`), `Unavailable` (honest empty state with `trail status → graph-missing`, `Try again`, `Open Files`; no fallback structure) and no-agent (`Local guide · off`, disabled Ask).
5. **Files** free reading in Monaco: read-only file tree with Support de-emphasized, tabs, real content, safe file facts (language, lines, size, code-map membership) and bridge actions (`Show in System map` opens Component zoom; `Open flow` traces a callable in the file).
6. **Settings** modal: appearance (Dark/Light/System, reduce motion), reading (support folders, coverage overlay on open stored for V2.2), local guide status + CLI detection only, code-map status/refresh/refresh-on-open, local-data notice. Persists locally in app-data `state.json`.
7. **Component zoom** — selecting a part opens a derived boundary board: `Used by` / `Inside` (top symbols by call degree with `Trace` action) / `Depends on`, boundary note when no cross-part calls resolve, files and entry candidates.
8. **Flow** — deterministic longest resolved `calls` paths: up to four proposals from root callables plus user-traced flows from any symbol. Four linked lenses of the same steps: **Map** (grouped by part), **Sequence** (file/part lifelines and resolve-only messages), **Data flow** (recorded signatures only), **Narrative** (deterministic, anchored `derived` paragraphs; unresolved spans hide prose). No question set while O1 is open.
9. **Stop/Proof** — real file in read-only Monaco with the step span highlighted and scrolled into view, `Stop i of n · Proof` header, `Flow` / `Previous` / `Next` / `Open file`, `←`/`→` step navigation, deterministic anchored explanation, resolved callers/callees connections, and a `What depends on this?` preview card with Blast radius marked V2.2. Stale/unreadable anchors hide prose and show an honest revalidation state.
10. **Language intelligence (LSP)** — local Pyright/TypeScript language servers feed diagnostics as Monaco squiggles, the inspector Language intelligence section and the Problems panel; cursor-scoped **Hover** and **Definition** queries return real server output or honest unavailable/empty states. No server configured → clear message, everything else works.
11. **Bottom panel** — **Terminal** opens a local user-typed PTY shell in xterm.js (desktop; browser preview explains the desktop-only boundary); **Problems** lists the active file's diagnostics with count badge. Output stays planned V2.2.
12. **Optional scoped guide** — when Codex CLI is available, each inspector's Ask box is enabled and builds a bounded scope with an allow-list of anchors. Codex runs with `--sandbox read-only` and a strict JSON schema; valid claims show as `narrated` with anchor chips, while invalid JSON, timeouts, failures or zero anchored claims show `Narration unavailable` and never prose. Loading skeleton, follow-up input, and clearing on scope/repo/graph change are implemented; no disk cache. With no Codex CLI, guide is `off` and the app stays fully deterministic.
13. **⌘K palette** with grouped implemented destinations (Flow now live, `⌘2`) and clearly tagged planned ones (V2.2) that explain their milestone instead of dead links.
14. **Read-only by default**: the app never edits repository source, stores no accounts/keys and makes no network calls; the guide itself runs Codex read-only and has no terminal control. The terminal accepts only what the user types.

### Next slices in the read-only phase (pending; interactive Open Design prototype exists)

- **V2.2 derived surfaces:** Coverage overlay, territory syllabus with chapters, advisory prerequisites and stale chapters; Change entry/diff; History & why with “is this still true?” checks and no-recorded-why; Blast radius, break scenarios and leaf/uncertainty.
- Question sets and assessment stay out while O1 is open. **No editing by the guide or the agent** in any current or planned read-only slice; narration stays optional, local-CLI-backed (Codex CLI read-only in V2.1b) and anchored.

## Evolution (north star, not the current contract)

Map-first agentic editing, once the read-only workbench is validated on a real repo:

- select an object on the map; ask an agent to change or extend it;
- the agent returns a structured plan (files, symbols, expected edges, tests, risks);
- the map shows an **impact preview** (blast radius, affected flows, what is untouched) before approval;
- user approves → the agent edits in a local checkout/checkpoint → diff + tests/run → Trail graph, coverage and stale claims refresh;
- a lightweight **decision record** stays attached to the code.

Still local-first, agent-agnostic, no keys/accounts in the app. Planned as later slices; see `docs/05-build.md` and `docs/04-agent.md`.

## Non-goals

- Not a wiki, static docs site or generated wiki pages as the product.
- Not a new graph engine: Trail is the map engine; Lantern uses the local code map.
- Not a generic course catalogue, streak game or leaderboard.
- Not a team dashboard, remote surveillance or hosted analytics.
- Not a VS Code plugin for V2 (the extension M0–M20 is legacy), not a VS Code fork, not web or mobile.
- No provider accounts, API keys or billing inside Lantern.
- In the current build: no code-writing agent, no edits to the user's repository, no approve/merge actions on PRs.
- No question set/assessment across levels while O1 is open.

## Principles

1. **The system is the surface.** Not a chat window with a sidebar; the territory is always the frame.
2. **Provenance or silence.** Every fact is traceable to the code map/derived rule/source; every narrated claim has an anchor. Unanchored prose is dropped.
3. **Graph decides, AI narrates.** Structure and stale flags are deterministic; an optional local agent explains within anchors.
4. **Honest states.** Behind, unavailable, stale, unseen, no-agent, zero-dependents and no-record are first-class; never invent structure or rationale.
5. **Read-only first.** The current build teaches and orients; editing arrives later with plan, impact and approval.
6. **Local first.** Files, map, coverage and settings stay on the machine; the app works without an agent.
7. **Flat Notion craft.** Neutral surfaces, hairline borders, small radii, airy spacing, clear affordances. No glow, gradients, glass, Tron styling, editorial serif or colored left-border accents on rounded blocks.
8. **One flow, multiple lenses.** Map, Sequence, Data flow and Narrative are views of the same object, never separate artifacts.
9. **Everything we create is in English** — code, docs, UI copy, prompts, tests. Italian stays in live conversation.

## How success is measured (current phase)

- Open Storyroom (`~/Developer/storyroom`, Python/FastAPI + React/TS) and reach Territory Overview from the real local code map.
- Map, coverage and freshness states reflect the real Trail snapshot; no invented components, edges or rationale.
- Every screen works in dark and light; no horizontal page overflow at 1440×900, 1280×800 or 1024×640; keyboard/focus visible.
- App remains fully useful with no local agent; narration only appears anchored; Ask stays scoped to the selected object.
- Editing evolution: comprehension stays with the human as agents write (prediction/explain/coverage signals become the measure).

## Main risks

- **The map stays a beautiful sidebar.** If agents and work do not actually use it as context, Lantern is only a nicer viewer. The evolution must tie plans and edits to map objects.
- **Graph gaps** (dynamic dispatch, runtime routes): show uncertainty and conservative provenance; never claim dead code or full coverage from the static graph.
- **Scope explosion.** The workbench has many surfaces; build the foundation as one read-only slice (spec 0023), not the whole evolution at once.
- **Tool market noise.** Agents and IDEs are crowded and fast-moving; the moat is the map/anchor/impact/history loop, not another editor or chat.
- **Editing safety (next evolution).** Requires checkpoints, approval, tests and clear rollback before any agent writes code.
