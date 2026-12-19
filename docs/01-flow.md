# Lantern — Flow and surfaces

V2 surface model. The product is a local desktop workbench whose persistent object is the **system territory**. The old VS Code extension flows (F0–F13) remain in verified specs 0001–0022 as history and are not the V2 contract.

## 1. One object, four zoom levels

| Zoom | Name | Answers | Surface |
|---|---|---|---|
| 1 | **Territory** (architecture) | What is the system made of, and how are parts related? | Territory Overview: map of parts, boundaries, dependencies, entry points, state/data, hotspots |
| 2 | **Paths** (flows) | How does work travel through the system? | Flow view with Map / Sequence / Data flow / Narrative lenses |
| 3 | **Proof** (stops/lines) | What does this code do, and why is it here? | Stop/Proof: real code at an anchored span in Monaco + inspector |
| 4 | **Coverage** | What have I covered, what expired, what next? | Coverage overlay on the map → territory syllabus, chapters, stale state |

Coverage is an overlay, not a fifth section. A flow is a zoom, never the home. A view the graph cannot support is not drawn.

## 2. Startup and app layers

1. **Welcome** (first layer): brand, local promise (no account, no cloud, read-only in V2.0), primary `Open folder…`, recent repositories from this Mac only. In the desktop app `Open folder…` opens the native folder picker; in the browser dev preview it opens a path dialog. No catalogue, no login, no cloud.
2. Clicking `Open folder…` or a recent repo enters **Syncing** while the real snapshot is read: repository files, `trail status` and the local wiring snapshot. Three labelled steps show what the read is doing; there is **no artificial wait and no skip** because the work is one real local read. On failure the app returns to Welcome (or keeps the previous repository) with an error toast. No invented structure while waiting.
3. **Territory Overview** is the home. No “Choose a path” landing in V2.
4. **Settings** is a modal over the workbench, not a state of the workbench. **⌘K command palette** reaches every implemented surface; planned entries close with a milestone toast instead of a dead link.

## 3. Workbench frame

- **Top bar (48 px):** brand, repository pill + branch, code-map freshness (`Code map · In sync` blue dot / `Behind` amber / `Unavailable` red / `Syncing` blue when refreshing), clickable breadcrumb, Coverage pill, `Jump to…` palette trigger with `⌘K`, theme sun/moon toggle, Settings gear. Branch is hidden at ≤1024 px; Coverage and Jump-to labels become icon-only at ≤1220 px.
- **Rail:** System map, Files, Search (palette), Change entry (badge = working-tree entries from `git status --porcelain`, hidden when zero), spacer, Coverage, Settings. Planned entries (Changes, Coverage) show a V2.2 toast; active states use surface-3 and the blue icon.
- **Sidebar:** mode-specific, 252 px at 1440 and compressed down to 184 px at 1024 — **System** tree (parts grouped by Applications / Packages / Other / Support, with Support de-emphasized and hideable), or **Files** tree (collapsible path groups, Support separated and dimmed). Later slices add Flow, Syllabus, History & why, Blast radius and other panels.
- **Stage:** one synchronized scene — Overview, or the read-only Files editor in Monaco with file tabs. Breadcrumb preserves “where I am in the whole”: `System › repo › part` or `System › Files › path`.
- **Inspector (right, 340 px at 1440 → 264 px at 1024):** contextual Guide/Inspector for the selected object: derived claim block, provenance chips (`graph`, `derived`), facts, evidence rows, scoped actions, and a disabled scoped Ask shell (local guide is off in V2.0). Never a global chat.
- **Footbar (28 px):** Terminal / Problems / Output anchors (planned V2.1b toast; hidden at ≤1120 px), code-map node count + status, `Local guide · off` amber dot, `Read-only`.

## 4. Surfaces

### 4.1 Territory Overview (`overview`)
Default home. Header with eyebrow `Territory · Whole system`, title, repo summary and graph stamp; when the map is behind, an amber banner (`Code map is behind the code`, expandable `What may be stale?`, `Refresh code map`) sits above everything. **No Change entry callout or chapters are drawn while no change/coverage model exists** (V2.0); they arrive in V2.2. Four summary tiles (parts, files, symbols/nodes, edges/unresolved). Territory map panel with part cards grouped by layer, resolved cross-part edge chips, and inspector for the selected part.

V2.0 derivation rules, all deterministic and labelled `derived`: parts are directory groups (`apps/<name>`, `packages/<name>`, top-level directories; tests/scripts are Support; loose root files are `(root)`); cross-part edges count resolved graph edges with relation `calls`, `references`, `extends` or `imports` between different parts; entry candidates come from file basenames (`main.py`, `main.tsx`/`main.ts`, `App.tsx`, `routes.py`, `__main__.py`); hotspots rank nodes by incoming resolved `calls`, `references` and `extends` (top 8); unresolved or external graph edges are counted as unknowns and never drawn as structure. When the code map is unavailable, the stage shows `Code map unavailable`, the actual message, `trail status → graph-missing`, `Try again` and `Open Files`; the inspector says no structure can be inspected and Files remains fully readable.

### 4.2 Component zoom (`component`)
Selecting a part card or sidebar part opens the boundary zoom for that part. Header `Component · Boundary zoom`, part name, derived stats (files, nodes/symbols, cross-part calls in/out) and a `Territory` back button; breadcrumb `System › repo › part`. Three-column board, all derived from the graph: **Used by** (resolved cross-part references into this part, grouped by source part with counts/examples), **Inside** (top up to 10 symbols by resolved call degree with kind, file/span, degree `← in · → out`, signature, and a `Trace` action per symbol; top files with spans and node counts), and **Depends on** (resolved cross-part references out, grouped by target part). When no cross-part calls touch the part the column says so and the boundary note explains that HTTP boundaries and UI composition are not static call edges. Entry candidates in the part appear below. Inspector `Object · Part` shows derived claim, facts, `Open flow from <part>`, connections, evidence files and entry candidates; History & why remains a later slice (V2.2).

### 4.3 Flow zoom (`flow`) and its lenses
**Derivation (deterministic, graph only):** a flow is the longest simple path of resolved `calls` edges (max 8 steps, no revisited node). **Proposals** start from root callables (function/method, non-Support, outgoing calls, no incoming resolved calls from non-Support) and offer up to 4 flows — best path per starting part first, then next best paths. **User flows** start from any symbol’s `Trace` action in Component zoom or `Open flow` in Files (best callable in that file by path length/root/out-degree) and are listed under `Traced from symbol`. Each step resolves to a graph node; consecutive steps are real directed `calls` edges. Flow id is `flow:proposal:<startNodeId>` or `flow:user:<startNodeId>`. The Flow sidebar lists traced flow, proposals, and the active flow’s steps; header shows title, source (`Proposal`/`Traced from symbol`), step/part counts, goal sentence, provenance `derived` + `graph`, and the lens switcher `Map · Sequence · Data flow · Narrative`.
- **Map:** steps grouped by the parts they pass through (in first-appearance order), each tile numbered `01…`, name, kind, `calls from previous`/`start`, file + span, opening its Stop/Proof. Part names link to Component zoom.
- **Sequence:** lifelines are the unique step **files** when ≤6, otherwise unique **parts**; ordered messages are derived only from consecutive `calls` edges (left-to-right solid arrow; leftward move dashed; same-column self loop), first row marks the start. No return payloads or invented actors.
- **Data flow:** one stage per step showing the recorded graph signature (or `No signature recorded in the graph`), part, file/span, relation. Runtime values and field transformations are never simulated.
- **Narrative:** one deterministic anchored paragraph per step derived from graph facts (kind/path/span, incoming calls edge, next step or honest leaf/depth-limit sentence), with `file:line` anchor chips and provenance `derived` (not AI `narrated`). A step whose span does not parse is `Anchor unresolved` and its prose is hidden. AI narration arrives with V2.1b.

All four lenses share the same flow, step indices and selected step; the switcher keeps selection. **Question set is not shown while O1 is open.** Flow sidebar and Flow inspector (claim/goal, lens explanation, selected-step card with `Open Stop/Proof`) stay synchronized.

### 4.4 Stop / Proof (`stop`)
Selecting a step opens Stop/Proof. Header `Stop i of n · Proof`, symbol name + kind, mono file path, range chip (`Lstart–Lend`), provenance `graph` + `derived`, and buttons `Flow`, `Previous`, `Next`, `Open file`. The real file is read through the read-only bridge and shown in Monaco (read-only) with the step’s span highlighted: whole-line decoration + left gutter marker (blue, on the line gutter only) and the range selected with the caret at the start; the editor scrolls the start line into view. Status bar shows cursor, span, real line count, bytes and language. Missing/unreadable file or a span outside the file shows `Code unavailable for this anchor` or `Anchor needs revalidation`; prose is hidden until the anchor resolves. Inspector `Object · Stop`: deterministic graph-derived explanation sentence(s) with anchor chips (not AI), facts (kind, part, resolved caller/callee counts), **Connections** (`Previous`/`Next` step rows, resolved callers and callees with `file:span`), and a **What depends on this?** preview card with caller/callee counts and `Open blast radius · V2.2`; full blast radius/tests/scenarios remain V2.2. Ask stays disabled (`Local guide is off`) until V2.1b. In Stop, `←`/`→` move previous/next step when focus is not in an input or the Monaco editor.

### 4.5 Coverage → Territory syllabus
- **Coverage overlay (`coverage`):** overlay on Overview + Coverage inspector (covered/stale/to-go counts, next chapter). No new app section.
- **Territory syllabus (`syllabus`):** ordered chapters covering the whole system, one concept at a time; states covered / next / stale / not started; prerequisites are advisory (never locks); progress is local only. In Story Room: 01 Orientation, 02 HTTP edge — Journey API, 03 Disk is the truth — Journey store, 04 Screen path, 05 Story engine — Binder & operators, 06 Follow a change.
- **Chapter detail (`chapter`):** ordered concepts with anchors, covered/next states, prerequisite, unlocks, stale-if condition, action `Continue`.
- **Stale chapter (`syllabus-stale`):** code changed after coverage; expired claims named, progress not silently reset, prerequisites remain advisory (`Revisit chapter 05 →`).

### 4.6 Change entry (E8)
- **Entry (`change-entry`):** callout on Overview and rail Changes; working tree / branch / PR changes translated into ordered **units of system understanding** (e.g. New boundary → State shape → Consumer), stats (files, diff size, parts, stale claims), `Safe to skim` noise group. No approve/merge/edit controls.
- **Diff proof (`change-diff`):** unified diff hunk in Monaco-style flat surface; added lines are evidence, not instruction; anchored note and inspector claims identify the boundary changed; no merge/accept action.

### 4.7 History & why (E4)
- Entry on Component inspector: 2 recorded decisions and `View all 3 decisions →`.
- **Decision (`history-decision`):** source quote (e.g. ADR 0004), date/status, timeline of events (PR, commit, ADR), right inspector `Still true?` with live graph check; provenance `history` + `graph`.
- **Commit evidence (`history-commit`):** commit message, changed files, added hunk excerpt, impact cards; paired with current code check.
- **No recorded why (`history-empty`):** no ADR, decision note or PR rationale; only commits exist; explicitly “No generated story”; no hallucinated rationale.

### 4.8 Blast radius (E7)
- Card on Stop inspector opens **`blast-radius`**: anchor symbol in the middle; `Reaches this` callers; `It relies on` callees; impact cards `If the signature changes` and `Tests covering this` (direct/indirect/gap); `Not affected` line; uncertainty note about dynamic dispatch.
- **Break scenarios (`blast-scenario`):** what-if on anchor (`Return shape`, `Request`, `Remove`); rows labelled breaks/fails/safe; affected flow strip; derived from graph/type/test references — no code simulation.
- **Nothing depends (`blast-leaf`):** 0 callers/callees/tests; empty rings; possible meanings (leaf helper, new code, dead candidate) and explicit no-dead-code verdict.

### 4.9 Files free reading (`files`)
Monaco code stage with file tabs, syntax, file tree with `Support` (tests/scripts) de-emphasized; inspector shows factual file facts (language, lines, size, code map membership) and bridge actions: `Show in System map` opens Component zoom when the file is in the map; `Open flow` traces the best callable in that file (disabled when the file has no callable symbol in the map). No territory object selected; Ask stays disabled until V2.1b.

### 4.10 Settings modal
Two-column 880 px modal. Appearance (Theme Dark/Light/System, Reduce motion); Reading (Show support folders, Coverage overlay on open — stored now, applies when Coverage ships in V2.2); Local guide (`No local agent connected`; `Detect local agents` checks PATH and common install dirs for `opencode`, `codex`, `claude` and reports found CLIs without connecting them; no accounts/keys); Code map (status, node/edge counts + graph stamp, Refresh now, Refresh on open — runs `trail build` locally when opening a behind map); Local data notice (app state in local JSON, repository files read-only, no network). Changes apply immediately and persist locally; Cancel/Done close.

### 4.11 Command palette (`⌘K`)
Flat 580 px dialog with grouped destinations, token filter, ↑/↓ selection, Enter to open, Esc close. Exposes: **Go to** — Territory Overview, Files, Flow (opens the current flow or first proposal), Coverage & syllabus / Change entry / History & why / Blast radius (planned V2.2); **Actions** — Open folder…, Refresh code map, Toggle theme, Settings. Planned rows carry a `planned V2.x` tag and close with a toast naming the milestone. The wider Open Design mock (`index.html`) additionally walks through the planned V2.1b–V2.2 surfaces and edge states.

## 5. Honest states and transitions

| State | Trigger | What the user sees | Rule |
|---|---|---|---|
| **Syncing** | Opening a repo | three labelled read steps; no skip | never invent structure before map is real |
| **Code map behind** (`behind`) | Files changed since sync | amber banner on Overview, freshness status, `What may be stale`, `Refresh code map`; Change callout hidden | show which files may be stale; never silently present old structure |
| **Code map unavailable** (`unavailable`) | graph missing or unreadable | honest empty center with `trail status → graph-missing`, `Open Files`, `Try again` | no fallback fiction; Files remains |
| **No local agent** (`noagent`) | no CLI agent configured | deterministic Overview, inspector `Local guide is off`, disabled Ask, `Choose a local agent in Settings` | never block the map on AI |
| **Stale anchor** (`stale`, V2.1a) | span missing/unparseable, file unreadable, or span outside current file lines | `Anchor needs revalidation` banner, inspector stale note, prose hidden; graph/file facts remain | never show prose whose anchor does not resolve |
| **Narration loading** (`loading`, V2.1b) | agent is drafting/anchoring | graph facts visible, skeleton lines, partial anchored claim | facts never wait on AI; claim-by-claim anchoring |
| **Narration failed** (`failed`, V2.1b) | no anchored answer/anchor missing | honest failure banner, dropped claim count, graph evidence intact, `Try narration again` | no unanchored prose ever |
| **Ask response** (`answer`, V2.1b) | submitting Ask on Stop/Flow/Component | scoped answer claims with `file:line` citations and follow-up input | scope named; no global chat |
| **Stale chapter** (`syllabus-stale`) | code changed after coverage | banner, changed files, expired claims, nothing reset | staleness first-class; prerequisites advisory |
| **Clean working tree** | no diff | branch comparison picker (in deck) | calm empty state, no fabricated change |
| **No recorded why** (`history-empty`) | no rationale evidence | commits exist, no ADR/PR note | “not recorded” is a valid answer |

## 6. Actions and navigation rules

- Buttons/rows use real destinations with breadcrumbs back to parent surfaces: `System › repo` (Overview), `› part` (Component zoom, clickable), `› Flow · start` (clickable from Stop back to the current flow lens), `› Stop i of n`; Files keeps `System › Files › path`. Sidebar steps open Stop directly; Flow button returns to the active lens.
- `⌘1` Overview; `⌘2` opens Flow (current flow or first proposal; toast if the graph has none); `⌘3` shows the planned Coverage (V2.2) toast; `⌘K` toggles the palette; `Esc` closes the path dialog, palette or Settings; in Stop `←`/`→` move between steps when focus is not in an input or Monaco.
- Theme toggle exists in top bar, Welcome/Syncing layer and Settings; preference Dark/Light/System (System follows `prefers-color-scheme`).
- Ask inputs are scoped to the selected object and render disabled with a `Local guide is off` hint in V2.1a; scoped answers arrive with V2.1b. No global chat.
- No surface offers edit/approve/merge actions in the current read-only phase. The evolution flow is specified separately when its slice starts.
