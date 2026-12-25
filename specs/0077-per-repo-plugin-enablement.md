# 0077 — Per-repository plugin enablement

- **Status:** verified
- **Milestone:** Global installs, project-scoped enable/disable
- **Date:** 2026-12-25
- **Covers:** `docs/06-plugins.md`, `docs/05-build.md`
- **Preceded by:** spec 0076 (project-scoped vs global installs).

## Context

After spec 0076, `enabled` lived on the shared global record: disabling a globally installed plugin in one active repository disabled it in every repository. The user wants installation to remain global (available everywhere) while enable/disable is scoped per project.

## Scope

- **Model** (`app/src/model/plugins.ts`): `InstalledPlugin.repoEnabled?: Record<string, boolean>` holds per-repository overrides for global records; `enabled` stays the default (true) for global records and the single-repo flag for project records. New `pluginEnabledInRepo(record, repoPath)`.
- `pluginStatus(state, id, repoPath)` and `enabledInstalledPlugins(state, repoPath)` evaluate `pluginEnabledInRepo` for global installs; without `repoPath` legacy behavior reads `record.enabled`.
- `setPluginEnabled`/`togglePluginEnabled`: for a global record with an active repo, writes/deletes `repoEnabled[repoPath]` relative to the default (re-enabling removes the override); project records update `enabled` on their single record. Built-ins remain global toggles.
- `changePluginScope` preserves the active repo's enabled state: project→global sets `enabled: true` and adds `repoEnabled[repo] = false` when the project record was disabled; global→project sets the project record's `enabled` from `pluginEnabledInRepo(..., repo)` and drops overrides.
- **Normalization/migration:** `normalizePluginsState` parses boolean `repoEnabled` entries for global records; legacy global `enabled: false` (the old shared flag) migrates to `enabled: true` with no override so each repo can disable independently; project records keep `enabled`.
- **UI:** `PluginsStage` bakes `enabled: pluginEnabledInRepo(record, repoPath)` into the repo-filtered records it passes to tabs/detail, so existing `pluginStatus(state, id)` calls reflect the active repo. App plugin settings rows compute `enabledInRepo` for the sub-label and switch; detail Manage Enabled toggle/aria reflect the baked repo state and call App's repo-aware toggle. Labels unchanged (`Enabled` = enabled in this repository).

## Out of scope

- Per-repository enable state for built-in views (still global).
- Remembering enabled state for repositories that are not currently listed anywhere (overrides are stored as long as the global record exists; removing the global record removes the overrides).

## Verification

- Vitest **202/202** (25 files): `plugins.test.ts` 19/19 — new global per-repo toggle test (disable in A leaves B enabled, override map add/remove, scope changes preserve active-repo state), legacy migration test (shared enabled:false → default enabled, project disabled preserved, repoEnabled map parsing drops invalid values), updated normalization expectation.
- Playwright `plugin-repo-scope-smoke.cjs` **27/27**: after Flow canvas becomes global, disabling it in repo A keeps it enabled in repo B (Installed row switch true in B, false back in A), alongside the earlier 24 repository-scope checks; zero page errors, only expected dev-bridge errors (missing workspace files, local opencode spawn without fake ACP).
- `npx tsc --noEmit` clean; release app rebuilt and installed as `/Applications/Lantern.app`.

## Findings

- Keeping global records as `enabled: true` plus sparse overrides avoids rewriting every global record per repository and makes new repositories default to enabled naturally; project records stay simple single-repo flags.
