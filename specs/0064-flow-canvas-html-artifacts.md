# 0064 — Flow canvas HTML artifacts, scoped agent folders and web-enabled assets

- **Status:** verified
- **Milestone:** First-party plugin — free-form HTML artifacts + scoped agent workspace
- **Date:** 2026-12-24
- **Covers:** `docs/08-flow-canvas.md` (plugin truth), `docs/06-plugins.md` (`capabilities.workspace.agentFolder`, `permissions.network: ["*"]`, web-enabled workspace asset CSP), `docs/04-agent.md` (scoped plugin write root), `docs/07-ui.md` (composer workspace meta), `docs/05-build.md`, `PRODUCT.md`, `README.md`, `AGENTS.md`, `specs/README.md`
- **Preceded by:** spec 0062 (multi-provider ACP agents), spec 0063 (public release); Flow canvas built in spec 0057 and authored in spec 0061.

## Context

Flow canvas rendered every “designed” artifact as fixed structured elements on warm paper, with a wireframe → designed stage flip, and the Agent could write anywhere in the granted plugin workspace. That made it a diagram board, not a design surface: real screens need free-form HTML/CSS/JS, external fonts/CDNs and artifact files, and the Agent needed a narrower, predictable write root than the whole granted folder.

The platform already had workspace grants, tokenized read-only asset serving and scoped plugin agent writes, so this increment extends the same contract rather than special-casing Flow canvas in app code: a plugin may scope its Agent chat to one subfolder of its granted workspace, and a network-declaring plugin's workspace HTML assets get a web-enabled CSP. Flow canvas then moves to schema version 2 with HTML artifacts rendered in nested sandboxed iframes, keeps wireframes as the only structured artifacts, snapshots artifact text files with revisions and rewrites its skill around the scoped `flow-canvas/` folder.

Local facts verified while implementing:

- The granted workspace root is still the plugin's own workspace API root (`project.json` is `flow-canvas/project.json` from there); only the plugin-scoped Agent chat receives `<granted>/flow-canvas` as its write root.
- A web-enabled artifact needs scripts, inline styles, fonts and https resources; the existing strict asset CSP (`script-src 'none'`, no network) had to remain the default.
- The old schema (`stage: "wireframe" | "designed"`, `elements` on every artifact) cannot represent HTML source/rev or files, so existing v1 projects and v1 snapshots need explicit cleanup/rejection instead of silent partial migration.

## Scope

### Platform — scoped plugin agent folder

- Manifest `capabilities.workspace` gains optional `agentFolder`: a relative folder path inside the user's granted workspace. Validation matches plugin folder paths: ≤ 120 chars, ≤ 4 safe segments (`[A-Za-z0-9_][A-Za-z0-9._-]{0,63}`), no `..`/`.`/absolute paths/backslashes/NUL; it requires `capabilities.workspace.read` and `capabilities.workspace.write`. It is stored on the parsed workspace capabilities and covered by plugin manifest tests.
- New Rust command `plugin_workspace_agent_root(plugin_id, folder)` resolves the grant, requires a read/write grant, creates missing folders on demand and returns the canonical path after containment/symlink/non-directory checks; the dev bridge mirrors it as `plugin_workspace_agent_root` / `pluginWorkspaceAgentRoot`. Plugin workspace APIs (storage, `workspace.files/readText/writeText`, asset base) are unchanged and stay relative to the granted folder.
- App computes `activePluginWorkspacePath` as the canonical scoped folder when `capabilities.workspace.agentFolder` is declared (null if resolving fails), otherwise the granted folder; that path is passed to `AgentPanel` as the session write root and workspace note. The platform schema is documented in `docs/06-plugins.md`; Flow canvas declares `agentFolder: "flow-canvas"`.

### Platform — network any-host and web-enabled workspace assets

- Manifest `permissions.network` now accepts a `"*"` entry meaning any host; it is normalized as `["*"]` and shown as `Network (any host)` in the permission summary (host list otherwise).
- `plugin_workspace_asset_base(plugin_id, web?)` (Tauri command, bridge and dev mirror) issues a distinct asset token for the web-enabled flag (token hash includes the normal/static vs web distinction) and registers whether that token's root is web-enabled. `RichPluginSurface` calls it with `web: true` when the plugin's manifest declares any network permission.
- Workspace HTML responses use the **web-enabled CSP** only for web-enabled tokens: `sandbox allow-scripts allow-forms allow-popups; default-src 'none'; script-src <scope> 'unsafe-inline' 'unsafe-eval' https:; style-src <scope> 'unsafe-inline' https:; img-src <scope> data: blob: https:; font-src <scope> data: https:; media-src <scope> data: blob: https:; connect-src <scope> https:; frame-src https:; object-src 'none'; base-uri 'none'; form-action <scope> https:`. Plugins without network permission (and non-web asset bases) keep the strict `sandbox; script-src 'none'; connect-src 'none'` CSP. The plugin UI's own sandboxed iframe stays network-free; artifact HTML is rendered in a nested `<iframe sandbox="allow-scripts">`.
- Flow canvas declares `permissions.network: ["*"]` so HTML artifacts may load external fonts/CDNs; plugin version bumps `0.1.0` → `0.2.0`. Contract truth lives in `docs/06-plugins.md`.

### Flow canvas — HTML artifacts and schema v2

- Schema v2 (`flow-canvas/project.json` relative to the granted workspace): `{ version: 2, title, viewMode: "design"|"wireframe", artifacts, links }`. Artifacts carry `id, title, x, y, width, height, type`. Coordinates clamp to −10000..30000; frame bounds are width 160–1600, height 140–1200; presets Desktop 1440×900, Laptop 1280×800, Tablet 768×1024, Mobile 390×844; wireframe defaults 260×300.
- Artifact types: `html` with `source` (entry `.html` inside `artifacts/`, relative to the flow-canvas folder; default `artifacts/<id>/index.html`) and `rev` (non-negative integer bumped on file/source changes); `wireframe` with the existing structured `elements` (kinds `eyebrow|heading|body|button|image|card|caption`, ids unique within artifact, text ≤ 400). Links stay between existing distinct artifact ids, label ≤ 60.
- Canvas authoring from 0061 is kept and adapted: multi-selection, marquee, group drag, arrow nudge, inline-confirmed delete with link cleanup, duplicate with remapped internal links, align/distribute, bring-to-front/send-to-back, rename, four-handle resize, link tool, Reload and 3 s external-edit polling.
- HTML artifacts render their source HTML/CSS/JS in a nested sandboxed iframe inside the artboard frame; the asset URL includes `?rev=<rev>&r=<renderNonce>` so a bumped rev or reload re-fetches. A transparent `.frame-shield` captures select/drag/marquee; the inspector **Interact** toggle (or **Done**; **Escape**) removes the shield for the selected artifact so HTML can be clicked/scrolled. A missing source file shows the **“No HTML yet”** placeholder. Wireframe view shows HTML artifacts as a grayscale **“HTML design · view in Design”** placeholder, never the iframe.
- Wireframe artifacts in Design view keep the **“This artifact is still a wireframe”** CTA, now **“Ask Agent to design →”**, which attaches the wireframe artifact context to the Agent composer without flipping a stage. Element text editing remains available for wireframe artifacts in Wireframe view (revision `Edited <kind> in <title>`); the inspector also offers the HTML frame preset picker (Desktop/Laptop/Tablet/Mobile/Custom).
- **`+ Artifact`:** Wireframe view adds a structured starter wireframe (260×300); Design view adds an empty HTML artifact (1440×900, source `artifacts/<id>/index.html`, rev 0) with the “No HTML yet” placeholder until the Agent writes the file.
- Legacy cleanup: loading a v1 project removes all existing v1 artifacts and links, writes an empty v2 project and records one `Removed legacy artifacts` revision. Old v1 revision snapshots remain on disk but Restore rejects them with “Legacy revisions can't be restored after the HTML artifact upgrade”. No demo artifacts or fixed structured designed renderer remain.
- Send to Agent context: HTML artifact contexts name type, source path (relative to the flow-canvas folder), rev and frame; wireframe contexts keep elements; multi-selection summaries list type/source/elements. Onboarding and Revisions UI copy names `flow-canvas/artifacts/` and notes the confined `flow-canvas/` agent folder.

### Flow canvas — revisions and file snapshots

- Every revision writes `flow-canvas/revisions/<base>.json` metadata `{ at, label, project, files }`. Text files under `flow-canvas/artifacts/` are copied into `flow-canvas/revision-files/<base>/artifacts/...` (≤ 120 files, ≤ 3M characters total; binary/unreadable files skipped); `files` maps `artifacts/...` paths to their copy paths.
- Revision listing reads only direct `flow-canvas/revisions/*.json` files. Restore reads metadata, validates v2, writes copied text files back to `flow-canvas/artifacts/...`, then writes the project and records a new revision `Restored <label>`. Binary assets are not snapshotted and old revision folders are not pruned.

### Flow canvas — skill and agent root

- `plugins/flow-canvas/skills/flow-canvas/SKILL.md` is rewritten: the writable workspace is the granted Flow canvas folder (`project.json` at its root, artifact files under `artifacts/<id>/`); no imposed style/palette/copy tone and full artistic freedom with HTML/CSS/JS and external fonts/CDNs; ask wireframe-first vs full design for new screens (wireframe = structured draft, full design = HTML artifact); for HTML edits write files, bump `rev`, save `project.json` last; selection context means minimal edits in that artifact; never create files outside the flow-canvas folder or hand-create revisions.
- App resolves `capabilities.workspace.agentFolder` via `plugin_workspace_agent_root` and passes the canonical `<granted>/flow-canvas` path as the plugin chat's write root/workspace note. The workspace note and permission policy still allow edits only inside that canonical root. Composer Mode popover meta reads `Writes only inside <last two path segments> · plugin folder`.

## Out of scope

- Rich in-canvas HTML editing, code editing inside the plugin, or element selection inside HTML artifacts (edit files through the Agent/external tools; use Interact only to click/scroll).
- Snapshotting binary assets (images/fonts) into revision-files, pruning old revision folders, or migrating v1 artifacts into v2 (they are cleared and v1 revisions are rejected).
- Structured “designed” wireframe-to-design renderer or stage flip; wireframes stay structured drafts.
- General plugin network access: the network permission only enables the web-enabled workspace asset CSP for artifact HTML; the plugin UI and extension host remain offline, and repository files, shell/web tools and subagents remain denied in plugin chats.
- Online plugin marketplace, cataloguing Flow canvas as a bundled/marketplace plugin, and real-provider automated smoke (the Playwright smoke uses the fake ACP binary).

## Verification

- `npx tsc --noEmit` in `app/` clean.
- `npm test` — Vitest **183/183** across 22 files (includes plugin manifest tests for `agentFolder` validation and `Network (any host)` summary).
- `cargo test --lib` — **68 passed, 3 ignored** (includes the new agent-root creation/containment/symlink unit test and the web-enabled asset CSP test).
- `node --check plugins/flow-canvas/ui/app.js` clean.
- **Playwright `flow-canvas-html-smoke.mjs`** (Vite 5216, fake ACP binary only, fresh fixture repo copy + fresh temp workspace, real `plugins/flow-canvas` folder, 1440×1000): **27/27 passed**, zero page errors. Covers install/detail (any-host network, `flow-canvas/` agent scope, skill), onboarding, empty v2 project + `Initial project` snapshot, `+ Artifact` HTML placeholder, agent-written HTML/CSS + external Google Fonts link, sandboxed iframe with local CSS applied, web-enabled asset CSP headers, revision snapshots containing HTML/CSS copies, Mobile preset resize, Interact preview (shield removed, script click works, Escape restores), Wireframe placeholder, structured wireframe artifact, CTA context without stage flip, wireframe element text edit, Send to Agent context + prompt with skill v0.2.0, scoped `<granted>/flow-canvas` workspace note and Build mode, duplicate/delete, Reload refresh, Restore bringing back project + HTML files, v1 project cleanup (`Removed legacy artifacts`), legacy v1 revision rejection. Screenshots in `TMP/ui-plugins-shots/flow-html-01-empty.png` … `flow-html-06-legacy.png`.

## Findings

- Plugin workspace APIs remain relative to the granted workspace; only the plugin-scoped Agent chat root is narrowed by `agentFolder`. This keeps the plugin's own `flow-canvas/project.json` paths unchanged while the Agent skill addresses the same files relative to its `flow-canvas/` root.
- Asset tokens must distinguish static and web roots because the CSP is selected from the token's root registration; caching/registering one token for both modes would silently drop either the strict or the web CSP.
- Only HTML responses receive the asset CSP; CSS/JS/media siblings are served under MIME/nosniff rules, so the web CSP applies to the document that loads them.
- v1 snapshots stay on disk but cannot be restored as v2; the load-time cleanup clears all v1 artifacts and links instead of trying to reinterpret them as HTML or wireframes.
- Revisions capture text files under `artifacts/` only (≤ 120 files, ≤ 3M characters); binary assets are intentionally outside the revision history.
- The UI plugin surface itself never gets network: the Flow canvas UI stays sandboxed, and only nested artifact iframes receive the web-enabled asset CSP.
