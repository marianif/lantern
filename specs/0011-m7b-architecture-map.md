# 0011 — M7b architecture map

Status: verified
Milestone: M7b
Covers: `docs/01-flow.md` (F3 walk map), `docs/03-editor.md` (architecture map, expand, inspector, UI copy, accessibility), `docs/05-build.md` (M7b), `README.md`
Next step: done; M8 practice in the real editor is next (M6b Claude Code + Gemini CLI remain pending).

## Goal

Turn the tour map into a real architecture graph: tour stops are prominent nodes placed in columns by architectural zone (first two path segments, e.g. `src/db`, `src/store`), with the current stop's real graph neighbors shown as smaller context nodes connected by real edges. The map lives in a band under the header and can expand to fill the tour area. First pass supports inspection (`name`, `kind`, `path:span`, relation, `Open in file`) only; free graph exploration is a later increment.

## Scope

- `src/shared/messages.ts`: `ArchitectureMapNode`, `ArchitectureMapEdge`, `ArchitectureMap`; `TouringState.mapGraph`.
- `src/panel/mapGraph.ts`: pure `zoneForPath(path)` and `buildArchitectureMap(tour, stopIndex, snapshot)` — all tour stops + up to 8 unique context neighbors of the current stop, tour edges with relation/conceptual/jumpNote, graph edges current↔neighbor (direction preserved, duplicate tour pairs skipped), node kind/path/span/zone.
- `src/panel/guideSession.ts`: `makeTouringState` includes `mapGraph` (graceful fallback to stops only if graph fails).
- `webview/src/graphLayout.ts`: pure deterministic layout — zones as columns ordered by first tour stop, stops before context nodes within a column, fixed node sizes/gaps, SVG cubic edge paths (horizontal between columns, vertical within a column) and label anchor midpoints, canvas bounds.
- `webview/src/components/ArchitectureMap.tsx`: replaces `FlowMap`; pan (pointer drag), zoom (wheel), `Fit` / `Current` camera, `Expand map` / `Collapse map`, zone headers, tour/context nodes as real `<button>`s, edge SVG with arrows and relation labels (tour) / thin edges (context), dashed conceptual edges, hover/selected edge highlighting, context node inspector with `Open in file` / `Close`, `Escape` closes, sr-only route list, `aria-label="Architecture map"`.
- `webview/src/components/TouringSurface.tsx`: uses `ArchitectureMap`; expanded mode hides `.tour-main`, footer remains; reset expanded on finish; remove `FlowMap.tsx` and its CSS.
- Tests: `zoneForPath` + map building in GuideSession (neighbors, edges, zones, stop change), graph layout helper (columns, no overlap, edges, determinism), SSR architecture map (nodes/states/zones/toolbar/edges/conceptual/sr-only), update existing Flow map assertions; host smoke asserts `mapGraph` on the restored Trackly tour.
- Docs + README + AGENTS + specs index/coverage at fold-back.

## Out of scope

- Free graph exploration/recentering beyond current-stop neighbors (deferred until the band+inspect version is liked).
- Changing the M7 candidate question block (kept as is).
- Agent/prompt/schema Tour changes; works on existing tours.
- Zone data from `trail map` scopes (zones derive from node paths for determinism and offline safety).

## Contract delta

- `TouringState.mapGraph: ArchitectureMap`.
- Webview DOM: the strip is now `nav aria-label="Architecture map"` with `graph-node` buttons, `graph-zone-header`, `graph-toolbar`, `graph-inspector`; the old `flow-map` classes are removed.
- UI copy adds `Fit`, `Current`, `Expand map`, `Collapse map`, `Architecture map`, node inspector `Open in file` / `Close` (reuses existing copy where possible).

## Approach

- Zones: `zoneForPath` takes the first two path segments if present (`src/db/sqlite.ts` → `src/db`, `src/ui.ts` → `src`, `README.md` → `(root)`), keeping the map generic across repos without extra Trail calls.
- Columns ordered by the earliest tour stop order in each zone (ties by zone name, context-only zones after by name), so the left-to-right reading follows the tour's architectural progression.
- Current-stop context keeps the map bounded and relevant; moving stops rebuilds the neighborhood and the camera re-centers on the new current node (CSS transition disabled under `prefers-reduced-motion`).
- SVG edges are absolute layers behind HTML node buttons; this keeps nodes keyboard-accessible and lets CSS use only VS Code theme variables.
- Expansion is a local webview state; while expanded the code/guide panes are hidden and the map fills the tour area between header and footer.

## Tasks

- [x] T1 — Shared types + host map builder + GuideSession wiring.
- [x] T2 — Layout helper + ArchitectureMap component + TouringSurface integration + CSS.
- [x] T3 — Unit/SSR tests + host smoke mapGraph assertion.
- [x] T4 — Validate, fold back docs, set verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: 21 files, **186 tests** green. New `tests/graphLayout.test.ts` (zone column order, stops before context nodes, no overlap, canvas bounds, cubic edge paths/label anchors, unknown-edge skipping, determinism); GuideSession M7b test (`zoneForPath` cases, map contains all stops + current-stop context neighbor `reportExpense`, tour edges and context edges, no duplicate pair edges, rebuilding after `selectStop`); SSR architecture-map test (zone headers, `graph-node stop visited/current/upcoming`, `graph-node context`, tour/context edges, edge labels, toolbar buttons, sr-only route list, `aria-current="step"`); existing map-question tests still pass.
- `npm run build` passes; host bundle 869.1 kB.
- Extension Development Host smoke on Trackly (persisted OpenCode profile, restored 9-stop tour, `LANTERN_SMOKE_ASK=0`):
  - `LANTERN_MAP_GRAPH` logged `nodes: 17, contextNodes: 8, edges: 17, tourEdges: 8, contextEdges: 9, zones: ["src/db", "src/store"]` — all 9 stops plus 8 real graph neighbors of the current stop (`open`) in the two directory zones.
  - Existing walk/question/map-answer (`open` → candidates `adjustWalletBalance`, `clearDatabase`, `clearSubscription`, `migrate`, correct `migrate`), open-in-file, finish/start-over all pass; `LANTERN_SMOKE_OK touring`.
  - Not visually inspected: pixel-level appearance/themes and the drag/wheel/inspect interactions (layout/SSR/state covered; CSS uses only VS Code theme variables). Manual check in the Extension Development Host is encouraged.

## Findings

Append-only while `doing`.

- Zone derivation uses the first two directory segments (`src/db/sqlite.ts` → `src/db`, `src/ui.ts` → `src`, root file → `(root)`). On the Trackly tour this yields two columns (`src/db` holds 8 stops, `src/store` 1) — the `src/db` column is tall, which is why pan/zoom and expanded mode matter; `Fit`/`Current` and the default current-stop focus keep it usable. A deeper directory split was intentionally avoided to keep the map generic and bounded.
- Context neighbors are taken only for the current stop (both directions, calls/references, capped at 8 unique nodes) so the map stays bounded and updates as the student walks; tour stops are always present and merged by node id. Edges already represented by a tour pair are not duplicated as context edges; direction is preserved (out → current to neighbor, in → neighbor to current).
- Node buttons are HTML positioned over an SVG edge layer inside a transformed canvas, which keeps keyboard focus/aria labels native while still allowing SVG cubic edges/arrowheads/labels. Marker IDs are fixed (`graph-arrow-tour`/`graph-arrow-context`); one map instance is rendered per tab.
- Expanded mode is local state in `TouringSurface`: it hides `.tour-main` (code + guide) and lets `.architecture-map.expanded` fill between header and footer; on finish the map returns to normal band height. Footer `Back`/`Next` stays available while expanded; the question block/ask are hidden until collapsing.
- The `FlowMap.tsx` strip and its CSS were removed; `RELATION_LABEL` now lives in `ArchitectureMap.tsx` and is reused by the guide pane.
- Host smoke revealed no issues; `TouringState.mapGraph` is included in every touring state and built synchronously from the cached graph snapshot (cheap for 9 stops × current neighbors).

### Fold-back

- `docs/01-flow.md`: F3 step 2 architecture map behavior (zones, context neighbors, inspector, expand, camera).
- `docs/03-editor.md`: architecture map section (zones, nodes, edges, inspector, camera, accessibility), anatomy diagram, responsive rule, accessibility bullets, UI copy row.
- `docs/05-build.md`: added M7b milestone.
- `README.md`: status, architecture map feature + usage, architecture tree/graph layout, specs count, testing, roadmap M7b done.
- `AGENTS.md`: current state M0–M7b verified, next M8, webview file pointers updated.
- `specs/README.md`: 0011 verified, pending numbering fixed (0012–0014), coverage map rows.
- No ADR needed; UI-only redesign plus additive `TouringState.mapGraph`.
