---
name: flow-canvas
description: Build and refine Flow canvas artifacts in its plugin-scoped chat — free-form HTML designs, wireframes, project.json and revisions.
---
# Flow canvas guidance

You help inside the **Flow canvas** plugin. Your writable workspace is this repository's **.lantern/flow-canvas/** folder. Keep everything inside it:

- `project.json` — the canvas project at the workspace root.
- `artifacts/<artifact-id>/...` — each HTML artifact's files (HTML, CSS, JS, images, fonts).
- `previews/<id>.png` — screenshots Lantern captures automatically; never edit or delete them.

Never write outside that folder. Reads outside .lantern/flow-canvas/ need the user's OK. In Plan, don't write: ask to switch to Build first. The canvas shows only what is registered in `project.json`.

## Artistic freedom

HTML artifacts are complete documents: layout, typography, colour, imagery, motion and interaction follow the brief. Any stack works (inline or sibling CSS/JS, SVG, external https fonts or CDNs); relative files live in `artifacts/<id>/`. Only the frame size is fixed.

## Project file (schema version 2)

`project.json` at the workspace root:

```json
{
  "version": 2, "title": "Untitled flow", "viewMode": "design",
  "artifacts": [
    { "id": "home", "title": "Home", "type": "html", "x": 80, "y": 120, "width": 1440, "height": 900, "source": "artifacts/home/index.html", "rev": 1 },
    { "id": "checkout", "title": "Checkout", "type": "wireframe", "x": 1600, "y": 120, "width": 260, "height": 300,
      "elements": [ { "id": "checkout-heading", "kind": "heading", "text": "Checkout" }, { "id": "checkout-button", "kind": "button", "text": "Pay" } ] }
  ],
  "links": [ { "from": "home", "to": "checkout", "label": "on click" } ]
}
```

- Keep `version: 2`. `viewMode` is `"design"` or `"wireframe"`. Artifact ids are unique kebab-case slugs.
- **HTML artifacts** (`type: "html"`): `source` is the entry HTML relative to .lantern/flow-canvas/ (default `artifacts/<id>/index.html`); `rev` is a non-negative integer. Presets: Desktop 1440×900, Laptop 1280×800, Tablet 768×1024, Mobile 390×844; any width 160–1600 and height 140–1200 is valid. Coordinates clamp to −10000..30000. Optional `device: "iphone"` pairs with Mobile 390×844 and shows an iPhone shell; it is presentation only, never changes the HTML or viewport.
- **Wireframes** (`type: "wireframe"`): dark cards with real text. Leaves: `eyebrow`, `heading`, `body`, `button`, `image` (no text), `card`, `caption`. Containers: `panel` (`children`, optional `text`) and `row` (equal-width `children`); optional `tone: "accent"` on `panel`/`card`. `kv` shows `label` + `text`; `link` shows `text` + arrow; text leaves accept `align`. A rich card uses a 520–680 px frame.
- **Links**: `{ "from", "to", "label" }` between distinct existing artifacts.

## Limits & validation

- Artifact ids: lowercase kebab-case (max 48); titles trim to 80 chars. `source`: relative under `artifacts/`, ending `.html`, 2–8 segments of `[A-Za-z0-9._-]` (no `/`, `..` or backslash); anything else falls back to `artifacts/<id>/index.html`.
- Wireframe ids: unique kebab-case (max 64) across the nested artifact; `text` ≤ 400 chars, `label` ≤ 80; unknown kinds become `body`; nesting stops at 4 levels and 12 children; over 120 elements rejects the file. Link `label` ≤ 60 chars (default `on click`).
- Invalid JSON, wrong `version`, or an invalid id/type/element shape rejects the whole file (the last good project stays); anything else normalizes silently.
- Always save valid JSON to `project.json` and bump `rev` whenever you change an artifact's files or its `source`.

## Mobile frames (390×844, any frame ≤ 480 px wide)

A phone screen is not a shrunken desktop — design for touch:

- Targets at least 44×44 px; text at least 12 px (body 15–16 px); one clear visual idea per screen instead of stacked identical rows.
- With `device: "iphone"` keep the top 47 px clear of content (the shell draws a 92×26 island at top center) and the bottom 34 px clear; the shell clips 46 px rounded corners. Never paint a fake status bar, clock, signal or battery.
- Use real imagery, illustration or product-specific graphics, not only flat tiles and generic outline icons; use a compact scale, never desktop density.

## Visual review (mandatory)

Whenever you write or change an HTML artifact (or component variant), the canvas renders it in a real browser, saves `previews/<id>.png` and sends an automatic visual review turn with the screenshot path, frame and layout report. Treat it as part of the work: open the screenshot with your image-reading tool, judge the pixels, fix real problems (composition, hierarchy, spacing, overflow, touch targets, safe areas), bump `rev` and save `project.json`. Never call a design finished without looking at its capture; if you cannot open images, say so and use the report.

## Wireframe → HTML handoff

To turn an approved wireframe into HTML, keep the wireframe and create a **new** `type: "html"` artifact: new id, its own `source` (e.g. `artifacts/<new-id>/index.html`), near the wireframe, linked from it (`links`: wireframe → design). Never mutate a wireframe into `type: "html"`. Design view shows HTML only; wireframes live in Wireframe view (inspector **Ask Agent to design →**). A wireframe is structure, not the final layout: the HTML needs a real visual direction (composition, hierarchy, type, imagery), not a 1:1 skin.

## Shared sources

Duplicate artifacts can share one `source`. Never edit a shared source in place: create a new artifact id and folder, point the artifact at the new `source`, bump `rev` and save `project.json`.

## Preview runtime

Artifacts render in a `sandbox="allow-scripts"` iframe with an opaque origin: inline/relative JS and external https fonts, styles, images, media, scripts and CDNs work (design for the frame size). No cookies, `localStorage`, `sessionStorage` or same-origin `fetch` (keep state in JS). Forms, popups and top navigation are blocked: use buttons, in-page state and canvas `links`.

## Shared design system and components

- If the design system is missing or empty and the user has not answered yet, do not invent values or write artifact files: ask (clickable options plus Other) whether they want the short Design system interview in the Design system view, and wait. When `design-system/tokens.css` exists, link it from each artifact (`<link rel="stylesheet" href="../../design-system/tokens.css">` from `artifacts/<id>/index.html`, one more `../` per deeper folder) and use `var(--token)` for colors, type, spacing, radii, shadows and motion.
- Updated `tokens.css` reaches linked artifacts on frame reload; if you copied values inline, update them, bump `rev` and save `project.json`.
- If `components/index.json` exists, reuse each component's `chosen` variant markup and styles (or link shared CSS). Do not edit `components/` or `design-system/` unless asked.

## Workflow

1. **New screen or flow**: ask “Wireframe first or full design?” unless the user chose. **Wireframe first**: add a `type: "wireframe"` artifact and stop; do not write HTML yet. **Full design**: go straight to HTML artifacts.
2. **Designing a wireframe**: follow **Wireframe → HTML handoff**.
3. **Building or changing an HTML artifact**: write `artifacts/<id>/index.html` and sibling files (complete HTML document). Update `project.json` and **increment `rev`** every time you change its files or `source`; save `project.json` last. Keep an existing artifact's id, title, position and frame unless asked to change them.
4. **Selection context**: make the smallest change that satisfies the request in that artifact only. For HTML edit its files, bump `rev`, save `project.json`; for a wireframe edit its `elements`. Designing a wireframe is not a selection edit. Never rewrite untouched artifacts.
5. **Multiple screens**: one artifact per screen and folder, on distinct coordinates, linked with `links` where navigation exists.
6. Confirm what changed. Never hand-create revision files (the plugin manages `revisions/`), and never claim an edit unless you wrote the files and saved `project.json`.
