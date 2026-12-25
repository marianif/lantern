# 0075 — Repository-scoped plugin workspaces and storage

- **Status:** verified
- **Milestone:** Plugin data lives inside the repository
- **Date:** 2026-12-25
- **Covers:** `docs/06-plugins.md`, `docs/08-flow-canvas.md`, `docs/05-build.md`
- **Preceded by:** spec 0064 (agent folder), spec 0073 (surface sidebar), spec 0074 (agent markdown).

## Context

Plugin workspaces used one global user-granted folder per plugin in `<app data>/plugin-data/grants.json`, and plugin storage lived in `<app data>/plugin-data/storage/<pluginId>.json`. Flow canvas therefore showed the same project in every repository. The request: every plugin's artifacts/data belong to the open repository and live in an internal folder there.

## Scope

### Layout

```
<repo>/.lantern/
  <pluginId>/            workspace root (read/write workspace capability)
  plugin-data/
    <pluginId>.json      key/value plugin storage
```

- `.lantern`, `plugin-data` and `<pluginId>` are created on demand and must be real directories inside the canonical repository; symlinked `.lantern`, plugin folders, intermediate write folders or storage files are rejected (Rust and dev bridge).
- **Workspace**: all plugins with `capabilities.workspace.read/write` use `<repo>/.lantern/<pluginId>/`. Removed `grants.json`, `workspace.pick` picker handling, Grant/Change/Revoke access-card actions and `plugin_workspace_grant/revoke` commands. Rust/dev commands accept `repoPath` from the host (never from plugin UI); `workspace.status → { granted, missing, name, read, write, assetBaseUrl, scope: 'repository' }`; no repository open → `granted: false`; `workspace.pick` answers `ok: false` with an explanatory error.
- **Agent root**: `plugin_workspace_agent_root(plugin_id, repo_path, folder?)` returns `<repo>/.lantern/<pluginId>` or its optional validated `agentFolder` subfolder, creating it on demand inside the root.
- **Storage**: `plugin_storage_get/set/delete/list/clear` write `<repo>/.lantern/plugin-data/<pluginId>.json` using the same quotas (1 MB total, 256 KB per value, 200 keys, 128-char keys); clear deletes only the current repo file. Uninstall no longer calls `plugin_data_clear`: repository data stays in `.lantern/`.
- **Asset preview**: token root is the repository workspace root; CSP/containment behavior unchanged.
- **Bridge/App**: `RichPluginSurface` receives `repoPath` from `PluginSurfaceStage` and passes it on all workspace/storage/asset calls; App's agent workspace effect uses `pluginWorkspaceInfo(id, repoPath)` + `pluginWorkspaceAgentRoot(id, repoPath, agentFolder ?? null)`; `PluginAccessCard` shows repository-scoped storage and workspace path with no grant buttons. Permission/install/access copy and `permissionSummary` (`Repo folder read/write`) updated; Agent panel wording says plugin workspace instead of granted workspace.
- **Dev bridge**: mirrors repository-scoped storage/workspace (`.lantern/` in the opened repo); old `.lantern-dev-plugin-data` storage/grants path removed from the plugin commands.
- **Flow canvas 0.2.6**:
  - `plugin.json`: version 0.2.6, `capabilities.workspace` drops `agentFolder` (workspace root `.lantern/flow-canvas` is already the agent root), copy mentions `.lantern/flow-canvas/`.
  - `ui/app.js`: internal paths become root-relative (`ROOT_DIR = ''`, `project.json`, `artifacts/`, `design-system/`, `components/`, `revisions/`, `revision-files/`, snapshot roots/path regex/subpaths); missing hint, revision copy, agent prompts and design-system/components prompt lines name `.lantern/flow-canvas/`. Onboarding no longer renders `#ob-choose`/`chooseWorkspace`; it shows a repository-workspace card with `#ob-retry` (or an error card). Skills updated to `.lantern/flow-canvas/`.
  - `ui/index.html` revision copy names `.lantern/flow-canvas/revisions/` and `revision-files/`.
- **Legacy data**: old `grants.json`, global storage and folder contents are not read anymore. The old test Flow canvas on `~/Desktop/flow-canvas` and old global `flow-canvas` storage/grants were deleted at the user's request.

## Out of scope

- Global vs project install scope (spec 0076).
- Migrating old global Flow canvas projects into repositories.
- A UI to browse hidden `.lantern` files inside the Files view.

## Verification

- `cargo test plugin_data` **4/4**: storage in `repo/.lantern/plugin-data/<id>.json` with quotas and repo isolation + symlinked `.lantern` rejection; workspace writes/reads confined to `repo/.lantern/<id>/`, traversal/symlink escape blocked, two repos isolated, symlinked `.lantern` rejected; asset CSP/sandbox unchanged; agent root returns `<repo>/.lantern/<id>` or confined subfolder and rejects escapes.
- `npx tsc --noEmit` clean; Vitest **200/200** (25 files; +3 project-scoped install tests in `plugins.test.ts`, `permissionSummary` label updated).
- Playwright `plugin-repo-scope-smoke.cjs` (two temp repos, Vite dev app): **24/24**, zero page errors, only expected dev-bridge 500s for missing workspace files. Verified no folder chooser, files at `repoA/.lantern/flow-canvas/project.json` and `repoA/.lantern/plugin-data/flow-canvas.json`, artifact added in A saved in A, repo B empty with its own project/storage, returning to A restores its artifact, access card shows the repository workspace. Screenshots reviewed (`repo-scope-a.png`, `repo-scope-detail.png`).
- App release rebuilt and installed as single `/Applications/Lantern.app`.

## Findings

- Keeping Flow canvas's workspace root at `.lantern/<pluginId>` matches its existing namespace folder, so dropping the `flow-canvas/` prefix keeps the project layout obvious inside the repo without changing platform primitives beyond making repo scope mandatory.
- Rejecting symlinks on every created segment (not just final canonical containment) keeps `.lantern` from becoming a silent escape hatch.
