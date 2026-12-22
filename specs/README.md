# Specs — the work

**`docs/` is truth. `specs/` is the work to get there.**

`docs/01-flow.md` … `docs/05-build.md` describe what is true about Lantern and never repeat each other. A spec is a **vertical slice of work**: it links the truth it implements, and records only what the truth does not say — this slice's scope, contract deltas, implementation approach, tasks, verification, findings.

## Rules

1. **One spec per increment, written when the increment starts.** Future increments exist here only as `pending` rows in the index. No spec is written for a later milestone before the previous one closes.
2. **Specs never restate truth.** They cite the owning document and section; if a fact belongs to a doc, the spec links to it.
3. **Only the current spec is `approved` or `doing`.** One active spec at a time. Status lifecycle: `draft → approved → doing → verified` (or `dropped` with a reason).
4. **Findings are append-only during work.** What was learned, what the docs must say instead goes under `Findings` while the spec is `doing`.
5. **Fold back before closing.** Any durable fact (behavior, schema, UI copy, flags, versions) is updated in the owning document in the same commit as the work; then the spec is set to `verified` and frozen. A verified spec is history and is not edited again.
6. **Contract delta is explicit.** If nothing changes in the contracts, the spec says `None`. If something changes, the owning doc is updated at fold-back.
7. **ADR only for hard-to-reverse decisions.** A choice that is expensive to undo goes to `docs/adr/NNNN-slug.md`; everything else stays in the spec.

## Current state (20 Dec 2026)

The truth documents (`PRODUCT.md`, `docs/01-flow.md` … `docs/05-build.md`, `docs/adr/0001`) describe **Lantern V2**, the standalone local desktop IDE. Specs **0001–0022** are the verified history of the legacy VS Code extension (plus `0009`, an unfinished legacy backend row); their references to old `01-flow.md` F0–F13 / `03-editor.md` shell sections are historical and stay in those frozen specs. **V2.0 (spec 0023), V2.1a reading surfaces (spec 0024), V2.1b language intelligence, terminal & scoped guide (spec 0025) and V2.2 coverage, change, history & blast radius (spec 0026) are built and verified** in `app/` (Tauri 2.13 + Monaco read-only workbench on Story Room: Territory, Component zoom, Flow with four lenses, Stop/Proof, LSP diagnostics/hover/definition, PTY terminal/Problems panel, Codex CLI read-only scoped guide, Coverage overlay + territory syllabus/chapters/staleness, Change entry/diff proof, History & why, Blast radius/scenarios/leaf). **Spec 0027 (OpenCode ACP interactive agent, read-only) is built and verified**. **Spec 0028 (Overview V3 — System reading) is built and verified**: bounded Trail digest, validated agent reading JSON + deterministic derived fallback, local per-repo reading keyed by graph stamp, human areas as primary objects across Overview, area inspector, System sidebar, Syllabus and Coverage, area-anchored scoped Ask. **Spec 0029 (Overview V3.1 — human-first simplification) is built and verified**: removed the technical graph panels and Component zoom while keeping the System map, reading, orientation, coverage, scoped Ask, Flow/Stop and Files. **Spec 0030 (Overview V3.2 — home cleanup, shell reading control & language icons) is built and verified**: reading controls moved to the top-bar pill/popover and Settings, stat tiles and info strip removed from the home, language icons inline with the repo name, rail search removed. **Spec 0031 (Overview V3.3 — shell fixes + dynamic Area guide) is built and verified**: Agent first/default tab with slim area Inspector, clickable repo switcher, collapsible sidebar closed by default with the dynamic Area guide (or system reading path when nothing is selected) and extended reading JSON (`description`, `goodToKnow`, validated `startHere`). No spec is active now; **V2.3a/V2.3b agentic editing** remain postponed while short-term pending items and evolutions follow. **Spec 0032 (hotfix) is verified**: VCS bridge payloads use `repoPath`, restoring Change entry and History & why in the desktop Tauri app. **Spec 0033 (Git area in the shell) is built and verified**: rail `Git` + sidebar tabs `Changes · Commits · Decisions`; local commit tree (last 40 from branches/tags/HEAD, lanes, refs, merges); commit stage with per-file files list and per-file diff (`read_commit_file_diff`); slim commit/working-tree/decision inspectors; card-heavy History overview retired; System map untouched. **Spec 0034 (Change entry v2 — single file list, human overview, agent-narrated units) is built and verified**: sidebar Git › Changes is the only file list with `A/M/D/R` badges; Change entry uses the human `What of <repo> changed` layout (four honest stats — no coverage impact/claims stale; `What you need to understand` unit rows with agent-narrated title/description and deterministic file/span/count anchors; `Safe to skim` summary with `show N files` focusing the sidebar group); Diff proof is single-pane full-width; explicit `Narrate changes` via read-only OpenCode ACP with bounded diff digest, strict id-anchored validation, per-unit fallback, `narrated`/`derived` provenance, stale/error/agent-off states and in-memory fingerprint cache; Decision check limitation documented; Spec visualizer and right-side `Guide · Change` recorded as future evolutions. **Spec 0035 (System journey compass & area card) is built and verified**: the System map is untouched; on Overview the left sidebar is the path compass (`Where you are` / `What next`, max 3 steps — Area / Flow / Concept — from a fresh reading orientation/startHere else code-map facts; context only, no coverage marks, no saved state) with `Open area →`; the area card (`area` view) shows provenance + languages, brief + Good to know only for a fresh reading, How it connects, and What’s inside (files and entry points, flows through the area, concepts and chapters) with no next-steps copy/coverage/stats/footer/Ask; Orientation cards and the Overview Area guide are retired (Coverage overlay keeps the Area guide); the Inspector for areas is only the scoped Ask; `model/journey.ts` + 13 tests; no backend or agent changes. **Spec 0036 (Agent reading entry & generation) is built and verified**: a repository with no stored reading opens on a full-window reading layer at `choice` — primary `Read it with the agent` → model setup, secondary `Explore with code-map facts` with its three stated limits; the generation layer streams a dedicated read-only ACP run (`reading_models`, `reading_run_start`, `reading_run_poll`, `reading_run_cancel`) with an ACP model picker (`OpenCode default` labelled), a five-phase cycle, live Agent activity (reasoning blocks, tool rows, permission rows, writing character count), a real `Stop reading` that saves nothing, honest validation/runtime failures, and `Reading ready` with `What the agent wrote` + `Open overview →`; stored readings skip the gate; the reading pill and Settings open the same layer; `model/readingRun.ts` + 14 tests; the System map is untouched.

## Index

| Spec | Status | Milestone | Covers |
|---|---|---|---|
| [0001-m0-spike.md](0001-m0-spike.md) | verified | M0 | `04-agent.md` TrailAdapter, OpenCodeAdapter; `05-build.md` M0; `02-model.md` Graph facts |
| [0002-m1-extension-shell.md](0002-m1-extension-shell.md) | verified | M1 | `01-flow.md` F0, tab states; `03-editor.md` shell/state surfaces; `05-build.md` M1 |
| [0003-m2-graph-validation.md](0003-m2-graph-validation.md) | verified | M2 | `02-model.md` V1–V12, storage, Graph facts; `05-build.md` M2 |
| [0004-m3-agent-tour.md](0004-m3-agent-tour.md) | verified | M3 | `01-flow.md` F1–F2, F6 cache; `04-agent.md` context, prompts, validation pipeline; `05-build.md` M3 |
| [0005-m4-walk-ask.md](0005-m4-walk-ask.md) | verified | M4 | `01-flow.md` F3–F6, Errors; `03-editor.md` touring; `05-build.md` M4, acceptance checklist |
| [0006-m5-model-selection.md](0006-m5-model-selection.md) | verified | M5 | `01-flow.md` F7, F4, Errors; `03-editor.md` header/choosing, UI copy; `04-agent.md` model catalog; `05-build.md` M5 |
| [0007-m6-agent-backends.md](0007-m6-agent-backends.md) | verified | M6 | `01-flow.md` F4, F7, Errors; `02-model.md` agentSession; `03-editor.md` guide indicator; `04-agent.md` backends + Codex; `05-build.md` M6 |
| [0008-m6-codex-live.md](0008-m6-codex-live.md) | verified | M6 | live Codex verification: `04-agent.md` CodexAdapter status, `05-build.md` M6 exit, `README.md` limitations; header `Change backend` control |
| 0009-m6b-claude-gemini-backends | pending | M6b | `04-agent.md` Claude Code / Gemini CLI adapters after real-CLI spikes |
| [0010-remove-timeline.md](0010-remove-timeline.md) | verified | UI simplification | `01-flow.md` tab states/F3; `03-editor.md` anatomy/accessibility; `README.md` |
| [0011-m9-m10-path-teachback.md](0011-m9-m10-path-teachback.md) | verified | M9 + M10 | `01-flow.md` F8/F9; `02-model.md` learning path + teach back; `03-editor.md` path overview + TourComplete; `04-agent.md` teach-back prompt/context; `05-build.md` M9/M10 |
| [0012-file-tour.md](0012-file-tour.md) | verified | M11 | `01-flow.md` F10, Errors `file-not-tourable`; `02-model.md` Tour.scope/goalSource `file`, V13; `03-editor.md` choosing file row, command copy; `04-agent.md` file tour context/prompt; `05-build.md` M11 + deferred backlog |
| [0013-file-tour-enrichment.md](0013-file-tour-enrichment.md) | verified | M12 | `04-agent.md` filetour prompt guidance; `01-flow.md` F10 explanation content; `05-build.md` M12 + deferred backlog wording |
| [0014-spaced-review.md](0014-spaced-review.md) | verified | M13 | `01-flow.md` F11 Review due; `02-model.md` ReviewItem, reviews.json, goalSource `review`; `03-editor.md` review row and finish; `05-build.md` M13 |
| [0015-entry-point-discovery.md](0015-entry-point-discovery.md) | verified | M14 | `01-flow.md` F12 entry-point discovery, choosing cards/fallback; `03-editor.md` entry-point cards/copy; `04-agent.md` proposal context/prompt anchors; `05-build.md` M14 |
| [0016-glossary-syntax-side-note.md](0016-glossary-syntax-side-note.md) | verified | M15 | `01-flow.md` F13 glossary + F4 syntax preset; `02-model.md` GlossaryRecord + storage; `03-editor.md` guide glossary + ask preset; `04-agent.md` glossary context/prompt/timeout + ask syntax rule; `05-build.md` M15 |
| [0017-interface-redesign.md](0017-interface-redesign.md) | verified | Interface redesign | sidebar companion + native editor decorations, wide-tab variant; `03-editor.md` layout/accessibility/copy, `01-flow.md`; temporary `design/` handoff artifacts removed |
| [0018-right-side-trigger.md](0018-right-side-trigger.md) | verified | M17 | right-side entry points: editor title bar icon + status bar item invoking `lantern.open`, secondary sidebar stays; `03-editor.md` Kind, `01-flow.md` F0, README |
| 0019-onboarding-tour | dropped | M21 (legacy) | superseded by the Lantern V2 workbench (ADR 0001); first-run onboarding belongs to V2, legacy design artifacts removed |
| [0020-lumen-ui-restyle.md](0020-lumen-ui-restyle.md) | verified | M18 | Lumen UI restyle: token layer (light/dark/High Contrast), component restyle, always-dark wide-tab code stage; `03-editor.md` visual rules/copy, `05-build.md` M18, README; onboarding gallery refreshed |
| [0021-theme-native-style.md](0021-theme-native-style.md) | verified | M19 | Lumen UI geometry on VS Code theme tokens: `--l-*` roles derived from `--vscode-*`, theme-aware wide code stage, neutral badges, docs visual rules, README, onboarding gallery/brief |
| [0022-flow-simplification.md](0022-flow-simplification.md) | verified | M20 (legacy) | Choose a path V2 from the Open Design prototype: three doors (Resume, Flows, Describe a goal), startup always lands on Choose with an explicit Resume card; `ChoosingState.currentTour`/`repoName`; docs/flow/editor/build, README |
| [0023-lantern-v2-foundation.md](0023-lantern-v2-foundation.md) | verified | V2.0 | `PRODUCT.md` current phase; `docs/adr/0001`; `docs/01-flow.md` §1–4.1, §4.9–4.11, frame, palette; `docs/02-model.md` §1–2 Territory/app state, §4 local storage; `docs/03-editor.md` §1–2 tokens, frame, breakpoints; `docs/04-agent.md` §1 Trail boundary, no-agent state; `docs/05-build.md` V2.0 stack/layout/milestones; `README.md` |
| [0024-lantern-v2-reading-surfaces.md](0024-lantern-v2-reading-surfaces.md) | verified | V2.1a | Component zoom boundary board; deterministic Flow proposals + user traces; Map / Sequence / Data flow / Narrative lenses; Stop/Proof with real-file Monaco highlight, deterministic anchored explanation, connections, Blast radius preview and stale-anchor revalidation (`docs/01-flow.md` §4.2–4.4, §4.9, §4.11, §5–6; `docs/02-model.md` Flow/Stop + concrete V2.1a rules; `docs/03-editor.md` §3–4; `docs/04-agent.md` §1 agent-free boundary; `docs/05-build.md`) |
| [0025-lantern-v2-language-terminal-guide.md](0025-lantern-v2-language-terminal-guide.md) | verified | V2.1b | LSP child process (diagnostics, hover, definition) for Python/TS with Monaco markers + Language-intelligence section + Problems panel; PTY terminal in xterm.js (desktop) with honest browser boundary; optional Codex CLI `--sandbox read-only` scoped guide with bounded context, allow-listed anchor validation, `narrated` claims and loading/answer/failed states clearing on scope/graph change (`docs/01-flow.md` §2–3, §4.2–4.4, §4.9–4.11, new §4.12–4.14, §5–6; `docs/02-model.md` V2.1b contract; `docs/03-editor.md` §3–4; `docs/04-agent.md` §1–2; `docs/05-build.md`) |
| [0026-lantern-v2-coverage-change-history-blast-radius.md](0026-lantern-v2-coverage-change-history-blast-radius.md) | verified | V2.2 | Coverage overlay + local coverage state + deterministic syllabus/chapters/anchor-hash staleness; read-only git change set + derived units + Safe to skim + unified diff proof; read-only ADRs/commits history with live current-tree checks, no-recorded-why and commit evidence; derived blast radius/scenarios/leaf with Stop/palette/sidebar entry points; palette/rail/topbar/`⌘3`/Overview callout/behind handling + Settings apply (`docs/01-flow.md` §3, §4.1–4.2, §4.4–4.11, §5–6; `docs/02-model.md` coverage/change/history/blast/views; `docs/03-editor.md` §2–4; `docs/04-agent.md` §1; `docs/05-build.md`; `PRODUCT.md`; `README.md`) |
| [0027-opencode-acp-agent.md](0027-opencode-acp-agent.md) | verified | V2.2c (agent layer) | OpenCode ACP primary provider via generic ACP registry; right-dock `Inspector · Agent`; streaming multi-turn session, tool calls, read-only permission rejection, model selector, manual current-object context chip, per-repo local thread persistence; scoped Ask via dedicated ACP session with anchored claims; Codex one-shot retired from primary surfaces (`docs/01-flow.md` §3, §4.15, §5–6; `docs/02-model.md` ACP model; `docs/03-editor.md` right dock; `docs/04-agent.md` §1–2; `docs/05-build.md`) |
| [0028-overview-v3-system-reading.md](0028-overview-v3-system-reading.md) | verified | Overview V3 (after 0027) | Overview V3 — System reading: bounded Trail digest (`reading_digest`, 28,000-char text + manifest) + local reading store; strict reading JSON contract validated against real files/anchors (dropped anchors/areas/links/orientation counted, zero anchored areas fails); deterministic human-labelled derived areas (no `(root)`/`Other`); human areas primary across Overview system map (role columns, connectors, graph-verified vs evidence links, orientation), area inspector, System sidebar, area-based Syllabus chapters and Coverage (`byAreaId`), area-anchored scoped Ask; reading states derived/generating/stale/off/error; `docs/01-flow.md`, `docs/02-model.md`, `docs/03-editor.md`, `docs/04-agent.md`, `docs/05-build.md`, `PRODUCT.md`, `README.md`, Open Design `overview-v3.html` |
| [0029-overview-simplification.md](0029-overview-simplification.md) | verified | Overview V3.1 | Human-first simplification: removed `Links between areas` chip strip, Overview Entry candidates/Hotspots panels, area-inspector Links/Evidence files/Open component zoom and the Component zoom view + part inspector; System map, reading bar, orientation, coverage, scoped Ask, Flow/Stop, History, Blast radius, Files and Agent stay; Files `Show in System map` selects the containing area; docs/specs updated |
| [0030-home-cleanup-shell-controls.md](0030-home-cleanup-shell-controls.md) | verified | Overview V3.2 | Home cleanup + shell controls: reading bar/stale banner moved to compact top-bar reading pill + popover and Settings `System reading` (Digest, Read system/Read again, stale/busy/error notes); home stat tiles and info strip removed; inline language icons in top-bar repo pill (Python, React/TSX, TypeScript); rail search button removed (top-bar `Jump to… ⌘K` remains); System map unchanged; docs/specs updated |
| [0031-shell-fixes-area-guide.md](0031-shell-fixes-area-guide.md) | verified | Overview V3.3 | Shell fixes + dynamic Area guide: right dock `Agent · Inspector` with Agent active by default and slim Inspector for areas (provenance + Ask); top-bar repo pill opens repository switcher (recent repos + `Open folder…`); collapsible sidebar (toggle in top bar, close in header, closed by default, localStorage-remembered, contextual views auto-open); Overview/Coverage sidebar is the dynamic Area guide for the selected map area (pitch + human brief + Good to know; flexible natural-language start steps; Made with language icons; Around it sentence; Your reading progress; Open chapter + Ask about this area → Inspector Ask) or the system reading path when no area selected; selection updates guide only while open; reading JSON extended (`description` 3–5 sentences, optional `goodToKnow`, optional validated `startHere[]` with dropped steps counted; legacy records compatible); docs/tests updated |
| [0032-vcs-command-payloads.md](0032-vcs-command-payloads.md) | verified | Hotfix after V3.3 | Fix VCS bridge payloads: `read_change_set`, `read_history`, `read_commit_detail` now send `{ repoPath }` (Tauri camelCase for Rust `repo_path`), dev bridge accepts `repoPath` with `path` fallback; new `api/bridge.test.ts` regression test; Change entry and History & why work again in the desktop app (Story Room smoke: 1 changed file, diff proof, 6 ADRs / 20 commits) |
| [0033-git-area.md](0033-git-area.md) | verified | Git area (after V3.3) | Git area in the shell: rail `Git` opens collapsible sidebar with `Changes · Commits · Decisions` tabs; local commit tree (`git log --branches --tags HEAD --topo-order --diff-merges=first-parent -n40` with parents/refs) drawn with lanes, branch/HEAD/tag chips and merge curves; commit stage split with `A/M/D/R` files and per-file unified diff via new `read_commit_file_diff` (binary/rename/merge-aware, cached, sequence-guarded); slim commit inspector; simplified Change entry/diff split; Decision records as third tab; `HistoryView` card overview retired; Open Design `git-area.html` Version 1; tests Rust 32 + Vitest 60; Story Room + fixture Playwright smokes |
| [0034-change-entry-narration.md](0034-change-entry-narration.md) | verified | Change entry v2 (after 0033) | Change entry v2: sidebar single file list with `A/M/D/R` status badges; human Change entry overview (`What of <repo> changed`, 4 stat tiles files/diff size/parts touched/safe to skim, unit rows with agent-narrated titles/descriptions + deterministic structure/meta + `Open →`, Safe to skim summary + `show N files` scroll/highlight sidebar); single-pane full-width Diff proof; explicit `Narrate changes` via read-only `agentAsk` with bounded diff digest, strict JSON validation anchored to unit ids, per-unit fallback, provenance/stale/error/agent-off states, fingerprint cache; `changeNarration.ts` + 10 Vitest tests; Open Design `git-area.html` Version 2; Decision check limitation + Spec visualizer / Guide · Change backlog recorded |
| [0035-system-journey-area-card.md](0035-system-journey-area-card.md) | verified | System journey & area card (after 0034) | System journey compass & area card: Overview keeps the System map untouched and retires Orientation cards + the Overview Area guide; sidebar path compass (`Where you are` / `What next`, max 3 verified steps of kind Area/Flow/Concept from a fresh reading or code-map facts, context only, no coverage marks, no saved state, `Open area →` when selected); `area` view area card (provenance chip + languages, brief + Good to know only when fresh, How it connects, What’s inside: Files and entry points max 6, Flows max 4, Concepts max 4, empty groups hidden; no next-steps copy/coverage/stats/footer/Ask); Inspector for areas is only the scoped Ask; `model/journey.ts` + 13 Vitest tests; Open Design `area-journey.html` |
| [0036-agent-reading-entry-generation.md](0036-agent-reading-entry-generation.md) | verified | Agent reading entry & generation (after 0035) | Agent reading entry & generation: no stored reading → reading layer `choice` (primary `Read it with the agent` → model setup, secondary `Explore with code-map facts` with the limits box; ACP off → notice + `Open Settings`, facts path stays); generation layer `setup`/`running`/`stopped`/`failed`/`ready`: ACP model picker grouped by provider with `OpenCode default`, five-phase rail (digest manifest line, session, agent, validate, save), live timeline reducer (coalesced Reasoning, READ/SEARCH tool rows, permissions, writing characters), streamed poll loop, real cancel, validation box + raw output disclosure, runtime failure, result summary + areas + activity log; stored readings skip the gate; reading pill/Settings reuse the layer; Rust `ReadingRunManager` + 4 commands, dev-bridge parity, `model/readingRun.ts` + 14 Vitest tests, `ReadingFlowLayer.tsx`; Open Design `reading-flow.html` |

V2 pending rows (written as files only when the previous spec closes):

| Slice | Status | Milestone | Intent |
|---|---|---|---|
| V2.3a — Change plan & impact preview (read-only) | pending | V2.3 (evolution) | **Change plan & impact preview.** From the selected object (area, part, symbol, flow or file) the user states a goal; OpenCode returns a strict JSON plan of files, symbols, expected edge/edge-removal changes, tests, risks and verification commands. Lantern validates anchors against the real repo, derives a deterministic impact preview from the local graph (blast radius, affected flows, stale coverage areas, untouched boundaries), and stores the plan per repo/object. No file writes, no shell, no agent execution: only the planning half, so the plan format and safety boundary can be validated on Story Room first. |
| V2.3b — Approved apply, checkpoint & verification | pending | V2.3 (evolution) | **Approved editing with checkpoint and verification.** After explicit per-plan approval, the agent executes only the approved plan in an isolated local checkpoint (git worktree/branch or copied checkout; clean-tree prerequisite), with scoped edit/shell permissions and user-visible commands; Lantern shows unified diff + test output, offers deterministic rollback, refreshes the Trail map and coverage, and writes a lightweight decision record. Ships only after V2.3a is verified; the app stays read-only until then. |
| V3.4 — Right dock with three tabs: user terminal trigger & icon tabs | pending (evolution) | Overview / Agent evolution | Add the **user's own terminal** trigger next to Agent and Inspector in the right dock (developers use their own terminal; terminal stays the user-owned PTY, never agent-controlled). With three tabs, replace text labels with **icons + tooltips/aria** (two labels are fine; three need icons). State remembered; logged as future evolution, not part of V3.3. |
| Plugin API & community plugins | pending (big evolution) | Platform evolution | Make Lantern integrable with **community-created plugins**: define the plugin standard and API first (manifest, slots/extension points, permissions/read-only boundary, lifecycle, local-first storage, no silent writes, versioning), then a plugin surface. Large evolution — explicitly not now; interview before any spec. |
| Spec visualizer | pending (evolution) | Docs / reading evolution | Dedicated surface for the project's governing markdown (`specs/*.md`, `docs/adr/*.md`, `PRODUCT.md`, `docs/*.md`): index and navigate records, link each to real areas/files/commits, show metadata and supersession/relationship chains, and optionally an agent semantic check with claims anchored to code spans. Distinct from Git Commits; would replace the Decisions tab over time. Read-only and local; design interview first. |
| Change guide panel — `Guide · Change` (`Why this change matters`) | pending (possible evolution) | Git / Agent reading evolution | Future right-side guide panel for a working-tree change with narrated claim cards and evidence (the right panel of the old Change entry design study): claims grounded in the diff and linked to files/spans, plus evidence rows and scoped actions. Not implemented now; the Git area keeps the slim `Agent · Inspector` dock. Coverage impact / stale-claim tiles are not planned. |
| Guided codebase tour in the code view | pending (evolution) | Learning / Files evolution | Inside the code visualization (Files/editor), offer a **guided tour of the codebase**: step-by-step highlights of the relevant files in the repository, opens the code, narrates and explains it (reusing reading/syllabus/coverage/flow), with progress, exit and resume. Distinct from the Area guide's “Where to start” (sidebar stays a brief briefing). Recorded by the user as an evolution to design/spec later. |


No spec is active now. V2.2 is frozen as spec 0026, V2.2c as spec 0027, Overview V3 as spec 0028, Human-first simplification as spec 0029, Home cleanup/shell controls as spec 0030, Shell fixes + Area guide as spec 0031, VCS payload hotfix as spec 0032, Git area in the shell as spec 0033, Change entry v2 as spec 0034, System journey compass & area card as spec 0035 and Agent reading entry & generation as spec 0036. Pending rows: V2.3a/V2.3b agentic editing (postponed), V3.4 (user terminal tab + icon tabs), Plugin API/community plugins, Guided codebase tour in the code view, Spec visualizer, Change guide panel (possible evolution).

## Coverage map — V2 truth

| Truth | Covered by |
|---|---|
| `PRODUCT.md` V2 positioning, V2.0–V2.2c + Overview V3 workbench, evolution, principles, success, risks | 0023, 0024, 0025, 0026, 0027, 0028; V2.3 pending |
| `docs/adr/0001` standalone desktop IDE, Tauri chosen / Electron fallback not needed, Monaco | 0023 |
| `docs/01-flow.md` §1–4.1, §2–3 frame, §4.10 Settings, §5 Syncing/behind/unavailable/no local agent | 0023 |
| `docs/01-flow.md` §4.9 Files + bridge actions, §4.11 palette | 0023, 0024, 0025 |
| `docs/01-flow.md` §4.2–4.4 Component zoom / Flow lenses / Stop-Proof, §5 stale anchor, §6 navigation + shortcuts | 0024, 0025 (scoped Ask/LSP notes) |
| `docs/01-flow.md` §4.12–4.14 Language intelligence, bottom panel/terminal/Problems, optional Codex read-only guide, §5 no-agent/loading/failed/answer/unavailable states | 0025 |
| `docs/01-flow.md` §4.5–4.8 (Coverage overlay/syllabus/chapters/staleness, Change entry/diff, History & why, Blast radius/scenarios/leaf), §5 stale chapter/clean tree/no recorded why/empty radius/check unknown, §6 new breadcrumbs/⌘3 | 0026 |
| `docs/02-model.md` §1 provenance/freshness, §2 Territory + app state + recent repos, §4 local storage | 0023 |
| `docs/02-model.md` Flow/Step/Stop, representations + V2.1a rules, component boundary/node connections | 0024 |
| `docs/02-model.md` LSP diagnostics, terminal boundary, GuideAnchor/Claim/AskState + allow-list validation, no-cache clearing | 0025 |
| `docs/02-model.md` coverage/syllabus, change entry, history & why, blast radius/scenarios/leaf, new local state/views | 0026 |
| `docs/03-editor.md` §1–2 tokens, frame, breakpoints | 0023, 0025 (bottom panel/footbar/LSP-guide chrome), 0026 (V2.2 topbar/rail/sidebar/inspector/responsive) |
| `docs/03-editor.md` §3 V2.0–V2.1b scenes, §4 keyboard/copy | 0023, 0024, 0025 |
| `docs/03-editor.md` §3 V2.2 scenes (Coverage/Syllabus/Chapter, Change entry/Diff, History/Decision/Commit/Empty, Blast radius/Scenario/Leaf), §4 keyboard/copy | 0026 |
| `docs/04-agent.md` §1 Trail status/snapshot/read + explicit refresh, LSP/PTY commands, read-only VCS commands + deterministic V2.2 reading, read-only boundary | 0023, 0024, 0025, 0026 |
| `docs/04-agent.md` §1–2 OpenCode ACP primary provider, generic ACP registry, right-dock Agent session, read-only policy, local thread store, scoped Ask via ACP | 0027 |
| `docs/04-agent.md` §2 old Codex CLI guide (superseded from primary surfaces by 0027) | 0025 historical |
| `docs/01-flow.md` §4.15 Agent panel / ACP, §3 right dock tabs, §5 Agent states | 0027 |
| `docs/01-flow.md` §4.1 Overview V3, §4.5 area chapters, §4.16 reading generation, §5 reading states, §6 | 0028 |
| `docs/01-flow.md` §3 top bar/rail/sidebar/right dock, §4.1 Overview, §4.15 Agent panel, §4.16 reading, §4.17 Area guide, §5, §6 | 0031 |
| `docs/01-flow.md` §4.17 path compass, §4.18 area card, §4.19 Coverage Area guide, §6; `docs/02-model.md` System journey & area card, views; `docs/03-editor.md` path compass/area card/slim inspector; `docs/04-agent.md` journey reuses fresh reading (no new agent call) | 0035 |
| `docs/01-flow.md` §2 reading entry + generation layers, §3 reading layer, §4.16 system reading entry & generation (choice, setup, running, stop, failed, ready, reuse), §5 reading entry/generating/failed/stale/outcomes rows, §6 reading flow; `docs/02-model.md` Agent reading entry & run, App wiring, views, store; `docs/03-editor.md` reading entry + generation layer rows/design notes; `docs/04-agent.md` system reading run; `app/src-tauri/src/acp.rs` `ReadingRunManager` + tests, `model/readingRun.ts` + tests, `ReadingFlowLayer.tsx` | 0036 |
| `model/reading.ts` startHere/goodToKnow validation + prompt, `components/AreaGuideSidebar.tsx`, TopBar repo switcher/sidebar toggle, App sidebar preference + Agent default tab, Inspector slim/focus | 0031 |
| `docs/02-model.md` Trail digest/reading record/SystemArea/AreaLink, reading pipeline, validation, reading store | 0028 |
| `model/reading.ts`, `model/areas.ts` + tests; `model/coverage.ts` area chapters/byAreaId; Rust `reading.rs` + dev bridge reading mirror | 0028 |
| `docs/03-editor.md` right dock `Inspector · Agent`, Agent panel layout/states/responsive, Open Design `agent-panel-before-after.html` | 0027 |
| `docs/04-agent.md` §3 agentic editing evolution | V2.3 pending |
| `docs/05-build.md` stack, layout, V2.0 + V2.1a + V2.1b + V2.2 milestones, verification gates | 0023, 0024, 0025, 0026 |
| `docs/05-build.md` V2.2c milestone (OpenCode ACP agent) | 0027 |
| `docs/05-build.md` Overview V3 milestone (system reading) | 0028 |
| `docs/05-build.md` V2.3 milestone | pending |

## Coverage map — legacy extension truth (0001–0022, history)

The rows below record how the frozen legacy specs covered the pre-V2 documents. Sections such as `F0`–`F13`, extension shell/wide-tab and M0–M20 no longer describe current truth; see `docs/05-build.md` “Legacy extension milestones”.

| Truth | Covered by |
|---|---|
| `01-flow.md` F0 | 0002 |
| `01-flow.md` F1–F2 | 0003 (validation), 0004 (generation) |
| `01-flow.md` F3–F5 | 0005, 0010 |
| `01-flow.md` F4 ask copy, Errors guide copy/actions | 0005, 0006, 0007 |
| `01-flow.md` F6 | 0004, 0005 |
| `01-flow.md` F7 | 0006, 0007, 0008 |
| `01-flow.md` F8 learning path, F9 explain it back | 0011 |
| `01-flow.md` F10 file tour, `file-not-tourable` error | 0012 |
| `01-flow.md` F11 Review due (spaced review) | 0014 |
| `01-flow.md` F12 deterministic entry-point discovery, proposal fallback | 0015 |
| `01-flow.md` F13 concept glossary, F4 syntax side-note preset | 0016 |
| `01-flow.md` Errors | 0002, 0004, 0005, 0006, 0007 |
| `02-model.md` entities and rules V1–V12 | 0003 |
| `02-model.md` Tour.agentSession migration, Storage | 0003, 0004, 0005, 0007 |
| `02-model.md` LearningPath, TeachBackRecord, TourProgress.completed | 0011 |
| `02-model.md` Tour.scope, goalSource `file`, V13 | 0012 |
| `02-model.md` ReviewItem, reviews.json storage, goalSource `review` | 0014 |
| `02-model.md` GlossaryTerm/GlossaryRecord, glossaries storage | 0016 |
| `02-model.md` Graph facts | 0001, 0003 |
| `03-editor.md` shell, choosing, generating, errors | 0002, 0004, 0006, 0007, 0011 |
| `03-editor.md` touring panes, question, ask, finish | 0005, 0006, 0007, 0010, 0011 |
| `03-editor.md` guide backend/model indicator, UI copy | 0006, 0007, 0008, 0011 |
| `03-editor.md` path overview, teach-back surface, copy | 0011 |
| `03-editor.md` file tour row, `Lantern: Tour this file` copy | 0012 |
| `03-editor.md` Review due row, review finish copy | 0014 |
| `03-editor.md` entry-point chapter cards + copy | 0015 |
| `03-editor.md` guide glossary section, syntax preset + copy | 0016 |
| `03-editor.md` companion surfaces, native editor stage, wide-tab variant, copy | 0017 |
| `01-flow.md` open/companion commands, choosing/touring/ask/glossary surfaces | 0017 |
| `04-agent.md` TrailAdapter, OpenCodeAdapter | 0001, 0004, 0007 |
| `04-agent.md` model catalog, neutral guide copy | 0006, 0007 |
| `04-agent.md` Agent backends, CodexAdapter, ask session fallback | 0007, 0008 |
| `04-agent.md` Claude Code / Gemini CLI backends | 0009 (pending M6b) |
| `04-agent.md` Context builders, Prompts, Validation pipeline | 0004, 0007 |
| `04-agent.md` teach-back context, prompt, timeout | 0011 |
| `04-agent.md` file tour context, prompt, `file-not-tourable`, V13 pipeline | 0012 |
| `04-agent.md` proposal context entry-point chapters + prompt anchors | 0015 |
| `04-agent.md` glossary context/prompt/timeout, ask syntax rule | 0016 |
| `05-build.md` M0 | 0001 |
| `05-build.md` M1 | 0002 |
| `05-build.md` M2 | 0003 |
| `05-build.md` M3 | 0004 |
| `05-build.md` M4, acceptance checklist | 0005 (closes; all specs contribute) |
| `05-build.md` M5, M6b–M10 roadmap | 0006, 0007, 0011 |
| `05-build.md` M6 | 0007, 0008 |
| `05-build.md` M7/M8 dropped, M9/M10 implemented | 0011 |
| `05-build.md` M11 file tour, deferred backlog | 0012 |
| `05-build.md` M12 prompt-only file tour enrichment | 0013 |
| `05-build.md` M13 spaced review | 0014 |
| `05-build.md` M14 entry-point discovery | 0015 |
| `05-build.md` M15 glossary + syntax side-note | 0016 |
| `05-build.md` M16 interface redesign | 0017 |
| `03-editor.md` right-side entry points, `01-flow.md` F0 triggers | 0018 |
| `05-build.md` M17 right-side entry points | 0018 |
| `03-editor.md` Lumen UI visual rules, stop plate/tabs/composer, wide code stage | 0020, 0021 |
| `05-build.md` M18 Lumen UI restyle | 0020 |
| `05-build.md` M19 Lumen UI on VS Code theme tokens | 0021 |
| `01-flow.md` F1 Choose V2, F6 startup lands on Choose + Resume, V2-hidden entry points/paths/review | 0022 |
| `03-editor.md` choosing V2 layout, responsive choose rules, UI copy | 0022 |
| `05-build.md` M20 Choose a path V2 | 0022 |
| `PRODUCT.md` provider/model/backend scope, cost metric | 0006, 0007 |

A section of truth with no spec in this table is either not yet planned or a gap: add it to the right spec before closing that spec.

## Template

Copy [TEMPLATE.md](TEMPLATE.md) to `NNNN-slug.md`, fill it, add a row to the index.