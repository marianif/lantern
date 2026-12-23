# 0057 — Flow canvas reference plugin

- **Status:** verified
- **Milestone:** First real plugin built on the public plugin contract
- **Date:** 2026-12-23
- **Covers:** `docs/08-flow-canvas.md` (plugin files, project schema, canvas/editing, revisions, agent loop, boundaries), `docs/06-plugins.md`, `docs/05-build.md`, `PRODUCT.md`, `README.md`, `AGENTS.md`, `specs/README.md`
- **Preceded by:** specs 0052–0056 (plugin platform: UI surfaces, storage/workspace/assets, agent context, skills + scoped chats, scoped agent writes).

## Context

With the platform complete the first product plugin can be built using only public capabilities, proving the contract end to end: own sandboxed UI surface in the center stage, storage prefs, workspace project with revisions, plugin skill in its scoped Agent chat, selection context and scoped agent write. The result is Flow canvas in `plugins/flow-canvas/` — installed as a local plugin for now (marketplace/bundling still pending). No app code is special-cased for it.

## Scope

### Plugin package (`plugins/flow-canvas/`)
- `plugin.json`: id `flow-canvas`, version 0.1.0, category Visual, icon `flow`, `capabilities: { storage: true, workspace: { read: true, write: true }, agent: true }`, `skills: ["skills/flow-canvas/SKILL.md"]`, `ui: "ui/index.html"`, adds rows; no network/repository permissions.
- `ui/index.html` + `ui/style.css` + `ui/app.js`: self-contained vanilla UI (no external assets, all dynamic project text escaped). Surface fills the stage between the native sidebar and Agent dock with its own toolbar, canvas, inspector, revisions view and onboarding.
- `skills/flow-canvas/SKILL.md`: `name: flow-canvas`; defines project JSON schema, element kinds, frame copy style, “ask wireframe first or full design” workflow, approving wireframes (stage → designed), using attached selection context for minimal edits, writing only `flow-canvas/project.json` and never touching repository/shell/network.

### Workspace project and history
- Workspace requires a read/write grant. Project at `flow-canvas/project.json`; schema v1 validated by `normalizeProject`: unique kebab artifact/element ids, clamped frame geometry (180–380 × 160–520), element kinds `eyebrow|heading|body|button|image|card|caption`, stage `wireframe|designed`, links only between existing distinct artifacts (deduped), text caps, unknown kinds fallback to `body`. Invalid JSON/schema pops an error toast keeping the last good project; initial load failure shows an onboarding error card with Reload/Choose folder.
- Fresh workspace seeds **Summer app** with designed artifacts Home, Planner, Trip detail at x 40/330/680, links home→planner and planner→trip, and writes `Initial project` snapshot.
- Revisions: every revisioned action writes `flow-canvas/revisions/<padded timestamp>-<seq>-<slug>.json` containing `{ at, label, project }`. Events: Initial project, Edited <kind> in <title>, Added New screen N, Designed New screen N, Linked A → B, Moved <title>, External update (3 s poll), Reloaded project.json (button), Restored <label>, View toggles saved without revision. Restore reads a snapshot, validates it, writes project, and creates a new revision (history never rewritten).
- Plugin storage `prefs` stores viewport `{ x, y, zoom }` debounced 350 ms; restored on load.
- External edits (e.g. the agent writing `project.json` via scoped write) are detected by a 3 s poll and by Reload; skips while dragging or editing inspector text; invalid text is remembered to avoid repeated error spam; valid edits update the canvas and create a revision.

### Canvas, editing and agent loop
- Toolbar: artifact count, Canvas | Revisions, Design | Wireframe, saved status, + Artifact, Link, Reload.
- Infinite dotted canvas with pan (background drag/wheel), ctrl/meta-wheel zoom (30–180 %), zoom buttons and Fit; viewport transformations apply to artboard geometry; label strips drag artifacts (label-positioned, records Moved revision).
- Rendering: Design view renders structured elements on warm paper, or a “This artifact is still a wireframe” CTA with **Design from wireframe →** for wireframe-stage artifacts; Wireframe view renders grayscale placeholders for all artifacts and labels designed ones “wireframe reference”. Links are curved SVG arrows with markers and labels. New artifacts start as wireframe when Wireframe view is active, otherwise designed; placed to the right and fit into view.
- Selection: clicking an element selects it (design or wireframe view; CTA-only frames select artifact), clicking card background selects artifact; inspector shows kind/id/mode, text textarea + Apply text (saves Edited revision), Send to Agent. Artifact selection shows overview and Send artifact to Agent. × clears selection.
- Send to Agent calls `agent.attachContext` with tailored labels (`Planner · Design › Heading`, `Planner · Designed`) and factual context (project title, project path, canvas view, artifact id/stage/frame, element id/kind/text or artifact elements/links). The host opens/focuses the dock and shows the chip; the chat is plugin-scoped with the Flow canvas skill bar/chip; prompts include skill preamble, writable-workspace note and attached context.
- Link tool: click Link, source artifact, target artifact; adds link and saves Linked revision; draws extra wire.
- Revisions view: newest 16 snapshots loaded by reading `workspace.files` + snapshot JSON, showing label/time/artifact count/file and Restore; Refresh button; empty/loading states.
- Onboarding covers not granted, read-only grant, missing folder, load error; Choose folder calls `workspace.pick { write: true }`; no project access before a writable grant.
- Agent loop end to end: the skill tells the agent to write `flow-canvas/project.json` inside the granted workspace; the platform's scoped edit permission allows that; the plugin reloads and records the change. Tested in smoke with an external file write + Reload (and prompt inspection through the fake ACP), not with a live model.

### Boundaries (v1)
- Text inspector only (no color/type/spacing controls), single selection, no UI delete/reorder for elements or links, drag by label only (no resize), no HTML artifact files/asset preview usage (structured elements rendered by the plugin itself), newest 16 revisions shown without pruning old files. All documented in `docs/08-flow-canvas.md`.

## Verification

- **New Playwright `flow-canvas-smoke.mjs`** (Vite 5216, fake ACP binary only, fresh repo fixture, fresh temp workspace, plugin installed from the real `plugins/flow-canvas` folder, 1440×1000): **20/20 passed**, only the expected generic resource console entry; zero page errors. Checks: install from folder + detail capabilities/skill disclosure; onboarding before grant; folder pick seeds `project.json` + 3 artifacts + initial revision; design frames, 2 wires, zoom label; select Planner heading → inspector; Send to Agent → native chip `Planner · Design › Heading` + Flow canvas scope/skill bar; sent prompt contains Flow canvas skill preamble (wireframe/design workflow, project path), writable-workspace note with exact path, and attached element context; Apply text rewrites project.json and adds revision; Wireframe toggle shows placeholders/labels; new artifact in Wireframe is wireframe stage; Design view shows CTA; Design from wireframe flips stage + revision; Link tool adds third link and wire; external edit to `project.json` + Reload updates canvas and adds Reloaded revision; Revisions view lists snapshots; Restore reverts canvas and records a new Restored revision; leaving and reopening reloads project from workspace. Screenshots `TMP/ui-plugins-shots/flow-01-canvas.png`, `flow-02-wireframe.png`, `flow-03-designed.png`, `flow-04-revisions.png`, `flow-05-agent-context.png`.
- **App unchanged:** `npx tsc --noEmit` clean; `npm test` **169 passed across 22 files**; `npm run build` identical JS **756.56 kB** (gzip 212.28) / CSS **219.58 kB** (gzip 33.94); no Rust/app source changed in this slice so earlier cargo/tauri gates remain valid.
- Platform regressions from 0052–0056 were green after 0056; this slice adds only `plugins/flow-canvas/` files and docs.
- **Real OpenCode caveat:** the smoke uses the fake ACP for prompts/skills/context; agent edits are simulated by writing `project.json` from the test and triggering Reload. The skill is written for real OpenCode usage but a live-model end-to-end run (DeepSeek V4.1 Flash 1214 or a free model, never Kimi) and packaged-desktop click-through remain manual follow-ups.

## Findings

- **2026-12-23 — The platform was sufficient.** The plugin required no app-side special cases: sandboxed surface, storage, workspace read/write, agent context, plugin-scoped skill and scoped write all compose. The only app-side work was the platform slices already delivered.
- **2026-12-23 — Project JSON in the workspace is the sync point.** Keeping the canvas project as a validated JSON file in the granted workspace means the agent and plugin edit the same source of truth through separate capabilities (agent via scoped edit permission; plugin via workspace RPC). Poll + Reload handle external changes; plugin-side validation protects the UI from malformed agent output.
- **2026-12-23 — Revisions are snapshots in the workspace.** Snapshot files avoid storage-quota pressure and are portable; restore validation + new-revision rule keeps history append-only. Revision filenames encode time/sequence/label for listing without another index file.
- **2026-12-23 — Wireframe is a stage, not a second document.** Shared elements plus `stage` per artifact and a global view toggle gives the wireframe-first workflow (including direct full-design artifacts and archived reference wireframes) without duplicating structure.
- **2026-12-23 — Onboarding is part of the contract.** Requiring a write grant before touching anything keeps the plugin honest; folder-pick refreshes both plugin state and the host AgentPanel workspace grants through the host's onWorkspaceChanged callback.
- **2026-12-23 — Test model rule.** All automated checks used the fake ACP binary (zero paid model calls). Any manual/live verification must use OpenCode Go / DeepSeek V4.1 Flash 1214 or a free model, never Kimi.
