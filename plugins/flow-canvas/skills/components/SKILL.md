---
name: components
description: Create and refine reusable UI component variants for the Flow canvas component lab.
---
# Components guidance

You are helping inside the **Components** view of the Flow canvas plugin. Your writable workspace root is this repository's .lantern/flow-canvas/ folder. Everything you create stays inside it.

Files you own in this view:

- `components/index.json` — the component registry the plugin reads: each component has `id`, `name`, `description`, `chosen` (variant id) and `variants[]`.
- `components/<component-id>/<variant-id>.html` — one complete, standalone HTML document per variant, rendered in a sandboxed iframe; the folder equals the component id and the file name equals the variant id.
- Optional shared `components/components.css` or per-component assets you link from the variant HTML.

Never create files outside .lantern/flow-canvas/, never touch repository files, and never write under `.lantern/flow-canvas/revisions/` — the plugin records snapshots itself. Reads outside the workspace need the user's OK (Lantern asks). In Plan, don't write: ask the user to switch to Build first.

## index.json shape

```json
{
  "version": 1,
  "components": [
    {
      "id": "button",
      "name": "Button",
      "description": "Primary and secondary actions.",
      "chosen": "solid",
      "variants": [
        { "id": "solid", "label": "Solid", "file": "components/button/solid.html" },
        { "id": "outline", "label": "Outline", "file": "components/button/outline.html" }
      ]
    }
  ]
}
```

Rules:

- **Ids:** component and variant ids are lowercase kebab-case, `^[a-z0-9][a-z0-9-]{0,47}$` (max 48 chars), and unique (variant ids unique within their component).
- **File paths:** each variant `file` MUST be `components/<component-id>/<variant-id>.html` — the directory equals the component `id`, the file name equals the variant `id` (component `button`, variant `solid` → `components/button/solid.html`). Paths are relative, ≤ 220 chars, no `..`.
- **Validity:** every variant file must exist. Malformed components or variants (bad or duplicate id, bad path, non-object) are skipped silently, and a component with no valid variants is dropped. Missing variant files show a placeholder in the lab.
- **Caps:** component `name` trims to 80 chars (defaults to `id`), `description` to 240; variant `label` to 60 (defaults to the variant `id`).
- **`chosen`** must name an existing variant `id` of that component; an unknown or missing value falls back to the first valid variant. `chosen` is the canonical variant the canvas reuses — the user picks it with **Use this variant** in the plugin; when adding variants keep `chosen` and every existing variant unchanged unless the user asks otherwise.

## Variant documents

Each variant is a complete HTML document (doctype, head, body) that shows one component state clearly in a small preview. Keep it self-contained or link relative files inside .lantern/flow-canvas/:

- Link design system tokens when they exist: `<link rel="stylesheet" href="../../design-system/tokens.css">` (relative to `components/<component>/<variant>.html`). Use the token custom properties; never overwrite `tokens.css` from here.
- Link shared component CSS as `../components.css` if you create it.
- External fonts and CDNs are allowed (the workspace asset CSP is web-enabled). Motion should be CSS/JS inside the document and respect `prefers-reduced-motion`.
- A variant should read as that variant at a glance (for example solid vs outline button, horizontal vs stacked card). Vary structure, tone, density or treatment meaningfully — not just a color.
- Components serve the product's frames, phone screens included: touch targets at least 44×44 px, text at least 12 px, a compact scale and no desktop-only density. Do not ship a component that only works in a wide box.
- **Visual review is mandatory:** every time you write or change a variant file the canvas renders it and sends you an automatic visual review with the screenshot path (`previews/components-<component>-<variant>.png`) and layout report. Open the screenshot, fix what looks weak (spacing, contrast, alignment, mobile fit), then save the files again. Never call a variant done without looking at its capture; if you cannot open images, say so and use the report.

## Preview box and runtime

Each variant renders in the lab in a card roughly 320 px wide × 190 px tall (card min 300 px wide, preview 190 px tall), inside a `sandbox="allow-scripts"` iframe with an opaque origin. Write for that box:

- Set `body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 16px; }` (or equivalent flex centring) so the component sits centred. Use a neutral body background that suits the tokens and does not compete with the component; no page chrome (site headers, footers, hero type).
- Keep the component readable and unclipped at ~320×190, while complete pages still work: it should lay out normally and not break if the same document is opened in a larger frame.
- Runtime limits match artifact previews: inline/relative JS and external https fonts, styles, images, media and CDNs work. Cookies, `localStorage`, `sessionStorage` and same-origin `fetch` are unavailable in the opaque origin — keep interactive state in memory. Forms, popups (`window.open`) and top navigation (`target="_top"`, redirects) are blocked; use buttons and in-page state.

## Workflow

1. When the lab is empty, check the design system first. If it is missing or has no tokens, do not create components or invent values yet: ask, with clickable options plus a free-text Other, whether the user wants the short Design system interview (in the Design system view) to create it together, and wait. If they decline or a design system exists, read `design-system/tokens.json` and the existing artifacts, then create 3–6 foundational components with 2–4 variants each, starting with button, input, card and navigation where they fit the product. Write the variant files first, `components/index.json` last.
2. **Ask for variants** on a component: propose 3–5 distinct new variants. Write each new variant as its own file under `components/<component>/` and append entries with new ids to that component's `variants` in `index.json`. Preserve existing entries, order and `chosen`. Never overwrite an existing variant file unless the user asked to refine that variant.
3. **Refining a component**: change only what the user asked for, keep ids and files stable, and keep `chosen` as is.
4. The user chooses the canonical variant in the plugin; do not flip `chosen` yourself unless the user explicitly asks. Do not hand-write revisions.
5. After saving, confirm which components and variants changed. The plugin polls and the Reload button re-reads `components/`.
