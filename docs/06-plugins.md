# Lantern — Plugins

Lantern's surfaces live in one plugin registry. Built-in plugins ship with the app, bundled plugins install from the in-app catalogue, and local plugins install from a folder chosen by the user. This file is the truth for the plugin model, lifecycle, page behaviour and the local manifest. Spec `0041` records the increment.

## Lifecycle: installed is not enabled

| State | In the rail | Open | Available actions |
|---|---|---|---|
| **Not installed** | No | No | **Install** (modal with permissions) |
| **Installed · Enabled** | Yes | Yes | **Disable**, **Uninstall** (third-party only), Update when a newer bundled version exists |
| **Installed · Disabled** | No | No (Open disabled) | **Enable**, **Uninstall** (third-party only); data is kept |
| **Uninstalled** | No | No | Back to Not installed; Install again |

- **Install** creates an installed, enabled record. It never runs plugin code and never edits the repository.
- **Enable / Disable** is a switch. Disabling hides the rail icon, keeps the plugin in the library with its data and blocks opening it; the detail shows the callout “Installed, but disabled.” and an Enable primary action.
- **Uninstall** is a separate destructive action for third-party plugins only. Its modal states what is removed (library, rail, local plugin data; repository files untouched) and adds “If you only want to hide it for now, switch it off instead”. Bundled plugins can be installed again. A local plugin's folder on disk is left where it is.
- **Built-in plugins** are always installed. They have the same Enabled switch, can be disabled (rail icon hidden, active surface falls back to the Plugins page with that built-in's detail open), have **no Uninstall** anywhere and their detail says “Ships with Lantern · always installed · can’t be uninstalled”.
- If the active plugin surface is disabled or uninstalled, or an active built-in is disabled, the workbench falls back to the Plugins page (`view = 'plugins'`) with that entity's detail open. The same normalization runs when persisted state restores a disabled built-in.

## Registry

- **Built-ins** (`BUILTIN_PLUGINS` in `app/src/model/plugins.ts`): `system` (System map: overview, area, flow, stop, blast views), `files` (Files), `git` (changes, history views), `coverage` (Coverage, Syllabus, chapters, tour). Each carries name, icon, role, description, “What it adds” rows, owning view and rail group.
- **Bundled catalogue** (`BUNDLED_CATALOG`): plugins that ship with the app and can be installed before the online marketplace is connected. Current entry: **Spec visualizer 1.0.0** (Docs, repository read only). Discover labels this truthfully as a **preview catalog** (“the online marketplace isn’t connected yet”).
- **Local plugins**: installed from a folder containing `plugin.json`. They render the native blocks declared in the manifest; no plugin code is executed in this slice.

## Persistence and state

- `PluginsState = { builtins: Record<BuiltinPluginId, boolean>; installed: InstalledPlugin[] }` lives in `AppState.plugins` (local app state, per machine, not per repository). Tauri stores it as opaque `plugins` JSON in `state.json` (`#[serde(default)]`); the browser preview keeps it in localStorage. `normalizePluginsState` fills defaults and drops malformed or reserved records on load.
- `InstalledPlugin`: `{ id, version, enabled, source: 'bundled' | 'local', installedAt, path?, manifest? }`. Bundled records resolve their definition from the catalogue; local records keep the validated manifest snapshot so they work after a restart.
- Navigation history is part of `NavLocation`: `pluginTab` (`discover` | `installed` | `updates` | `local`), `pluginDetail` (entity id or null) and `activePluginId` (plugin surface). `navKey` keys `plugins|tab|detail` and `plugin|activePluginId`; Back labels name the destination (Marketplace, Installed, Updates, Local plugins, plugin/built-in name).

## Plugins & Marketplace page (`view === 'plugins'`)

- **Sidebar**: Marketplace, Installed (count = third-party installed + four built-ins), Updates (count when > 0), Local plugins, category filters, preview/trust note, `Add local plugin…`.
- **Discover**: featured bundled plugin (Install / Open / Enable by state), search, category chips, empty state with Clear filters, preview-catalog callout. Search matches name, tagline, author and category.
- **Installed library**: groups **From the marketplace**, **Local plugins**, **Built in**. Rows carry an Enabled/Disabled chip, name (opens detail), tagline, meta, and actions: Update (bundled version differs), Open (disabled when off), Enabled switch, Uninstall (third-party only, trash button). Built-in rows show “Built-in · always installed · can’t be uninstalled”, Open and the switch, never Uninstall. Group headers: “From the marketplace”, “Local plugins”, “Built in · Can be disabled · not uninstalled · 4 surfaces”.
- **Updates**: lists installed bundled plugins whose catalogue version is newer than the installed one; otherwise “You’re up to date”.
- **Local plugins**: trust callout (“Local plugins are not reviewed…”), Add local plugin, installed local list or empty state.
- **Detail** (plugin): identity with state chip; Install, or Update / Open / Enable; disabled callout; local callout with folder path; What it adds; Permissions (repository, storage, network hosts plus an explicit “No network access” row when no host is declared) and the fine print “Plugins can’t edit repository files or run commands.”; Details (version, source: Bundled with Lantern / Local folder, plugin ID), Manage (Enabled switch; version/update row or Folder + Reload; Uninstall…) and Review cards.
- **Detail** (built-in): Built-in · first-party identity, state chip, Open (disabled when off), info or disabled callout, What it adds, Permissions & limits, Details (Ships with Lantern, Built-in · first-party, Uninstall: Not available, Network: None) and Manage (Enabled switch + “Built-in plugins can be disabled, not uninstalled.”).

## Plugin surface (`view === 'plugin'`)

- Opening an enabled installed plugin makes its rail icon active and shows `PluginSurfaceStage` in the stage and `PluginSurfaceSidebar` in the left sidebar. Breadcrumb: `Plugins › <name>`; Back works as everywhere else.
- **Spec visualizer** (bundled): reads `specs/*.md` and `docs/adr/*.md` from the current repository snapshot, excluding `README.md` and `TEMPLATE.md` (up to 8 specs, 6 ADRs, newest first), through the existing read-only `read_repo_file` bridge. For each document it extracts the first `# ` heading as title, a `Status:` line (maps verified, accepted, in progress/active, pending/draft/proposed, superseded, rejected; otherwise first words) and the first substantive paragraph as a plain-language summary (max 160 characters), dropping metadata lines and code fences. The surface renders stats (specs, ADRs), sections **In force** and **Decisions**, native rows with status chips and **Open file**, which opens the markdown in the Files view. Empty state: “No specs or ADRs found” (looks in `specs/` and `docs/adr/`); error state when files cannot be read.
- **Local plugins**: render the `blocks` document from their manifest (title, lede, stats if any, sections and rows) with the same native-blocks renderer; eyebrow shows “Local · unreviewed” and the sidebar note says “Native blocks · rendered by Lantern · local plugin, unreviewed”.

## Dialogs

- **Install modal**: plugin identity, “It will be able to” permission rows, explicit “No network access” row when applicable, fine print that installing adds it to your library and you can disable or uninstall it at any time, and that it cannot edit repository files or run commands. (For bundled plugins the Review card explains they ship with Lantern until the marketplace opens.) Buttons: Cancel / Install plugin. No inline install confirmation.
- **Uninstall modal**: title “Uninstall <name>?”, identity, copy about library/rail/local plugin data, repository files untouched, the switch-off hint, Cancel / Uninstall plugin (danger).
- **Add local plugin modal**: folder path field (plus native `Choose folder…` in the desktop app), manifest errors shown inline (invalid JSON, missing fields, reserved id, empty blocks, folder/manifest missing, > 64 KB), trust callout, Cancel / Add plugin. Opened from Settings it sits above the Settings modal and returns to Settings after add or cancel.

## Local plugin manifest (`plugin.json`)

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

- `id`: 2–48 lowercase letters, digits or hyphens; built-in ids (`system`, `files`, `git`, `coverage`) and bundled ids (`spec-visualizer`) are reserved.
- `name` ≤ 60, `version` default `0.1.0`, `author` default `You`, `category` one of `Reading`, `Visual`, `Docs`, `Study`, `Utility`, `icon` one of the manifest icon list (fallback `fileText`), `tagline` ≤ 140, `description` ≤ 600 (defaults to tagline).
- `permissions`: `repository` (default true), `storage` (default false), `network` (up to 5 host names, lowercase, deduplicated). **Declared only in this slice** — the host does not grant storage or network access to local plugins yet.
- `adds` optional (≤ 4 rows with title + text). `blocks`: title, lede, 1–6 sections, 1–12 rows each with non-empty title and text, optional `ref`, `status`, `file`. The manifest is capped at 64 KB and read only from `<folder>/plugin.json` by the Tauri command `read_local_plugin_manifest` (dev bridge mirrors it). The folder is never copied and nothing from an opened repository is ever loaded as a plugin.

## Rail, Settings and palette

- **Rail**: built-in icons render only while enabled (System map, Files, Git with working-tree badge on top; Coverage at the bottom); enabled installed plugins follow the top built-ins after a hairline using their icon; the puzzle button opens Plugins & Marketplace; Settings is always last.
- **Settings › Plugins** (top of the right column, above Code map): third-party rows with source/version/disabled suffix, update chip and Enabled switch; sublabel “Built-in · can be disabled, not uninstalled”; the four built-ins with switches only; actions `Add local plugin…` and `Open Plugins & Marketplace` (closes Settings and opens the page). No browse, permissions or uninstall in Settings.
- **Palette**: “Plugins & Marketplace” (`goto-plugins`).

## Out of scope (pending)

- Online marketplace site/backend, catalogue feed, publishing/review flow and real downloads or updates.
- The extension host process and execution of plugin JavaScript, storage API, network enforcement, custom visual slot.
- Richer Spec visualizer features (PRODUCT.md and other docs, supersession chains, links to areas/files/commits, agent summaries) remain the pending “Spec visualizer” evolution beyond the bundled plugin delivered here.