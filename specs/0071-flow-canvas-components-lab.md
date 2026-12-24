# 0071 — Flow canvas Components lab (variants and chosen canonical)

- **Status:** verified
- **Milestone:** Flow canvas studio — Components view
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md` (Files, Components lab, Revisions view, Agent skill workflow, Verification), `docs/05-build.md`
- **Preceded by:** spec 0070 (studio chrome + Design system), spec 0068 (surface skills).

## Context

The author asked for a components surface where the Agent produces variants (as when asked for component variants to pick from) and the user chooses one. In the one-plugin, one-workspace model the lab lives beside the design system and canvas: variants link `tokens.css`, the chosen variant becomes the canonical reference for mockups, and everything is snapshotted by the same revisions.

## Scope

### Data

- `flow-canvas/components/index.json` `{ version: 1, components: [{ id, name, description?, chosen, variants: [{ id, label, file }] }] }`; ids are unique kebab-case slugs; `file` must match `components/<component>/<name>.html`. Variant files are complete standalone HTML documents under `components/<component>/`, allowed to link `../../design-system/tokens.css` and `../components.css`, scripts and external fonts allowed by the web-enabled asset CSP.
- `normalizeComponentsIndex` drops malformed components/variants/files, flags files missing from the `flow-canvas/components` listing (size included in the signature), and falls back `chosen` to the first variant when invalid. Read/parse errors keep the raw text so the signature still detects changes.

### Loader and UI

- `loadComponents` mirrors `loadDesignSystem`: guarded re-entry, loading → missing / error / items, renders when active, records `Updated components` when the signature (index text + file listing) changed after a previous load, bumps iframe nonce on change or forced reload, and prunes focused variants that disappeared.
- Components view: header (title, lede, **Ask for a new component**), count chips, card grid. Each card: name, description, `Chosen · <label>` badge, a 190px sandboxed iframe of the focused variant (`allow-scripts`, `referrerpolicy=no-referrer`, `?r=<nonce>&v=<variant>`) or a "Missing variant file" placeholder with the path, variant buttons (✓ on chosen, `aria-pressed` on focused, dashed style when missing), variant count, **Ask for variants**, and primary **Use this variant** (disabled while the focused variant is the chosen one). Clicking a variant only changes the preview focus.
- **Use this variant** (`chooseComponentVariant`): runs in the save queue, re-reads `index.json`, sets only that component's `chosen` on the parsed raw JSON (preserving every other field/component), writes pretty JSON, updates state, records `Chosen variant: <Component> · <Variant>` through `createRevision` (snapshot includes artifacts + design-system + components), sets Saved to `Revision saved`, and shows a toast. Failures flow through the save-queue error toast and leave the card unchanged.
- Empty state (**Ask Agent to create components →**), error card + empty hint, per-card **Ask for variants**, header new-component brief, all via `agent.attachContext` (keys `components` and `component-<id>`; labels `Components` and `Component · <name>`; payload describes files, chosen variant, variant list and design-system availability). Switching views clears the attached context.

### Skill

- `skills/components/SKILL.md`: index shape, variant document rules (standalone HTML, tokens link, shared CSS, fonts/CDN, reduced motion), workflow for first components, "Ask for variants" (3–5 new distinct variants as new files, append entries, preserve existing + `chosen`), refinement rules, never hand-write revisions, never flip `chosen` unless asked. Canvas skill references `components/index.json` / chosen variants.

## Out of scope

- Editing variant markup/styles in the UI, deleting/renaming components from the UI, drag reordering, live hot-reload inside the preview iframe beyond Reload/poll refresh, per-component revision history.

## Verification

- `node --check plugins/flow-canvas/ui/app.js` clean; ids/refs check clean.
- Playwright `flow-canvas-html-smoke.mjs` (fake ACP only): **49/49 passed**, zero page errors. For this slice: **C1** empty components view, count `0 components`, Reload label, active `components` skill; **C2** prompt carries only `--- skill: components ---` plus `[Lantern context attached · Components]`; **C3** two cards with sandboxed iframes where the Button solid variant computes `rgb(91, 149, 255)` background and `999px` radius from the linked `tokens.css`, body `rgb(11, 13, 16)`, chosen badge `Chosen · Solid`, ✓ on Solid, Use disabled for the chosen variant, Input iframe present; **C4** focusing Outline renders the outline button (transparent background, 6px radius) and enables Use; clicking it writes `chosen: "outline"` to `index.json`, keeps Input at `default` and both Button variants, shows `Chosen · Outline`, disables Use, records `Chosen variant: Button · Outline`, and reports Revision saved; **C5** per-card **Ask for variants** attaches `Component · Button` and returning to Canvas restores canvas actions, `2 artifacts` count, `Reload project.json` and the `flow-canvas` skill while clearing the chip; **C6** the chosen-variant revision snapshot includes `components/index.json`, variant HTML files, `design-system/tokens.json`, `tokens.css` and artifact files.
- Screenshot reviewed: `flow-html-08-components.png` (two cards, outline chosen, variant buttons, context chip in transcript, active components skill).
- App code unchanged in this slice (plugin-only, part of 0.2.4): prior `tsc --noEmit` clean, Vitest **184/184**, `cargo test --lib` **68 passed, 3 ignored** remain valid.

## Findings

- Writing `chosen` by re-reading and editing the raw parsed `index.json` preserves any extra fields the Agent added; normalizing first would silently drop them.
- Keeping focused-vs-chosen separate (click only previews, Use persists) lets the user compare variants without recording snapshots on every click, while the chosen badge stays unambiguous.
- `workspace.files` returns recursive `{path,size}`, so including sizes in the components signature catches variant edits without hashing file contents; the nonce is bumped only on changed/forced reloads to avoid periodic iframe flicker.
- The original single-button reference mis-sized the components empty state with a duplicate Ask button in the header and card; the header action is omitted when empty so the primary CTA is unique.
