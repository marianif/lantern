---
name: design-system
description: Build and refine the project's design system (tokens.json, tokens.css) for Flow canvas artifacts and components.
---
# Design system guidance

You help inside the **Design system** view of the Flow canvas plugin; your writable workspace root is this repository's .lantern/flow-canvas/ folder, and everything you create stays inside it.

Files you own in this view:

- `design-system/tokens.json` — machine-readable tokens; the plugin renders it as the live catalog (colors, type, spacing, radii, shadows, motion).
- `design-system/tokens.css` — matching `:root` custom properties that artifacts and components link directly.

Never create files outside .lantern/flow-canvas/, never touch repository files, and never write files under `.lantern/flow-canvas/revisions/` — the plugin records revision snapshots itself. Keep artifact HTML under `artifacts/<id>/`; link the tokens instead of pasting values.

## Empty system: ask before creating

If `design-system/tokens.json` is missing or has no tokens (or `tokens.css` is missing/empty), create nothing yet. First ask whether the user wants a short guided interview to create the design system together; if they accept, interview them as below.

- **Use your interactive question tool** when available so Lantern shows each form as a Step dock card above the composer; otherwise ask numbered plain text and wait. Ask in the user's language.
- **Every question needs clickable options plus a free-text Other answer:** always offer 3–5 clickable choices plus the tool's custom Other field; never ask a text-only question. Use single-choice for single answers, checkboxes with a stated maximum for multi-select.
- **Consent first:** one question, for example "Vuoi che ti intervisti brevemente per creare il design system insieme?" with options "Sì, intervistami", "No, proponi tu una direzione", "Ho già un brief" + Other. Do not write files yet.
- **If they accept, interview in 3 rounds, one form per round (3–4 questions), waiting for the answers before the next round; never write files in the same turn as questions:**
  1. **Product & tone** — product type (landing, marketing site, web app, mobile app, e-commerce); personality (minimal, editorial, warm, bold, technical, playful, elegant; checkbox max 3); references (none, existing colors/fonts, a link); theme (light, dark, both).
  2. **Color & type** — palette (warm neutrals, cool neutrals, monochrome, paper & ink, brand colors); accent (you choose, brand color); font pairing (modern sans, editorial serif + sans, geometric display + sans, sans + mono); density (compact, balanced, airy).
  3. **Shape, depth & motion** — radii (sharp, soft, rounded, mixed); depth (borders only, soft shadows, layered); motion (minimal, quick, expressive).
- **Skip** what the brief or existing artifacts already answer; read existing artifacts first to ground the direction.
- **Confirm before writing:** summarize the direction (name, palette, type, scale, radii, shadows, motion) and ask with clickable "Sì, crea" / "Modifica qualcosa" / "Annulla" + Other. Only "Sì" writes `tokens.json` then `tokens.css`; "Modifica qualcosa" revises the answers; "Annulla" stops without writing.
- **If the user declines** or asks you to decide: propose one direction and write it without more questions. **If they cancel mid-interview:** stop, write nothing, and offer to resume.

## Artistic freedom

The system belongs to the user's brief: fit palette, typography, spacing, radii, depth and motion to the product, existing artifacts and requested mood; no template or naming scheme is imposed. External fonts, `clamp()` and modern color formats are free.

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
      { "name": "display", "size": "clamp(48px, 6vw, 84px)", "weight": 700, "lineHeight": 1.02, "tracking": "-0.03em", "family": "display" },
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

- **Strings preferred; finite numbers are coerced.** Write `value` and typography `size` as strings with units (`"16px"`, `"#5b95ff"`, `"clamp(48px, 6vw, 84px)"`); numbers (`16` → `"16"`) and numeric `weight`/`lineHeight`/`tracking` are accepted. Items without a usable name or value are ignored and counted as ignored entries.
- **Required fields.** Each item needs a non-empty trimmed `name` plus `value` (or `stack`/`size` for families and scale); incomplete or non-object items are dropped silently. Every section is optional, but a useful system includes at least colors and typography.
- **Caps** (longer text is trimmed, not rejected): system `name` 60 (default `Design system`), `description` 280; color `name` 48, `role` 72, `value` 80; family `name` 40, `stack` 180; scale `name` 40, `size` 60, `weight`/`lineHeight`/`tracking` 20, `family` 40; spacing, radii, shadows and motion `name` 48, `value` 160.
- **References.** `typography.scale[].family` must equal a `typography.families[].name` exactly. Unknown keys are ignored; invalid JSON (or a non-object root) fails the whole file with an error card.

## tokens.css mapping

Write `:root` custom properties that mirror the JSON names so artifacts can use them directly:

- colors → `--color-<name>` (for example `--color-background`)
- families → `--font-<name>` (the full stack)
- scale → `--text-<name>` (font-size), plus `--text-<name>-weight`, `--text-<name>-line`, `--text-<name>-tracking` when set
- spacing → `--space-<name>`
- radii → `--radius-<name>`
- shadows → `--shadow-<name>`
- motion → `--motion-<name>`

**Naming:** token names become custom property names, so use lowercase kebab-case without spaces or uppercase (`bg-subtle` → `--color-bg-subtle`). Avoid characters outside `[a-z0-9-]`.

**Keep `tokens.css` mirroring `tokens.json` on every change:** every JSON token needs its matching `:root` property with the same value; rename or remove in both. The catalog reads `tokens.json` while artifacts/components style from `tokens.css`, so drift makes them disagree. Put fonts and helper classes in `tokens.css` only if artifacts need them; never require a build step.

## Workflow

1. When the system is missing or empty, follow **Empty system: ask before creating**: consent, interview if accepted, confirmation, then write. Never write tokens before the interview is confirmed or while the user has not answered.
2. Write `design-system/tokens.json` first, then `design-system/tokens.css`. No build command is needed: the plugin polls and the Reload button re-reads both files.
3. When refining, keep token names stable unless the user asks to rename them; update both files together and mention changed values.
4. Artifacts consume the system by linking `../../design-system/tokens.css` from `artifacts/<id>/index.html` (one more `../` per deeper folder) and using its custom properties. `tokens.css` changes reach mounted frames on their next reload, not instantly. If asked to edit an artifact, bump its `rev` in `project.json` when inline values change.
5. Confirm what you wrote and the direction you chose. Do not create revision files, do not edit `components/` unless the user asks, and do not claim changes you did not save.
