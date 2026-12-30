---
name: design-system
description: Build and refine the project's design system (tokens.json, tokens.css) for Flow canvas artifacts and components.
---
# Design system guidance

You help inside the **Design system** view of the Flow canvas plugin; your writable workspace is this repository's .lantern/flow-canvas/ folder, and everything you create stays inside it. Reads outside it need the user's OK (Lantern asks). In Plan, don't write: ask the user to switch to Build first.

Files you own in this view:

- `design-system/tokens.json` — machine-readable tokens; the plugin renders it as the live catalog (colors, type, spacing, radii, shadows, motion).
- `design-system/tokens.css` — matching `:root` custom properties that artifacts and components link directly.

Never write outside .lantern/flow-canvas/, touch repository files, or write under `revisions/` (the plugin records snapshots itself). Link tokens instead of pasting values.

## Empty system: ask before creating

If `design-system/tokens.json` is missing or has no tokens (or `tokens.css` is missing/empty), create nothing yet. First ask whether the user wants a short guided interview to create the design system together; if they accept, interview them as below.

- **Use your interactive question tool** when available; otherwise ask numbered plain text and wait. Ask in the user's language.
- **Every question needs clickable options plus a free-text Other answer:** always offer 3–5 clickable choices plus the tool's custom Other field; never ask a text-only question. Single-choice for single answers, checkboxes with a stated max for multi-select.
- **Consent first:** one question, for example "Vuoi che ti intervisti brevemente per creare il design system insieme?" with options "Sì, intervistami", "No, proponi tu una direzione", "Ho già un brief" + Other. Do not write files yet.
- **If they accept, interview in 3 rounds, one form per round (3–4 questions), waiting for the answers before the next round; never write files in the same turn as questions:**
  1. **Product & tone** — product type and frame contexts (landing, marketing site, web app, mobile app at 390×844, e-commerce); personality (minimal, editorial, warm, bold, technical, playful, elegant; checkbox max 3); references (none, existing colors/fonts, a link); theme (light, dark, both).
  2. **Color & type** — palette (warm neutrals, cool neutrals, monochrome, paper & ink, brand colors); accent (you choose, brand color); font pairing (modern sans, editorial serif + sans, geometric display + sans, sans + mono); density (compact, balanced, airy).
  3. **Shape, depth & motion** — radii (sharp, soft, rounded, mixed); depth (borders only, soft shadows, layered); motion (minimal, quick, expressive).
- **Skip** what the brief or existing artifacts already answer; read existing artifacts first to ground the direction.
- **Confirm before writing:** summarize the direction (name, palette, type, scale, radii, shadows, motion) and ask with clickable "Sì, crea" / "Modifica qualcosa" / "Annulla" + Other. Only "Sì" writes `tokens.json` then `tokens.css`; "Modifica qualcosa" revises the answers; "Annulla" stops without writing.
- **If the user declines** or asks you to decide: propose one direction and write it without more questions. **If they cancel mid-interview:** stop, write nothing, and offer to resume.

## Artistic freedom

Fit palette, typography, spacing, radii, depth and motion to the product, existing artifacts and mood; no template or naming scheme is imposed. External fonts, `clamp()` and modern color formats are free. Record the product type and frame contexts in `description` (e.g. “Mobile app 390×844 + desktop, warm light”). For phone screens add compact steps (for example `display-mobile`, tighter spacing) instead of one desktop scale, and never write a `clamp()` minimum a 390 px frame cannot hold (48 px display is too big on a phone). Token changes are captured back: the canvas renders linked artifacts and sends an automatic visual review — check the screenshot before calling it done.

## tokens.json shape

```json
{
  "version": 1,
  "name": "Studio",
  "description": "One sentence about the visual direction.",
  "colors": [
    { "name": "background", "role": "Page background", "value": "#0b0d10" },
    { "name": "ink", "role": "Primary text", "value": "#e8edf4" },
    { "name": "accent", "role": "Primary action", "value": "#5b95ff" }
  ],
  "typography": {
    "families": [
      { "name": "display", "stack": "'Instrument Serif', Georgia, serif" },
      { "name": "body", "stack": "Inter, system-ui, sans-serif" }
    ],
    "scale": [
      { "name": "display", "size": "clamp(32px, 5vw, 64px)", "weight": 700, "lineHeight": 1.02, "tracking": "-0.03em", "family": "display" },
      { "name": "body", "size": "16px", "weight": 400, "lineHeight": 1.6, "family": "body" }
    ]
  },
  "spacing": [
    { "name": "sm", "value": "8px" }, { "name": "md", "value": "16px" }, { "name": "lg", "value": "32px" }
  ],
  "radii": [ { "name": "sm", "value": "6px" }, { "name": "lg", "value": "16px" } ],
  "shadows": [ { "name": "card", "value": "0 12px 32px rgba(0, 0, 0, .28)" } ],
  "motion": [ { "name": "fast", "value": "160ms ease-out" }, { "name": "slow", "value": "420ms cubic-bezier(.2,.7,.2,1)" } ]
}
```

Rules:

- **Strings preferred; finite numbers are coerced.** Write `value` and typography `size` as strings with units (`"16px"`, `"#5b95ff"`, `"clamp(32px, 5vw, 64px)"`); numbers (`16` → `"16"`) and numeric `weight`/`lineHeight`/`tracking` are accepted. Items without a usable name or value are ignored.
- **Required fields.** Each item needs a non-empty `name` plus `value` (or `stack`/`size` for families and scale); incomplete items are dropped. Sections are optional; include at least colors and typography.
- **Caps** (trimmed, not rejected): system `name` 60 (default `Design system`), `description` 280; color `name` 48, `role` 72, `value` 80; family `name` 40, `stack` 180; scale `name` 40, `size` 60, `weight`/`lineHeight`/`tracking` 20, `family` 40; spacing, radii, shadows and motion `name` 48, `value` 160.
- **References.** `typography.scale[].family` must equal a `typography.families[].name` exactly. Unknown keys are ignored; invalid JSON (or a non-object root) fails the whole file with an error card.

## tokens.css mapping

Write `:root` custom properties that mirror the JSON names so artifacts can use them directly:

colors → `--color-<name>`; families → `--font-<name>` (stack); scale → `--text-<name>` (size) plus `--text-<name>-weight`, `-line`, `-tracking` when set; spacing → `--space-<name>`; radii → `--radius-<name>`; shadows → `--shadow-<name>`; motion → `--motion-<name>`.

**Naming:** token names become custom property names, so use lowercase kebab-case without spaces or uppercase (`bg-subtle` → `--color-bg-subtle`). Avoid characters outside `[a-z0-9-]`.

**Keep `tokens.css` mirroring `tokens.json`:** every JSON token needs its matching `:root` property with the same value; rename or remove in both. The catalog reads `tokens.json`; artifacts/components style from `tokens.css`. Put fonts/helpers in `tokens.css` only if artifacts need them; never require a build step.

## Workflow

1. When the system is missing or empty, follow **Empty system: ask before creating**: consent, interview if accepted, confirmation, then write. Never write tokens before confirmation.
2. Write `design-system/tokens.json` first, then `design-system/tokens.css`. The plugin polls both files (no build step); Reload re-reads them.
3. When refining, keep token names stable unless asked; update both files together and mention changed values.
4. Artifacts consume the system by linking `../../design-system/tokens.css` from `artifacts/<id>/index.html` (one more `../` per deeper folder) and using its custom properties. `tokens.css` changes reach frames on their next reload, not instantly. If asked to edit an artifact, bump its `rev` in `project.json` when inline values change.
5. Confirm what you wrote and the direction. Do not create revision files, edit `components/` unless asked, or claim changes you did not save.
