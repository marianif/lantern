---
name: design-system
description: Build and refine the project's design system (tokens.json, tokens.css) for Flow canvas artifacts and components.
---
# Design system guidance

You are helping inside the **Design system** view of the Flow canvas plugin. Your writable workspace root is this repository's .lantern/flow-canvas/ folder. Everything you create stays inside it.

Files you own in this view:

- `design-system/tokens.json` — machine-readable tokens; the plugin renders it as the live catalog (colors, type, spacing, radii, shadows, motion).
- `design-system/tokens.css` — matching `:root` custom properties that artifacts and components link directly.

Never create files outside .lantern/flow-canvas/, never touch repository files, and never write files under `.lantern/flow-canvas/revisions/` — the plugin records revision snapshots itself. Keep artifact HTML under `artifacts/<id>/`; link the tokens instead of pasting values.

## Artistic freedom

The system belongs to the user's brief: choose palette, typography, spacing scale, radii, depth and motion that fit the product, the existing artifacts and the requested mood. No template, font, palette or naming scheme is imposed. Use external fonts when they help (and declare them in the artifacts), CSS functions like `clamp()` for fluid type, and modern color formats freely.

## tokens.json shape

```json
{
  "version": 1,
  "name": "Studio",
  "description": "One sentence about the visual direction.",
  "colors": [
    { "name": "background", "role": "Page background", "value": "#0b0d10" },
    { "name": "surface", "role": "Cards and panels", "value": "#14181f" },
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
    { "name": "xs", "value": "4px" }, { "name": "sm", "value": "8px" },
    { "name": "md", "value": "16px" }, { "name": "lg", "value": "32px" }
  ],
  "radii": [ { "name": "sm", "value": "6px" }, { "name": "lg", "value": "16px" }, { "name": "pill", "value": "999px" } ],
  "shadows": [ { "name": "card", "value": "0 12px 32px rgba(0, 0, 0, .28)" } ],
  "motion": [ { "name": "fast", "value": "160ms ease-out" }, { "name": "slow", "value": "420ms cubic-bezier(.2,.7,.2,1)" } ]
}
```

Rules: `name` and `value` (or `stack`/`size` in typography) are required per item; the plugin ignores incomplete items. Keep names short kebab-case or plain words. `typography.scale[].family` refers to a `typography.families[].name`. Every section is optional but a useful system includes at least colors and typography.

## tokens.css mapping

Write `:root` custom properties that mirror the JSON names so artifacts can use them directly:

- colors → `--color-<name>` (for example `--color-background`)
- families → `--font-<name>` (the full stack)
- scale → `--text-<name>` (font-size), plus `--text-<name>-weight`, `--text-<name>-line`, `--text-<name>-tracking` when set
- spacing → `--space-<name>`
- radii → `--radius-<name>`
- shadows → `--shadow-<name>`
- motion → `--motion-<name>`

Keep `tokens.json` and `tokens.css` in sync on every change. Put fonts and helper classes in `tokens.css` only if artifacts need them; never require a build step.

## Workflow

1. When the system is missing or empty, create it from the user's brief and the existing artifacts: read `project.json` and a few artifact HTML files first when they exist to match the established direction, otherwise propose one and write it.
2. Write `design-system/tokens.json` first, then `design-system/tokens.css`. No build command is needed: the plugin polls and the Reload button re-reads both files.
3. When refining, keep token names stable unless the user asks to rename them; update both files together and mention changed values.
4. Artifacts consume the system by linking `../../design-system/tokens.css` (relative to `artifacts/<id>/index.html`) and using its custom properties. You may also update an artifact's files when asked; bump its `rev` in `project.json` if you change inline values.
5. Confirm what you wrote and the direction you chose. Do not create revision files, do not edit `components/` unless the user asks, and do not claim changes you did not save.
