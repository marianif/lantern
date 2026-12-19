# 0024 — Lantern V2.1 reading surfaces: component zoom, flow lenses, stop/proof

Status: verified
Milestone: V2.1a
Covers: `docs/01-flow.md` §1–4.4 (Component zoom, Flow ± lenses, Stop/Proof), §6; `docs/02-model.md` §1–2 (Flow, Step, Stop, representations, provenance, freshness); `docs/02-model.md` §4 (read-only reads); `docs/03-editor.md` §1–4 (flat tokens, frame, flow/stop layouts, copy, accessibility); `docs/04-agent.md` §1 (graph decides, no invented structure); `PRODUCT.md` V2.1 reading surfaces.
Next step: None for V2.1a — verified. V2.1b language intelligence & scoped guide is the next pending row.

## Goal

Turn the V2.0 territory into readable working paths. From a part, a reader can zoom into its boundary, trace a real resolved call path as a **Flow**, switch between four derived representations of the same flow, and open any step as a **Stop/Proof** showing the real symbol range in read-only Monaco with anchored, graph-derived guidance. Still local, agent-agnostic and read-only; no question set while O1 is open.

## Scope

- **Component zoom** (`component`): selecting a part card or sidebar part opens a boundary board derived from the graph — **Depends on** (inbound from other parts/files), **Inside** (files and top symbols with spans), **Used by** (outbound to other parts/files) — with evidence rows, entry candidates in the part, provenance chips `derived` + `graph`, and a `Trace flow from…` action on symbols. Breadcrumb `System › repo › part`.
- **Flow derivation (deterministic, graph only):** Flow proposals are longest simple resolved `calls` paths starting from root callables (no incoming resolved call, not Support, at least one outgoing call; max 8 steps). Offer up to 4 proposals with diverse starts/parts (top two apps + top per other part), each titled `Call path from <name>` with `source: proposal`. A symbol action in Component zoom derives a user flow from that node (`source: user`). Every step resolves to a node id; consecutive steps are a real directed `calls` edge (no conceptual hops in V2.1a); cycles stop before revisiting a node.
- **Flow four lenses** (`flow` + `flow-map | flow-sequence | flow-data | flow-narrative`): same flow, same step ids/order/selection. Switcher in the flow header: **Map · Sequence · Data flow · Narrative**.
  - **Map:** steps grouped by part, horizontal/vertical flow tiles with relation arrows, selected highlight, all steps clickable → Stop/Proof. No question set.
  - **Sequence:** lifelines are unique step files when ≤6, otherwise unique parts; messages are derived only from consecutive step edges (start marker on the first step, arrow labels `i. name() · calls`); leftward moves use a dashed arrowhead (no invented return payload).
  - **Data flow:** one stage per step showing the graph signature (or honest “no signature in graph”), file/span and relation to previous; no runtime values or invented fields.
  - **Narrative:** one deterministic anchored paragraph per step derived from graph facts (kind, path, span, next call or “leaf”) with visible `file:line` anchors and provenance `derived` (not `narrated`); no sentence without an anchor. A step whose anchor cannot be resolved is shown as stale and its prose is hidden.
  - Flow sidebar lists proposals + current user flow, ordered steps with spans, and the active lens. Breadcrumb `System › repo › part › Flow: <start> › Stop i of n`.
- **Stop/Proof** (`stop`): real file content loaded through the read-only bridge into Monaco with the step’s parsed `Lstart-Lend` range highlighted via Monaco decorations; header `Stop i of n · Proof`, range chip, `Previous` / `Next` step controls (plus `Open file` to Files) and status bar. Inspector: `Object · Stop`, provenance `graph` + `derived`, anchored derived explanation (what the node is, where it sits, which step edge connects it), connections (previous/next step, resolved callers/callees counts with names), and a **What depends on this?** card previewing caller/callee counts and marking the full Blast radius lens as planned V2.2. Ask input stays disabled (`Local guide is off`).
- **Honest states:** missing node/anchor, unreadable file, or unresolved step shows an explicit stale/unavailable message and never shows stale prose as current; no graph or missing span never fabricates code. All flow/proof actions remain read-only.
- **Navigation and shell updates:** Part cards/sidebar open Component zoom; breadcrumb segments clickable back to Overview / Component / Flow; rail System returns to Overview; `⌘2` opens Flow (or toast “Select a part to trace a flow” without repo), `⌘3` still planned V2.2; palette Flow entry becomes available; new flows open at Map; previous/next step shortcuts only inside Stop; Esc unchanged. Settings unchanged except usage copy where needed.
- **Tests and smoke:** Vitest for flow proposals, longest-path determinism/cycle safety, user flow from node, sequence lifelines/messages, narrative anchors/stale drop, span highlight ranges, breadcrumb/selection helpers. Browser dev smoke on Story Room: real proposals, all four lenses, step selection, Stop/Proof Monaco highlight, step nav, stale fixture (unit), breadcrumb nav, no horizontal overflow at 1440×900, 1280×800, 1024×640 dark/light, zero console errors. Tauri debug/release compile; no new backend command unless required (reads use existing `read_repo_file`).

## Out of scope

- **LSP, diagnostics, hover/go-to-definition** and **terminal/PTY UI** — pending V2.1b with language intelligence.
- **Local CLI narration and AI Ask answers** (loading/failed/answer states, claim validation from an agent) — pending V2.1b. V2.1a Narrative is deterministic graph-derived prose labelled `derived`; no agent is launched, Ask stays disabled.
- Coverage overlay/syllabus, Change entry/diff, History & why, Blast radius/scenarios/leaf — pending V2.2 (the Stop inspector shows only a preview card labelled planned V2.2).
- Assessment/question sets while O1 is open; editing/agentic loop (V2.3).
- Framework code changes in legacy `src/` / `webview/`.

## Contract delta

- **Flow derivation and V2.1a representation rules** become concrete: proposals = longest simple resolved calls paths from non-Support root callables (max 8 steps, top 4 diverse starts); user flow from Component symbol; Map/Sequence/Data flow/Narrative derive only from the same step list; Narrative provenance is `derived` in V2.1a (AI `narrated` deferred to V2.1b). Folded into `docs/01-flow.md` and `docs/02-model.md`.
- **Flow UI state** adds selected flow id, start node, lens, selected step index; Stop highlight uses the step node span and read file. Persisted app state shape is unchanged.
- **Breadcrumb/URL-less navigation** adds `component` and `stop` surfaces within the existing workbench; palette enables Flow.

## Approach

- Extend `app/src/model/territory.ts` (or new `flow.ts` / `claims.ts`) with pure graph helpers: root callables, longest simple call path (max 8), proposals (diverse top 4), user path, span formatting, normalized highlight range from `Lx-Ly` + file line count, sequence lifelines/messages, data-flow stages, deterministic anchored narrative sentences, stale checks.
- Add view state in `App.tsx`: `view: 'overview' | 'component' | 'files' | 'flow' | 'stop'`; `flowId`/flow object (derived from current graph), `activeLens`, `selectedStepIndex`, and load file text for stop step (reuse `read_repo_file` with abort guard).
- Build `ComponentZoom.tsx` (boundary board, symbols, trace action), `FlowView.tsx` (header, switcher, four lenses, flow sidebar), `StopView.tsx` (Monaco + decorations, header/nav, stop inspector/card), and extend `MonacoCode` with optional highlight range + line scroll + readOnly. Extend `Sidebar` with Flow sidebar; `TopBar` breadcrumbs; `Inspector` for component/stop.
- Keep visual language flat Notion: neutral surfaces, hairline borders, small radii, no colored left borders, blue focus/selection, amber staleness, no gradients/glow; all panels compress at 1024.
- Update tests, smoke on Story Room, docs fold-back, and spec closure.

## Tasks

- [x] T1 — Pure flow model: proposals, user path, lenses derivations, narrative claims, stale checks + Vitest tests.
- [x] T2 — Component zoom view + inspector + navigation from Overview/sidebar; breadcrumbs.
- [x] T3 — Flow view with Map/Sequence/Data flow/Narrative lenses + flow sidebar + selection; palette/⌘2 enabled.
- [x] T4 — Stop/Proof: Monaco span highlight, stop header/nav, stop inspector + dependencies preview card; read-only guards.
- [x] T5 — Responsive dark/light smoke on Story Room, Tauri build check, docs fold-back, spec verified + index/coverage.

## Verification

- `npm run typecheck`, `npm test`, `npm run build` pass; `cargo test` still passes; `npx tauri build --debug --bundles app` and release build pass; shell smoke launch pass.
- Story Room: proposals derive from the real in-sync graph; opening a flow shows ≥4 steps; all four lenses reflect same steps/order; selecting a step opens Stop/Proof with real code in Monaco and the step span highlighted; Next/Prev moves between steps; breadcrumbs return Overview → Component → Flow → Stop; component board shows real boundaries/inside/used-by.
- Deterministic unit fixtures cover cyclic graphs, missing anchor stale drop, narrative anchors, sequence lifelines fallback, first-step start, final leaf text, leftward dashed vs rightward arrow, highlight clamping.
- Browser smoke: zero console errors; no horizontal overflow at 1440×900, 1280×800, 1024×640 in dark and light; no agent launched; no network calls in desktop bundle.
- No dead controls: full Blast radius card labelled planned V2.2; Ask disabled; planned surfaces still toasts.

## Findings

- 2026-12-19 — **Scope split:** V2.1 was implemented as **V2.1a reading surfaces** (this spec: Component zoom, deterministic Flow + four lenses, Stop/Proof, deterministic anchored Narrative, stale-anchor revalidation). LSP, terminal/PTY, optional local CLI narration and AI-backed scoped Ask (loading/failed/answer states) were split into the **V2.1b** pending row rather than half-wiring an LSP server or an external agent runtime in this slice. V2.1a launches no agent; Narrative is labelled `derived`, never `narrated`.
- 2026-12-19 — **Real Story Room snapshot (in sync after `trail build`):** 113 files, 1,450 nodes, 3,989 edges, 1,337 symbols, 7 parts, graph stamp `d94c3d7fc95adae3`. Proposals: `build_style_preview` → `fill_preset` → `apply_slot` → `render_slot` → `_preserved_outer` → `_outer` → `_element_spans` → `_parse_attrs` (8 steps, apps/api → packages/binder); `draft_contract` (8), `render_preset` (8), `reviewStateForProjectStory` (6). `Open flow` from `routes.py` picks `post_proposal` (8 steps across apps/api → packages/binder); tracing `create_project` from Component zoom yields 6 steps in apps/api. Stop 1 `build_style_preview` opens `apps/api/storyroom_api/journey/moments.py` at L74–L113 (113 lines); Stop 2 `fill_preset` opens `packages/binder/core.py` at L610–L761 (801 lines); Monaco decorations/selection cover the range, caret sits at start (`Ln 74, Col 1`).
- 2026-12-19 — **Tests and smoke:** Vitest 3 files / 18 tests pass (new `flow.test.ts` covers proposals, root rule ignoring Support callers, cycles, truncation, user flows, file start pick, sequence lifelines fallback, narrative anchors/stale drop, highlight clamping, component boundary and node connections); `cargo test` 7/7; `npm run typecheck` and `npm run build` pass. Main JS bundle is 335 kB; Monaco remains a shared lazy chunk (4.14 MB) loaded by Files and Stop via `MonacoCode`. Browser smoke on Story Room in dark and light at 1440×900, 1280×800 and 1024×640: zero horizontal overflow across Overview, Component zoom, all four Flow lenses, Stop/Proof, Files and Settings; zero console errors. Tauri debug (34.66 MiB) and release (13.13 MiB) bundles build; release shell smoke: launched, `readyMs` 1,078 ms, idle RSS 90.0 MB.
- 2026-12-19 — **Decisions:** (a) Flow proposals choose the longest simple resolved `calls` path (max 8), one best path per starting part first, then fill; roots ignore callers from Support tests/scripts; ties break on node key. (b) Only real directed `calls` edges are used between steps; no conceptual hops are generated in V2.1a. (c) Sequence lifelines are unique files when ≤6 else parts; leftward moves are dashed; no return payloads invented. (d) Stop highlights via a whole-line Monaco decoration + line-gutter marker + reversed selection so the caret lands at the range start; file anchors may end at `lineCount + 1` and clamp to `lineCount`; otherwise the anchor is stale and prose is hidden. (e) Component zoom opens on part selection (Overview card/sidebar); `Show in System map` in Files now opens Component zoom instead of Overview; `Open flow` in Files traces the best callable in that file and is disabled when none exists. (f) Flow palette entry and `⌘2` became available; planned copy/toasts for terminal/LSP/Ask/narration now name V2.1b; version copy in Welcome/Syncing/Settings is V2.1a. (g) No Rust command or capability was added; Stop/Flow reads use existing `read_repo_file` and the snapshot.
- 2026-12-19 — **Docs folded back:** `docs/01-flow.md` §4.2–4.4, §4.9, §4.11, §5–6; `docs/02-model.md` Flow and stops concrete contract; `docs/03-editor.md` frame, breakpoints, screen inventory; `docs/04-agent.md` agent-free V2.1a boundary; `docs/05-build.md` status/milestones/stack/verification; `PRODUCT.md`, `README.md`, `specs/README.md`.
