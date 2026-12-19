# Lantern — Product

> Name: **Lantern** (repo `~/Developer/lantern`).
> Status: **Lantern V2 direction adopted 19 Dec 2026** (ADR 0001). Current build target: read-only local desktop workbench (spec 0023). The VS Code extension M0–M20 is legacy history kept in verified specs.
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

1. **Local desktop app**, macOS-first, with its own flat Notion-style workbench (dark default + light theme). Not a VS Code plugin or fork.
2. **Welcome** with local recent repositories; opening a folder enters an honest **Syncing** state and then the workbench.
3. **Territory Overview** — the home: parts, boundaries, dependencies, entry points, data/state and hotspots, derived from the local Trail code map with provenance.
4. **Coherent zoom** on the same system: Territory → Component/boundary → Flow → Stop/Proof (real code in Monaco at the anchored span). The breadcrumb preserves where you are in the whole.
5. **Honest freshness and coverage** — code-map behind/unavailable, stale claims, no agent, narration loading/failed and scoped Ask response states. Coverage overlay, territory syllabus with chapters, prerequisites as guidance and stale chapters.
6. **Change entry (E8)** — incoming agent/PR changes become “what of the system changed”: ordered units, diff proof and anchored impact.
7. **History & why (E4)** — decisions and commits as evidence with a live “is this still true?” check; no recorded rationale is an explicit state.
8. **Blast radius (E7)** — callers, callees, tests and break scenarios for a selected symbol; leaf and uncertainty shown honestly.
9. **Multi-representation (E6)** — the same flow as Map, Sequence, Data flow and anchored Narrative. Question sets stay out while the assessment question (O1) is open.
10. **Files** free reading in Monaco with safe file facts; **Settings** modal for appearance (Dark/Light/System), reading, local guide, code map and local data; **⌘K palette** over everything.
11. **No editing by the guide or the agent in the current read-only build.** Narration is optional, local-CLI-backed and anchored; the app works without any agent.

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
