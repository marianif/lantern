# 0076 — Project-scoped vs global plugin installs

- **Status:** verified
- **Milestone:** Plugin install scope
- **Date:** 2026-12-25
- **Covers:** `docs/06-plugins.md`, `docs/05-build.md`
- **Preceded by:** spec 0075 (repository-scoped plugin data).

## Context

Plugins were installed once in `AppState.plugins` and appeared in every repository. The user asked to choose at install time between a global install and an install only inside the current project, with **Only this project** as the default.

## Scope

- **Model** (`app/src/model/plugins.ts`): `PluginInstallScope = 'global' | 'project'`; `InstalledPlugin` gains `scope` and optional `repoPath` (canonical repo path for project installs). Legacy records normalize to `scope: 'global'`; duplicate/corrupt records are dropped; project records are dropped when a global record for the same id exists. A plugin can have project records in different repos; a global record covers every repo.
- `recordAvailableInRepo`, `installedRecordsForRepo`, repo-aware `installedRecord(state, id, repoPath?)`, `pluginStatus(..., repoPath?)`, `enabledInstalledPlugins(..., repoPath?)`; `installBundledPlugin` / `installLocalPlugin` accept `{ scope, repoPath }` (a global install supersedes project records; a project install updates a matching project record); `setPluginEnabled`/`togglePluginEnabled`/`uninstallPlugin`/`updateAvailableFor`/`updateInstalledPlugin` are repo-aware; new `changePluginScope(state, id, scope, repoPath)`. `reloadLocalPlugin` refreshes matching local records. Uninstall removes only the active record and leaves `.lantern/` data in the repo.
- **Install UX** (`PluginDialogs.tsx`): `PluginInstallModal` (bundled/marketplace) and `AddLocalPluginModal` show an **Install for** radio group: **Only this project** (default when a repo is open, labelled with the repo name, disabled if no repo) and **Every project (global)**; helpers explain that data always lives in each repo's `.lantern/`. Modal copy no longer says data is removed with the plugin or lives on the Mac; uninstall copy says `.lantern/` files stay.
- **Availability UI**: App computes `activeRepoPath`/`activeRepoName` from the snapshot, filters rail plugins, active plugin checks, restored navigation, plugin settings rows and `PluginsStage` to global + current-repo records; detail, installed/local/updates lists use the filtered set; rows and detail show a `Project · <repo>` or `Global` chip. Plugin detail Manage gains an **Install scope** row with **Make global** / **Only this project** (calls `changePluginScopeConfirmed`, toast). `PluginAccessCard` receives the active `repoPath`.
- **CSS**: `.pg-scope-options`, `.pg-scope-option` (selected/disabled/focus friendly radio cards), `.pg-access-agent-note`.
- **App state compatibility**: existing global installs remain global after the upgrade; users can limit them to the current repository from the plugin detail.

## Out of scope

- A repo-committed plugin manifest (e.g. `.lantern/plugins.json`) recommending project plugins to collaborators; local plugin source folders remain machine-local paths.
- Per-repository enable/disable of the same global install.
- Marketplace downloads (marketplace still coming soon).

## Verification

- Vitest `plugins.test.ts` **17/17** (3 new tests: legacy normalization + project keys, project-only install in A/B + global supersede, scoped enable/uninstall/scope change + normalization dropping project records shadowed by global).
- Playwright `plugin-repo-scope-smoke.cjs` **24/24** (details in spec 0075): project-only default in both local install modals, row Project chip, hidden in repo B, separate B install empty, scope switch to Global in detail.
- `npx tsc --noEmit`, `npm run build`, `npm run tauri:release`; release app installed at `/Applications/Lantern.app`.

## Findings

- Filtering records by repo at the boundary of `PluginsStage` and App lets the existing per-tab components keep their `state`-shaped APIs while every list/detail naturally reflects only global + current-repo installs.
- Storing install scope in local app state (not in the repo) is deliberate: local plugin folders are machine-local absolute paths; the repository only carries the plugin's actual data under `.lantern/`.
