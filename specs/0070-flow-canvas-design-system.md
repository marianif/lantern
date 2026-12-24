# 0070 — Flow canvas Design system view and studio views chrome

- **Status:** verified
- **Milestone:** Flow canvas studio — workspace views + Design system
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md` (Files, Project in the granted workspace, Canvas and editing, Design system view, Revisions view, Agent skill workflow, Verification), `docs/05-build.md`
- **Preceded by:** spec 0068 (surface-scoped skill injection), spec 0069 (device shell).

## Context

After the author chose one plugin with three views and a single chat, Flow canvas needed a real studio chrome and a first-class Design system area: the user often has to create a design system from scratch before mockups, and every artifact should be able to link shared tokens instead of inventing values. The 12 KB skill cap no longer applies per prompt because spec 0068 selects and injects one surface skill only, so the plugin can declare `flow-canvas`, `design-system` and `components` skills (manifest total 14.3 KB, all within the 40 KB cap).

## Scope

### Studio chrome (plugin 0.2.4, patch)

- The former `Canvas | Revisions` switch moves out of the 48px main toolbar into a 34px `#view-seg` views row directly below it: **Canvas · Design system · Components · Revisions**, inline SVG icons (`i-canvas`, `i-system`, `i-components`, `i-history`) + labels, `aria-pressed`, disabled until the workspace is ready; it scrolls horizontally instead of collapsing labels.
- Main toolbar keeps brand, context-aware count pill (`N artifacts` / `N tokens` / `N components` / `N revisions`), the `Design | Wireframe` segmented switch (Canvas only), saved status, Preview / Artifact / Link (Canvas only, hidden elsewhere), and Reload in every view with per-view label/tooltip (`Reload project.json`, `Reload design-system files`, `Reload components`, `Reload revisions`).
- `setView` validates the view, clears plugin Agent context (and link/interact state) on change, calls `syncSurfaceSkill()` → `agent.useSkill { name }` and loads the view's data. Initial plugin load also calls `useSkill('flow-canvas')`.
- `renderViewState` toggles `system-view` / `components-view` alongside canvas/revisions, and `renderAll` renders the active view; polling routes per active view (canvas `reloadFromDisk`, system `loadDesignSystem`, components `loadComponents`) and never polls while the full preview is open. `refreshWorkspace` resets both view states.

### Design system (same workspace)

- Files: `flow-canvas/design-system/tokens.json` (optional `name`, `description`; `colors[] {name, role, value}`; `typography.families[] {name, stack}`; `typography.scale[] {name, size, weight, lineHeight, tracking, family}`; `spacing[]`, `radii[]`, `shadows[]`, `motion[]` as `{name, value}`) and `tokens.css` (`:root` custom properties named after the JSON tokens). Normalization is tolerant (incomplete items and unknown keys ignored).
- Loader `loadDesignSystem`: reads both files, distinguishes missing / invalid JSON or non-object / parse error / valid, guards re-entry (`checking`), renders the view when active, and records `Updated design system` through the save queue when the signature (raw tokens + raw css + error) changed after a previous load (record can be disabled for restores).
- Catalog (read-only): header (name, description, **Send to Agent**), meta chips (tokens.json, tokens.css or "not created yet", token count), Colors (swatch + name + role + value), Type families (stack specimen), Type scale (styled specimens + meta), Spacing (proportional bars from px/rem/em), Radii (radius boxes), Shadows (shadow boxes), Motion (value tiles); zero-count sections omitted. Empty states: "No design system yet" (missing), "No tokens defined yet" (valid but empty), inline error card + ask hint (invalid), loading spinner before first load.
- Agent context: **Ask Agent to create the design system →** and **Send to Agent** call `agent.attachContext` with key `design-system`, label `Design system`, carrying project name, file paths, current token summary and a create/refine request (clipped to 6,000 chars).
- Skill `skills/design-system/SKILL.md`: tokens.json shape, tokens.css mapping (`--color-*`, `--font-*`, `--text-*`, `--space-*`, `--radius-*`, `--shadow-*`, `--motion-*`), artistic freedom, workflow (read artifacts, write json then css, stable names, link from artifacts `../../design-system/tokens.css`, never hand-write revisions).
- Flow canvas skill gains a "Shared design system and components" section; `plugin.json` declares all three skills and the version 0.2.4.

### Revisions extension

- `createRevision` snapshots text files under `artifacts/`, `design-system/` and `components/` (`REVISION_SNAPSHOT_ROOTS`) into `flow-canvas/revision-files/<base>/<root>/...`; limits raised to **240 files / 4M characters**. Restore validation accepts `isSafeSnapshotRelPath` for those three roots, writes the files back, reloads both studio views with `record: false` and saves the Restored revision. Restore of older snapshots leaves files it does not list untouched.

## Out of scope

- Manual token forms or theme switching; cross-plugin design system reuse; the Components lab UI (spec 0071) — its nav button and empty view exist here so the views row is final, while the loader/rendering lands in 0071.

## Verification

- `node --check plugins/flow-canvas/ui/app.js` clean; no duplicate HTML ids; every `getElementById` target exists in `index.html`; skills sizes 3.8 / 4.7 / 5.9 KB (14.3 KB total, each ≤ 8 KB, total ≤ 40 KB).
- Playwright `flow-canvas-html-smoke.mjs` (Vite 5216, fake ACP only, fresh fixture + temp workspace): **49/49 passed**, zero page errors. For this slice: **T1** views row shows four view buttons/mode two buttons with pressed states; **V1** empty Design system state, hidden canvas actions, Reload label, active `design-system` skill in the bar; **V2** next prompt starts with the plugin marker v0.2.4 and carries only `--- skill: design-system ---` plus `[Lantern context attached · Design system]`; **V3** the written tokens render 15 tokens across 7 sections (4 colors, 2 families, 2 type rows, 3 spacing bars, 4 tiles) and Reload records `Updated design system`; **V4** invalid JSON shows `not valid JSON` + `0 tokens` and recovers when fixed; **C6** the chosen-variant revision snapshots artifacts + design-system + components files; all 39 previous checks (including S1/S2 skill lifecycle and D1–D3 shell) stay green.
- Screenshots reviewed: `flow-html-07-system.png` (catalog, views row, active skill bar) and `flow-html-08-components.png`.
- App code unchanged in this slice (plugin-only patch 0.2.3 → 0.2.4): prior `tsc --noEmit` clean, Vitest **184/184**, `cargo test --lib` **68 passed, 3 ignored** remain valid.

## Findings

- Four views plus mode switch could not fit one 48px bar at the real plugin width (~780px with sidebar + dock): a dedicated 34px views row keeps labels readable while the main bar keeps its original responsive collapse rules.
- Signatures built from the raw files (tokens JSON + CSS; index JSON + component file listing with sizes) make Reload/poll change detection cheap without touching the Agent; the same loaders accept `record: false` for restore flows.
- Restoring a revision must not delete files absent from that snapshot (tokens/components folders did not exist in older snapshots); the additive restore keeps newer files and is documented as such.
