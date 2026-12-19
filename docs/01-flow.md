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
- **Footbar (28 px):** Terminal / Problems / Output anchors (planned V2.1 toast; hidden at ≤1120 px), code-map node count + status, `Local guide · off` amber dot, `Read-only`.

## 4. Surfaces

### 4.1 Territory Overview (`overview`)
Default home. Header with eyebrow `Territory · Whole system`, title, repo summary and graph stamp; when the map is behind, an amber banner (`Code map is behind the code`, expandable `What may be stale?`, `Refresh code map`) sits above everything. **No Change entry callout or chapters are drawn while no change/coverage model exists** (V2.0); they arrive in V2.2. Four summary tiles (parts, files, symbols/nodes, edges/unresolved). Territory map panel with part cards grouped by layer, resolved cross-part edge chips, and inspector for the selected part.

V2.0 derivation rules, all deterministic and labelled `derived`: parts are directory groups (`apps/<name>`, `packages/<name>`, top-level directories; tests/scripts are Support; loose root files are `(root)`); cross-part edges count resolved graph edges with relation `calls`, `references`, `extends` or `imports` between different parts; entry candidates come from file basenames (`main.py`, `main.tsx`/`main.ts`, `App.tsx`, `routes.py`, `__main__.py`); hotspots rank nodes by incoming resolved `calls`, `references` and `extends` (top 8); unresolved or external graph edges are counted as unknowns and never drawn as structure. When the code map is unavailable, the stage shows `Code map unavailable`, the actual message, `trail status → graph-missing`, `Try again` and `Open Files`; the inspector says no structure can be inspected and Files remains fully readable.

### 4.2 Component zoom (`component`)
Zoom on a part/boundary (e.g. Journey API): inside/outside, dependencies, files/symbols, state ownership, entry points. Inspector `Guide · Component` shows anchored reading, evidence, History & why entry (if history exists), actions (trace flow, back). Domain history appears as a section on the object — never a new global section.

### 4.3 Flow zoom (`flow`) and its lenses
- **Map:** flow across the territory, nodes grouped by boundary, selectable steps, selected flow highlight; view switcher `Map · Sequence · Data flow · Narrative`.
- **Sequence (`flow-sequence`):** lifelines (Kickoff, Journey client, Journey API, Store, Disk) and ordered messages; returns dashed; selected message (05 `save_project`) anchored in inspector.
- **Data flow (`flow-data`):** ordered stages from HTTP body → payload (control fields stripped) → draft project → validated project → on disk; fields illustrative, anchors real.
- **Narrative (`flow-narrative`):** short anchored prose, one paragraph per stage; facts are the same graph stages; a sentence without an anchor is dropped.
- The switcher lives in the flow header and keeps the same flow, numbers and selection. **Question set is not shown while O1 is open.**

### 4.4 Stop / Proof (`stop`)
Real code in Monaco at the symbol span with the range highlighted, stop header (`Stop i of n · Proof`), range chip, status bar. Inspector shows anchored explanation, connections and a **Blast radius** card (`What depends on this?`) linking the impact lens. Locale: `routes.py · L135–L141` in Story Room sample.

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
Monaco code stage with file tabs, syntax, file tree with `Support` (tests/scripts) de-emphasized; inspector shows factual file facts (language, lines, symbols, code map membership) and bridge actions (`Show in System map`, `Open flow`). No territory object selected; Ask is scoped to the file.

### 4.10 Settings modal
Two-column 880 px modal. Appearance (Theme Dark/Light/System, Reduce motion); Reading (Show support folders, Coverage overlay on open — stored now, applies when Coverage ships in V2.2); Local guide (`No local agent connected`; `Detect local agents` checks PATH and common install dirs for `opencode`, `codex`, `claude` and reports found CLIs without connecting them; no accounts/keys); Code map (status, node/edge counts + graph stamp, Refresh now, Refresh on open — runs `trail build` locally when opening a behind map); Local data notice (app state in local JSON, repository files read-only, no network). Changes apply immediately and persist locally; Cancel/Done close.

### 4.11 Command palette (`⌘K`)
Flat 580 px dialog with grouped destinations, token filter, ↑/↓ selection, Enter to open, Esc close. V2.0 exposes: **Go to** — Territory Overview, Files, Flow (planned V2.1), Coverage & syllabus / Change entry / History & why / Blast radius (planned V2.2); **Actions** — Open folder…, Refresh code map, Toggle theme, Settings. Planned rows carry a `planned V2.x` tag and close with a toast naming the milestone. The wider Open Design mock (`index.html`) additionally walks through the planned V2.1–V2.2 surfaces and edge states.

## 5. Honest states and transitions

| State | Trigger | What the user sees | Rule |
|---|---|---|---|
| **Syncing** | Opening a repo | three labelled read steps; no skip | never invent structure before map is real |
| **Code map behind** (`behind`) | Files changed since sync | amber banner on Overview, freshness status, `What may be stale`, `Refresh code map`; Change callout hidden | show which files may be stale; never silently present old structure |
| **Code map unavailable** (`unavailable`) | graph missing or unreadable | honest empty center with `trail status → graph-missing`, `Open Files`, `Try again` | no fallback fiction; Files remains |
| **No local agent** (`noagent`) | no CLI agent configured | deterministic Overview, inspector `Local guide is off`, disabled Ask, `Choose a local agent in Settings` | never block the map on AI |
| **Stale claim** (`stale`) | anchor changed since generated | amber banner, code at changed line, inspector `This claim needs revalidation`, re-anchor action; prose hidden until fresh | never show stale prose as current |
| **Narration loading** (`loading`) | agent is drafting/anchoring | graph facts visible, skeleton lines, partial anchored claim | facts never wait on AI; claim-by-claim anchoring |
| **Narration failed** (`failed`) | no anchored answer/anchor missing | honest failure banner, dropped claim count, graph evidence intact, `Try narration again` | no unanchored prose ever |
| **Ask response** (`answer`) | submitting Ask on Stop | scoped answer claims with `file:line` citations and follow-up input | scope named; no global chat |
| **Stale chapter** (`syllabus-stale`) | code changed after coverage | banner, changed files, expired claims, nothing reset | staleness first-class; prerequisites advisory |
| **Clean working tree** | no diff | branch comparison picker (in deck) | calm empty state, no fabricated change |
| **No recorded why** (`history-empty`) | no rationale evidence | commits exist, no ADR/PR note | “not recorded” is a valid answer |

## 6. Actions and navigation rules

- Buttons/rows use real destinations with breadcrumbs back to parent surfaces (Overview, Component, Flow, Stop, Coverage, Syllabus, etc.).
- `⌘1` Overview; `⌘2` and `⌘3` show the planned Flow (V2.1) / Coverage (V2.2) toasts in V2.0; `⌘K` toggles the palette; `Esc` closes the path dialog, palette or Settings.
- Theme toggle exists in top bar, Welcome/Syncing layer and Settings; preference Dark/Light/System (System follows `prefers-color-scheme`).
- Ask inputs are scoped to the selected object and render disabled with a `Local guide is off` hint in V2.0; scoped answers arrive in V2.1. No global chat.
- No surface offers edit/approve/merge actions in the current read-only phase. The evolution flow is specified separately when its slice starts.
