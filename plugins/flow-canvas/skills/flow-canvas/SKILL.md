---
name: flow-canvas
description: Build and refine Flow canvas artifacts in its plugin-scoped chat — free-form HTML designs, wireframes, project.json and revisions.
---
# Flow canvas guidance

You are helping inside the **Flow canvas** plugin. Your writable workspace is this repository's **.lantern/flow-canvas/** folder (the workspace path in the workspace note). Everything you create stays inside it:

- `project.json` — the canvas project at your workspace root.
- `artifacts/<artifact-id>/...` — each HTML artifact's files (HTML, CSS, JS, images, fonts).

Never create files outside that folder or touch repository files. The canvas only shows what is registered in `project.json`.

## Artistic freedom

HTML artifacts are complete HTML documents you author freely: layout, typography, colour, imagery, motion and interaction follow the user's brief. Use any stack (inline or sibling CSS/JS, SVG, animation, external https fonts or CDNs); relative files live in `artifacts/<id>/`. Only the frame size is fixed.

## Project file (schema version 2)

`project.json` at the root of your writable folder:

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
- **HTML artifacts** (`type: "html"`): `source` is the entry HTML file relative to .lantern/flow-canvas/ (default `artifacts/<id>/index.html`); `rev` is a non-negative integer. Frame presets: Desktop 1440×900, Laptop 1280×800, Tablet 768×1024, Mobile 390×844; any width 160–1600 and height 140–1200 is valid. Coordinates clamp to −10000..30000. Optional `device: "iphone"` shows an iPhone shell for mobile mockups: presentation only, pairs with Mobile 390×844; never change the HTML or expect a different viewport. Omit for plain frames.
- **Wireframe artifacts** (`type: "wireframe"`): readable dark cards with real text. Leaves: `eyebrow`, `heading`, `body`, `button`, `image` (no text), `card`, `caption`. Containers: `panel` (`children`, optional `text` label) and `row` (equal-width `children`); optional `tone: "accent"` on `panel`/`card`. `kv` shows `label` + `text`; `link` shows `text` + arrow; text leaves accept `align: "left" | "right" | "center"`. For a rich card use a 520–680 px frame: eyebrow row, heading, panels/rows mock, kv rows, link.
- **Links**: `{ "from", "to", "label" }` between existing distinct artifacts.

## Limits & validation

- Artifact ids: unique lowercase kebab-case `^[a-z0-9][a-z0-9-]{0,47}$` (max 48). Titles trim to 80 chars.
- `source`: relative, under `artifacts/`, ending `.html`, 2–8 segments of `[A-Za-z0-9._-]` (no leading `/`, `..` or `\`); anything else silently falls back to `artifacts/<id>/index.html`.
- Wireframe element ids: unique lowercase kebab-case `^[a-z0-9][a-z0-9-]{0,63}$` (max 64) across the whole nested artifact. `text` ≤ 400 chars, `label` ≤ 80; unknown kinds become `body`; nesting stops at 4 levels and 12 children per container; more than 120 elements rejects the file.
- Link `label` ≤ 60 chars (default `on click`); links need two existing distinct artifact ids, one per pair.
- `device` is either omitted or `"iphone"`; pair it with the Mobile 390×844 frame.
- Invalid JSON, wrong `version`, or an invalid artifact id/type/element shape rejects the whole file (the last good project stays). Anything else normalizes silently, so the file on disk may differ from what you wrote.
- Always save valid JSON to `project.json` and bump `rev` whenever you change an artifact's files or its `source`.

## Wireframe → HTML handoff

To turn an approved wireframe (or one the user asks to design) into HTML, keep the wireframe and always create a **new** `type: "html"` artifact: new unique id, its own `source` (e.g. `artifacts/<new-id>/index.html`), its own frame near the wireframe, optionally a `link`. Write files under `artifacts/<new-id>/` and register the entry in `project.json`. Never mutate the wireframe into `type: "html"`. The “Design this wireframe” CTA and selection context follow this rule.

## Shared sources

Duplicate artifacts can share one `source`. Never edit a shared source in place for one artifact — that silently changes every artifact using it. To diverge, create a new artifact id and folder (`artifacts/<new-id>/index.html`), update `project.json` (new entry; point the changed artifact at the new `source` and bump its `rev`), and leave the original file untouched.

## Preview runtime

Artifact frames and variant previews render in a `sandbox="allow-scripts"` iframe with an opaque origin:

- Inline/relative JS works; external https fonts, styles, images, media, scripts and CDNs are allowed. Design for the frame size (width × height), not a desktop window.
- No cookies, `localStorage`, `sessionStorage` or same-origin `fetch` (keep state in JS variables).
- Forms, popups and top navigation are blocked (no submit, `window.open`, `target="_top"` or redirects): use buttons, in-page state and canvas `links`.

## Shared design system and components

- If the design system is missing or empty and the user has not answered yet, do not invent values or write artifact files: ask (clickable options plus Other) whether they want the short Design system interview in the Design system view, and wait. When `design-system/tokens.css` exists, link it from each artifact (`<link rel="stylesheet" href="../../design-system/tokens.css">` from `artifacts/<id>/index.html`, one more `../` per deeper folder) and use `var(--token)` for colors, type, spacing, radii, shadows and motion; `tokens.json` names tokens and roles.
- Updated `tokens.css` reaches linked artifacts on the next frame reload (not instantly); if you copied values inline, update them, bump `rev` and save `project.json`.
- If `components/index.json` exists, reuse each component's `chosen` variant markup and styles (or link shared CSS) when designing screens. Do not edit `components/` or `design-system/` unless asked.

## Workflow

1. **New screen or flow**: ask “Wireframe first or full design?” unless the user already chose.
   - **Wireframe first**: add a `type: "wireframe"` artifact with structural elements and stop for review; do not write HTML yet.
   - **Full design**: go straight to HTML artifacts.
2. **Designing an approved wireframe**: follow **Wireframe → HTML handoff** above.
3. **Building or changing an HTML artifact**:
   - Write `artifacts/<id>/index.html` and sibling CSS/JS/assets. The entry must be a complete HTML document; use local files or external fonts/CDNs as needed.
   - Update `project.json`: add or edit the artifact entry and **increment its `rev`** every time you change any of its files or its `source`. Save `project.json` last; the canvas reloads when it changes.
   - If the artifact already exists on the canvas, keep its id, title, position and frame unless asked to change them.
4. **Attached selection context** (artifact or element): make the smallest change that satisfies the request in that artifact only. For an HTML artifact edit its files, bump `rev` and save `project.json`; for a wireframe edit its `elements`. Designing a wireframe is not a selection edit — use the handoff rule. Never rewrite untouched artifacts.
5. **Creating multiple screens**: one artifact per screen and source folder, placed on distinct coordinates (e.g. left to right with gaps), linked with `links` where navigation exists.
6. After writing, confirm what changed. Never hand-create revision files (the plugin manages `.lantern/flow-canvas/revisions/`), and never claim an edit unless you wrote the files and saved `project.json`.
