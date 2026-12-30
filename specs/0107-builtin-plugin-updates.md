# 0107 — Built-in plugin versions and updates

- **Status:** verified
- **Milestone:** Plugins — versioned built-in surfaces with updates
- **Date:** 2026-12-30
- **Covers:** `docs/06-plugins.md` (lifecycle, built-in registry, persistence, Plugins & Marketplace page, rail/Settings), `docs/07-ui.md` (Plugins & Marketplace component language), `docs/05-build.md` (status, tests, settings smoke, verification gates), `README.md` (Plugins bullet, development checks), `PRODUCT.md` (plugin lifecycle)
- **Preceded by:** specs 0041 (Plugins & Marketplace page and lifecycle), 0044 (Coverage & syllabus section), 0090 (Quick settings + Settings page), 0104 (Itinerario — Coverage & syllabus 0.1.1), 0105 (Atlante — System map 0.1.1)
- **Next step:** None; slice complete.

## Goal

Make built-in surfaces versioned plugins that receive updates like any other plugin: when this build of Lantern ships a newer version of a built-in than the one recorded as applied, the Plugins page shows an update the user can apply — without disabling, uninstalling or losing built-in data.

## Scope

- **Versioned built-ins:** `BuiltinPlugin` gains `version` and optional `releaseNote`. Shipped versions: `system` 0.1.1 (Atlante map-first stage, inspector, orthogonal connectors, area dossier), `files` 0.1.0, `git` 0.1.0, `coverage` 0.1.1 (Itinerario — Coverage absorbed into the Syllabus, chapter page, tour inside the stage). Coverage's built-in copy is updated to the Syllabus programme (no “Coverage dashboard” claim).
- **Persisted applied versions:** `PluginsState` adds `builtinVersions: Record<BuiltinPluginId, string>`. `normalizePluginsState` starts fresh/empty state at the shipped versions (`defaultBuiltinVersions()`); legacy saved state (a plugins record with `builtins` or `installed` but no `builtinVersions`) starts at `BUILTIN_BASELINE_VERSION = '0.1.0'` so the two surfaces bumped since then appear as pending updates; invalid/missing entries in a partial version map fall back to the baseline. Helpers: `builtinVersion`, `builtinUpdateAvailable`, `builtinUpdates`, `updateBuiltinPlugin` (records the shipped version; no-op when up to date; never changes `builtins`, install records or data).
- **Plugins page:** the Installed “Built in” rows show `Built-in · v<version> · always installed · can’t be uninstalled`, an amber `Update <version>` chip + Update button when pending, Open and the Enabled switch (never Uninstall); the group header notes how many updates are available. The built-in detail shows the shipped version in the header, `Update to <version>` in the actions and Manage, an update callout with the release note and the honest “ships with Lantern, nothing to download” note, and the Details Version row (`v0.1.1 · up to date` or `v0.1.0 installed · v0.1.1 available`). The Updates tab lists both bundled and built-in updates (Built-in chip, `from → to` amber chip, role, release note, primary `Update to <version>`) and lede “New versions of bundled plugins you installed and of built-in surfaces shipping with Lantern. You choose when to update; nothing downloads on its own.” The sidebar Updates badge counts bundled + built-in updates.
- **App wiring:** `updatePlugin(id)` in `App.tsx` resolves a built-in id through `updateBuiltinPlugin` (toast `<name> updated to <version>`) before the bundled catalogue path.
- **Tests and smoke:** Vitest covers built-in versions, legacy/fresh normalization, partial maps, update application, idempotence and untouched enabled state. `smoke:settings` now seeds a legacy app state without `builtinVersions` and verifies the Installed badges, Updates tab, applying System map then Coverage & syllabus, persisted `builtinVersions`, unchanged enabled switches, cleared badges, Installed rows without update chips and the up-to-date detail (10/10).
- **Stale installation fix:** the previously installed `/Applications/Lantern.app` was a 28 Dec 17:07 debug build predating specs 0104–0106, which is why the old System map and old Syllabus (with Coverage) were still visible. The current tree was rebuilt with `npm run tauri:build` and re-installed to `/Applications/Lantern.app` so the shipped Atlante, Itinerario and built-in update UI is what runs.

## Out of scope

- Real remote plugin downloads, the online marketplace backend/catalogue feed and publishing/review flow.
- Uninstalling built-in plugins, replacing compiled built-in implementations with downloaded code, or changing built-in permissions.
- New visual primitives; built-in update UI reuses existing `.pg-` rows, chips, callouts and buttons.
- App version bump or major/minor bumps.

## Contract delta

- `BuiltinPlugin { version: string; releaseNote?: string }`; `BUILTIN_BASELINE_VERSION = '0.1.0'`; `defaultBuiltinVersions()`.
- `PluginsState { builtins, builtinVersions, installed }`; `normalizePluginsState` legacy/fresh rules documented in `docs/06-plugins.md`.
- Model helpers `builtinVersion(state, id)`, `builtinUpdateAvailable(state, builtin)`, `builtinUpdates(state)`, `updateBuiltinPlugin(state, id)`.
- `PluginsSidebar` update count, `BuiltinRow`/`BuiltinDetail` update states, Updates tab built-in rows, App `updatePlugin` handling built-in ids.
- Smoke seed and new step in `app/scripts/smoke/settings-smoke.cjs`; truth docs `docs/06-plugins.md`, `docs/07-ui.md`, `docs/05-build.md`, `README.md`, `PRODUCT.md`.

## Approach

- Add versions/release notes to `BUILTIN_PLUGINS` and a `builtinVersions` map to `PluginsState`, keeping defaults and legacy migration pure and tested in `model/plugins.ts`.
- Reuse the existing plugin update surfaces in `PluginsView.tsx`: the same amber update chip, secondary Update button, primary `Update to <version>` in Updates, and callout/kv blocks in the built-in detail.
- Route `onUpdate` through one App handler that recognises built-in ids; keep enabled state and reading data untouched.
- Extend `plugins.test.ts` and the settings Playwright smoke (seeded legacy state) rather than adding new UI primitives; then rebuild and reinstall the macOS debug bundle so the installed app matches the repository.

## Tasks

- [x] T1 Version built-ins, coverage copy, baseline/fresh normalization, persistent `builtinVersions`, update helpers.
- [x] T2 Plugins UI: Installed rows/headers, built-in detail, Updates tab, sidebar badge; App update handler.
- [x] T3 Vitest coverage and settings smoke extension with seeded legacy state and persistence assertions.
- [x] T4 Rebuild and reinstall `/Applications/Lantern.app` from the current tree; relaunch and verify.
- [x] T5 Fold back truth docs, write this spec, update specs index/current state, run combined verification, commit.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app && NODE_PATH=$(npm root -g) npm run smoke:settings
cd app && NODE_PATH=$(npm root -g) npm run smoke:syllabus
cd app && NODE_PATH=$(npm root -g) npm run smoke:map
cd app && NODE_PATH=$(npm root -g) npm run smoke:lume
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
cd app && NODE_PATH=$(npm root -g) npm run smoke:flow
cd app && NODE_PATH=$(npm root -g) npm run smoke:provider
cd app && NODE_PATH=$(npm root -g) npm run smoke:gitdesk
cd app && NODE_PATH=$(npm root -g) npm run smoke:workspace
```

- `npx tsc --noEmit` clean; Vitest **334/334** across 33 files; `npm run build` clean.
- `smoke:settings` **10/10** (new built-in update step); regression smokes `smoke:syllabus` **16/16**, `smoke:map` **13/13**, `smoke:lume` **15/15**, `smoke:agent` **11/11**, `smoke:flow` **20/20**, `smoke:provider` **8/8**, `smoke:gitdesk` **13/13**, `smoke:workspace` **14/14**.
- `npm run tauri:build` produced the debug `Lantern.app`; it was copied to `/Applications/Lantern.app` (binary timestamp 30 Dec 10:30, replacing the 28 Dec 17:07 build) and launched, confirming the new UI runs.

## Findings

- **Baseline vs shipped versions on normalization:** saved plugin state from before this slice has no `builtinVersions`; treating it as `0.1.0` is what makes the built-ins that changed (System map and Coverage & syllabus) surface as updates after the app update, while a fresh or empty state starts up to date and does not invent updates.
- **Honest copy for built-in updates:** built-ins are compiled into Lantern, so applying an update cannot download code. The detail callout says plainly that nothing downloads and that updating records the version shipped with this build, keeping enabled state and reading data; the Update UI always stays explicit and never toggles the Enabled switch.
- **One update surface for both kinds:** reusing the same `.pg-inst-row` / amber chip / `Update to <version>` pattern in Updates keeps bundled and built-in rows visually identical without new CSS primitives; built-in rows are distinguished by a plain `Built-in` chip and the release note line.
- **Why the old UI was still visible:** the installed app bundle predated the redesign commit; rebuilding and reinstalling the bundle (not just committing source) is required for the desktop app to show Atlante, Itinerario and Lume D · Quaderno.

## Open questions

None.

## Runs

None.