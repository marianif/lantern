# 0111 — Flow canvas 0.2.11: wireframes only in Wireframe view

- **Status:** verified
- **Milestone:** Flow canvas 0.2.11 — Design view shows HTML artifacts only; wireframe design action moves to the Wireframe inspector
- **Date:** 2026-12-31
- **Covers:** `docs/08-flow-canvas.md` (visibility, Wireframe inspector action, empty state, selection/fit/links, verification), `docs/05-build.md` (status, plugin list, smoke), `README.md`, `PRODUCT.md`, `docs/06-plugins.md` (reference plugin version), `specs/README.md`
- **Preceded by:** spec 0110 (Flow canvas 0.2.10 — mobile guidance and mandatory visual review)
- **Next step:** None; slice complete.

## Goal

Stop Design view from filling with large white “This artifact is still a wireframe” placeholder cards after the Agent has designed the screens. Wireframes belong to Wireframe view; Design view shows HTML designs only. The “Ask Agent to design →” action stays available where the wireframe is actually visible and selected.

## Scope

- **Visibility rule (`plugins/flow-canvas/ui/app.js`):** `visibleInView(artifact, viewMode)` returns true for HTML artifacts in every view and for wireframes only when `viewMode === 'wireframe'`; `visibleArtifacts(project)` filters the project artifacts for rendering. Wireframe artifacts are therefore not rendered in Design view at all (no placeholder card, no DOM node) and come back unchanged in Wireframe view.
- **Rendering and geometry:** `renderFrames` iterates visible artifacts; `renderWires` builds its endpoint map from visible artifacts so links with a hidden endpoint are not drawn in Design view (both endpoints are visible in Wireframe view); `fitView` frames visible artifacts only (empty visible set falls back to the default `0.85 / 60 / 80` viewport); the marquee intersects visible artifacts only.
- **Selection:** `setSelection`, `pruneSelection` and `selectedArtifactsList` accept visible artifacts only; switching the view mode clears wireframes from the selection, drops `deleteConfirm` when nothing remains selected and clears a `linkFrom` hidden by the switch; Cmd/Ctrl+A selects visible artifacts only. The inspector hides itself when nothing visible is selected.
- **Empty canvas states:** the canvas overlay shows when visible artifacts are empty. A truly empty project keeps the “Start with an artifact” card (`#empty-card-blank` / `#empty-add`). A project that has wireframes but no HTML artifact in Design view shows **“Only wireframes here”** (`#empty-card-wireframes`) with a **Switch to Wireframe** button (`#empty-switch-wireframe`) that calls `setViewMode('wireframe')` and saves `View: Wireframe`. The toolbar and Surface counts still count every artifact in the project; Preview stays disabled when no HTML artifact exists.
- **Ask Agent to design → moved to the inspector:** the old `ctaPage(artifact)` placeholder and its “This artifact is still a wireframe” copy are removed. In Wireframe view, selecting a single wireframe artifact (no element selected) shows a primary **Ask Agent to design →** button (`#ins-design`) in the inspector next to “Send artifact to Agent”; it calls the same `sendDesignRequestToAgent(artifact.id)` with the same `<artifactId>:artifact` context (label `<title> · Wireframe`, elements, links, `Request:` line asking to keep the wireframe and create a NEW HTML artifact with its own source folder, registered in `project.json`, optionally linked). The missing-HTML placeholder keeps its own `data-design-artifact` CTA and pointer handling; element selection, text editing and Send to Agent are unchanged. Dead `.cta-page`, `.cta-icon`, `.cta-title` and `.cta-copy` CSS rules are removed (generic `.cta-btn` and `.html-missing .cta-btn` stay for the missing-HTML CTA).
- **Skill (`skills/flow-canvas/SKILL.md`, 8190 B, under the 8 KB cap):** the Wireframe → HTML handoff tells the Agent to place the new HTML artifact near the wireframe and link it from the wireframe (`links`: wireframe → design), that Design view shows HTML only, that wireframes live in Wireframe view with the inspector **Ask Agent to design →** action, and keeps the rule that a wireframe is structure, not the final layout; minor prose trims keep the file under the cap.
- **Unchanged:** capture and automatic visual review (all HTML artifacts, including hidden-by-view mode ones, still capture and review as before), preview overlay, Interact, revisions, conflict guard, device shell, links storage, and existing project data (no migration; Tracce-style projects with wireframes + separate designs work immediately).
- **Version and docs:** `plugins/flow-canvas/plugin.json` patch bump 0.2.10 → 0.2.11 (test `EXPECTED_VERSION` updated), version references in docs, new spec 0111 and index rows.

## Out of scope

- Converting a wireframe in place into an HTML artifact or migrating existing projects with wireframes plus separate designs; the wireframe stays a separate artifact.
- Showing wireframes in Design view in any compact form.
- Editing or deleting links from the UI, multi-view link drawing, or filtering captures by view mode.
- Changing the marketing site/launch-film mockups that still show the old wireframe CTA text.
- App version bumps or unrelated plugin versions.

## Contract delta

- `plugins/flow-canvas/ui/app.js`: `visibleInView`, `visibleArtifacts`; `renderFrames`/`renderWires`/`fitView`/`setSelection`/`pruneSelection`/`selectedArtifactsList`/marquee/Cmd+A use visible artifacts; `setViewMode` prunes hidden selection and `linkFrom`; `renderViewState` toggles the two empty cards; `ctaPage` removed; `frameInnerHtml` renders wireframes only as `wirePage`; inspector wireframe branch shows `insDesign`; `#ins-design` and `#empty-switch-wireframe` listeners.
- `plugins/flow-canvas/ui/index.html`: empty overlay split into `#empty-card-blank` and `#empty-card-wireframes` with `#empty-switch-wireframe`; primary `#ins-design` button “Ask Agent to design →” in `#ins-actions`.
- `plugins/flow-canvas/ui/style.css`: removes the dead CTA page rules.
- `plugins/flow-canvas/skills/flow-canvas/SKILL.md`: handoff/link and Design/Wireframe split wording (8190 B).
- `plugins/flow-canvas/plugin.json`: 0.2.11.
- `app/scripts/smoke/flow-canvas-smoke.cjs`: wireframe step moved to the inspector + new wireframe-only/mixed-project step (22/22).
- `app/src/model/flowCanvasPlugin.test.ts`: `EXPECTED_VERSION = '0.2.11'`.

## Approach

- Keep one visibility predicate in the plugin UI and route every spatial/selection operation through it, so hidden wireframes cannot be selected, fitted, marquee-hit, nudged or linked by accident, while project data and capture logic stay untouched.
- Move the wireframe design action to the only place a wireframe can be selected (the Wireframe inspector) instead of inventing a new global button.
- Add an explicit empty state for wireframe-only projects so Design view explains itself and offers a one-click switch instead of showing an empty canvas.

## Tasks

- [x] T1 Visibility helpers and rendering/geometry/selection/link filtering in `app.js`.
- [x] T2 Wireframe inspector Ask Agent to design button; remove `ctaPage` and dead CSS; empty-card markup/copy.
- [x] T3 Skill handoff update under 8 KB; version 0.2.11 and test constant.
- [x] T4 Smoke update (22/22); tsc, Vitest; regression smokes.
- [x] T5 Docs, spec 0111, index; app rebuild/reinstall/launch; commit and push.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app && NODE_PATH=$(npm root -g) npm run smoke:flow
cd app && NODE_PATH=$(npm root -g) npm run smoke:settings
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
cd app && NODE_PATH=$(npm root -g) npm run smoke:lume
cd app && NODE_PATH=$(npm root -g) npm run smoke:provider
cd app && NODE_PATH=$(npm root -g) npm run smoke:gitdesk
cd app && NODE_PATH=$(npm root -g) npm run smoke:workspace
cd app && NODE_PATH=$(npm root -g) npm run smoke:syllabus
cd app && NODE_PATH=$(npm root -g) npm run smoke:map
cd app && npm run tauri:build
node scripts/spec-audit.mjs --strict
```

- `npx tsc --noEmit` clean; Vitest **350/350** across 35 files; `npm run build` clean; Rust unchanged (no Rust edits).
- `smoke:flow` **22/22**: wireframe hidden in Design view with no CTA card and no selection; restored in Wireframe view; inspector Ask Agent to design attaches the same context and the wireframe stays unchanged on disk; new step: wireframe-only Design view shows “Only wireframes here” with Switch to Wireframe saving `viewMode`, mixed project renders only the HTML artifact, Fit ignores the far hidden wireframe, links to hidden wireframes are not drawn in Design view and are drawn in Wireframe view.
- Regression smokes green (agent, settings, lume, provider, gitdesk, workspace, syllabus, map); `spec-audit --strict` clean.
- `npm run tauri:build`, copied to `/Applications/Lantern.app` and launched.

## Findings

- The old flow deliberately kept wireframes forever (spec 0100: “never mutate the wireframe”), so every designed screen left a permanent placeholder card in Design view; Tracce showed five such cards above the actual designs.
- Hiding wireframes in Design view needs matching filtering for selection/fit/marquee/links, otherwise invisible artboards could still be selected or stretch Fit; routing all of them through `visibleArtifacts` avoids that.
- Removing a set of HTML artifacts from the project view briefly makes the capture baseline forget their keys, so re-adding the same HTML artifact later counts as a new artifact and triggers a capture/review — acceptable behaviour in the smoke, which is why the wireframe-only test sits after the responsive-toolbar checks.

## Open questions

None.

## Runs

None.
