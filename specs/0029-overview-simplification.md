# 0029 — Overview V3.1: human-first simplification

Status: verified
Milestone: Overview V3.1 — remove technical graph panels and Component zoom
Summary: Removes the six technical blocks that do not help a human read the system — Links and Evidence files in the area inspector, the Component · Boundary zoom view and its part inspector, Overview Entry candidates, Overview Hotspots, and the redundant `Links between areas` chip strip — and keeps the System map (area cards, roles, connectors, links-out counts), reading bar, orientation, coverage, area Ask, Flow/Stop, Coverage/Syllabus, History, Blast radius, Change entry, Files and Agent panel intact. Navigation, breadcrumbs, palette copy, file `Show in System map` and tests/docs are cleaned up accordingly; no new features.
Covers: `docs/01-flow.md` §1/§3/§4.1/§4.2/§4.3/§4.9/§4.14/§6; `docs/02-model.md` scoped Ask scope, agent attachments, views state; `docs/03-editor.md` screen inventory (Overview V3, Component zoom retired) and System map/inspector notes; `docs/04-agent.md` scoped Ask scope; `docs/05-build.md` Overview V3.1 milestone; `PRODUCT.md`; `README.md`; `design/lantern-v2/README.md`; `specs/README.md`.
Next step: None for 0029 — verified. Next pending iterations are **V2.3a — Change plan & impact preview (read-only)** and **V2.3b — Approved apply, checkpoint & verification** (see `specs/README.md`).

## Goal

The Overview V3 reading works, but six technical blocks still expose raw graph plumbing to the human: the area inspector's Links and Evidence files, the Component zoom boundary board and its inspector, Overview Entry candidates and Hotspots panels, and the `Links between areas` chip strip below the map. The System map itself (cards, role columns, connectors, links-out counts) stays: it is the human map. Remove the redundant blocks and all navigation that leads to the retired Component zoom, keeping the reading bar, area inspector basics, orientation, coverage, scoped Ask, Flow/Stop, Coverage/Syllabus, History, Blast radius, Change entry, Files and Agent unchanged.

## Scope

- **Removed from Overview (`overview`, and the Coverage overlay stage which reuses it):**
  - `Links between areas` chip strip below the System map (summary text, `✓ graph`/`evidence` chips, `+N more`). The System map itself is untouched: area cards with name/summary/path/files·nodes·links-out/coverage tag, role columns, measured SVG connectors and the mapped-files footer stay.
  - `Entry candidates` panel and `Hotspots` panel (two-column grid removed). Entry candidates and hotspots remain computed in `model/territory.ts`, the Trail digest and internal syllabus derivations, but are no longer surfaced as human UI.
- **Removed from the area inspector:** `Links` section (outgoing/incoming rows, graph proof chips, evidence anchor line) and `Evidence · files` list. The inspector keeps `Object · Area`, provenance chips, name, role/files/nodes, description, four facts (files, symbols, nodes, path groups), Coverage tag with `Open syllabus chapter NN`, and the scoped `Ask about <area>` box.
- **Component zoom retired:**
  - Deleted `app/src/components/ComponentZoom.tsx`; removed the `component` stage block and `OverviewInspector` (component part inspector with connections, evidence files, part Ask, `Open flow from part`), the `Open component zoom` action in the area inspector, `openComponent`/`openFlowFromPart`/`showInMap` and the component guide-scope branch.
  - `WorkbenchView` no longer includes `'component'`; palette Overview description updated; TopBar no longer shows a component crumb or part links in Flow/Stop breadcrumbs; Flow Map part names are static labels instead of buttons to Component zoom; Files `Show in System map` now selects the human area containing the file on the Overview system map (`showAreaForPart`).
  - Copy that pointed to Component zoom (Flow sidebar empty state, Blast radius scenario empty state) now points to `Files → Open flow`.
  - `model/component.ts` and `buildComponentGuideScope` remain dormant (still used by Stop connections, legacy syllabus compatibility and existing unit tests); no behavior change there.
- **Kept intact:** System map visual design and connectors, reading bar and reading states, agent/derived areas, orientation cards, coverage overlay + area syllabus chapters, scoped Ask for areas/Flow/Stop/File, Flow lenses, Stop/Proof, Files free reading, History, Blast radius, Change entry, Agent panel, Settings, palette.
- **Docs/design:** spec 0029 + truth docs updated; Open Design `overview-v3.html` remains the pre-0029 study (documented in `docs/03-editor.md` and `design/lantern-v2/README.md`).
- **Verification:** typecheck, Vitest, Cargo, production build; Playwright smoke on Story Room (derived + fake agent reading) asserting removed blocks absent, System map cards/connectors/links-out intact, area inspector basics + anchored Ask, Flow static part labels and no component crumb, Files Show in System map selecting an area, Agent panel alive; Tauri debug/release + shell smoke; dev stores cleaned; Story Room untouched.

## Out of scope

- Restyling or re-laying out the System map, removing connectors or changing area cards.
- V2.3a/V2.3b agentic editing (postponed by the user).
- Other simplification passes (Flow, Coverage, History, Blast radius) not shown in the screenshots.

## Verification

- `npm run typecheck` — pass. `npm test` — **53/53 passed** across 9 files. `cargo test` — **29 passed, 0 failed, 2 ignored** in 1.55 s.
- `npm run build` — pass (1.64 s): main JS **534.58 kB** (gzip 146.37), down **26.0 kB** from 560.59 kB after removing ComponentZoom/OverviewInspector/panels; lazy TerminalView 334.59 kB, MonacoCode 4,144.69 kB unchanged.
- `npm run tauri:build` — pass, debug bundle **37.76 MiB**. `npm run tauri:release` — pass, release bundle **14.03 MiB**. `npm run smoke:shell` — launched in **1,635 ms**, idle RSS **94.7 MB**, bundle 14.0 MiB, `LANTERN_PAGE_LOADED`.
- **Playwright smoke** (Vite dev bridge + fake reading ACP, 1440×900, 6 steps all pass, zero page/console errors):
  - Derived overview: areas `Web app`, `API app`, `Binder`, `Operators`, `Packages container`, `Tests & scripts`; System map connectors present; first card footer `40 files / 411 nodes / 0 links out`; `.link-strip` count 0; no `Entry candidates` or `Hotspots` text; 3 orientation cards; inspector `Web app`.
  - `Read system` → agent reading: title `Storyroom, at a glance`, 6 areas, `.link-strip` 0, 5 connector paths rendered, `Journey API` inspector has no `Links`, no `Evidence · files`, no `Open component zoom`, 4 fact tiles, Coverage section + chapter link.
  - Scoped Ask on `Journey API`: fake anchored `narrated` answer with 1 anchor chip.
  - Flow: `.flow-view` visible, 0 button `.flow-part-link`, 2 static span part labels, breadcrumb `System › storyroom › Flow · build_style_preview` with no component crumb.
  - Files `Show in System map`: opens Overview with the containing area selected (`area-card.sel` = 1, inspector `Journey API`).
  - Agent panel still mounts with `.agent-input`.
- Story Room source untouched (`?? .vscode/settings.json`); `.lantern-dev-reading`, `.lantern-dev-agent`, `.lantern-dev-state.json` cleaned before close.

## Findings

- 2026-12-20 — The System map stays as shipped in 0028 (area cards, role columns, measured connectors, links-out counts); only the redundant `Links between areas` chip strip, Entry candidates/Hotspots panels, area-inspector Links + Evidence files and the whole Component zoom surface were removed. Files `Show in System map` was preserved by redirecting it to the area containing the part (`showAreaForPart`) instead of the retired component view.
- 2026-12-20 — Flow Map part labels were buttons into Component zoom; they became static `span.flow-part-link` labels. Flow user traces still come from `Files → Open flow` and Stop navigation; the "no flow proposals" empty copy now points there instead of Component zoom.
- 2026-12-20 — Docs folded back: `specs/0029-overview-simplification.md` (verified), `specs/README.md` (0029 verified; V2.3a/V2.3b pending rows with summaries), `docs/01-flow.md`, `docs/02-model.md`, `docs/03-editor.md`, `docs/04-agent.md`, `docs/05-build.md`, `PRODUCT.md`, `README.md`, `design/lantern-v2/README.md`.
