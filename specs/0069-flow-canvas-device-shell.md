# 0069 — Flow canvas iPhone device shell for mobile mockups

- **Status:** verified
- **Milestone:** Flow canvas plugin — device shell presentation
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md` (Project JSON schema, Canvas and editing, Agent skill workflow), `docs/05-build.md`
- **Preceded by:** spec 0068 (surface-scoped skills), spec 0067 (preview fallback).

## Context

Flow canvas HTML artifacts already supported a Mobile 390×844 frame, but mobile designs were shown as plain rectangles. The author asked for mobile mockups in a phone shell, like the device frames used in Open Design, as the first evolution of the Flow canvas studio.

## Scope

### Data and rendering (plugin 0.2.3, patch)

- Optional HTML artifact field `device: "iphone"` (schema stays v2; unknown values dropped by `normalizeDevice`, omitted for plain frames). Duplicating an HTML artifact copies `device`.
- Canvas: artboard keeps `x/y/width/height` as the iframe viewport; a CSS-drawn `.device-shell` (12px `--device-bezel`, 66px outer / 46px screen radii, side-button stubs) extends 12px around the frame and `.device-island` overlays the screen top with `pointer-events: none`; `.html-frame-wrap.device-iphone` gets 46px corners; the artboard class `device-iphone` raises the label and widens the selected outline offset to match the bezel. `frameKeyFor` includes `device` so toggling rebuilds the frame DOM; the iframe sandbox/URL/rev handling is unchanged. Wireframe view keeps showing the HTML placeholder without a shell.
- Inspector (single HTML artifact, Design view): **Device shell** select (`#ins-device`, None / iPhone); meta line adds `· iPhone shell`. Choosing iPhone sets `device` and coerces the frame to Mobile 390×844 (revision `Device shell: iPhone · <title>`); choosing None removes it (`Removed device shell · <title>`); choosing a non-Mobile frame preset removes it (`Resized <title>`, toast notes the shell was removed).
- Full preview overlay: `#preview-art` gets the same shell markup (`.preview-device`, `.preview-island`, `.preview-frame` inset by `--device-bezel` and rounded 46px); the art element is sized to the outer `W+24 × H+24` (414×868 for Mobile), Fit scales using the outer size, 100% scrolls at the outer size, meta reads `HTML artifact · iPhone shell · 390 × 844 · flow-canvas/<source>`; closing removes the class.
- Skill `skills/flow-canvas/SKILL.md`: documents the optional field, pairing with Mobile 390×844, presentation-only semantics and omitting it for plain frames.

## Out of scope

- Other device shells (Android, tablet), landscape, safe-area insets or device-pixel-ratio emulation; the iframe viewport, HTML, CSP and revisions file snapshots are unchanged.

## Verification

- `node --check plugins/flow-canvas/ui/app.js` clean; every new id (`ins-device-wrap`, `ins-device`) exists once in `index.html`.
- Playwright `flow-canvas-html-smoke.mjs` (Vite 5216, fake ACP, fresh fixture + temp workspace, plugin from repo): **39/39 passed**, zero page errors. New checks: **D1** choosing iPhone forces Mobile 390×844, adds the bezel/island/screen class, keeps the 390px iframe viewport, saves `Device shell: iPhone · New screen 1`; **D2** full preview uses the outer 414×868 art size, shows `.preview-device`/`.preview-island`, adds `iPhone shell` to meta, iframe computes 390px wide with 46px radius, Fit scale present and 100% scrolls; **D3** None removes the shell (`Removed device shell · New screen 1`) and choosing Tablet clears `device`. Existing 36 checks (incl. S1/S2 skill guidance lifecycle) stay green after the legacy-snapshot fixture got a newer file name so it stays inside the newest-16 window despite the extra revisions.
- Screenshots reviewed: `flow-html-03b-device.png` (canvas shell and inspector) and `flow-html-03c-device-preview.png` (full preview shell).
- App code unchanged in this slice (plugin-only patch 0.2.2 → 0.2.3): prior `tsc --noEmit` clean, Vitest **184/184**, `cargo test --lib` **68 passed, 3 ignored** remain valid.

## Findings

- The shell must be a sibling of `.html-frame-wrap` on the canvas (the wrap clips the iframe for rounded corners), while the preview shell lives inside `.preview-art` whose size itself becomes the outer shell size so Fit/100% math stays one transform.
- Rendering the shell only when `device === "iphone"` and forcing Mobile on selection keeps the stored frame honest; a non-Mobile preset clears the shell instead of drawing a phone around a desktop screen.
- The artboard coordinates continue to describe the content viewport; the 12px bezel is purely visual so hit-testing, marquee and wire endpoints stay aligned to the screen, and the label sits above the shell.
