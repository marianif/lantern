# 0067 — Flow canvas Preview fallback without selection

- **Status:** verified
- **Milestone:** Flow canvas plugin — preview availability bugfix
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md`, `specs/README.md`, `docs/05-build.md`
- **Preceded by:** spec 0066 (toolbar redesign + full preview overlay).

## Context

After spec 0066, a narrow-window screenshot with four HTML artifacts and nothing selected showed the toolbar Preview button disabled (and icon-only). The candidate logic only enabled Preview for a single selected HTML artifact or the sole previewable HTML artifact in a project, so with several artifacts and no selection it stayed disabled; selecting and deselecting also did not refresh the button because selection rendering bypassed `renderViewState`. The icon-only bar in the screenshot is the expected ≤ 720px responsive layout, not a bug.

## Scope

- `previewCandidate()` now walks the current selection and returns the first previewable HTML artifact (type html, existing source, asset base present); when nothing is selected it falls back to the first previewable HTML artifact in project order. A selection containing only non-previewable artifacts (wireframe-only or missing sources) still disables Preview; the empty-canvas/empty-project state stays disabled.
- The toolbar Preview tooltip and accessible name identify the target: `Full preview · <title>` / `Full preview of <title>`, or `No HTML artifact to preview` when disabled.
- `setSelection` calls `renderViewState` (both normal and light paths, before `renderInspector`) so Preview enablement, tooltip and segment pressed states update immediately on click/Escape/marquee changes.
- Plugin version patch **0.2.1 → 0.2.2**; no manifest capability, CSP, skill or app changes.

## Out of scope

- Previewing wireframes or missing HTML, multi-artifact switching inside the overlay, native fullscreen, and any app-host changes.

## Verification

- `node --check plugins/flow-canvas/ui/app.js` clean.
- Playwright `flow-canvas-html-smoke.mjs` (Vite 5216, fake ACP only): **34/34 passed**, zero page errors. New **T7** with nothing selected and both an HTML and a wireframe artifact checks Preview enabled, tooltip/label `Full preview · New screen 1` / `Full preview of New screen 1`, click opens the overlay titled `New screen 1`, Escape closes. Prior checks remain: T1 disabled on empty project, T6 disabled for a wireframe-only selection, T2 toolbar Preview for a selected HTML artifact, T5 inspector Preview + Close + double-click, etc.
- App code unchanged in this slice (plugin-only patch bump): prior `tsc --noEmit` clean, Vitest **183/183**, `cargo test --lib` **68 passed, 3 ignored** remain valid.

## Findings

- The disabled Preview in the screenshot was product logic (no selection + more than one previewable HTML), not CSS; the compact icon-only toolbar at that width is the intended ≤ 720px layout.
- Toolbar state derived from selection must be refreshed from `setSelection`, not only from `renderAll`: selection-only updates skipped `renderViewState` and left Preview stale until another full render.
