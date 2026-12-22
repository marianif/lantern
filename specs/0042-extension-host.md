# 0042 — Extension host process and code-bearing local plugins

- **Status:** verified
- **Milestone:** Platform evolution — plugins (extension host)
- **Date:** 2026-12-22
- **Covers:** `docs/06-plugins.md` (extension host process, manifest `entry`, JS contract, coming-soon labels), `PRODUCT.md`, `docs/05-build.md`
- **Preceded by:** spec 0041 (Plugins & Marketplace page, lifecycle, declarative local plugins). User decisions for this round: push 0041, mark the marketplace as **coming soon** in the interface (marketplace comes last), and build the extension host as a separate extension process.

## Context

Spec 0041 shipped the plugin page/lifecycle and declarative local plugins (`plugin.json` blocks) while leaving execution of plugin JavaScript and the online marketplace pending. This spec adds the **extension host process**: local plugins may ship a JavaScript entry that runs outside the WebView in its own OS process, receives a read-only view of the repository, and returns native blocks. The marketplace is now labelled **coming soon** in the interface.

## Scope

### Extension host process (Rust)
- `app/src-tauri/src/plugin_host.rs`:
  - `HostRequest { pluginDir, entry, repoPath, repoName, repoFiles, timeoutMs? }` → `HostResponse { ok, document?, error? }` (camelCase JSON).
  - `execute_plugin_request`: resolves/canonicalizes plugin + repository folders, validates the entry (single `.js`/`.mjs`/`.cjs` file name, ≤ 256 KB, readable UTF-8), normalizes `repoFiles` (rejects absolute paths and `..`, dedupes), then runs QuickJS (`rquickjs 0.15.0`, added to `Cargo.toml`) with a 32 MB memory limit, 256 KB stack, and an interrupt deadline (default 2,500 ms, clamped 50–10,000 ms).
  - **JS contract**: the entry is evaluated as a script with `module`/`exports`; it must export `module.exports = { surface(context) { ... } }`. `context = { repoName, files }`. `surface` is synchronous and returns a native-block document; the wrapper catches thrown errors, non-serializable results and missing exports and returns `{ ok: false, error }`. No `require`, imports, timers, fetch, filesystem or process APIs are exposed.
  - **`lang.tern.readFile(relativePath)`**: read-only access to tracked files only — path normalized, must be present in `repoFiles`, real path must stay under the canonical repository root, file ≤ 1 MB, NUL/binary and non-UTF-8 rejected; errors are thrown as catchable JS errors with plain messages.
  - `run_from_stdio`: `--plugin-host` mode reads one request from stdin (≤ 8 MB), writes one JSON line to stdout and exits. `app/src-tauri/src/main.rs` checks for `--plugin-host` before starting Tauri, so the same executable acts as the extension host without initializing a window.
  - `run_surface_process` / `spawn_host_process`: Tauri command helper spawns `current_exe() --plugin-host`, pipes the request, waits up to 4,500 ms (kills the child and returns “The plugin took too long and was stopped.” on timeout; stdout capped at 4 MB, stderr discarded) and parses the last non-empty stdout line.
- `app/src-tauri/src/lib.rs`: `pub mod plugin_host;`; async Tauri command `run_local_plugin_surface(plugin_dir, entry, repo_path, repo_files, repo_name)` runs the spawn in `spawn_blocking` and returns `HostResponse`.
- `app/src-tauri/Cargo.toml` + `Cargo.lock`: `rquickjs = "0.15.0"`.

### Model and manifest (`app/src/model/plugins.ts`)
- `PluginDefinition.entry?: string`; `parseLocalPluginManifestObject` accepts `entry` (regex `^[A-Za-z0-9_][A-Za-z0-9._-]{0,78}\.(js|mjs|cjs)$`), makes `blocks` optional when `entry` is present (both may be supplied), and updates the error text (“…or an entry JavaScript file”). Persisted local records with an entry re-validate through the same parser.
- `normalizeHostDocument(value)`: sanitizes host-returned documents before rendering — required title, lede, ≤ 12 sections, ≤ 40 rows per section with non-empty title + text, ≤ 6 string stats, caps on every text field, `file` only when a safe relative path. Returns null when nothing renderable remains.

### Frontend and dev bridge
- `app/src/api/bridge.ts`: `LocalPluginSurfaceResponse` and `runLocalPluginSurface({ pluginDir, entry, repoPath, repoFiles, repoName })`.
- `app/scripts/dev-bridge.ts`: `run_local_plugin_surface` mirror using Node `vm.runInNewContext` with the same wrapper, context, `lang.tern.readFile` guards (sync `realpathSync`/`statSync`/`readFileSync`), timeout (2500 ms default, clamped 50–10,000 ms) and JSON response shape; only a `lang` object is exposed to the sandbox. Used by the browser preview and Playwright smoke.
- `app/src/components/PluginsView.tsx`:
  - `LocalPluginSurface` (entry plugins): calls `runLocalPluginSurface`, shows “Running <entry> in the extension host…”, error state “The plugin stopped” + message + **Try again** (re-runs the host), or renders the sanitized document with the shared `NativeDocument` renderer. Surface eyebrow adds `Extension host`; sidebar adds “Runs in the extension host · entry <name> · read-only tracked files”.
  - Plugin/global copy updates: local detail callout explains the extension-host runtime for entry plugins; fine print mentions read-only repository access for local plugins; Details card gains `Runtime: Extension host / Manifest blocks / Lantern`; Review card, Local plugins tab lede/callout and Add local plugin modal copy updated (no longer “does not execute plugin code yet”).
- **Marketplace coming soon**: sidebar Marketplace item gets a `Soon` chip and title “Marketplace — coming soon”; Discover eyebrow gets the chip “Marketplace · coming soon”; the preview callout now reads “**Marketplace · coming soon.** The online marketplace isn’t connected yet — Spec visualizer ships with Lantern for now and installs like a marketplace plugin will. Local plugins can be added from a folder in Local plugins.”; sidebar note ends “Marketplace is coming soon.”; Settings empty third-party line becomes “No third-party plugins yet. Add a local plugin or open Plugins & Marketplace.” CSS adds `.pg-side-soon` and `.pg-side-note code`.
- `app/src/components/PluginDialogs.tsx`: Add local plugin copy updated for the host process.

### Out of scope (still pending)
- Persistent long-lived host, module loading/bundlers, async plugin APIs, per-plugin permissions enforcement (storage/network not granted; repository read is the only API), custom visual slot.
- Online marketplace site/backend, catalogue feed, publishing/review, downloads/updates.

## Verification

- `npm run typecheck` — pass.
- `npm test` — **145 passed across 20 files** (+2 over 0041): `model/plugins.test.ts` now 11 tests (entry manifests, entry validation, `normalizeHostDocument` sanitization); `specVisualizer.test.ts` 4; `navHistory.test.ts` extended.
- `cargo test` — **lib 38 passed, 0 failed, 2 ignored** (new `plugin_host` unit tests: JS execution + `lang.tern.readFile`, tracked-file/traversal guard, plugin errors, infinite-loop interrupt, entry validation) plus **integration `tests/plugin_host_cli.rs` 1 passed** (spawns `lantern --plugin-host` over stdio and validates the JSON response and document).
- CLI host checks on both built binaries: `target/debug/lantern --plugin-host` and `target/release/lantern --plugin-host` executed the fixture plugin `spec-stats` → `ok: true`, title `Spec stats`, parsed status `in progress`, sandbox row “Only tracked repository files can be read.”; the throwing fixture → `{ ok: false, error: "boom from the plugin" }`.
- `npm run build` — pass; main JS **718.07 kB** (gzip **200.34 kB**; +4.88 kB raw / +1.04 kB gzip over 0041), main CSS **203.43 kB** (gzip **30.73 kB**).
- `npm run tauri:build` — debug bundle **40.41 MiB** (+2.14 MiB); `npm run tauri:release` — release bundle **15.50 MiB** (+1.26 MiB; QuickJS engine in the binary); `npm run smoke:shell` — launched (`LANTERN_PAGE_LOADED`), **1,632 ms**, idle RSS **97.6 MB**, bundle 15.5 MB.
- **Playwright dev smoke (`plugins-smoke.mjs`, Vite dev bridge + fixture clone `plugins-fixture`, local folders `plugins-local-course-notes`, `plugins-local-invalid`, `plugins-local-js-stats`, `plugins-local-js-error`): 80 checks passed, 0 failed, zero page/console errors.** New checks: coming-soon label in sidebar/eyebrow/callout/note; adding `spec-stats` from a folder with `entry: "main.js"`; local list shows both local plugins; detail shows `Extension host` runtime + “runs in a separate extension host process”; surface renders `Spec stats` computed in the host (stats 13 specs / 7 ADRs / sandbox check, rows read from `specs/0001-repo-baseline.md` with parsed title/status); `lang.tern.readFile` outside the tracked list is blocked and shown as a row; eyebrow/sidebar mark the extension host; `Broken surface` plugin installs and its error state shows “The plugin stopped” + “boom from the plugin” + working **Try again**; uninstalling it removes the rail icon and row; persisted dev state holds `course-notes` (blocks) and `spec-stats` (entry, no surface). Existing 0041 checks still pass. `plugins-1280.mjs`: 1280×900 no overflow (stage 670 px). Screenshots in `TMP/plugins-impl-shots` (`20-js-plugin-detail.png`, `21-js-plugin-surface.png`, `22-js-plugin-error.png`, updated 01–19).
- Desktop note: the Tauri `run_local_plugin_surface` spawn path shares `spawn_host_process`/`--plugin-host` with the CLI checks; the full click-through inside the packaged desktop WebView was not automated and is worth one manual open of a code-bearing local plugin.

## Findings

- **2026-12-22 — Same executable as the extension host.** `main.rs` checks `--plugin-host` before Tauri starts, so one binary is both workbench and host and no sidecar/bundling configuration is needed; `current_exe()` works in dev and release. QuickJS via `rquickjs 0.15.0` compiles quickly and adds ~1.3 MiB to the release bundle.
- **2026-12-22 — One process per invocation.** Each surface call spawns a fresh host process, sends one JSON request, reads one JSON line and kills the child on timeout. This gives crash/hang isolation (infinite loops are interrupted inside QuickJS and also bounded by the parent) without persistent-host lifecycle complexity; a long-lived host and module loading can be added behind the same request/response contract later.
- **2026-12-22 — The host can read only what the workbench hands it.** `lang.tern.readFile` works off the normalized tracked file list from the snapshot, requires the real path to remain under the canonical repository root, caps files at 1 MB and rejects binary content; `..`, absolute paths and untracked files are rejected before any disk read. QuickJS exposes no filesystem, process or network globals.
- **2026-12-22 — Browser preview executes the same contract in Node's vm.** The dev bridge mirrors the host with `vm.runInNewContext` and the same wrapper/guards so the browser smoke exercises real plugin JavaScript (computed stats, parsed markdown, blocked path). The two engines (QuickJS vs Node vm) agree on the contract; only the sandbox mechanisms differ, and the desktop path remains the QuickJS process.
- **2026-12-22 — Sanitize host documents in the renderer.** `normalizeHostDocument` caps sections/rows/text/stats and drops unsafe file links before rendering, so a buggy plugin cannot force huge DOM or link outside tracked files. Errors from the host are plain strings truncated to 400 characters and shown with a Try again action.
- **2026-12-22 — Marketplace is visibly coming soon.** Sidebar “Soon” chip, “Marketplace · coming soon” eyebrow chip and callout, and updated sidebar/Settings copy keep the bundled Spec visualizer honest without pretending an online catalogue exists.