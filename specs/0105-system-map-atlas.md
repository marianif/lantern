# 0105 — Atlante: System map stage, selection inspector and area dossier

- **Status:** verified
- **Milestone:** System map — Atlante redesign (map-first stage, orthogonal connectors, inspector, area dossier, compass)
- **Date:** 2026-12-28
- **Covers:** `docs/01-flow.md` (§3 rail/sidebar/stage, §4.1 Overview, §4.17 compass, §4.18 area dossier, §6 navigation and shortcuts), `docs/02-model.md` (area map geometry, area card model, journey/syllabus inputs, views and selection), `docs/04-agent.md` (Ask about this area, explicit attach/focus), `docs/07-ui.md` (Atlante stage, inspector, dossier, compass, tokens/responsive containers), `docs/05-build.md` (status, tests, smoke matrix, verification gates), `README.md`, `PRODUCT.md`
- **Preceded by:** specs 0028 (System reading), 0035 (compass and area card), 0038 (human-readable first, Agent-only dock), 0044 (Coverage & syllabus section), 0104 (Itinerario — real chapter block and Ask wiring on the area card), design study `design/system-map-atlas/index.html` (Atlante)
- **Next step:** None; slice complete.

## Goal

Turn the System map into a full-bleed map-first stage — role lanes of flat area nodes, measured orthogonal connectors with a legend, hover/focus/selection highlighting and keyboard spatial navigation — with selection inspecting the area inside the stage instead of navigating, and an editorial area dossier that keeps the real Itinerario chapter block first.

## Scope

- **Map-first Overview (full-bleed stage):** replaces the boxed `.system-map-panel` dashboard. Compact header (eyebrow `Territory · Whole system`, title/lede from the real reading state — fresh agent reading or derived sentence — provenance chip and quiet graph stamp); compact single-line change strip (working-tree counts + `Open change entry`, or clean state) replacing the large change callout; behind-code amber banner (`What may be stale?`, `Open change entry`, `Refresh code map`) when stale; scrollable map canvas with role lanes of flat area node buttons (icon, name, summary, path hint or role facts, files/nodes counts, links-out count and the real chapter status line when a chapter exists); bottom status bar with the edge legend, real coverage counts (`coveredFiles`/`totalFiles`/unassigned + `Open Files`), hidden-support note and graph stamp. Preserves the code-map unavailable empty state, no-areas state, selected-area fallback when the area disappears, and empty selection on open. Renders cleanly in the narrower Agent workspace Context pane.
- **Orthogonal connectors:** new pure `app/src/model/areaMap.ts` with `roundedOrthogonalPath`, `routeAreaLinks`, `areaHighlight`, `spatialNeighbor`, `incidentAreaLinks`; measured SVG routes through gutters with arrowheads: same-column neighbours vertically through the gap (port split when both directions exist), cross-column links through the gutter midpoint (separate lanes for opposite directions), same-column non-neighbours through a right side gutter. Verified links are solid neutral/blue with blue markers, agent-proposed unverified links amber dashed with amber markers; SVG is `aria-hidden` and `pointer-events: none`; legend labels `Graph-verified` and `Agent-proposed · unverified`. Hover/focus/selection highlights the focused node, its neighbours and incident edges and dims unrelated nodes/edges. `ResizeObserver` on the map grid + window resize re-measure edges when the sidebar or Agent dock toggles.
- **Selection inspector in the stage:** clicking an area selects it (`selectedAreaId`) and shows an anchored right inspector (~306 px) inside the Overview stage with no page navigation; nothing is selected on open. The inspector reads real data: icon/name, provenance chip, role, language chips, brief + `Good to know` for fresh `agent` provenance (honest derived/stale facts only otherwise), `files`/`nodes`/`out`/`in` counts, `How it connects` incident links as buttons (direction, neighbour name, real note, `graph`/`unverified` badge) that switch selection, primary `Open area →` calling the existing App open-area handler, and quiet `Ask about this area` reusing the real attach + dock-open + composer-focus path. At a stage container ≤1120 px the inspector becomes an in-map overlay with an explicit close; at ≤820 px it spans the stage width; no overflow. Keyboard: node buttons with `aria-pressed` and visible focus ring, arrow keys move focus spatially, Enter/Space select natively, Esc / inspector × / blank canvas clear and return focus to the selected node, clicking the selected node toggles off; mouse selection never steals focus into the inspector.
- **Area dossier (`AreaDetailView.tsx`):** back link `← System map`, actions `Ask about this area` and `<Area> on the map` / `View on map`; header icon/name/eyebrow `Area · <role>`/provenance/language chips; brief + `Good to know` for fresh readings or honest stale/derived note; `How it connects` real prose (`card.connects`) plus clickable neighbour chips built from the real area links (clicking opens that neighbour's dossier); the real Itinerario chapter block first after header/about/connects (status, seen checks, all steps, `Open chapter NN`, contextual tour CTA), Flows rows with real handlers (`onOpenFlow`), Entry points and files last (`onOpenFile`, `onOpenMoreFiles`); sticky right rail `On this page` + `View on map` hidden under a 1000 px container while top actions remain; no invented stats or coverage. Back / `View on map` / chapter-on-map return to Overview with the area selected and the map node focused.
- **Compass sidebar (`JourneySidebar.tsx`) + App wiring:** compass restyled in the same quiet Atlante language (real steps and handlers: area/concept/flow, `Open area →`). App adds `openAreaById`, toggle-aware `selectArea(id | null)`, a memo of the selected area's neighbours, and passes `onOpenArea`/`onAskArea` to Overview and `areaKind`/`neighbours`/`onOpenNeighbor`/`onBack`/`onViewOnMap` to the dossier; compass area steps use `openAreaById`; navigating to an area focuses the dossier title. Itinerario navigation/history/focus and the manual attach policy stay intact.
- **Tests & smoke:** `app/src/model/areaMap.test.ts` (18 Vitest cases) for path rounding, routing cases, highlight subgraph, spatial navigation and incident links; new `app/scripts/smoke/map-smoke.cjs` (`npm run smoke:map`, 13 checks) covering derived and fresh states, legend/links, hover/focus/selection highlight, inspector real data + neighbour switch + Ask attach, keyboard, sidebar/dock resize and overlay inspector, dossier with chapter/tour/view-on-map bridge, flow/file handlers, compass, 1024 overlay/responsive and dark/light parity.

## Out of scope

- Changing the reading contract, syllabus chapters, area derivation, links semantics or coverage counts.
- Reintroducing the Coverage dashboard, a separate right-dock Inspector or scoped Ask; changing the Agent dock contract.
- New dependencies, new Rust commands, version bumps or rebuilding the Tauri app; edits to `SyllabusViews.tsx`, `AgentPanel.tsx`, plugins, docs in the implementation pass (coordinator folds back).

## Contract delta

- New `app/src/model/areaMap.ts` pure module (geometry/routing/highlight/spatial navigation/incident links); `RouteKind`, `RoutedAreaEdge`, `AreaHighlight`, `IncidentAreaLink`, `spatialNeighbor`, `roundedOrthogonalPath`, `routeAreaLinks`, `areaHighlight`, `incidentAreaLinks`.
- `Overview.tsx` rewritten around the map-first Atlante stage and exports shared `AtlasProvChip`, `AreaLanguageChips`, `iconForAreaKind`; selection inspector and keyboard model documented in `docs/01-flow.md` §4.1 and `docs/02-model.md` (System map geometry).
- `AreaDetailView.tsx` becomes the Atlante dossier while keeping the real Itinerario chapter block DOM classes (`area-chapter-card`, `area-step-row`, `area-chapter-actions`, `area-chapter-foot`) and compatibility hooks; `App.tsx` adds open/select/ask/neighbour callbacks and neighbour memo.
- `JourneySidebar.tsx` restyled in Atlante language keeping `.jrn-open-area`.
- New npm script `smoke:map` and `app/scripts/smoke/map-smoke.cjs`; Vitest 315 → **333** tests (33 files).
- Truth docs updated: `docs/01-flow.md`, `docs/02-model.md`, `docs/04-agent.md`, `docs/07-ui.md`, `docs/05-build.md`, `README.md`, `PRODUCT.md`.

## Approach

- Extract all edge routing, highlight, spatial navigation and incident-link logic into the pure `areaMap.ts` module and test it with Vitest before wiring DOM-free geometry into `Overview.tsx`.
- Rebuild `Overview.tsx` as a full-bleed layout driven by the existing `SystemAreasModel`, reading state, proposals, chapter progress and callbacks; observe the map grid with `ResizeObserver` to keep SVG routes aligned through container changes; keep the inspector inside the stage with container-query thresholds.
- Upgrade `AreaDetailView.tsx` to the dossier layout while reusing the Itinerario chapter block component/DOM and real handlers; pass real links from `App.tsx` for neighbour chips.
- Restyle `JourneySidebar.tsx` and append scoped `atl-*` styles to `styles.css` using existing tokens; add compatibility overrides under `.atl-overview` / `.atl-area-page` / `.atl-compass`.
- Add the new Playwright smoke with a deterministic throwaway repo, Trail code map, seeded fresh reading and fake ACP provider; then verify the full suite and fold back truth docs.

## Tasks

- [x] T1 Pure `areaMap.ts` geometry/routing/highlight/spatial/incident helpers + 18 Vitest cases.
- [x] T2 Map-first Overview stage: header/provenance/change strip/banner/lanes/nodes/edges/legend/status bar/empty states.
- [x] T3 Anchored selection inspector (real data, incident links, `Open area →`, `Ask about this area`), keyboard navigation, focus/Esc/blank/toggle, overlay breakpoints, ResizeObserver redraw.
- [x] T4 Atlante area dossier with real Itinerario chapter block, neighbour chips, flows/files handlers, sticky rail; compass restyle; App callbacks and navigation/focus wiring.
- [x] T5 New `smoke:map` (13 checks) + `areaMap.test.ts`; verify typecheck, Vitest, build, smokes.
- [x] T6 Coordinator: fold back truth docs and spec index, combined verification, mark verified.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app && NODE_PATH=$(npm root -g) npm run smoke:map
cd app && NODE_PATH=$(npm root -g) npm run smoke:syllabus
cd app && NODE_PATH=$(npm root -g) npm run smoke:settings
cd app && NODE_PATH=$(npm root -g) npm run smoke:flow
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
```

- TypeScript clean; Vitest **333/333** across 33 files (18 new `areaMap` cases); `npm run build` clean.
- `smoke:map` **13/13** at 1440×900 (zero page errors; derived-first then fresh reading; sidebar/dock resize; 1024 overlay/responsive; dark/light parity).
- Regression smokes: `smoke:syllabus` **16/16**, `smoke:settings` **9/9**, `smoke:flow` **20/20**, `smoke:agent` **11/11**; full matrix also `smoke:lume` **15/15**, `smoke:provider` **8/8**, `smoke:gitdesk` **13/13**, `smoke:workspace` **14/14**.

## Findings

- **Measured SVG in grid coordinates:** routing in measured pixel rectangles through the gutter midpoints keeps connectors readable across lane counts and sidebar/dock toggles; keeping the pure geometry in `areaMap.ts` made the routing cases (adjacent/vertical, opposite-direction lanes, side gutter, bent) testable without the DOM.
- **Inspector inside the stage, not the dock:** selection stays an in-stage anchored panel so the right dock remains the Agent panel only; below 1120 px container width the inspector becomes an in-map overlay with an explicit close so the map keeps its width and never overflows at 1024 or in the Agent Context pane.
- **Focus ownership:** mouse selection leaves focus on the node button (never steals it into the inspector), while deliberate dossier navigation focuses the dossier title and `View on map` returns focus to the selected map node; Esc/blank/selected-node toggle clear selection and restore node focus.
- **Compatibility selectors kept:** wrapping the real Itinerario chapter block inside `.atl-chapter-block` while preserving its DOM classes lets Itinerario's navigation, tour bridge and smoke assertions continue unchanged; legacy `.area-card`/`.jrn-open-area` hooks stay for existing flows.
- **Container queries over viewport media queries:** the map, inspector overlay and dossier rail respond to the stage container, so 1440/1280/1024 and the narrower Agent workspace Context pane behave consistently with sidebar and dock open/closed.

## Open questions

None.

## Runs

None.
