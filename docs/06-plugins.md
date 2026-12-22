# Lantern — Plugins

Lantern's surfaces live in one plugin registry. Built-in plugins ship with the app, bundled plugins install from the in-app catalogue while the online **marketplace is marked coming soon**, and local plugins install from a folder chosen by the user — either as declarative native blocks or as JavaScript that runs in a separate **extension host process**. This file is the truth for the plugin model, lifecycle, page behaviour, extension host contract and the local manifest. Specs `0041` (page + lifecycle) and `0042` (extension host) record the increments.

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
- **Local plugins**: installed from a folder containing `plugin.json`. A local plugin is either **declarative** (its `blocks` render natively) or **code-bearing** (its `entry` JavaScript file runs in the extension host process). No plugin code runs inside the WebView.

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

## Plugins & Marketplace page (`view === 'plugins'`)

- **Sidebar**: Marketplace (puzzle icon, **Soon** chip, title “Marketplace — coming soon”), Installed (count = third-party installed + four built-ins), Updates (count when > 0), Local plugins, category filters, preview/trust note (“… Marketplace is coming soon.”), `Add local plugin…`.
- **Discover**: eyebrow chip “Marketplace · coming soon”, featured bundled plugin (Install / Open / Enable by state), search, category chips, empty state with Clear filters, and the callout “**Marketplace · coming soon.** The online marketplace isn’t connected yet — Spec visualizer ships with Lantern for now and installs like a marketplace plugin will. Local plugins can be added from a folder in Local plugins.” Search matches name, tagline, author and category.
- **Installed library**: groups **From the marketplace**, **Local plugins**, **Built in**. Rows carry an Enabled/Disabled chip, name (opens detail), tagline, meta, and actions: Update (bundled version differs), Open (disabled when off), Enabled switch, Uninstall (third-party only, trash button). Built-in rows show “Built-in · always installed · can’t be uninstalled”, Open and the switch, never Uninstall. Group headers: “From the marketplace”, “Local plugins”, “Built in · Can be disabled · not uninstalled · 4 surfaces”.
- **Updates**: lists installed bundled plugins whose catalogue version is newer than the installed one; otherwise “You’re up to date”.
- **Local plugins**: trust callout (“Local plugins are not reviewed…” — manifest blocks render natively, entries run in the separate extension host process), Add local plugin, installed local list or empty state.
- **Detail** (plugin): identity with state chip; Install, or Update / Open / Enable; disabled callout; local callout with folder path and runtime sentence; What it adds; Permissions (repository, storage, network hosts plus an explicit “No network access” row when no host is declared) and the fine print “Plugins can’t edit repository files or run commands.” plus the local/extension-host sentence; Details (version, source: Bundled with Lantern / Local folder, Runtime: Extension host / Manifest blocks / Lantern, plugin ID), Manage (Enabled switch; version/update row or Folder + Reload; Uninstall…) and Review cards.
- **Detail** (built-in): Built-in · first-party identity, state chip, Open (disabled when off), info or disabled callout, What it adds, Permissions & limits, Details (Ships with Lantern, Built-in · first-party, Uninstall: Not available, Network: None) and Manage (Enabled switch + “Built-in plugins can be disabled, not uninstalled.”).

## Plugin surface (`view === 'plugin'`)

- Opening an enabled installed plugin makes its rail icon active and shows `PluginSurfaceStage` in the stage and `PluginSurfaceSidebar` in the left sidebar. Breadcrumb root is the plugin name (it is its own rail section); there is no cross-section Back to Marketplace or Plugins & Marketplace.
- **Spec visualizer** (bundled): reads `specs/*.md` and `docs/adr/*.md` from the current repository snapshot, excluding `README.md` and `TEMPLATE.md` (up to 8 specs, 6 ADRs, newest first), through the existing read-only `read_repo_file` bridge. For each document it extracts the first `# ` heading as title, a `Status:` line (maps verified, accepted, in progress/active, pending/draft/proposed, superseded, rejected; otherwise first words) and the first substantive paragraph as a plain-language summary (max 160 characters), dropping metadata lines and code fences. The surface renders stats (specs, ADRs), sections **In force** and **Decisions**, native rows with status chips and **Open file**, which opens the markdown in the Files view. Empty state: “No specs or ADRs found” (looks in `specs/` and `docs/adr/`); error state when files cannot be read.
- **Declarative local plugins**: render the `blocks` document from their manifest (title, lede, stats if any, sections and rows) with the same native-blocks renderer; eyebrow shows “Local · unreviewed” and the sidebar note says “Native blocks · rendered by Lantern · local plugin, unreviewed”.
- **Code-bearing local plugins** (`entry` in the manifest): render whatever the extension host returns through `lang.tern.readFile`, with the loading / error / Try again states described above; the sidebar adds “Runs in the extension host · entry `main.js` · read-only tracked files”.

## Dialogs

- **Install modal**: plugin identity, “It will be able to” permission rows, explicit “No network access” row when applicable, fine print that installing adds it to your library and you can disable or uninstall it at any time, and that it cannot edit repository files or run commands. Buttons: Cancel / Install plugin. No inline install confirmation.
- **Uninstall modal**: title “Uninstall <name>?”, identity, copy about library/rail/local plugin data, repository files untouched, the switch-off hint, Cancel / Uninstall plugin (danger).
- **Add local plugin modal**: folder path field (plus native `Choose folder…` in the desktop app), manifest errors shown inline (invalid JSON, missing fields, reserved id, empty blocks without an entry, folder/manifest missing, > 64 KB), trust callout (“Local plugins are not reviewed. Declared blocks are rendered natively; a JavaScript entry runs in the extension host with read-only access to tracked repository files…”), Cancel / Add plugin. Opened from Settings it sits above the Settings modal and returns to Settings after add or cancel.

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
- `permissions`: `repository` (default true), `storage` (default false), `network` (up to 5 host names, lowercase, deduplicated). **Declared only** — neither storage nor network is granted to plugins yet; the extension host only offers the read-only `lang.tern.readFile` over tracked repository files (and bundled Spec visualizer uses the existing read-only repo bridge).
- `entry` optional: a single file name ending in `.js`, `.mjs` or `.cjs` (no folders or `..`), ≤ 256 KB, read from the plugin folder. Without `entry`, `blocks` is required (title, lede, 1–6 sections, 1–12 rows each with title + text, optional `ref`, `status`, `file`); with `entry`, `blocks` is optional and used as a fallback definition.
- The manifest is capped at 64 KB and read only from `<folder>/plugin.json` by the Tauri command `read_local_plugin_manifest` (dev bridge mirrors it). The folder is never copied and nothing from an opened repository is ever loaded as a plugin.

## Rail, Settings and palette

- **Rail**: built-in icons render only while enabled in the top group — System map, Files, Git (working-tree badge) and Coverage & syllabus (one icon for the Coverage dashboard + Syllabus + chapters + tours); enabled installed plugin surfaces follow after a hairline using their icon; the puzzle button opens Plugins & Marketplace (Discover root) at the bottom; Settings is always last. Each rail item is a section with its own history; the Plugins rail click resets to Discover.
- **Settings › Plugins** (top of the right column, above Code map): third-party rows with source/version/disabled suffix, update chip and Enabled switch; sublabel “Built-in · can be disabled, not uninstalled”; the four built-ins with switches only; actions `Add local plugin…` and `Open Plugins & Marketplace` (closes Settings and opens the page). Empty third-party line: “No third-party plugins yet. Add a local plugin or open Plugins & Marketplace.” No browse, permissions or uninstall in Settings.
- **Palette**: “Plugins & Marketplace” (`goto-plugins`).

## Out of scope (pending)

- Online marketplace site/backend, catalogue feed, publishing/review flow and real downloads or updates.
- Persistent long-lived extension host and module loading/async plugin APIs (current host is one process per invocation, synchronous CommonJS-style entry with `lang.tern.readFile`), storage API, network enforcement, custom visual slot.
- Richer Spec visualizer features (PRODUCT.md and other docs, supersession chains, links to areas/files/commits, agent summaries) remain the pending “Spec visualizer” evolution beyond the bundled plugin delivered here.