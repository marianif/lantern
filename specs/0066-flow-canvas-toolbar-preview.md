# 0066 — Flow canvas toolbar redesign and full HTML preview

- **Status:** verified
- **Milestone:** Flow canvas plugin — toolbar polish + full preview
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md`, `specs/README.md`, `docs/05-build.md`
- **Preceded by:** spec 0064 (HTML artifacts, scoped agent folder, web-enabled asset CSP).

## Context

The Flow canvas toolbar mixed two segmented switches, a floating saved label and three text buttons of equal weight in one flat row, and there was no way to view an HTML artifact at its real size outside the canvas frame and its Interact toggle. The author approved variant **A · Grouped, icon + label** from a standalone HTML showcase (`/Users/marianif/Desktop/flow-canvas-toolbar-showcase.html`, served locally during review) before implementation.

## Scope

### Toolbar (plugin 0.2.1)

- Three groups with hairline divider: brand mark + **Flow canvas**, artifact-count pill (number + word, tooltip), flexible spacer, saved status, and actions. Segmented switches **Canvas | Revisions** (`#view-seg`) and **Design | Wireframe** (`#mode-seg`) keep their labels and gain inline SVG icons + `aria-pressed`; active states use the unified raised pill (mode keeps its blue tint).
- Inline SVG sprite (13px, stroke 1.8, `currentColor`, no external assets): canvas frame, history, pencil, wireframe grid, check, alert, expand, plus, link, refresh, close.
- Saved status (`#saved-wrap`): icon + short text (no border), switches to the alert icon/red tint on `Save failed`; collapses to icon-only with tooltip at ≤ 900px.
- Actions: **Preview** (`#preview-btn`, expand icon + label, disabled until an HTML artifact is previewable), **Artifact** (`#add-artifact`, primary, plus icon + label), icon-only **Link** (`#link-btn`) and **Reload** (`#reload-btn`) with `aria-label` and CSS tooltips (`data-tip`, right-aligned at the bar edge).
- Responsive on the plugin viewport: ≤ 900px saved text hidden; ≤ 820px Preview icon-only; ≤ 720px segmented labels hidden (tooltips show them), count word hidden, Artifact becomes a 28px plus button. No horizontal overflow at 640px.
- Inspector for a selected HTML artifact gains a **Preview** button (`#ins-preview`) shown only in Design view when the source exists. Buttons copy/labels updated; no sandbox/capability/permission changes.

### Full preview overlay (HTML artifacts only)

- `#preview-layer` covers the whole plugin surface (bar + stage) as a dialog (`role="dialog"`, `aria-modal="true"`), with header: artifact title, `HTML artifact · W × H · flow-canvas/<source>`, Fit | 100% toggle (`aria-pressed`) and icon-only Close. Body renders `#preview-frame` (sandbox `allow-scripts`, `referrerpolicy="no-referrer"`) from the same asset URL (`?rev=<rev>&r=<renderNonce>`), inside `#preview-art` sized to the artifact's width × height.
- **Fit**: scale = min(1, available W / width, available H / height) applied as transform; recomputed on open, mode change and window resize. **100%**: no transform, artifact at real size with scrolling in the overlay body.
- Opens from toolbar Preview (selected previewable HTML artifact, else the only previewable HTML artifact when nothing is selected and there is exactly one), the inspector Preview button, or double-clicking an HTML artifact label/shield (not in Link tool). Disabled/hidden for wireframes, missing sources and multi-selection unless the single-HTML fallback applies.
- While open: canvas keyboard shortcuts and the 3 s poll are suspended (`onWindowKeyDown` early-return; `reloadFromDisk` guard), the toolbar button shows `active`. Close via Close button, Escape (when focus is in the plugin UI; clicking inside the preview document moves focus there) or backdrop click; closing resets the iframe to `about:blank` and re-renders.

## Out of scope

- Preview of wireframe artifacts or a wireframe render of HTML; native OS fullscreen or covering the native rail/Agent dock (requires a host contract); changing the plugin manifest capabilities or CSP.

## Verification

- `node --check plugins/flow-canvas/ui/app.js` clean; every `getElementById` target exists once in `index.html`; no duplicate ids.
- Playwright `flow-canvas-html-smoke.mjs` (Vite 5216, fake ACP only, fresh fixture repo copy + temp workspace, real `plugins/flow-canvas` folder, 1440×1000): **33/33 passed**, zero page errors — all prior 27 checks plus T1 grouped toolbar/inline icons/aria-pressed/icon-only Link+Reload labels+tooltips/disabled Preview on empty canvas, T2 toolbar Preview overlay title/meta/src/Fit transform, T3 Fit/100% toggle, T4 Delete ignored while open + Escape closes, T5 inspector Preview + Close button + double-click open, T6 Preview disabled for a selected wireframe.
- App code unchanged in this slice (plugin-only patch bump 0.2.0 → 0.2.1): earlier gates remain `tsc --noEmit` clean, Vitest **183/183**, `cargo test --lib` **68 passed, 3 ignored**.

## Findings

- Variant A was approved from a standalone showcase; the implemented toolbar mirrors it and keeps every existing DOM id so prior smoke checks stayed valid.
- The overlay must be a child of `#app` (not `<main class="stage">`) so its absolute positioning covers the toolbar too, blocking canvas/action interactions while open.
- Escape cannot reach the plugin window once keyboard focus is inside the sandboxed preview iframe; the header Close button and backdrop remain available. Documented as a boundary in `docs/08-flow-canvas.md`.
- The artifact-count pill uses inline layout rather than flex so its accessible/inner text stays "N artifact(s)" on one line.
