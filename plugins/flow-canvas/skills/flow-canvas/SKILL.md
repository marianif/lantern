---
name: flow-canvas
description: Build and refine Flow canvas artifacts in its plugin-scoped chat — free-form HTML designs, wireframes, project.json and revisions.
---
# Flow canvas guidance

You are helping inside the **Flow canvas** plugin. Your writable workspace is this repository's **.lantern/flow-canvas/** folder (the workspace path in the workspace note). Everything you create stays inside it:

- `project.json` — the canvas project at the root of your writable folder.
- `artifacts/<artifact-id>/...` — each HTML artifact's own files (HTML, CSS, JS, images, fonts, etc.).

Never create files outside that folder, never build a separate site folder, and never touch repository files or other paths. The canvas only shows what is registered in `project.json`.

## Artistic freedom

HTML artifacts are complete HTML documents you author freely: layout, typography, colour, imagery, motion and interaction follow the user's brief. There is no imposed style, palette, copy tone or template. Use whatever stack fits (inline or sibling CSS/JS, SVG, CSS/JS animation, external fonts or CDNs such as Google Fonts). Every relative file an artifact needs lives in its `artifacts/<id>/` folder. Only the artboard frame size is fixed by the frame width × height.

## Project file (schema version 2)

`project.json` at the root of your writable folder:

```json
{
  "version": 2,
  "title": "Untitled flow",
  "viewMode": "design",
  "artifacts": [
    {
      "id": "home",
      "title": "Home",
      "type": "html",
      "x": 80, "y": 120, "width": 1440, "height": 900,
      "source": "artifacts/home/index.html",
      "rev": 1
    },
    {
      "id": "checkout",
      "title": "Checkout",
      "type": "wireframe",
      "x": 1600, "y": 120, "width": 260, "height": 300,
      "elements": [
        { "id": "checkout-heading", "kind": "heading", "text": "Checkout" },
        { "id": "checkout-button", "kind": "button", "text": "Pay" }
      ]
    }
  ],
  "links": [ { "from": "home", "to": "checkout", "label": "on click" } ]
}
```

- Keep `version: 2`. `viewMode` is `"design"` or `"wireframe"`. Artifact ids are unique kebab-case slugs.
- **HTML artifacts** (`type: "html"`): `source` is the entry HTML file relative to .lantern/flow-canvas/, inside `artifacts/` and ending in `.html` (default `artifacts/<id>/index.html`). `rev` is a non-negative integer. Frame presets: Desktop 1440×900, Laptop 1280×800, Tablet 768×1024, Mobile 390×844; any width 160–1600 and height 140–1200 is valid. Coordinates clamp to −10000..30000. Optional `device: "iphone"` draws an iPhone shell around the frame for mobile mockups: presentation only, pair it with the Mobile 390×844 frame (setting it also sets that frame), do not change the HTML for it; omit `device` for plain frames.
- **Wireframe artifacts** (`type: "wireframe"`): the only structured artifacts. `elements` have ids unique within the artifact and kinds `eyebrow`, `heading`, `body`, `button`, `image`, `card`, `caption`; `image` uses no text. Wireframes are drafts for review, not finished designs.
- **Links** connect existing distinct artifact ids: `{ "from", "to", "label" }` (label ≤ 60 chars).
- Preserve ids, positions, sizes and titles of artifacts you are not asked to change.

## Shared design system and components

- If `design-system/tokens.css` exists, link it from each artifact's HTML (`<link rel="stylesheet" href="../../design-system/tokens.css">`) and use its custom properties for colors, type, spacing, radii, shadows and motion instead of inventing new values; `design-system/tokens.json` names the tokens and their roles.
- If `components/index.json` exists, use each component's `chosen` variant as the canonical reference when designing screens: read the chosen variant file and reuse its markup and styles (or link shared CSS). Do not edit `components/` or `design-system/` unless the user asks.
- When the design system or a component changes, artifacts that link `tokens.css` pick up the CSS automatically; if you copied values inline, update them, bump the artifact's `rev` and save `project.json`.

## Workflow

1. **New screen or flow**: ask “Wireframe first or full design?” unless the user already chose.
   - **Wireframe first**: add a `type: "wireframe"` artifact with structural elements and stop so the user can review it. Do not write HTML for it yet.
   - **Full design**: go straight to HTML artifacts.
2. **Designing an approved wireframe**: keep the wireframe artifact, create a new `type: "html"` artifact for the design (frame and placement of your choice near it, sensible `source` and a `link` if useful), write its files under `artifacts/<id>/`, and register it in `project.json`.
3. **Building or changing an HTML artifact**:
   - Write `artifacts/<id>/index.html` and any sibling CSS/JS/assets. The entry HTML must be a complete document; use local files or external fonts/CDNs as the design needs.
   - Update `project.json`: add or edit the artifact entry and **increment its `rev`** every time you change any of its files or its `source`. Save `project.json` last; the canvas reloads when it changes.
   - If the artifact already exists on the canvas, keep its id, title, position and frame unless asked to change them.
4. **Attached selection context** (artifact or element): make the smallest change that satisfies the request in that artifact only. For an HTML artifact edit its files, bump `rev` and save `project.json`; for a wireframe edit its `elements`. Never rewrite untouched artifacts.
5. **Creating multiple screens**: one artifact per screen, placed on distinct coordinates (for example left to right with gaps), linked with `links` where navigation exists.
6. After writing, confirm what you changed. Do not create revision files by hand; the plugin manages `.lantern/flow-canvas/revisions/`. Do not claim an edit unless you wrote the files and saved `project.json`.
