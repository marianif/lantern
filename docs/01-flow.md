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

1. **Welcome** (first layer): brand, local promise (“No account · No cloud · Read-only guide”), primary `Open folder…`, drop hint, recent repositories from this Mac only. No catalogue, no login, no cloud.
2. Clicking `Open folder…` or a recent repo enters **Syncing**: honest progress (Code map → Language servers → Territory overview), one quiet card, `Skip the wait →`. No invented structure while waiting. The mocked prototype auto-advances after ~1.5 s; the real app waits for real steps.
3. **Territory Overview** is the home. No “Choose a path” landing in V2.
4. **Settings** is a modal over the workbench, not a state of the workbench. **⌘K command palette** reaches every surface/state; it closes before navigation.

## 3. Workbench frame

- **Top bar:** repository + branch, code-map freshness (`In sync` / `Behind by N files` / `Unavailable` / `Syncing`), zoom breadcrumb (clickable), Coverage button (active in coverage/syllabus surfaces), palette trigger, theme toggle, Settings.
- **Rail:** System map, Files, Search (palette), Change entry (badge = changed files), spacer, Coverage, Settings.
- **Sidebar:** mode-specific panel — System tree (territory/coverage dots), Files tree, Changes list (grouped by unit + Safe to skim), Flow (views + steps), Syllabus (chapters), History & why (decisions/docs/commits), Blast radius (reached/calls/tests), Scenarios.
- **Stage:** one synchronized scene: map/overview/editor or derived surface for the selected object. Breadcrumb preserves “where I am in the whole”.
- **Inspector (right):** contextual Guide/Inspector for the selected object: anchored claims, provenance (`graph`, `derived`, `narrated`, `diff`, `history`), evidence rows, scoped actions, and a scoped Ask input. Never a global chat.
- **Footbar:** terminal/problems/output anchors (terminal collapsed; not part of the learning flow), code-map node count, local guide status (`ready` / `off`), read-only indicator.

## 4. Surfaces

### 4.1 Territory Overview (`overview`)
Default home. App header, eyebrow `Territory · Whole system`, title, summary; **Change entry callout** when incoming changes exist (`N files changed across P parts`, primary `Open change entry →`); territory map panel with flat nodes and subtle edges; chapters/orientation cards; inspector for the selected component(s) with facts, evidence and actions.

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
Sections: Appearance (Theme Dark/Light/System, Reduce motion), Reading (Show support folders, Coverage overlay on open), Local guide (no local agent connected; Detect local agents; no accounts/keys), Code map (status, Refresh now, Refresh on open), Local data (stays on this Mac; Export). Changes apply immediately in mock; Cancel/Done close.

### 4.11 Command palette (`⌘K`)
Flat dialog with grouped destinations, filter, Enter first result, Esc close. Current prototype exposes Welcome, Syncing, Files, Settings, Overview, Component, Flow, Stop, Coverage, Change entry/Diff, History decision/commit/empty, Blast radius/scenario/leaf, Sequence/Data flow/Narrative, Syllabus/Chapter/Stale, and edge states.

## 5. Honest states and transitions

| State | Trigger | What the user sees | Rule |
|---|---|---|---|
| **Syncing** | Opening a repo | progress steps, skip | never invent structure before map is real |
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
- `⌘1` Overview, `⌘2` Flow, `⌘3` Coverage; `⌘K` palette; `Esc` closes modal/palette or returns to Overview.
- Theme toggle exists in top bar, Welcome/Syncing layer and Settings; preference Dark/Light/System.
- Ask forms are scoped to their panel/object; the Stop Ask submits into the pre-baked `answer` state in the mock; real app calls a local agent only within scope.
- No surface offers edit/approve/merge actions in the current read-only phase. The evolution flow is specified separately when its slice starts.
