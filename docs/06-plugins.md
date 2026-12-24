# Lantern — Plugins

Lantern's surfaces live in one plugin registry. Built-in plugins ship with the app, bundled plugins install from the in-app catalogue while the online **marketplace is marked coming soon**, and local plugins install from a folder chosen by the user — as declarative native blocks, as JavaScript that runs in a separate **extension host process**, or as a **UI plugin** whose HTML/JS interface runs in an isolated sandboxed surface inside the workbench stage and which can ship its own agent skill files injected only into its plugin-scoped Agent chat. This file is the truth for the plugin model, lifecycle, page behaviour, extension host contract, sandboxed UI surfaces, plugin skills and the local manifest. Specs `0041` (page + lifecycle), `0042` (extension host) and `0052` (UI plugin surfaces) record the increments.

## Lifecycle: installed is not enabled

| State | In the rail | Open | Available actions |
|---|---|---|---|
| **Not installed** | No | No | **Install** (modal with permissions) |
| **Installed · Enabled** | Yes | Yes | **Disable**, **Uninstall** (third-party only), Update when a newer bundled version exists |
| **Installed · Disabled** | No | No (Open disabled) | **Enable**, **Uninstall** (third-party only); data is kept |
| **Uninstalled** | No | No | Back to Not installed; Install again |

- **Install** creates an installed, enabled record. It never edits the repository.
- **Enable / Disable** is a switch. Disabling hides the rail icon, keeps the plugin in the library with its data and blocks opening it; the detail shows the callout “Installed, but disabled.” and an Enable primary action.
- **Uninstall** is a separate destructive action for third-party plugins only. Its modal states what is removed (library, rail, local plugin data; repository files untouched) and adds “If you only want to hide it for now, switch it off instead”. Bundled plugins can be installed again. A local plugin's folder on disk is left where it is.
- **Built-in plugins** are always installed. They have the same Enabled switch, can be disabled (rail icon hidden, active surface falls back to the Plugins page with that built-in's detail open), have **no Uninstall** anywhere and their detail says “Ships with Lantern · always installed · can’t be uninstalled”.
- If the active plugin surface is disabled or uninstalled, or an active built-in is disabled, the workbench falls back to the Plugins page (`view = 'plugins'`) with that entity's detail open. The same normalization runs when persisted state restores a disabled built-in.

## Registry

- **Built-ins** (`BUILTIN_PLUGINS` in `app/src/model/plugins.ts`): `system` (System map: overview, area, flow, stop, blast views), `files` (Files), `git` (changes, history views), `coverage` (one built-in named **Coverage & syllabus** that owns the Coverage dashboard, Syllabus, chapters and tours as a single rail section). Each carries name, icon, role, description, “What it adds” rows, owning view and rail group.
- **Bundled catalogue** (`BUNDLED_CATALOG`): plugins that ship with the app and can be installed before the online marketplace is connected. Current entry: **Spec visualizer 1.0.0** (Docs, repository read only). The marketplace is labelled **coming soon** in the interface (sidebar chip “Soon”, eyebrow chip “Marketplace · coming soon”) and Discover states plainly that the online marketplace isn’t connected yet.
- **Local plugins**: installed from a folder containing `plugin.json`. A local plugin is **declarative** (its `blocks` render natively), **code-bearing** (its `entry` JavaScript file runs in the extension host process) or a **UI plugin** (its `ui` HTML entry and sibling assets run inside an isolated, sandboxed `iframe` surface on a dedicated origin, optionally with declared `capabilities` for storage and a user-granted workspace folder, `skills` files and plugin-scoped Agent chats). The workbench WebView never shares its origin or Tauri APIs with plugin code.

## Persistence and state

- `PluginsState = { builtins: Record<BuiltinPluginId, boolean>; installed: InstalledPlugin[] }` lives in `AppState.plugins` (local app state, per machine, not per repository). Tauri stores it as opaque `plugins` JSON in `state.json` (`#[serde(default)]`); the browser preview keeps it in localStorage. `normalizePluginsState` fills defaults and drops malformed or reserved records on load.
- `InstalledPlugin`: `{ id, version, enabled, source: 'bundled' | 'local', installedAt, path?, manifest? }`. Bundled records resolve their definition from the catalogue; local records keep the validated manifest snapshot so they work after a restart.
- Navigation history is part of `NavLocation` and stored per rail section (`model/navHistory.ts`; spec 0044): `pluginTab` (`discover` | `installed` | `updates` | `local`), `pluginDetail` (entity id or null) and `activePluginId` (plugin surface). `navKey` keys `plugins|tab|detail` and `plugin|activePluginId`; Back labels name the destination inside Plugins & Marketplace (Marketplace, Installed, Updates, Local plugins, plugin/built-in name). Plugins & Marketplace and every plugin surface (`plugin:<id>`) are their own rail sections, so Back never crosses to or from another rail item.

## Extension host process

Code-bearing local plugins never run in the workbench WebView. Each surface invocation spawns a fresh **extension host process** and talks to it over stdio.

- **Same executable, host mode**: `main.rs` checks for `--plugin-host` before Tauri starts; in that mode the binary runs `plugin_host::run_from_stdio()` (read one JSON request from stdin, write one JSON response to stdout, exit) with no window and no app state. `plugin_host::run_surface_process` spawns `current_exe()` with `--plugin-host`.
- **Runtime and limits**: QuickJS via `rquickjs 0.15` pinned in `Cargo.toml`; 32 MB memory limit, 256 KB stack, deadline interrupt at 2,500 ms by default (request may set 50–10,000 ms); the parent waits up to 4,500 ms and kills the child if it does not answer. Request and output are capped (plugin entry ≤ 256 KB; host stdout read ≤ 4 MB; host stderr is discarded).
- **Request** (`HostRequest`): `{ pluginDir, entry, repoPath, repoName, repoFiles, timeoutMs }`. Both directories are resolved/canonicalized on the Rust side before spawning; the entry must be a single `.js`/`.mjs`/`.cjs` file name.
- **Plugin contract** (`main.js`): evaluated as a script with a CommonJS-style `module`/`exports`; it must export `module.exports = { surface(context) { ... } }`. `surface` is synchronous and returns a native-block document (`{ title, lede, stats?, sections: [{ heading, rows: [{ ref?, title, status?, text, file? }] }] }`). No `require`, imports, timers, `fetch`, filesystem or process APIs are available.
- **Context and read API**: `context = { repoName, files }` where `files` is the repository's tracked file list (relative paths). `lang.tern.readFile(relativePath)` returns the UTF-8 text of a tracked file, read-only: only paths present in `repoFiles` are allowed, the path is normalized (no absolute paths, no `..`), the real path must stay under the repository root, files are capped at 1 MB, binary/NUL files are rejected, and errors are thrown as ordinary JS errors the plugin can catch. Nothing outside the tracked files can be reached.
- **Errors**: plugin exceptions, syntax errors, timeouts, missing exports and non-serializable results come back as `{ ok: false, error }` with a plain message (truncated to 400 characters); a host crash or timeout in the parent returns a plain error instead of breaking the workbench.
- **Tauri command**: `run_local_plugin_surface(plugin_dir, entry, repo_path, repo_files, repo_name)` runs the spawn on a blocking worker and returns `{ ok, document?, error? }`. The frontend sanitizes any returned document with `normalizeHostDocument` (title required, lede ≤ 600, ≤ 12 sections, ≤ 40 rows per section with non-empty title + text, ≤ 6 stats, string caps, `file` must be a safe relative path) before rendering.
- **Browser preview (dev bridge)**: `scripts/dev-bridge.ts` mirrors `run_local_plugin_surface` with Node's `vm.runInNewContext` and the same wrapper, context, `lang.tern.readFile` guards and timeout; only the `lang` object is exposed to the sandbox. This is what the Vite preview and Playwright smoke exercise; the desktop app uses the QuickJS host process.
- **UI**: `LocalPluginSurface` shows “Running <entry> in the extension host…”, renders the returned document as native blocks, or shows “The plugin stopped” with the error message and a **Try again** button. The surface eyebrow and sidebar mark `Extension host`; the plugin detail shows `Runtime: Extension host` and the local callout explains that the entry runs in a separate extension host process with read-only access to tracked repository files.

## Sandboxed UI plugin surfaces

A local plugin can ship its own interface instead of returning native blocks. Lantern serves the plugin's static bundle from a dedicated origin and embeds it in an `iframe` that occupies the stage area between the native rail/sidebar and the Agent dock.

- **Manifest**: `ui` is a relative HTML path inside the plugin folder (≤ 120 characters, at most 4 segments, each `[A-Za-z0-9_][A-Za-z0-9._-]{0,63}`, ending in `.html`, e.g. `ui/index.html`). `ui` and `entry` are mutually exclusive; `blocks` may accompany `ui` as fallback/detail metadata, and at least one of `blocks`, `entry` or `ui` is required. Local manifests persist through the regular validated snapshot; `localPluginKind` returns `ui` | `entry` | `blocks`.
- **Serving (desktop)**: `plugin_ui.rs` validates the path, canonicalizes the plugin folder and the entry (the real file must stay under the plugin folder, be a file and ≤ 2 MB), derives a stable token from `sha256(canonicalRoot + NUL + ui)` and returns `lantern-plugin://localhost/<token>/<entryName>` (Windows: `http://lantern-plugin.localhost/...`) from the Tauri command `prepare_local_plugin_ui(plugin_dir, ui)`. Only the folder containing the HTML entry is served. The `lantern-plugin` custom scheme is registered with `register_uri_scheme_protocol`; the handler accepts GET/HEAD, percent-decodes each path segment and rejects empty/`.`/`..`/slash/backslash/NUL segments, resolves and re-checks canonical paths (symlinks leaving the UI folder are refused), caps files at 2 MB and serves common MIME types with `X-Content-Type-Options: nosniff`, `Cache-Control: no-store` and `Access-Control-Allow-Origin: *` (so relative ES modules work from an opaque sandbox origin). Unknown tokens return 404, bad paths 400, escapes 403, oversized files 413 as plain text.
- **CSP**: every HTML response carries `default-src 'none'`; `script-src`, `style-src`, `img-src` and `font-src` are scoped to the plugin's own token namespace (`lantern-plugin://localhost/<token>/`; in dev `http://<host>/__lantern-plugin-ui/<token>/`); `'unsafe-inline'` is allowed only for styles; `connect-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`. `frame-src` allows only the workspace asset namespace (`lantern-asset:` on desktop; `http://<host>/__lantern-plugin-assets/` in dev) so a UI plugin can embed read-only artifact preview iframes (spec 0053); those documents carry their own asset CSP: the strict `sandbox; script-src 'none'` policy by default, or the web-enabled policy described under “Asset preview protocol” when the plugin declares `permissions.network` (spec 0064). Inline `<script>` tags and inline event handlers are blocked: UI plugins load external JS files from their own bundle. The plugin's own surface has no network reachable; only a network-declaring plugin's embedded workspace artifact frames may load https resources under the web-enabled asset CSP.
- **Browser preview (dev bridge)**: `prepare_local_plugin_ui` and the Vite middleware under `/__lantern-plugin-ui/<token>/...` mirror the Rust rules, MIME types, headers, token map and CSP (with the dev host and path prefix). Files are served untransformed (no Vite module rewriting); the same fixture plugin runs in the browser smoke and in the desktop protocol handler.
- **Embedding**: `RichPluginSurface` (`components/RichPluginSurface.tsx`) calls `prepareLocalPluginUi`, then renders `<iframe class="pg-ui-frame" sandbox="allow-scripts" referrerPolicy="no-referrer">` and fills the stage (the native top bar, rail, sidebar and Agent dock stay around it). `sandbox="allow-scripts"` deliberately omits `allow-same-origin`, forms, popups and top navigation, so the document has an opaque origin and no access to the workbench DOM, storage or Tauri `invoke`. While preparing or before the plugin reports ready, a full-stage overlay shows “Starting <name>…”; if the entry is missing, preparation fails or the plugin does not report ready within 9 seconds, the stage shows “The plugin interface could not start”, the plain error message and a **Try again** button. The iframe is unmounted in the error state. Switching rail sections unmounts the plugin UI; mounting again reloads it from the manifest and whatever state the plugin persists for itself (persistence capabilities are a later slice).
- **postMessage bridge**: plugins talk to the host with `window.parent.postMessage(..., '*')` because the sandbox origin is opaque. Plugin → host messages: `{ source: 'lantern-plugin', type: 'ready' }` and `{ source: 'lantern-plugin', type: 'request', id, method, params? }` (non-negative integer `id`, method string ≤ 80 chars). Host → plugin messages: `{ source: 'lantern-host', type: 'init', pluginId, ui }` posted on iframe load, and `{ source: 'lantern-host', type: 'response', id, ok, result? | error? }`. The host accepts a message only when `event.source` is the current iframe's `contentWindow` and the message passes `parsePluginUiMessage`; foreign or malformed messages are ignored.
- **Methods**: `surface.setTitle({ title })` — whitespace-collapsed, 1–60 characters; updates the native top-bar plugin breadcrumb through `onSurfaceTitle` (falling back to the manifest name) and answers `ok: true, result: null`; invalid titles and unknown methods answer `ok: false, error`. `ready` flips the overlay off. The App resets the dynamic title when the active plugin changes and when the surface unmounts. Plugin storage and workspace methods were added in spec 0053 (below); agent context is a later slice.
- **UI copy**: plugin detail Runtime is `Sandboxed UI`; the local callout, permissions fine print and Review card say the interface runs in a sandboxed surface with no network access; the plugin surface sidebar ends with “Custom interface · sandboxed surface · no network · `ui/index.html`”; the Add local plugin modal, Local plugins lede/callout mention UI entries; the install modal fine print (`cannot edit repository files or run commands`) still applies. The surface's own bundle has no network; nested workspace asset frames follow the workspace asset CSP described below.

## Plugin capabilities: storage, workspace and asset previews

A UI plugin can declare real runtime capabilities in `plugin.json`; the host bridge refuses undeclared calls with a plain error and the plugin detail shows what is granted.

```json
"capabilities": {
  "storage": true,
  "workspace": { "read": true, "write": true, "agentFolder": "flow-canvas" }
}
```

- **Manifest**: `capabilities` is optional (absent → all false). `storage` and `agent` must be boolean; `workspace` must be an object with boolean `read`/`write`; `write` requires `read`. `workspace.agentFolder` is an optional relative folder path inside the granted workspace (≤ 120 characters, at most 4 segments matching `[A-Za-z0-9_][A-Za-z0-9._-]{0,63}`, no absolute paths, backslashes, NUL, `.` or `..`; requires `read` and `write`), e.g. `"flow-canvas"`; it narrows where the plugin's Agent chat may write without changing plugin workspace APIs. `permissionSummary` includes `Plugin data`, `Folder read` / `Folder read/write` and `Agent context`; the detail Permissions list shows rows for declared storage, folder access and agent context (no duplicate storage row when the legacy `permissions.storage` flag is also set).
- **Storage** (`plugin_data.rs`, commands `plugin_storage_get/set/delete/list/clear`): a per-plugin JSON object persisted at `<app data>/plugin-data/storage/<pluginId>.json` with atomic writes. Limits: key 1–128 characters without control characters, value ≤ 256 KB, at most 200 keys, everything serialized ≤ 1 MB. Bridge methods: `storage.get { key } → { found, value }`, `storage.set { key, value }`, `storage.delete { key }`, `storage.list → string[]`. Storage is host-owned, survives disabling/restarts and is deleted on uninstall/clear; it is scoped per plugin, not per repository.
- **Workspace grants** (`plugin_workspace_info/grant/revoke`): host-owned `<app data>/plugin-data/grants.json` maps plugin ids to one canonical folder path plus a write flag. Grants are created only through an explicit user folder choice; plugins never pass an absolute path. The plugin calls `workspace.pick { write?: boolean }` (host opens the native folder picker; in the browser preview a prompt stands in) or the user grants/revokes/changes the folder from the plugin detail **Plugin access** card. If `write` is requested the manifest must declare it; otherwise only a read-only grant is stored. The plugin never receives the absolute path — `workspace.status → { granted, missing, name, read, write, assetBaseUrl }`. Missing folders report `granted: false, missing: true`. Revoking removes the grant and invalidates the asset token.
- **Agent folder (spec 0064):** when `capabilities.workspace.agentFolder` is declared, Tauri command `plugin_workspace_agent_root(plugin_id, folder)` (bridge helper `pluginWorkspaceAgentRoot`, dev bridge mirror) resolves the plugin's grant, requires a read/write grant, validates the relative folder path (≤ 4 safe segments, no `..`/absolute/backslash/NUL), creates missing folders on demand and returns the canonical path after containment, non-directory and symlink-escape checks. App uses that canonical folder as the plugin chat's write root when it exists; plugin workspace APIs above remain relative to the granted folder. Flow canvas declares `agentFolder: "flow-canvas"`.
- **Workspace file methods** (host re-reads the grant on every call):
  - `workspace.files { subpath? } → { files: [{ path, size }], truncated }` — recursive scan under the grant or subpath, sorted, up to 5000 files / depth 8; skips dot entries, `node_modules` and symlinks.
  - `workspace.readText { path } → { text }` — relative path under the grant only, real path checked, file ≤ 1 MB, UTF-8 without NUL/binary.
  - `workspace.writeText { path, text }` — requires a read/write grant, relative path under the grant, creates parent folders inside the grant, real-path checks against symlink escapes, ≤ 1 MB, atomic temp+rename.
  - `workspace.assetBase → { baseUrl }` — same URL as `workspace.status.assetBaseUrl`.
- **Asset preview protocol** (`plugin_data.rs`, custom scheme `lantern-asset`): `plugin_workspace_asset_base(plugin_id, web?)` (called by the host when the plugin asks for status/pick/assetBase; `web` defaults false) returns `lantern-asset://localhost/<token>/` (Windows `http://lantern-asset.localhost/<token>/`), token = first 16 bytes of `sha256("asset\0" + pluginId + NUL + canonicalRoot + NUL + ("web" | "static"))` hex; the dev bridge returns `/__lantern-plugin-assets/<token>/`. Static and web-enabled roots register distinct tokens and remember the `web` flag. `RichPluginSurface` passes `web: true` when the manifest's `permissions.network` is non-empty (for example `["*"]`). The protocol serves GET/HEAD files from the granted root only: per-segment decoding, `.`/`..`/slash/backslash/NUL rejected, canonical real path must stay under the root, symlinks escaping are refused, files ≤ 4 MB, MIME types, `nosniff`, `no-store`, `ACAO *`. HTML responses add `Content-Security-Policy`: **strict default** (non-web tokens and plugins without network permission): `sandbox; default-src 'none'; style-src <scope> 'unsafe-inline'; img-src <scope> data: blob:; font-src <scope> data:; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'` — artifact scripts and network are blocked even if the embedding plugin forgets its own iframe sandbox; **web-enabled** (web tokens): `sandbox allow-scripts allow-forms allow-popups; default-src 'none'; script-src <scope> 'unsafe-inline' 'unsafe-eval' https:; style-src <scope> 'unsafe-inline' https:; img-src <scope> data: blob: https:; font-src <scope> data: https:; media-src <scope> data: blob: https:; connect-src <scope> https:; frame-src https:; object-src 'none'; base-uri 'none'; form-action <scope> https:` — external fonts/CDNs, scripts and fetches work while the document stays sandboxed on an opaque origin. The dev middleware under `/__lantern-plugin-assets/<token>/...` mirrors the same rules and CSP selection. Flow canvas is the first plugin using the web-enabled token for its HTML artifact frames (`docs/08-flow-canvas.md`).
- **UI**: the plugin detail adds a **Plugin access** card for local plugins declaring these capabilities: storage usage (key count) with **Clear data**, and workspace state with **Grant folder…** / **Revoke** (granting uses native folder picker; write flag = manifest `workspace.write`). `RichPluginSurface` enforces declared capabilities before touching host commands; uninstall runs `plugin_data_clear` to remove storage and grants.
- **Dev bridge parity**: `scripts/dev-bridge.ts` implements the same storage quotas, grants file, workspace guards, asset token map and middleware under `.lantern-dev-plugin-data/`; commands route through `pluginCommandDev`. `.lantern-dev-*/` and `.lantern-dev-*.json` are git-ignored.

## Agent context bridge

A UI plugin with `capabilities.agent: true` can attach a selection from its own surface to the native Agent composer; the user still writes and sends the message. This slice is context sharing only; file editing is governed separately by “Scoped agent writes” (only inside a granted writable workspace) and shell/web/subagent stay disabled.

- **Bridge methods**: `agent.attachContext { key?, label, text }` and `agent.clearContext {}`. Undeclared capability → `ok: false` with “This plugin did not declare agent context access.” The label is whitespace-collapsed and must be 1–80 characters; text must be a non-empty string and is clipped to 6,000 characters by `makeAgentAttachment`. The attachment key is `plugin:<pluginId>:<sanitized key or label>` so it cannot collide with repository context keys. Key/label/text validation errors return `ok: false`.
- **Host behaviour**: `RichPluginSurface` calls the App callback; App stores the plugin attachment as the current `agentAttachment` while the plugin surface is active, opens the Agent dock, increments the focus signal so `AgentPanel` attaches the context chip and focuses the composer. The existing composer chip shows `⌖ Context · <label>`, and the next prompt uses the existing context block: `[Lantern context attached · <label>] ... [End attached context]`. The user transcript shows the context label on the user turn. A later `agent.attachContext` replaces the attached plugin chip.
- **Clearing**: `agent.clearContext` clears the plugin attachment and emits a clear signal; `AgentPanel` removes the attached chip only when its key starts with that plugin's prefix. Leaving the plugin surface (unmount) also clears the plugin attachment and chip. Repository-originated attachments are untouched.
- **UI**: the plugin detail Permissions list shows “Shares context with the Agent” (you still write and send the message yourself) and the **Plugin access** card shows an informational **Agent context** row for agent-only capabilities; the sidebar still shows the sandboxed surface note.
- **Not included**: the plugin cannot make the agent write files or call plugin methods; writes are possible only through the separate “Scoped agent writes” permission path described above.

## Scoped agent writes

A plugin-scoped Agent chat whose active plugin has a declared workspace write capability AND an active read/write workspace grant may edit files only inside its canonical write root: the granted folder, or the plugin's declared `capabilities.workspace.agentFolder` subfolder created and resolved by the host (spec 0064). Repository chats, read-only grants and ungranted plugin chats stay read-only.

- **Host grants per session**: App fetches `pluginWorkspaceInfo(pluginId)` while the plugin surface is open. When `granted && write`, it passes `threadWorkspacePath` to `AgentPanel`; if the manifest declares `capabilities.workspace.agentFolder`, App first resolves it with `pluginWorkspaceAgentRoot(pluginId, folder)` (host command `plugin_workspace_agent_root`, dev bridge mirror; canonical `<granted>/<agentFolder>` created on demand) and passes that scoped folder instead of the full grant. When the session id or path changes, `AgentPanel` calls `agent_set_session_grants(repoPath, sessionId, roots)` (empty list clears) and then syncs the ACP session mode (`build` when a writable workspace is granted and Build is selected, otherwise `plan`); Build is enabled only with a grant, defaults on when the grant appears and falls back to Plan when it is revoked. Switching scopes/unmount cancels and clears the old session's grants. An in-surface `workspace.pick` notifies App through `onWorkspaceChanged` to refetch. Read-only grants (`write: false`), plugins without `capabilities.workspace.write` or a failed scoped-folder resolution never pass a path.
- **Host prompt note**: when a writable path is active, `buildAgentPrompt(text, attachment, preamble, workspaceRoot)` adds a trusted block before the question: `[Lantern granted plugin workspace · writable]`, “Edits are allowed only inside this folder:”, the absolute canonical folder (the scoped `<granted>/<agentFolder>` folder when declared), “Do not edit repository files or any other path.”, `[End workspace access]`.
- **Provider permissions (spec 0062)**: the interactive ACP runtime uses the selected provider: OpenCode starts with `AGENT_PERMISSIONS_JSON`: `edit` = `ask`, `external_directory` = `ask`, `shell` / `webfetch` / `websearch` / `subagent` = `deny`; Codex stays in provider `read-only`; Claude maps Plan to `plan` and Build to `default` (always ask). Other read-only sessions (reading, narration, one-shot ask) stay read-only (OpenCode keeps `READ_ONLY_PERMISSIONS_JSON`). The host permission policy requires logical Build mode and canonical grant targets for edits, so plugin Build stays limited to the granted folder for all providers. The dev bridge uses the same split (`ACP_INTERACTIVE_PERMISSIONS` vs `ACP_READ_ONLY_PERMISSIONS`).
- **Permission policy** (Rust `acp.rs` `permission_policy(params, allowed_roots, repo_root)` and dev mirror): read/search/think remain allowed. `edit` is allowed only when the request session has at least one canonical granted root and every target path in `toolCall.locations[].path` (or `rawInput.filePath/filepath/path/file` fallback) resolves inside a granted root. Relative targets resolve against the repository cwd first; then the path is resolved through its longest existing ancestor with OS semantics (symlinks, `..`), so paths leaving the root, dot-dot traversals, symlink escapes and dangling symlinks are refused. All other kinds and every edit without a matching grant are rejected with `read-only phase: <kind> request rejected`; allowed plugin edits report `allowed edit inside the granted plugin workspace: <kind>`. `agent_set_session_grants` validates the repo/session, canonicalizes up to 4 existing folders and stores them per session on the ACP runtime (cleared for empty roots); dev bridge mirrors the command/runtime map.
- **UI**: with a writable path the composer Mode control reads `Build` (popover: Plan read-only, Build enabled, note naming the writable root, with the Build meta `Writes only inside <last two path segments> · plugin folder`) and the hint reads “build · edits only in granted workspace · shell/web tools disabled”; selecting Plan shows “plan · read-only · shell/edit/web tools disabled” while keeping the grant. Without a write grant Mode reads `Plan`, the Build option is disabled with a grant hint, and the hint stays “read-only · shell/edit/web tools disabled”. The empty state explains the boundary, an allowed edit permission row reads `Write allowed in granted plugin workspace` (denied rows remain `Read-only · write blocked`).
- **Boundary**: no shell, no web, no subagent, no repository writes. Revoking the grant or leaving the plugin clears the session's granted roots and returns it to Plan; reopening returns to read-only. `agent_set_config` rejects `mode: build` unless the session holds a grant, and rejects unknown modes; skills/context/plugin code cannot grant edit permissions.

## Plugin skills and scoped Agent chats

A local plugin can ship Markdown skill files following the `SKILL.md` format. They are injected only into that plugin's own Agent conversation; repository chats and other plugins never receive them.

- **Manifest**: top-level `skills` optional array of 1–8 relative `.md` paths inside the plugin folder (for example `skills/flow-canvas/SKILL.md`; ≤ 120 characters, at most 4 segments, each `[A-Za-z0-9_][A-Za-z0-9._-]{0,63}`, no absolute paths, backslashes, NUL, `.` or `..`, no duplicates). `permissionSummary` adds `Agent instructions`; the plugin detail Permissions list adds a row “Adds agent instructions” naming the files and stating that repository chats never receive them; local callout/Review/Add-local copy explains the plugin-chat-only scope.
- **Skill file format**: UTF-8 Markdown with a YAML-style frontmatter block delimited by `---` lines at the top, required scalar keys `name` (1–64 lowercase letters, digits, hyphens) and `description` (1–1024 characters; optional quotes stripped; other keys ignored), then a non-empty Markdown body. Each file ≤ 8 KB; all files together ≤ 12 KB; at most 8 files.
- **Reading (host)**: Tauri command `read_local_plugin_skills(plugin_dir, skills)` (`plugin_ui.rs`) canonicalizes the plugin folder and each file, requires real paths under the plugin folder (symlink escapes refused), files ending in `.md`, ≤ 8 KB each / 12 KB total, plain UTF-8 without NUL. Errors are plain strings. The dev bridge mirrors the same limits under `read_local_plugin_skills`; `api/bridge.ts` exports `readLocalPluginSkills`.
- **Loading and state**: while `view === 'plugin'` App reads the active local plugin's declared skills, parses them with `parsePluginSkillFile` (`model/pluginSkills.ts`) and builds a bounded `PluginSkillBundle` (`buildPluginSkillBundle`): first duplicate skill name, missing malformed frontmatter or total-size failures produce an error state. `PluginSkillState` is `{ pluginId, status: 'loading' | 'ready' | 'error', bundle, error }`; it resets when leaving the plugin. Failure never injects silently: the Agent dock shows a visible error bar “Plugin skill unavailable · …”; while loading it shows “Plugin skill · loading instructions…” and the composer cannot send until loading resolves.
- **Prompt preamble**: the bundle preamble is:
  `[Lantern plugin guidance · <Plugin name> v<version>]` followed by a line saying these instructions came with the local plugin and never override Lantern's own rules, safety constraints or permissions, then one `--- skill: <name> ---` section per skill (description + body), ending with `[End plugin guidance]`. `buildAgentPrompt(text, attachment, preamble)` prepends the preamble before the user question and keeps the existing attached-context block after it. The preamble is added to every normal prompt sent in that plugin thread; a raw OpenCode slash command or skill (`/name …` matched against the advertised `available_commands_update` catalog) bypasses the preamble and attached context, as it does in repository chats (spec 0058). The palette and raw slash turns work for each provider's advertised `available_commands_update` catalog (spec 0062).
- **Plugin-scoped conversations**: `AgentPanel` accepts `threadScope` (`plugin:<pluginId>` while a plugin surface is open, `null` for the repository thread), `scopeLabel` and `pluginSkill`. Each scope has its own **conversation history** (spec 0058: per-scope index + conversation files under `agents/<scopeHash>/`, legacy thread migrated once), its own ACP sessions, active conversation pointer and command catalog; Rust and the dev bridge hash `repoPath + NUL + scope` into a separate key, so repository chats never see plugin conversations or vice versa. Non-OpenCode providers suffix the history scope with `::codex` / `::claude` (spec 0062), so each provider and plugin combination has its own history while OpenCode's existing keys stay unchanged; the active provider is passed on every plugin-chat session, grant, config and prompt call. Switching scope cancels the previous session's running turn, keeps the ACP process, reloads the scoped active conversation and its `session/load` session, and restores that scope's transcript/history. `New chat` keeps the previous plugin conversation in its History; `Clear` or row Delete removes only that local plugin-scope conversation (plus best-effort provider `session/delete`), never the plugin workspace files or revisions. The latest transcript is flushed on scope change/unmount even before the 280 ms debounce fires. The `/` Commands & skills palette works identically in plugin and repository chats.
- **Dock UI**: a plugin-scoped chat shows a scope chip “<plugin> chat” in the agent header, the skill bar “<plugin> skill · injected in this plugin chat” with `v<version>` meta, and a composer skill chip “◆ <plugin> skill”; the empty state says “Work on <plugin> with the Agent” and explains the skill/read-only boundary; the composer placeholder becomes “Ask about <plugin>…”. Repository chats show none of these.
- **Isolation proof**: repository prompts never contain the guidance preamble; plugin prompts do; plugin chats do not show the repository transcript and vice versa; switching scopes persists separate thread files; missing or invalid skill files disable injection and show the error bar. Skills cannot change permissions; edits are governed only by “Scoped agent writes”.

## Plugins & Marketplace page (`view === 'plugins'`)

- **Sidebar**: Marketplace (puzzle icon, **Soon** chip, title “Marketplace — coming soon”), Installed (count = third-party installed + four built-ins), Updates (count when > 0), Local plugins, category filters, preview/trust note (“… Marketplace is coming soon.”), `Add local plugin…`.
- **Discover**: eyebrow chip “Marketplace · coming soon”, featured bundled plugin (Install / Open / Enable by state), search, category chips, empty state with Clear filters, and the callout “**Marketplace · coming soon.** The online marketplace isn’t connected yet — Spec visualizer ships with Lantern for now and installs like a marketplace plugin will. Local plugins can be added from a folder in Local plugins.” Search matches name, tagline, author and category.
- **Installed library**: groups **From the marketplace**, **Local plugins**, **Built in**. Rows carry an Enabled/Disabled chip, name (opens detail), tagline, meta, and actions: Update (bundled version differs), Open (disabled when off), Enabled switch, Uninstall (third-party only, trash button). Built-in rows show “Built-in · always installed · can’t be uninstalled”, Open and the switch, never Uninstall. Group headers: “From the marketplace”, “Local plugins”, “Built in · Can be disabled · not uninstalled · 4 surfaces”.
- **Updates**: lists installed bundled plugins whose catalogue version is newer than the installed one; otherwise “You’re up to date”.
- **Local plugins**: trust callout (“Local plugins are not reviewed…” — manifest blocks render natively, entries run in the separate extension host process and UI entries run in a sandboxed surface with no network access), Add local plugin, installed local list or empty state.
- **Detail** (plugin): identity with state chip; Install, or Update / Open / Enable; disabled callout; local callout with folder path and runtime sentence; What it adds; Permissions (repository, storage, network hosts or `Network (any host)`, plus an explicit “No network access” row when no host is declared) and the fine print “Plugins can’t edit repository files or run commands.” plus the local/extension-host sentence; Details (version, source: Bundled with Lantern / Local folder, Runtime: Sandboxed UI / Extension host / Manifest blocks / Lantern, plugin ID), Manage (Enabled switch; version/update row or Folder + Reload; Uninstall…), Plugin access card for declared storage/workspace capabilities (Clear data; workspace Grant folder/Change/Revoke) and Review cards.
- **Detail** (built-in): Built-in · first-party identity, state chip, Open (disabled when off), info or disabled callout, What it adds, Permissions & limits, Details (Ships with Lantern, Built-in · first-party, Uninstall: Not available, Network: None) and Manage (Enabled switch + “Built-in plugins can be disabled, not uninstalled.”).

## Plugin surface (`view === 'plugin'`)

- Opening an enabled installed plugin makes its rail icon active and shows `PluginSurfaceStage` in the stage and `PluginSurfaceSidebar` in the left sidebar. Breadcrumb root is the plugin name (it is its own rail section); there is no cross-section Back to Marketplace or Plugins & Marketplace.
- **Spec visualizer** (bundled): reads `specs/*.md` and `docs/adr/*.md` from the current repository snapshot, excluding `README.md` and `TEMPLATE.md` (up to 8 specs, 6 ADRs, newest first), through the existing read-only `read_repo_file` bridge. For each document it extracts the first `# ` heading as title, a `Status:` line (maps verified, accepted, in progress/active, pending/draft/proposed, superseded, rejected; otherwise first words) and the first substantive paragraph as a plain-language summary (max 160 characters), dropping metadata lines and code fences. The surface renders stats (specs, ADRs), sections **In force** and **Decisions**, native rows with status chips and **Open file**, which opens the markdown in the Files view. Empty state: “No specs or ADRs found” (looks in `specs/` and `docs/adr/`); error state when files cannot be read.
- **Declarative local plugins**: render the `blocks` document from their manifest (title, lede, stats if any, sections and rows) with the same native-blocks renderer; eyebrow shows “Local · unreviewed” and the sidebar note says “Native blocks · rendered by Lantern · local plugin, unreviewed”.
- **Code-bearing local plugins** (`entry` in the manifest): render whatever the extension host returns through `lang.tern.readFile`, with the loading / error / Try again states described above; the sidebar adds “Runs in the extension host · entry `main.js` · read-only tracked files”.
- **UI plugins** (`ui` in the manifest): render `RichPluginSurface` full-bleed inside the stage — the plugin's own HTML/JS interface in the sandboxed iframe with the postMessage bridge and loading/timeout/error states described under “Sandboxed UI plugin surfaces”; the native breadcrumb shows the plugin name or the title set via `surface.setTitle`; the sidebar adds “Custom interface · sandboxed surface · no network · `ui/index.html`”.

## Dialogs

- **Install modal**: plugin identity, “It will be able to” permission rows, explicit “No network access” row when applicable, fine print that installing adds it to your library and you can disable or uninstall it at any time, and that it cannot edit repository files or run commands. Buttons: Cancel / Install plugin. No inline install confirmation.
- **Uninstall modal**: title “Uninstall <name>?”, identity, copy about library/rail/local plugin data, repository files untouched, the switch-off hint, Cancel / Uninstall plugin (danger).
- **Add local plugin modal**: folder path field (plus native `Choose folder…` in the desktop app), manifest errors shown inline (invalid JSON, missing fields, reserved id, empty blocks without an entry or ui, invalid ui path, ui + entry together, folder/manifest missing, > 64 KB), trust callout (“Local plugins are not reviewed. Declared blocks are rendered natively; a JavaScript entry runs in the extension host with read-only access to tracked repository files; a UI entry runs in a sandboxed surface with no network access…”), Cancel / Add plugin. Opened from Settings it sits above the Settings modal and returns to Settings after add or cancel.

## Local plugin manifest (`plugin.json`)

Declarative form (inline blocks):

```json
{
  "id": "course-notes",
  "name": "Course notes",
  "version": "0.1.0",
  "author": "You",
  "category": "Study",
  "icon": "book",
  "tagline": "Private notes pinned to chapters, kept on this Mac.",
  "description": "A local plugin loaded from a folder on this Mac.",
  "permissions": { "repository": true, "storage": false, "network": [] },
  "blocks": {
    "title": "Course notes",
    "lede": "Your notes, pinned to the pages where you wrote them.",
    "sections": [
      { "heading": "Recent notes", "rows": [
        { "ref": "Chapter 03", "title": "Ready check", "status": "Verified", "text": "A match waits for every invited player before the first turn." }
      ] }
    ]
  }
}
```

Code-bearing form (`entry` instead of, or in addition to, `blocks`):

```json
{
  "id": "spec-stats",
  "name": "Spec stats",
  "version": "0.2.0",
  "category": "Docs",
  "icon": "code",
  "tagline": "Counts specs and ADRs by reading the repository inside the extension host.",
  "permissions": { "repository": true, "storage": false, "network": [] },
  "entry": "main.js"
}
```

```js
// main.js — runs in the extension host process, not in the WebView
module.exports = {
  surface(context) {
    const specs = context.files.filter((path) => /^specs\/[^/]+\.md$/.test(path));
    const rows = specs.slice(0, 5).map((path) => ({
      ref: path,
      title: path,
      status: 'Read',
      text: 'Read ' + lang.tern.readFile(path).length + ' characters in the extension host.',
    }));
    return {
      title: 'Spec stats',
      lede: 'Computed from ' + context.repoName + ' (' + context.files.length + ' tracked files).',
      stats: [[String(specs.length), 'specs']],
      sections: [{ heading: 'Read from the repository', rows }],
    };
  },
};
```

- `id`: 2–48 lowercase letters, digits or hyphens; built-in ids (`system`, `files`, `git`, `coverage`) and bundled ids (`spec-visualizer`) are reserved. `name` ≤ 60, `version` default `0.1.0`, `author` default `You`, `category` one of `Reading`, `Visual`, `Docs`, `Study`, `Utility`, `icon` one of the manifest icon list (fallback `fileText`), `tagline` ≤ 140, `description` ≤ 600 (defaults to tagline).
- `permissions`: `repository` (default true), `storage` (default false), `network` (up to 5 entries, lowercase; valid host names deduplicated, or a single `"*"` for any host, which normalizes to `["*"]`). `permissionSummary` renders hosts as `Network (<hosts>)` and the wildcard as `Network (any host)`. Network is declared metadata except that a non-empty network list makes a UI plugin's workspace asset frames use the web-enabled CSP (spec 0064, see “Asset preview protocol”); the plugin's own UI bundle and the extension host stay offline. `repository` and `storage` permissions remain declarative: the extension host only offers the read-only `lang.tern.readFile` over tracked repository files, real storage comes from `capabilities.storage` (and the bundled Spec visualizer uses the existing read-only repo bridge).
UI form (interface bundle under `ui/`; `ui` and `entry` are mutually exclusive):

```json
{
  "id": "flow-canvas",
  "name": "Flow canvas",
  "version": "0.2.0",
  "category": "Visual",
  "icon": "flow",
  "tagline": "Arrange real HTML screens on an infinite canvas, from wireframe to design.",
  "permissions": { "repository": false, "storage": true, "network": ["*"] },
  "capabilities": { "storage": true, "workspace": { "read": true, "write": true, "agentFolder": "flow-canvas" }, "agent": true },
  "ui": "ui/index.html",
  "skills": ["skills/flow-canvas/SKILL.md"]
}
```

The HTML entry loads its own external JS/CSS (inline scripts are blocked by CSP) and talks to the host via the postMessage bridge described above.

- `entry` optional: a single file name ending in `.js`, `.mjs` or `.cjs` (no folders or `..`), ≤ 256 KB, read from the plugin folder. `ui` optional: relative HTML entry path as above; it cannot be combined with `entry`. `capabilities` optional: `{ storage?: boolean, workspace?: { read?: boolean, write?: boolean, agentFolder?: string }, agent?: boolean }` as described under “Plugin capabilities” and “Agent context bridge” (`write` requires `read`; `agentFolder` requires both and restricts the plugin Agent chat's write root; absent means all false; enforced by the UI host bridge). `skills` optional: 1–8 relative `.md` paths in SKILL.md format, injected only into the plugin's Agent chat; see “Plugin skills and scoped Agent chats”. Without `entry` or `ui`, `blocks` is required (title, lede, 1–6 sections, 1–12 rows each with title + text, optional `ref`, `status`, `file`); with `entry` or `ui`, `blocks` is optional and used as a fallback definition.
- The manifest is capped at 64 KB and read only from `<folder>/plugin.json` by the Tauri command `read_local_plugin_manifest` (dev bridge mirrors it). The folder is never copied and nothing from an opened repository is ever loaded as a plugin.

## Rail, Settings and palette

- **Rail**: built-in icons render only while enabled in the top group — System map, Files, Git (working-tree badge) and Coverage & syllabus (one icon for the Coverage dashboard + Syllabus + chapters + tours); enabled installed plugin surfaces follow after a hairline using their icon; the puzzle button opens Plugins & Marketplace (Discover root) at the bottom; Settings is always last. Each rail item is a section with its own history; the Plugins rail click resets to Discover.
- **Settings › Plugins** (top of the right column, above Code map): third-party rows with source/version/disabled suffix, update chip and Enabled switch; sublabel “Built-in · can be disabled, not uninstalled”; the four built-ins with switches only; actions `Add local plugin…` and `Open Plugins & Marketplace` (closes Settings and opens the page). Empty third-party line: “No third-party plugins yet. Add a local plugin or open Plugins & Marketplace.” No browse, permissions or uninstall in Settings.
- **Palette**: “Plugins & Marketplace” (`goto-plugins`).

## Out of scope (pending)

- Online marketplace site/backend, catalogue feed, publishing/review flow and real downloads or updates.
- Persistent long-lived extension host and module loading/async plugin APIs (current host is one process per invocation, synchronous CommonJS-style entry with `lang.tern.readFile`).
- Plugin platform slices still pending: general plugin network access beyond the web-enabled workspace asset CSP (plugin UI bundles and extension host stay offline), a persistent host, bundling reference plugins into the catalogue, and the online marketplace.
- **Reference plugin:** **Flow canvas** in `plugins/flow-canvas/` is built only on the public plugin contract above (UI surface, storage prefs, workspace project + revisions and artifact text-file snapshots, agent context, plugin chat skill, scoped agent write with `agentFolder: "flow-canvas"`, and web-enabled workspace asset frames through `permissions.network: ["*"]`). See `docs/08-flow-canvas.md`.
- Richer Spec visualizer features (PRODUCT.md and other docs, supersession chains, links to areas/files/commits, agent summaries) remain the pending “Spec visualizer” evolution beyond the bundled plugin delivered here.