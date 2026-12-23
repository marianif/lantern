# 0052 — Sandboxed UI plugin surfaces

- **Status:** verified
- **Milestone:** Platform evolution — plugins that ship their own interface
- **Date:** 2026-12-23
- **Covers:** `docs/06-plugins.md` (UI plugin kind, protocol serving, sandbox, postMessage bridge, copy), `PRODUCT.md`, `README.md`, `AGENTS.md`, `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0042 (extension host and code-bearing local plugins).

## Context

The first real studio plugin (an infinite canvas of design artifacts, with selection passed to the agent and revision history) has to be a plugin, not a Lantern-native feature. The existing plugin contract cannot host it: manifest blocks are text rows and `entry` JavaScript runs synchronously in QuickJS and returns a static native document. This slice extends Lantern so local plugins can ship their own HTML/JS interface in an isolated surface that fills the stage between the native rail/sidebar and the Agent dock.

## Scope

### Manifest and model
- `PluginDefinition.ui?: string`; `parseLocalPluginManifestObject` accepts a relative HTML entry path (`ui/index.html`): ≤ 120 characters, at most 4 segments, each `[A-Za-z0-9_][A-Za-z0-9._-]{0,63}`, ending in `.html`, no absolute paths, backslashes, NUL or `.`/`..`. `ui` and `entry` are mutually exclusive; `blocks` may accompany `ui` as fallback metadata; a manifest needs at least one of `blocks`, `entry` or `ui`. Local manifest snapshots re-validate through the same parser.
- `validatePluginUiEntry` and `localPluginKind(definition) → 'ui' | 'entry' | 'blocks'` shared by the UI.

### Isolation, serving and CSP
- `app/src-tauri/src/plugin_ui.rs`:
  - `validate_ui_entry` mirrors the manifest rules.
  - `prepare_local_plugin_ui(plugin_dir, ui)` canonicalizes the plugin folder and the HTML entry, requires the real entry to stay under the plugin folder and be a file ≤ 2 MB, derives a stable token from `sha256(canonicalRoot + NUL + ui)` (first 16 bytes hex), registers the entry's parent folder (max 64 tokens) and returns `lantern-plugin://localhost/<token>/<entryName>` (Windows: `http://lantern-plugin.localhost/...`). Tauri command `prepare_local_plugin_ui` is registered in `lib.rs`.
  - `handle_protocol_request` is registered via `Builder::register_uri_scheme_protocol("lantern-plugin", ...)`. It accepts GET/HEAD only; percent-decodes each path segment and rejects empty/`.`/`..`/slash/backslash/NUL segments; canonicalizes the candidate and refuses anything outside the registered UI folder (including symlinks), directories, files > 2 MB and unknown tokens; serves common MIME types with `X-Content-Type-Options: nosniff`, `Cache-Control: no-store`, `Access-Control-Allow-Origin: *` and plain-text 400/403/404/413/405 errors.
  - HTML responses carry a token-scoped CSP: `default-src 'none'`, `script-src <origin>/<token>/`, `style-src <origin>/<token>/ 'unsafe-inline'`, `img-src <origin>/<token>/ data: blob:`, `font-src <origin>/<token>/ data:`, `connect-src 'none'`, `frame-src 'none'`, `object-src 'none'`, `base-uri 'none'`, `form-action 'none'`. External JS files load; inline scripts, inline handlers and network access are blocked.
- `app/scripts/dev-bridge.ts` mirrors the contract for the browser preview: `prepare_local_plugin_ui` returns `/__lantern-plugin-ui/<token>/<entryName>` and a Vite middleware serves the same guarded files, MIME types, headers and token/prefix-scoped CSP without Vite module transformation. A new `prepare_local_plugin_ui` command is routed through the dev bridge.

### Surface and bridge
- `app/src/model/pluginUi.ts`: `parsePluginUiMessage` accepts `{ source: 'lantern-plugin', type: 'ready' }` and `{ source: 'lantern-plugin', type: 'request', id, method, params? }` (non-negative integer id, method ≤ 80 characters, params plain object); `normalizeSurfaceTitle` collapses whitespace and enforces 1–60 characters.
- `app/src/components/RichPluginSurface.tsx`:
  - calls `prepareLocalPluginUi({ pluginDir, ui })`, shows “Starting <name>…” until the plugin reports `ready`, and embeds `<iframe class="pg-ui-frame" sandbox="allow-scripts" referrerPolicy="no-referrer">` filling the stage.
  - validates every incoming message by `event.source === iframe.contentWindow` plus `parsePluginUiMessage`; posts `{ source: 'lantern-host', type: 'init', pluginId, ui }` on iframe load and `{ source: 'lantern-host', type: 'response', id, ok, result? | error? }` back to the plugin; unknown methods and invalid titles return `ok: false`.
  - implements `surface.setTitle`: updates the native top-bar plugin breadcrumb via `onSurfaceTitle`, falls back to the manifest name, and resets when the active plugin changes or the surface unmounts.
  - missing folders, missing UI entry, preparation errors or 9 s without `ready` show “The plugin interface could not start” + the plain error + **Try again**; the iframe is unmounted in the error state. Loading/error styles live in `styles.css`.
- `app/src/api/bridge.ts`: `prepareLocalPluginUi({ pluginDir, ui })`.
- `App.tsx`: `pluginSurfaceTitle` state, reset on `activePluginId` change, passed as `onSurfaceTitle` to `PluginSurfaceStage` and used as the top-bar `pluginTitle` fallback (`shelltopbar` shows the plugin name otherwise).
- `PluginsView.tsx`: UI plugins skip the blocks/extension-host paths and render `RichPluginSurface`; sidebar shows “Custom interface · sandboxed surface · no network · `ui`”; detail Runtime shows `Sandboxed UI`; local callout, permissions fine print, Review card, Local plugins lede/callout and the Add local plugin modal copy explain UI entries and the no-network sandbox.
- Permissions/storage/workspace/agent bridge are out of scope for 0052: the bridge exposes `ready` and `surface.setTitle` only; the sandbox has no network, no storage and no repository access. Records in `specs/README.md` list those next slices as pending.

## Verification

- `npx tsc --noEmit` clean; `npm test` **162 passed across 21 files** (+4: three `pluginUi.test.ts` bridge/title tests and one UI-manifest test in `plugins.test.ts`).
- `cargo test` **lib 51 passed, 2 ignored** (+4 `plugin_ui` tests: path validation, serving + CSP, traversal/symlink/unknown-token guards) and **integration 1 passed**.
- `npm run build` — JS **737.00 kB** (gzip **206.64 kB**), CSS **217.57 kB** (gzip **33.61 kB**); `npm run tauri:build` debug **43.05 MiB**; `npm run tauri:release` release **16.80 MiB**; `npm run smoke:shell` **1,221 ms**, idle RSS **94.6 MB**, bundle 16.8 MB.
- **New Playwright `ui-plugins-smoke.mjs`** (Vite dev bridge on port 5216, fresh repo fixture copy, fixture local plugin `plugins-local-flow-canvas` with `ui/index.html` + external JS/CSS, 1440×1000): **17/17 passed**. Checks: install from folder; detail shows Sandboxed UI + sandboxed/no-network copy; stage mounts `iframe.pg-ui-frame` with `sandbox="allow-scripts"`; the plugin's own canvas renders 3 cards and zoom pill; overlay disappears on `ready`; `surface.setTitle` updates the native top-bar breadcrumb to `Flow canvas — studio`; `init` delivers `pluginId`; CSP blocks a fetch probe to the app origin; sidebar describes the sandboxed interface; clicks stay inside the iframe; HTML has scoped CSP + nosniff; CSS served as `text/css`; raw HTTP traversal (`%2e%2e`, backslash, encoded slash) returns 400 and unknown token 404; a plugin with a missing HTML entry shows “The plugin interface could not start” + `ui/missing.html was not found` + Try again with no iframe; no unexpected page/console errors beyond the intentional CSP block and missing-entry 500. Screenshots `TMP/ui-plugins-shots/ui-plugin-surface.png` / `ui-plugin-error.png`.
- **Regression:** legacy `plugins-smoke.mjs` **80/80 passed, zero errors** on port 5212 with the same Vite dev bridge.
- Desktop note: the custom protocol handler is covered by Rust unit tests and the packaged builds compile/launch, but the click-through inside the packaged desktop WebView was not automated; one manual open of `plugins-local-flow-canvas` in the desktop app is still worth doing.

## Findings

- **2026-12-23 — The plugin owns the center, not the shell.** The surface is a full-bleed iframe only inside the stage; rail, sidebar, top bar and Agent dock remain native React. The plugin can update the native breadcrumb through `surface.setTitle`, and future capabilities attach context to the native composer instead of drawing their own chat.
- **2026-12-23 — An opaque sandbox origin forces `postMessage(..., '*')` and scoped CSP.** With `sandbox="allow-scripts"` (no `allow-same-origin`) the iframe has an opaque origin: `'self'` cannot be used reliably in CSP, target origins must be `*`, and the host validates `event.source` plus the message schema. CSP sources therefore name the token path explicitly (for the dev origin too), which also stops plugin code from loading app scripts.
- **2026-12-23 — Token per UI entry folder.** `sha256(root + NUL + ui)` gives a stable opaque URL path; the protocol handler serves only the entry's parent folder, and canonicalization rejects symlinks leaving it. The token map is capped at 64 entries and cleared when full instead of growing unbounded.
- **2026-12-23 — CSP blocks inline scripts by design.** The fixture uses an external `app.js` and external CSS; inline styles are allowed so UI authors can use `style` attributes and `<style>` blocks. This is documented in `docs/06-plugins.md`.
- **2026-12-23 — Separate CSP for dev and desktop.** The Rust protocol uses `lantern-plugin://localhost/<token>/` (Windows `http://lantern-plugin.localhost/<token>/`); the dev middleware derives the scope from the request host and `/__lantern-plugin-ui/<token>/`, keeping the browser smoke faithful to production rules.
- **2026-12-23 — Dev and desktop share the same manifest and protocol.** `validate_ui_entry` (Rust) and `validatePluginUiEntry` (TypeScript) implement the same limits; `prepare_local_plugin_ui` resolves the same token name in both runtimes so switching between browser preview and packaged app needs no plugin changes.
- **2026-12-23 — Next slices.** Storage with quotas, workspace folder grants (read/write), asset serving for previews, and the agent context bridge remain pending (rows in `specs/README.md`); the Flow canvas plugin is built after those capabilities exist.
