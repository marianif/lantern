# 0061 — Flow canvas authoring: blank projects, multi-selection, move, delete and layout tools

- **Status:** verified
- **Milestone:** First-party Flow canvas plugin — real canvas authoring
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md`, `plugins/flow-canvas/skills/flow-canvas/SKILL.md` (project JSON bounds/empty project), `docs/05-build.md`, `PRODUCT.md`, `README.md`, `AGENTS.md`, `specs/README.md`
- **Preceded by:** spec 0057 (Flow canvas plugin); spec 0060 (shell cleanup + Trail bootstrap).

## Context

Flow canvas created every new workspace with three demo artifacts (“Summer app”: Home, Planner, Trip detail) even when the user wanted a blank project, and those demo artifacts persisted in existing workspaces. The canvas allowed drag only on the tiny label strip and had no way to delete, duplicate, resize, rename or arrange artifacts; selection was single-artifact only.

## Scope

### Empty projects and legacy demo cleanup

- New workspaces write an empty project: `{ version: 1, title: "Untitled flow", viewMode: "design", artifacts: [], links: [] }` + the `Initial project` revision. `normalizeProject` accepts `artifacts: []`.
- Empty canvas state: an `.empty-canvas` hint replaces demo content; adding the first artifact places it at `x: 80, y: 120` (subsequent artifacts right of the spread). `fitView` handles zero artifacts with a default viewport.
- `removeLegacyDemoArtifacts(project)`: removes any artifact that matches one of the three original demo artifacts (id, title, width, height, stage and exact elements; x/y ignored) and every link touching removed ids. Runs on load and on Reload/external refresh; if something was removed, writes the cleaned project + one `Removed demo artifacts` revision, updates the seen/saved text (no poll loop), and shows a toast. Old revision files are untouched.

### Schema bounds

- Artifact bounds change to width **160–520**, height **140–680** in `normalizeProject`/resize; skill and docs updated.

### Selection and canvas navigation

- Multi-selection state: `selectedArtifacts` array + `selectedElementId` (only meaningful when exactly one artifact is selected). `.artboard.selected` on every selected artifact; `.el.selected` only for a single selected element.
- Click artifact selects only it; Shift or Cmd/Ctrl click toggles an artifact; clicking an element selects that single artifact + element; clicking empty canvas clears unless additive.
- **Marquee**: left-drag on empty canvas draws a `.marquee` rectangle; artifacts whose rects intersect the rectangle become selected (additive with Shift/Cmd/Ctrl), live while dragging; tiny drag behaves as click.
- **Pan** (Figma-style): Space + left-drag on empty canvas or middle-mouse drag pans; wheel/trackpad pan and ctrl/meta-wheel/pinch zoom + zoom buttons/Fit unchanged. Space is tracked on window keydown/keyup, ignored while typing in form fields; `.canvas-view` shows pan cursor feedback.
- Drag/resize/marquee suppress the following click so selection is not collapsed.

### Move, nudge, delete, duplicate, shortcuts

- Drag an artifact from its card label or frame background: unselected → selects only it first; selected → moves all selected artifacts together preserving offsets; live DOM positions + wires; one revision on release `Moved <title>` / `Moved N artifacts`.
- Arrow keys move selection 1 px, Shift+Arrow 10 px (ignored in inputs/textareas/contenteditable); one revision per burst (`Moved …`) on keyup; coordinates clamp −2000..6000.
- Delete/Backspace or inspector Delete opens an inline confirmation in the inspector (no `window.confirm`); confirm removes all selected artifacts and every link touching them, clears selection, saves `Deleted <title>` / `Deleted N artifacts`; second Delete confirms; Escape cancels.
- Cmd/Ctrl+D duplicates selection: unique `<id>-copy[-N]` slug ids, x/y +32, deep-copied elements, title + " copy" (≤80); links with both endpoints duplicated are remapped to copies; copies become selection; revision `Duplicated <title>` / `Duplicated N artifacts`.
- Cmd/Ctrl+A selects all artifacts; Escape cancels delete confirmation, then exits Link tool, then clears selection.

### Inspector, layout, resize, rename, z-order, Agent context

- Multi inspector: `N artifacts selected` + titles; align (2+): left / horizontal center / right / top / vertical middle / bottom; distribute (3+): horizontally / vertically (first/last fixed, centers evenly spaced); Duplicate; Delete; Bring to front / Send to back (reorders `artifacts`, saves `Reordered N artifacts`); Send to Agent.
- Single artifact inspector: element text editing unchanged; editable artifact title input + Rename (revision `Renamed artifact to <title>`); Delete; z-order; Send to Agent unchanged for element/artifact.
- Resize: 4 corner `.resize-handle` elements on a single selected artifact; drag resizes within width 160–520 / height 140–680, NW/NE/SW/SE adjust x/y, live wires, one revision `Resized <title>` on release.
- Multi Send to Agent sends a bounded factual summary (`N Flow canvas artifacts` label, project/path/view + each selected artifact title/id/stage/frame, capped) via `agent.attachContext` with a selection key.
- Shortcut hint in inspector/canvas for drag, multi-select, pan and delete.

## Out of scope

- Step-by-step undo/redo beyond revisions; multi-element selection inside artifacts; editing existing links; grouping/containers; smart snap guides; collaboration.

## Verification

- **Playwright `flow-canvas-smoke.mjs`** (Vite 5216, fake ACP/trail only, fixture repo copy, workspace temp folder, plugin installed from `plugins/flow-canvas`, 1440×1000): **40/40 passed**; only expected console entry is the HTTP 500 for missing `flow-canvas/project.json` before onboarding. Covers: install/detail/onboarding; blank project (`Untitled flow`, 0 artifacts/links) + empty-canvas hint + first artifact at 80,120; toolbar additions right of the spread; wireframe-first artifact + Design from wireframe CTA; element inspector and Send to Agent chip/skill/scope; Build start + Plan/Build composer switches; prompt with skill, workspace note and element context; element edit revision; rename; 4-handle resize; arrow nudge 1/10 px; link tool; Shift-click multi-selection + multi inspector; group drag keeping offsets with one `Moved 2 artifacts` revision; marquee selecting all four; Space+drag pan preserving selection; Align top; Distribute horizontally with even centers; Cmd+D duplicate with copy ids/elements and remapped internal link; inline Delete confirmation Cancel/Delete removing copies + their links; Bring to front reorder; multi Send to Agent chip + prompt summary; Revisions list + Restore new revision; external edit via Reload; legacy demo cleanup partial (keeps custom artifact, cleans links, no poll loop) and full (empty canvas, second `Removed demo artifacts` revision); reopen persistence. Screenshots `TMP/ui-plugins-shots/flow-01-empty.png`, `flow-02-artifact-tools.png`, `flow-03-multiselect.png`, `flow-04-revisions.png`, `flow-05-cleaned-empty.png`.
- **App checks:** `npx tsc --noEmit` clean; `npm test` **177/177** (22 files); `cargo test --lib` **64 passed, 2 ignored**; `npm run build` JS 784.67 kB (gzip 219.63), CSS 231.89 kB (gzip 35.76); release 17.11 MiB installed in `/Applications/Lantern.app`. Plugin files stay in `plugins/flow-canvas/` and are not bundled in the app binary; smoke tests use the fake ACP binary (no real model calls).

## Findings

- **2026-12-24 — Empty projects are a schema change, not just a seed change.** `normalizeProject` required at least one artifact, and `fitView` returned early with zero artifacts; both were relaxed. Legacy demo artifacts are removed by exact seed matching so edited or user-created artifacts are never deleted accidentally.
- **2026-12-24 — Multi-selection changes pan.** Empty-canvas drag becomes marquee, so panning moved to Space+drag/middle mouse (plus existing wheel/trackpad). A click-suppression flag is required after drags/resizes/marquees or the click handler collapses multi-selection.
