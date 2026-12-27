# 0099 — Flow canvas 0.2.9: readable wireframe cards

- **Status:** verified
- **Milestone:** Flow canvas 0.2.9 — readable wireframe cards
- **Date:** 2026-12-27
- **Covers:** `docs/08-flow-canvas.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md`
- **Executor:** human
- **Next step:** done — verified locally (plugin 0.2.9, smoke 20/20); no follow-up queued

## Goal

Replace the grayscale bar wireframes of Flow canvas with readable, structured wireframe cards in the dark, blue-accented visual language of the reference study — real text, nested panels and columns, key–value rows and action links — so a wireframe is understood at a glance.

## Scope

- **Schema (backward-compatible extension of the v2 wireframe artifact):** keep the seven leaf kinds (`eyebrow`, `heading`, `body`, `button`, `image`, `card`, `caption`, `text ≤ 400`) and add:
  - `panel` — bordered surface container with optional `text` label, `tone: "accent"` highlight, and nested `children` (rendered as a vertical stack);
  - `row` — horizontal column container with nested `children` (each child shares the width equally);
  - `kv` — key–value row with `label` (≤ 80 chars, uppercase key) and `text` (description);
  - `link` — blue text action with a trailing arrow (label in `text`);
  - optional `align: "left" | "right" | "center"` on text-bearing leaves (eyebrow, heading, body, caption, button, link, kv);
  - `tone: "accent"` on `panel`/`card` for selected or active blocks.
  - Normalization: nested element ids stay unique across the whole artifact (same kebab rules), container `children` recurse up to 4 levels and 12 children per container (and a bounded total element count), unknown kinds fall back to `body`, invalid text/align/tone/label values trim or drop, and an invalid nested element shape/id still rejects the project with a clear message like today.
- **Renderer (`plugins/flow-canvas/ui/app.js`, `style.css`):** render every element's real text in a dark card style — near-black surfaces on the plugin tokens, hairline borders, small radii, blue uppercase eyebrow, white heading, readable muted body, blue filled button, raised card, dark media placeholder, key–value rows, link with arrow, quiet caption; nested panel/row layout; blue outline on `.el.selected`; empty text falls back to a subtle placeholder bar. Restyle the Wireframe-view HTML stand-in (`.wire-html`) in the same dark language with the “HTML design · view in Design” note. Keep starter (`+ Artifact` in Wireframe view) five elements and texts, keep `.wire-page`, `.el`, `[data-element-id]`, `[data-kind]`, `wf-<kind>` hooks, zoom/fit/selection/canvas drag/link behavior.
- **Nested editing & context:** element lookup, selection validation, inspector element count, text edit (`Apply text`), wireframe signature and Agent context listings work recursively (indented element list in context).
- **Skill (`plugins/flow-canvas/skills/flow-canvas/SKILL.md`):** document the added kinds/fields and the readable card style with a compact richer example; keep all skill files within the 8 KB per-file cap (trim wording if needed).
- **Version & docs:** patch bump `plugins/flow-canvas/plugin.json` 0.2.8 → 0.2.9; update `docs/08-flow-canvas.md` (schema, limits, Wireframe view/card style, files, verification), `docs/06-plugins.md`, `docs/05-build.md`, root `README.md`; update `EXPECTED_VERSION` in `app/src/model/flowCanvasPlugin.test.ts`; `specs/README.md` index/coverage rows.
- **Tests:** keep `smoke:flow` green through the preserved DOM hooks; add smoke coverage for a nested card wireframe if practical (nested panel/row/kv/link rendered with real text and nested element selection).

## Out of scope

- Changing HTML artifact rendering, device shell, preview overlay, design system/components views, revisions, links, save/conflict logic.
- Adding UI controls to insert/reorder/delete wireframe elements (agents and `project.json` still author the structure; text editing stays).
- App version bump, plugin release zip, site deploy, or editing verified specs.

## Contract delta

- Wireframe artifact `elements` gains the optional shapes above (`panel`/`row` with `children`, `kv` with `label`, `link`, optional `align`, optional `tone`) while existing flat wireframes stay valid and readable.
- Flow canvas plugin version 0.2.9; docs and skill describe the new schema and style.

## Approach

- Extend the wireframe helpers in `app.js`: recursive normalizer, element finder/counter, recursive signature, recursive HTML builder and recursive context lines; update the few flat `artifact.elements` call sites.
- Replace the grayscale CSS block with the dark readable component styles (token-based, container-relative type so 260×300 and larger frames stay legible) and the restyled `.wire-html` stand-in.
- Update the flow-canvas skill and docs, bump the plugin version and test constant.
- Verify with unit/static checks, the browser smoke and review screenshots of a rich wireframe at default and larger frames.

## Tasks

- [x] T1 Extend wireframe normalization and helpers (nested panel/row/kv/link, align, tone, recursive selection/signature/context).
- [x] T2 Implement the readable dark wireframe renderer and CSS (real text, nested panels/rows, kv rows, link, HTML stand-in).
- [x] T3 Update skill, plugin version 0.2.9, tests and docs.
- [x] T4 Run typecheck, Vitest, build, `smoke:flow`, review screenshots, update verification numbers and fold back.

## Verification

```bash
node --check plugins/flow-canvas/ui/app.js
(cd app && npx tsc --noEmit)
(cd app && npx vitest run src/model/flowCanvasPlugin.test.ts src/model/pluginSkills.test.ts)
(cd app && npm run build)
```

Manual/browser gate: `NODE_PATH=$(npm root -g) npm run smoke:flow` from `app/` plus reviewed screenshots of a rich wireframe card in Wireframe view.

Verified locally (27 Dec 2026): `node --check` OK on `ui/app.js` and the smoke; `npx tsc --noEmit` clean; Vitest **286/286 across 31 files**; `npm run build` OK; `npm run smoke:flow` **20/20** (new nested rich-card step included); screenshots of the rich card reviewed — dark page, readable eyebrow/heading/body, nested panels with an accent panel, rows, kv rows, blue button and link.

## Findings

- The wireframe page is its own dark surface (`#0b0d11`) and scales type with the frame width through `.artboard.wire { container-type: inline-size }` + `font-size: clamp(10px, 3.5cqi, 13px)` (em-based sizes inside), so 260×300 starters stay legible and 520–680 px rich cards match the dark card study.
- Schema limits: 11 kinds (`eyebrow`, `heading`, `body`, `button`, `image`, `card`, `caption`, `panel`, `row`, `kv`, `link`), nesting to 4 levels, 12 children per container, 120 elements per artifact, `label` ≤ 80, `text` ≤ 400; invalid nested shape/id rejects the project, unknown kind becomes `body`, over-limit elements reject, excess children/depth are ignored.
- Nested selection works through the existing `[data-element-id]` closest lookup; inspector element count, `Apply text`, signature and Agent context lines are recursive (context lines are indented). `kv` edits its value text in the inspector; `label` is file-authored.
- The flow-canvas skill stays within the 8 KB cap (8182 bytes after condensing older wording); the smoke fixture swaps in a single rich card for a readable screenshot and restores the original project afterwards.

## Open questions

## Runs