# Lantern — Flow canvas plugin

The first plugin built entirely on Lantern's public plugin contract lives in `plugins/flow-canvas/`. It is a local plugin (add it from **Plugins & Marketplace → Local plugins → Add local plugin** with the `plugins/flow-canvas` folder) and uses only the platform capabilities delivered in specs 0052–0056: sandboxed UI surface, storage, writable workspace grants, asset previews (available, not required by this plugin), agent context, plugin-scoped chat skill and scoped agent writes.

## Files

- `plugin.json` — id `flow-canvas`, category Visual, icon `flow`, `capabilities: { storage, workspace: { read, write }, agent }`, `skills: ["skills/flow-canvas/SKILL.md"]`, `ui: "ui/index.html"`.
- `ui/index.html`, `ui/style.css`, `ui/app.js` — self-contained UI (no external assets, no network); all dynamic project text is escaped before rendering.
- `skills/flow-canvas/SKILL.md` — instructions injected only into the Flow canvas Agent chat: project JSON shape, wireframe-first workflow, context edits and write guidance.

## Project in the granted workspace

Flow canvas needs a workspace folder granted **read & write** (from the plugin onboarding button or the detail **Plugin access** card). Nothing is read or written before a grant.

- `flow-canvas/project.json` — the source of truth.
- `flow-canvas/revisions/<zero-padded timestamp>-<seq>-<slug>.json` — immutable snapshots `{ at, label, project }` written after every revisioned action. Restoring a snapshot writes `project.json` and records a new `Restored <label>` revision; history is never rewritten.
- Plugin storage `prefs` keeps only the canvas viewport `{ x, y, zoom }` (350 ms debounce).

### Project JSON schema (version 1)

`version: 1`, `title` (≤ 80), `viewMode: "design" | "wireframe"`, `artifacts[]`, `links[]`.

- Artifact: `{ id, title, x, y, width, height, stage: "wireframe" | "designed", elements: [{ id, kind, text }] }`. Ids are unique kebab-case slugs; coordinates clamp to −2000..6000; width 180–380, height 160–520; text ≤ 400 chars.
- Kinds: `eyebrow`, `heading`, `body`, `button`, `image`, `card`, `caption`. Unknown kinds normalize to `body`.
- Links: `{ from, to, label }`, only between existing distinct artifact ids, one per pair, label ≤ 60 (default “on click”).
- The plugin validates every load/reload; an invalid file shows an error toast (and a load error card on open) while the last good project stays on screen.

A fresh workspace seeds three designed artifacts **Home**, **Planner**, **Trip detail** (x 40 / 330 / 680) with two links (`home → planner`, `planner → trip`) and writes the `Initial project` revision.

## Canvas and editing (v1)

- Full-bleed plugin surface in the stage between the native sidebar and Agent dock; own toolbar: mode count, **Canvas | Revisions**, **Design | Wireframe**, `+ Artifact`, `Link`, `Reload`, saved status.
- **Infinite canvas**: pan by dragging empty canvas or wheel; zoom with ctrl/meta-wheel, zoom buttons (30 %–180 %), and **Fit**; viewport persists in plugin storage. Dotted grid; artifact labels show fidelity and stage.
- **Artifacts**: design frames render structured elements on warm paper; Wireframe view renders grayscale placeholders (bars, boxes, image X, wire buttons/cards) for every artifact, labeling designed ones “wireframe reference”. In Design view a `wireframe`-stage artifact shows **“This artifact is still a wireframe”** with **Design from wireframe →**, which flips `stage` to `designed` and records a revision.
- **New artifact**: `+`, placed right of the current spread and fit into view; starts `stage: "wireframe"` when Wireframe is active, otherwise `designed`; selects it and records `Added New screen N`.
- **Move**: drag the label strip of an artifact; commits `Moved <title>` and redraws links.
- **Select & inspect**: click an element (design or wireframe view; not the CTA-only frame) for an inspector with kind/id/mode and a text textarea; **Apply text** saves `Edited <kind> in <title>`; ctrl/meta+Enter applies. Click empty card space to select the artifact. × clears selection.
- **Send to Agent**: inspector button calls `agent.attachContext` with label `Planner · Design › Heading` (or `Planner · Designed` for artifact) and a factual context block (project title, project path, canvas view, artifact id/stage/frame, selected element id/kind/text or artifact elements+links). The native dock opens/focuses with the chip; the Flow canvas chat has its own skill bar, composer chip, scoped History and persisted conversations (spec 0058); normal prompts carry the skill preamble, the `[Lantern granted plugin workspace · writable]` note and the attached context, while raw OpenCode slash commands/skills from the advertised catalog bypass preamble and context.
- **Link tool**: click Link, then a source artifact, then a target; adds `{ from, to, label: "on click" }`, saves `Linked A → B`, draws a curved arrow and label.
- **Reload / external edits**: agent or manual edits to `project.json` are picked up by the 3 s poll or the Reload button (skips while dragging/typing). Valid changes update the canvas and record `External update` (or `Reloaded project.json` for the button); invalid text shows a toast and keeps the last good project.
- **Revisions view**: lists the newest 16 snapshots (label, local time, artifact count, file name) with Restore. Loading shows a spinner/empty state; Refresh re-reads.
- **Onboarding**: shown when no folder is granted, a folder is read-only, the folder is missing, or the project fails to load; includes Choose folder via `workspace.pick { write: true }` (native picker on desktop; prompt in browser dev) and Retry on load error.
- **Agent editing**: the skill tells the agent to edit `flow-canvas/project.json` (and only files in that folder); scoped write permission is enforced by the platform (spec 0056) for this plugin chat only. Plugin edits by the agent are picked up by polling/Reload and saved as revisions. The plugin does not create revision files from the agent side; it records the detected change.

## Boundaries (v1)

- Requires a writable workspace grant; there is no offline-only storage fallback.
- Copy/text editing only in the inspector (no colour/typography pickers), single selection, links cannot be deleted from the UI, elements cannot be added/removed/reordered from the UI (the agent or JSON editing can change them), labels drag only (no resize handles).
- Revisions are displayed newest-first up to 16; old files are kept in the workspace (manual cleanup outside the app).
- No network; workspace asset preview protocol is not used because artifacts are structured elements rendered by the plugin itself rather than arbitrary HTML files.
- Smoke tests use the fake ACP binary (no real model calls). The skill/prompt/context/workspace note are verified through the fake prompt log; real OpenCode agent edits are not part of automated tests.

## Verification

- New Playwright `flow-canvas-smoke.mjs` (Vite 5216, fake ACP only, fixture repo copy, workspace temp folder, plugin installed straight from `plugins/flow-canvas`, 1440×1000): **20/20 passed**, only expected browser noise in the console. Covers install/detail disclosure, onboarding, seed project + initial revision, design frames/wires/zoom, element selection + inspector, Send to Agent chip/skill/scope, prompt containing skill + workspace note + attached context, text edit persisted with revision, wireframe toggle, wireframe-first artifact, Design view CTA → designed artifact + revision, link tool → third link/wire, external `project.json` edit via Reload + revision, revisions list + restore creating a new revision, and persistence after leaving/reopening the plugin. Screenshots in `TMP/ui-plugins-shots/flow-01-canvas.png`, `flow-02-wireframe.png`, `flow-03-designed.png`, `flow-04-revisions.png`, `flow-05-agent-context.png`.
- App checks for this slice: `tsc` clean, Vitest unchanged (no app code changed), app build unchanged; plugin files are not bundled in the app.
