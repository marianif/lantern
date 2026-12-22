# Lantern V2 — design reference

Design was produced directly in the local Open Design project **Lantern V2** (flat Notion direction, dark default + light; no backend, static HTML mock with Story Room sample data). The prototype is design-only: no accounts, connections, or repository access. The **app now implements V2.0–V2.2c and Overview V3** in `app/` (Tauri + React/Vite + Monaco; see `specs/0023`, `specs/0024`, `specs/0025`, `specs/0026`, `specs/0027`, `specs/0028`): human system reading (Trail digest → validated reading JSON → human areas across Overview system map, area inspector, Syllabus and Coverage, with deterministic derived fallback), Component zoom, Flow with four lenses, Stop/Proof, LSP language intelligence, PTY terminal/Problems, the OpenCode ACP interactive agent and scoped Ask (superseding the V2.1b Codex one-shot guide), Coverage overlay + syllabus/chapters/staleness, Change entry/diff proof, History & why and Blast radius/scenarios/leaf. The Open Design prototype remains the visual/design reference; `docs/` is implementation truth.

Prototype files in the Open Design project:

- `brief` → `brand-brief.md` (tone, palette, anti-patterns)
- `index.html` — integrated clickable walkthrough (Welcome → Syncing → Overview → Component/History → Flow/lenses → Stop/Blast radius → Coverage/Syllabus → Change entry/Diff → Files → Settings; ⌘K palette with all surfaces and edge states)
- `agent-panel-before-after.html` — V2.2c component study: right dock before (Inspector only) vs after (`Inspector · Agent` tabs + OpenCode ACP panel active with context chip, streaming answer, tool calls, read-only permission denial), plus off/empty/error states and the 264 px compact variant
- `v33-shell-sidebar.html` — Overview V3.3 study (implemented): Agent first/default tab, clickable repo switcher, collapsible left sidebar with the dynamic Area guide per selected map area (What it is, Where to start, Made with, Around it, Your reading, footer Open chapter + Ask → Inspector), system reading path when nothing is selected; options A/B/C, theme toggle
- `overview-v3.html` — Overview V3 study (predates spec 0029): before (path-prefix parts incl. `(root)`/`Other`) vs after (title/summary, reading bar, human area map with role columns + connectors + link strip, orientation, area inspector + scoped Ask, 264 px compact variant) and reading states (derived, generating, stale, off/error, digest manifest). Spec 0029 later removed the link strip, Entry candidates/Hotspots, area-inspector Links/Evidence files and Component zoom; spec 0030 moved the reading bar to the top-bar reading control + Settings, removed home stat tiles/info strip and added inline language icons; the System map remains current.
- `design-system.html` — tokens, typography, components, do/don't
- `states.html` — 8 P1 states (syncing, behind, unavailable, no agent, stale claim, loading, failed, scoped answer)
- `chrome.html` — Welcome, Files free reading, Settings modal
- `change-entry.html` — E8 change entry and diff proof
- `history-why.html` — E4 decisions, commit evidence, no recorded why
- `blast-radius.html` — E7 radius, break scenarios, leaf edge
- `multi-rep.html` — E6 Map / Sequence / Data flow / Narrative lenses
- `coverage-syllabus.html` — E5 coverage overlay, syllabus, chapter detail, stale chapter

Implementation truth is `docs/03-editor.md` (tokens, workbench frame, surfaces, copy) and `docs/01-flow.md` (state flow). The global rule from 19 Dec 2026 — **no colored left borders on rounded cards or blocks** — is already applied in the mocks: claims and honest/stale notes use neutral `surface-2` blocks with a full 1px neutral border and 6px radius. Keep it during porting; use surface tone, spacing, a neutral full border or a full focus outline instead of accent bars.


## Git area study (20 Dec 2026)

- `git-area.html` (Open Design project `lantern-v2-22c4`, **Version 1**) — approved interactive study implemented in the app as spec 0033: rail `Git` with working-tree badge, collapsible sidebar (`Changes · Commits · Decisions`), local commit tree with lanes/branch/HEAD/tag chips/merge curves, commit stage with two-pane changed files + per-file diff (merge first-parent, rename, binary, clean tree), slim commit/working-tree/decision inspectors, light/dark and 1440/1280/1024 behavior. The implemented app is the truth; the study remains the visual reference.


## Change entry v2 (21 Dec 2026)

- `git-area.html` **Version 2** (Open Design project `lantern-v2-22c4`) — approved interactive study implemented as spec 0034: Git › Changes sidebar as the single file list with `A/M/D/R` status badges; human Change entry overview (`What of storyroom changed`, four stats files/diff size/parts touched/safe to skim, `What you need to understand` unit rows with agent-narrated titles/descriptions and meta, Safe to skim summary with `show N files` focusing the sidebar group); single-pane full-width Diff proof; explicit `Narrate changes` states (`derived`, `Narrating…`, `narrated`, stale, error, agent off) with deterministic fallback; no coverage-impact tiles, no right-side Guide panel (recorded as possible future evolution). The implemented app is the truth; the study remains the visual reference.

## System journey compass & area card (22 Dec 2026)

- `area-journey.html` (Open Design project `lantern-v2-22c4`) — approved interactive study implemented as spec 0035: System map untouched; left sidebar becomes the **path compass** (`Where you are` + `What next`, max 3 steps with `Area` / `Flow` / `Concept` tags and `from agent reading` / `from code-map facts` source, `Open area →` when an area is selected on the map; context only, no coverage marks, no state); **area card** (`area` view) as stage subject with provenance chip + languages, brief + Good to know only for a fresh reading, `How it connects`, and `What's inside` (Files and entry points, Flows through this area, Concepts and chapters; empty groups hidden); slim Inspector reduced to the scoped Ask; Orientation cards and the Overview Area guide retired (Coverage overlay keeps the Area guide); derived/stale honest notes; dark/light and 1440/1280/1024. The implemented app is the truth; the study remains the visual reference.

## Agent reading entry & generation (22 Dec 2026)

- `reading-flow.html` (Open Design project `lantern-v2-22c4`, **Version 2**) — approved interactive study implemented as spec 0036: a repository with no stored reading opens on a full-window reading layer at **choice** (`How do you want to read <repo>?`; primary blue-bordered agent card with `Continue to model →`, secondary facts card with the three-limits box and `Explore the map →`; ACP off shows the amber notice + `Open Settings` and keeps the facts path) and then on the **generation layer**: model setup (picker grouped by provider, `OpenCode default` tag, what-happens-next steps, read-only footer, `← Back` / `Start reading`), running (model chip + elapsed + `Stop reading`, five-phase cycle rail with manifest summary and status marks, live Agent activity with coalesced Reasoning blocks, READ/SEARCH tool rows, permission rows and `Writing the reading` characters), stopped (nothing saved, phases stopped/skipped, `Try again` / `Change model` / close-link), validation invalid (error box with raw `Show agent output`), ready (`What the agent wrote` summary, facts, areas, activity log, `Open overview →`) and the Overview landing. Dark/light, 1440/1280/1024; 190 prototype checks. The implementation adds the runtime failure state (`The reading could not be completed`) and previous-reading wording (`Back to Overview →`); the app is the truth and the study remains the visual reference.
