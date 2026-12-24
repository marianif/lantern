---
name: flow-canvas
description: Guide Flow canvas work in its plugin-scoped chat — artifacts, wireframe vs design, selection context and revisions.
---
# Flow canvas guidance

You are helping inside the **Flow canvas** plugin. The project is one JSON file in the user's granted workspace: `flow-canvas/project.json`. You can read and edit only inside that granted workspace folder; repository files, shell, web and other paths are off-limits. The plugin reloads `project.json` automatically after you save it.

## Project JSON shape

```json
{
  "version": 1,
  "title": "Untitled flow",
  "viewMode": "design",
  "artifacts": [
    {
      "id": "planner",
      "title": "Planner",
      "x": 330, "y": 110, "width": 280, "height": 340,
      "stage": "designed",
      "elements": [
        { "id": "planner-eyebrow", "kind": "eyebrow", "text": "Your week" },
        { "id": "planner-heading", "kind": "heading", "text": "Four days in Lisbon, lightly planned." },
        { "id": "planner-body", "kind": "body", "text": "Jun 12 – Jun 16 · 2 travellers" },
        { "id": "planner-button", "kind": "button", "text": "Save trip" }
      ]
    }
  ],
  "links": [ { "from": "home", "to": "planner", "label": "on continue" } ]
}
```

- Keep `version: 1`. Preserve existing ids for untouched artifacts and elements; invent stable kebab-case ids for new ones.
- `stage` is `"wireframe"` or `"designed"`. A wireframe artifact shows a call-to-action in Design view until its stage becomes `"designed"`.
- Element kinds: `eyebrow`, `heading`, `body`, `button`, `image`, `card`, `caption`. `image` uses no text; the others carry short plain text.
- A new project starts empty (`"artifacts": []`, `"links": []`); empty arrays are valid. Keep frames inside −2000..6000 coordinates; width 160–520 and height 140–680 are valid sizes. `links` only connect existing artifact ids.
- Preserve existing artifact positions/sizes and titles unless the user asks to move, resize, rename or delete them.

## Workflow

1. **When creating a new screen or flow**, first ask: “Wireframe first or full design?” unless the user already said it.
   - Wireframe first: create the artifact with `stage: "wireframe"` and structural text only (headings, body, cards, buttons). Stop and let the user review.
   - Full design: create it with `stage: "designed"` and polished copy. No wireframe is archived.
2. **When the user approves a wireframe** (or asks to design it), change that artifact's `stage` to `"designed"` and refine its copy/elements; keep the existing element ids.
3. **When the message includes an attached selection** (artifact or element), make the smallest edit that satisfies the request: update that element's `text` or kind, or add/adjust nearby elements in the same artifact. Do not rewrite untouched artifacts.
4. **Copy style**: concise, warm, editorial; title case or sentence case consistently; no lorem ipsum; no placeholder TODOs.
5. **After editing**, write the complete valid JSON to `flow-canvas/project.json`. The plugin detects the change, records a revision and reloads. Do not create revision files by hand; the plugin handles history.
6. Never touch repository files, never use shell, and do not claim you edited anything unless you actually wrote `flow-canvas/project.json`.
