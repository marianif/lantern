# Lantern — Product

> Name: **Lantern** (repo `~/Developer/lantern`).
> Status: **Lantern V2 direction adopted 19 Dec 2026** (ADR 0001). **V2.0 (spec 0023), V2.1a reading surfaces (spec 0024), V2.1b language intelligence, terminal & scoped guide (spec 0025) and V2.2 coverage, change, history & blast radius (spec 0026) are built and verified** in `app/` (Tauri 2.13 + Monaco 0.58). **V2.2c OpenCode ACP interactive agent (spec 0027) is built and verified**: OpenCode is the primary local agent provider, read-only via ACP plan mode + child permission config (shell/edit/web/subagent denied) + permission rejection, in a dedicated right-dock Agent tab with scoped Ask via ACP. **Overview V3 — System reading (spec 0028) is built and verified**: human system reading as primary — bounded Trail digest, validated reading JSON anchored to real files, local per-repo reading keyed by graph stamp (fresh/stale), deterministic human-labelled derived areas when no reading exists, human areas across Overview system map, area inspector, Syllabus and Coverage, and area-anchored scoped Ask. **Overview V3.1 — human-first simplification (spec 0029) is built and verified**: removed the technical graph panels (Links between areas chip strip, Overview Entry candidates/Hotspots, area-inspector Links + Evidence files, Component zoom + part inspector) while keeping the System map, reading, orientation, coverage, scoped Ask, Flow/Stop, History, Blast radius, Files and Agent. **Overview V3.2 — home cleanup, shell reading control & language icons (spec 0030) is built and verified**: removed the reading bar, stat tiles and info strip from the home (reading status/digest/regenerate now in a compact top-bar pill + popover and Settings → System reading), added inline language icons next to the repo name in the top bar, and removed the duplicate search button from the left rail. **Overview V3.3 — shell fixes + dynamic Area guide (spec 0031) is built and verified**: right dock `Agent · Inspector` (Agent default, slim Inspector), clickable repo switcher, collapsible sidebar closed by default, dynamic Area guide per selected map area (brief, Good to know, flexible natural-language start steps, Made with, Around it, Your reading, Open chapter + Ask → Inspector), system reading path when nothing is selected, extended reading JSON (`description`, `goodToKnow`, validated `startHere`). **Git area in the shell (spec 0033) is built and verified**: rail `Git` opens a collapsible sidebar with `Changes · Commits · Decisions` tabs — working-tree units/diff proof, a local commit tree (last 40 from branches, tags and HEAD; lane graph, ref chips, merges) whose rows open a commit stage with changed `A/M/D/R` files and the selected file's real unified diff loaded on demand (`read_commit_file_diff`, read-only, local), and ADR decision records; slim commit/working-tree/decision inspectors; card-heavy History overview retired; System map untouched. **Next pending**: System app journey & element detail; evolutions V3.4 terminal tab + icon tabs, Plugin API/community plugins, Guided codebase tour; V2.3a/V2.3b agentic editing postponed. The VS Code extension M0–M20 is legacy history kept in verified specs.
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

### Built and verified now (V2.0–V2.2 read-only workbench, `app/`)

1. **Local desktop app**, macOS-first, with its own flat Notion-style workbench (dark default + light + system theme, reduced motion). Tauri 2.13 + Rust shell, React 19 + TypeScript + Vite, Monaco 0.58. Not a VS Code plugin or fork (Electron 45 fallback not needed).
2. **Welcome** with local recent repositories and native `Open folder…`; opening a folder enters an honest **Syncing** state (three labelled read steps, no fake wait) and then the workbench.
3. **Territory Overview (Overview V3)** — the home is a human system reading: title + summary from a validated agent reading (or deterministic derived areas), reading status/digest/regenerate in the top-bar reading pill popover and Settings → System reading (not on the home), language icons inline with the repo name in the top bar, System map of human areas grouped by role with connectors, Orientation cards, scoped Ask in the area inspector, coverage overlay and change callout. Removed from the home in spec 0029/0030: stat tiles, unresolved/languages/no-dead-code info strip, reading bar; `Links between areas` strip, Entry candidates, Hotspots, area-inspector Links/Evidence files, Component zoom.
4. **Honest freshness** — `Code map · In sync`, `Behind` (amber banner, expandable `What may be stale?`, `Open change entry`, local `Refresh code map` running `trail build`), `Unavailable` (honest empty state with `trail status → graph-missing`, `Try again`, `Open Files`; no fallback structure) and no-agent (`Agent · off`, disabled Ask).
5. **Files** free reading in Monaco: read-only file tree with Support de-emphasized, tabs, real content, safe file facts (language, lines, size, code-map membership) and bridge actions (`Show in System map` selects the human area that contains the file on the Overview system map; `Open flow` traces a callable in the file).
6. **Settings** modal: appearance (Dark/Light/System, reduce motion), reading (support folders; `Coverage overlay on open` lands an opened repository on the Coverage overlay when its graph is readable), local guide status + CLI detection only, code-map status/refresh/refresh-on-open, local-data notice. Persists locally in app-data `state.json` (including local coverage entries).
7. **Component zoom — retired (spec 0029).** The boundary-board view and part inspector were removed; Files `Show in System map` selects the human area containing the file on the Overview system map, and Flow/Stop carry the path reading.
8. **Flow** — deterministic longest resolved `calls` paths: up to four proposals from root callables plus user-traced flows from any symbol. Four linked lenses of the same steps: **Map** (grouped by part), **Sequence** (file/part lifelines and resolve-only messages), **Data flow** (recorded signatures only), **Narrative** (deterministic, anchored `derived` paragraphs; unresolved spans hide prose). No question set while O1 is open.
9. **Stop/Proof** — real file in read-only Monaco with the step span highlighted and scrolled into view, `Stop i of n · Proof` header, `Flow` / `Previous` / `Next` / `Open file`, `←`/`→` step navigation, deterministic anchored explanation, resolved callers/callees connections, and a live `What depends on this?` card with caller/callee/test counts and `Open blast radius`. Stale/unreadable anchors hide prose and show an honest revalidation state.
10. **Language intelligence (LSP)** — local Pyright/TypeScript language servers feed diagnostics as Monaco squiggles, the inspector Language intelligence section and the Problems panel; cursor-scoped **Hover** and **Definition** queries return real server output or honest unavailable/empty states. No server configured → clear message, everything else works.
11. **Bottom panel** — **Terminal** opens a local user-typed PTY shell in xterm.js (desktop; browser preview explains the desktop-only boundary); **Problems** lists the active file's diagnostics with count badge. Output and full-repo search remain honest later-milestone toasts.
11b. **Agent (V2.2c, verified)** — right-dock tab **Agent** runs an interactive OpenCode ACP session (`opencode acp`, primary provider; generic ACP registry ready for others): streaming transcript, tool-call rows, model selector from ACP `configOptions`, manual current-object context chip, per-repo persisted thread, `New`/`Clear`, and visible read-only permission denials. The ACP child gets a Lantern-owned read-only permissions config (edit, shell, web fetch/search, subagent denied) plus `plan` mode and ACP rejection, so the agent can read/search but cannot edit files or run commands. Scoped Ask boxes use a dedicated ACP session with anchored claim validation; Codex one-shot is retired from primary surfaces.
12. **Scoped Ask via OpenCode ACP (V2.2c, verified; supersedes the V2.1b Codex one-shot guide)** — when OpenCode ACP is available, each inspector's Ask box is enabled and builds a bounded scope with an allow-list of anchors. A dedicated ACP child runs in plan mode with edit/shell/web/subagent denied and a strict JSON claims prompt; valid claims show as `narrated` with anchor chips, while invalid JSON, timeouts, failures or zero anchored claims show `Anchored answer unavailable` and never prose. Loading skeleton, follow-up input, and clearing on scope/repo/graph change are implemented; no disk cache. With no OpenCode ACP, Agent is `off` and the app stays fully deterministic.
13. **⌘K palette** with grouped live destinations (Territory Overview, Files, Flow/`⌘2`, Coverage & territory syllabus/`⌘3`, Git · Changes, Git · Commits & decisions, Blast radius) and only the upcoming evolution tagged as planned (`Agentic editing · V2.3`).
14. **Coverage overlay & territory syllabus** — Coverage opens from the top-bar pill, rail or `⌘3` as an overlay over the real Overview with part coverage tags, counts, stale state and the next chapter; local progress is stored in app state JSON. The derived syllabus gives Story Room 6 chapters / 13 concepts; chapters hold graph-anchored concepts with advisory prerequisites, mark-covered / refresh actions, and a stale state driven by anchor-hash mismatch that names expired concepts, never resets progress and prioritizes revalidation.
15. **Git area — Changes** — read-only local git working-tree changes (`git status`, per-file diffs including untracked files) grouped into derived units of system understanding (`New boundary`, `State shape`, `Consumer`, `Fix / small`) plus a `Safe to skim` group; Change entry overview and a two-pane diff proof (changed files + selected file's unified diff with line numbers) inside the Git sidebar tab. No approve, merge, revert or edit controls exist.
16. **Git area — Commits & decisions** — local `docs/adr/*.md` decision records and the local commit tree (up to 40 commits across local branches, tags and HEAD in topo order): sidebar commit graph with lanes, `HEAD → …`/branch/tag chips and merge curves; commit stage with ref/hash/author/date/parent chips (parents clickable), body, merge first-parent notice, `A/M/D/R` changed files (rename `from`, binary, missing-today note) and the selected file's real unified diff via `read_commit_file_diff` (binary/truncated flags, cached, sequence-guarded). Decisions tab keeps quote/body/timeline/referenced paths and live current-tree checks (`agrees` / `contradicts` / `unknown`; commit `present` / `partial` / `absent` / `unknown`). When no rationale exists the UI says `No recorded rationale` and writes no generated story; commits are evidence of what changed, not invented why.
17. **Blast radius, break scenarios & leaf** — resolved callers, callees, one-hop indirect callers, test callers, affected proposed flows and uncertainty from the current graph; three what-if scenarios (`Return shape`, `Request & signature`, `Remove`) with `breaks` / `fails` / `safe` rows and an affected flow strip; zero-link leaf state with empty rings, three possible meanings (leaf helper, new code, dead candidate) and an explicit no-dead-code verdict. Reachable from Stop, palette and the sidebar Leaf check. No runtime simulation.
18. **Read-only by default**: the app never edits repository source, stores no accounts/keys and makes no network calls; the agent runs read-only via ACP (plan mode + child config denying shell/edit/web/subagent + permission rejection) and has no terminal control. The terminal accepts only what the user types.
19. **System reading (Overview V3, spec 0028)**: the Overview's primary map is a human reading — title, summary, areas grouped in role columns with capacity/summary/path hints, verified links and orientation — generated by a dedicated read-only OpenCode ACP session from a bounded, manifest-visible Trail digest (graph facts, `trail map` clusters/hubs, ranked `.trail/cache` outlines, README/PRODUCT/docs, learnings, entry candidates, hotspots, file index; 28,000-char budget). The reading JSON is validated against real repo files/anchors: unknown anchors, unanchored areas/links and invalid orientation targets are dropped and counted, zero anchored areas fails; a valid reading is stored per repository keyed by graph stamp, shown while fresh, marked stale with `Read again` when the map changes. When OpenCode is off or no reading exists, deterministic human-labelled derived areas keep the map usable (no `(root)` or `Other` primary objects); graph facts, counts, cross-area link verification, coverage and staleness always stay derived from the local Trail snapshot and are never overridden by reading prose. Areas are primary objects in Overview, System sidebar, Syllabus chapters and Coverage overlay; the area inspector offers anchored scoped Ask and opens Component zoom.

20. **Shell fixes + Area guide (Overview V3.3, spec 0031)**: right dock tabs `Agent · Inspector` with Agent active by default and a slim Inspector for areas (provenance + scoped Ask); top-bar repository pill opens a switcher (recent repos + `Open folder…`); left sidebar is collapsible (top-bar toggle + close, closed by default, remembered locally, contextual views open on demand) and on Overview/Coverage becomes the **dynamic Area guide** for the selected map area — brief paragraph + Good to know, flexible natural-language start steps, language icons, one readable relations sentence, reading progress and `Open chapter` + `Ask about this area` → Inspector. A selection updates the guide only while the sidebar is open; with no area selected it shows the system reading path. The reading JSON now carries a richer `description`, optional `goodToKnow` and validated `startHere[]`. The System map is untouched.

### Next slices (pending)

- **V2.3a — Change plan & impact preview (pending, next, read-only):** from the selected object the user states a goal; OpenCode returns a strict JSON change plan (files, symbols, expected edge changes, tests, risks, verification commands). Lantern validates anchors, derives a deterministic impact preview from the local graph (blast radius, affected flows, stale coverage, untouched boundaries) and stores the plan per repo/object. No writes and no shell: validates the plan contract and safety boundary first.
- **V2.3b — Approved apply, checkpoint & verification (pending, evolution):** explicit per-plan approval, isolated local checkpoint (git worktree/branch or copied checkout), scoped edit/shell permissions scoped to the approved plan, visible commands, diff + test output, deterministic rollback, map + coverage refresh and a lightweight decision record — only after V2.3a validates real use. Until then the product stays read-only.
- **V3.4 — Right dock with three tabs: user terminal trigger & icon tabs (pending, evolution):** add the user's own terminal trigger alongside Agent and Inspector; with three tabs switch from labels to icons with tooltips/aria. Terminal stays user-owned PTY.
- **Plugin API & community plugins (pending, big evolution):** define the plugin standard and API (manifest, slots, permissions, lifecycle, local-first, no silent writes) so community plugins can extend Lantern. Not now; interview first.
- **System app journey & element detail (pending, short-term after shell fixes):** deepen the user journey inside the system app and the detail of system elements (areas/elements); interview to define.
- **Guided codebase tour in the code view (pending, evolution):** inside the code visualization (Files/editor), a guided tour of the codebase that highlights the relevant files in the repo, opens the code and narrates/explains it; distinct from the Area guide's “Where to start”. Recorded as a future evolution.
- Question sets and assessment stay out while O1 is open. **No editing by the guide or the agent** in the current build; narration stays optional, local-CLI-backed (Codex CLI read-only) and anchored.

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
- Map, coverage and freshness states reflect the real Trail snapshot; no invented components, edges or rationale. Marking a Story Room chapter covered persists locally; a changed anchor turns it stale with progress kept and refresh clears it; working-tree changes show derived units and real diffs; history shows real ADRs/commits with honest unknown/empty checks; blast radius scenarios and leaf states are derived from resolved edges without a dead-code verdict.
- Every screen works in dark and light; no horizontal page overflow at 1440×900, 1280×800 or 1024×640; keyboard/focus visible.
- App remains fully useful with no local agent; narration only appears anchored; Ask stays scoped to the selected object.
- Editing evolution: comprehension stays with the human as agents write (prediction/explain/coverage signals become the measure).

## Main risks

- **The map stays a beautiful sidebar.** If agents and work do not actually use it as context, Lantern is only a nicer viewer. The evolution must tie plans and edits to map objects.
- **Graph gaps** (dynamic dispatch, runtime routes): show uncertainty and conservative provenance; never claim dead code or full coverage from the static graph.
- **Scope explosion.** The workbench has many surfaces; build the foundation as one read-only slice (spec 0023), not the whole evolution at once.
- **Tool market noise.** Agents and IDEs are crowded and fast-moving; the moat is the map/anchor/impact/history loop, not another editor or chat.
- **Editing safety (next evolution).** Requires checkpoints, approval, tests and clear rollback before any agent writes code.
