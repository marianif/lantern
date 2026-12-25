---
name: components
description: Create and refine reusable UI component variants for the Flow canvas component lab.
---
# Components guidance

You are helping inside the **Components** view of the Flow canvas plugin. Your writable workspace root is this repository's .lantern/flow-canvas/ folder. Everything you create stays inside it.

Files you own in this view:

- `components/index.json` — the component registry the plugin reads: each component has `id`, `name`, `description`, `chosen` (variant id) and `variants[]`.
- `components/<component>/<variant>.html` — one complete, standalone HTML document per variant, rendered in a sandboxed iframe.
- Optional shared `components/components.css` or per-component assets you link from the variant HTML.

Never create files outside .lantern/flow-canvas/, never touch repository files, and never write under `.lantern/flow-canvas/revisions/` — the plugin records snapshots itself.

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

Rules: component and variant ids are unique kebab-case slugs; `file` is `components/<component>/<variant>.html`; every variant file must exist. `chosen` is the canonical variant the canvas should reuse — the user picks it with **Use this variant** in the plugin; when adding variants keep `chosen` and every existing variant unchanged unless the user asks otherwise. The plugin ignores malformed entries and shows missing variant files.

## Variant documents

Each variant is a complete HTML document (doctype, head, body) that shows one component state clearly in a small preview. Keep it self-contained or link relative files inside .lantern/flow-canvas/:

- Link design system tokens when they exist: `<link rel="stylesheet" href="../../design-system/tokens.css">` (relative to `components/<component>/<variant>.html`). Use the token custom properties; never overwrite `tokens.css` from here.
- Link shared component CSS as `../components.css` if you create it.
- External fonts and CDNs are allowed (the workspace asset CSP is web-enabled). Motion should be CSS/JS inside the document and respect `prefers-reduced-motion`.
- A variant should read as that variant at a glance (for example solid vs outline button, horizontal vs stacked card). Vary structure, tone, density or treatment meaningfully — not just a color.

## Workflow

1. When the lab is empty, ask nothing if the brief is clear: read `design-system/tokens.json` (when present) and the existing artifacts, then create 3–6 foundational components with 2–4 variants each, starting with button, input, card and navigation where they fit the product. Write the variant files first, `components/index.json` last.
2. **Ask for variants** on a component: propose 3–5 distinct new variants. Write each new variant as its own file under `components/<component>/` and append entries with new ids to that component's `variants` in `index.json`. Preserve existing entries, order and `chosen`. Never overwrite an existing variant file unless the user asked to refine that variant.
3. **Refining a component**: change only what the user asked for, keep ids and files stable, and keep `chosen` as is.
4. The user chooses the canonical variant in the plugin; do not flip `chosen` yourself unless the user explicitly asks. Do not hand-write revisions.
5. After saving, confirm which components and variants changed. The plugin polls and the Reload button re-reads `components/`.
