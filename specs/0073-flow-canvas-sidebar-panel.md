# 0073 — Flow canvas studio views in the native Surface sidebar

- **Status:** verified
- **Milestone:** Platform surface panel + Flow canvas sidebar navigation
- **Date:** 2026-12-25
- **Covers:** `docs/06-plugins.md` (surface side panel, postMessage bridge), `docs/08-flow-canvas.md` (Files, Surface and navigation, Verification), `docs/05-build.md`
- **Preceded by:** spec 0070 (studio views row), spec 0071 (Components lab).

## Context

Flow canvas is a sandboxed UI plugin, so the native `PluginSurfaceSidebar` showed only a hardcoded, inert **Surface / Summary** item (rich UI plugins declare no native sections). The author kept the surface concept as-is, but asked to move the four studio views (Canvas, Design system, Components, Revisions) out of the plugin's in-stage views row and into that native sidebar, leaving the stage with a single toolbar.

## Scope

### Platform: `surface.setPanel` (app code)

- **Panel model** (`app/src/model/pluginUi.ts`): `{ sections: [{ heading, items: [{ id, label, count?, active?, disabled? }] }] }`. Limits: ≤ 6 sections, ≤ 24 items total, heading 1–32 chars, label 1–48 chars, unique kebab-case ids matching `sections` item regex, integer count 0–99999, boolean active/disabled. `normalizeSurfacePanel` rejects malformed payloads with a plain error. Unit tests added in `pluginUi.test.ts`.
- **Bridge**: `RichPluginSurface` accepts the `surface.setPanel` request (params = panel), normalizes it, stores it through `onPanel` and answers `ok: true`; invalid payloads answer `ok: false` with the validation error. The panel is cleared when the iframe reloads, unmounts or preparation fails.
- **Sidebar**: `PluginSurfaceSidebar` takes `panel` + `onPanelSelect`. For rich UI plugins (`source === 'local' && ui`) it renders each panel section (native section heading + nav buttons with label and right-aligned count, `active` highlight + `aria-current="page"`, `disabled` state) and **no placeholder Summary**; if no panel arrived the nav area stays empty. Native/bundled plugins keep their existing Summary/sections markup unchanged.
- **Selection events**: clicking a panel item in App stores `pluginPanelEvent { id, seq }`; `RichPluginSurface` posts `{ source: 'lantern-host', type: 'event', name: 'panel.select', id }` to the iframe when ready. App resets panel and pending events on active-plugin change, on unmount, and whenever the workbench leaves `view === 'plugin'`, so reopening a plugin never replays an old selection.
- **Copy**: the surface sidebar foot note is unchanged; native metadata remains.

### Flow canvas 0.2.5 (patch)

- **Removed from the stage**: the 34px `#view-seg` views row and its icons (`i-canvas`, `i-system`, `i-components`, `i-history`), the `.views` CSS (including the 720px rule) and the viewSeg element/listener/toggle code. The toolbar and stage layout above/below the former row are otherwise unchanged.
- **Plugin message listener** handles host events: `panel.select` with a valid studio view id calls `setView(id)`.
- **`syncSurfacePanel(force)`** (called from `renderViewState`, signature-guarded) publishes `{ sections: [{ heading: 'Surface', items: [Canvas, Design system, Components, Revisions] }] }` with `active` on the current view, `disabled` until the workspace is ready, and counts: artifacts always when ready; tokens only once design-system data loaded without error/missing; components only once components data loaded without error/missing; revisions only after revisions have been loaded (`state.revisionsLoaded`; `renderViewState` runs after `loadRevisions`). `refreshWorkspace` resets revisions loaded state.
- **Behavior preserved**: `setView` still clears the attached Agent context, cancels link/interact/preview state, calls `syncSurfaceSkill` (`agent.useSkill`) and loads the view's data/polling; the toolbar count, per-view Reload label and Canvas-only actions are unchanged. Skill guidance that names views uses the sidebar wording.

## Out of scope

- Manual instancing of new surfaces, per-surface chats, editable surface context snapshots (future work).
- Plugin-supplied icons in the panel; panel footer/title metadata; multi-plugin panel composition.
- Fixing the existing dev-bridge HTTP 500 responses for missing workspace files (pre-existing behavior).

## Verification

- `npx tsc --noEmit` clean; Vitest **186/186** (22 files; +2 panel-model tests); `node --check plugins/flow-canvas/ui/app.js` clean; no remaining `view-seg` / `.views` references in the plugin UI.
- Playwright `flow-sidebar-smoke.cjs` against the Vite dev app (port 5216, real app shell, lantern repo + temp workspace, plugin installed from `plugins/flow-canvas`): **19/19 checks passed**, zero page errors; console/HTTP errors limited to 7–8 expected dev-bridge `plugin_workspace_*` 500s for missing workspace files. Checks: sidebar lists the four views with no Summary; stage has no views row; Canvas active with count 0; clicking Design system / Components / Revisions / Canvas switches the iframe view, moves the active highlight, shows the right stage view, keeps Canvas actions hidden outside Canvas, updates the Agent dock skill bar (`flow-canvas` → `design-system` → `components` → `flow-canvas`) and shows the loaded revision count; leaving to Files and reopening Flow canvas starts on Canvas (no stale `panel.select` replay).
- Screenshots reviewed: `flow-sidebar-canvas.png`, `flow-sidebar-system.png` (sidebar active state, counts, one-row toolbar, empty states).
- App shell changed (bridge + sidebar), so the release app was rebuilt and installed as the single `/Applications/Lantern.app`.

## Findings

- The native sidebar was the right owner for surface-level navigation: moving the row removes chrome duplication in the stage without touching the views' content or the single-chat skill model.
- Signature-guarding the panel request inside `renderViewState` avoids flooding the host bridge on every canvas selection/render while still updating counts after async loaders finish.
- Selection events must be cleared when leaving the plugin view, otherwise a reopened iframe would receive the previous selection the moment it becomes ready.
