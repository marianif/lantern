---
title: Extension host process (QuickJS via --plugin-host) and code-bearing local plugins; marketplace coming soon
author: Federica
date: 2026-12-22
branch: main
id: l-d6ea9a3d
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/main.rs
  - app/src-tauri/src/lib.rs
  - app/scripts/dev-bridge.ts
  - app/src/components/PluginsView.tsx
  - app/src/model/plugins.ts
---

Extension host process (spec 0042) + marketplace coming soon: local plugins may name manifest `entry` (single .js/.mjs/.cjs, blocks optional with entry; parseLocalPluginManifestObject regex + error text). Rust `app/src-tauri/src/plugin_host.rs`: HostRequest/HostResponse camelCase JSON; execute_plugin_request runs plugin in QuickJS via rquickjs 0.15.0 (32MB mem, 256KB stack, interrupt handler deadline default 2500ms clamp 50-10000); wrapper is CommonJS-ish `(function(){ var module={exports:{}}; var exports=module.exports; <code>; ... handler = module.exports.surface; context=JSON.parse(...); result=handler(context); return JSON.stringify({ok:true,document}) })()`; globals expose only `lang.tern.readFile(rel)` -> read_file_guarded (normalize relative, must be in repoFiles whitelist, canonical real path must stay under canonical repo root, <=1MB, no NUL, UTF-8) throwing Exception::throw_message. Errors/JS exceptions formatted via ctx.catch() + Exception::from_object().message(); wrapper catches handler throws & JSON failures. run_from_stdio reads one JSON from stdin, writes one JSON line stdout; main.rs checks `--plugin-host` BEFORE Tauri run so same binary is the host (no sidecar bundling); run_surface_process spawns current_exe --plugin-host, stdin request, stdout reader thread + recv_timeout(4500ms), kills on timeout, stderr null; Tauri command run_local_plugin_surface is async + spawn_blocking. Tests: 5 unit tests in plugin_host.rs + integration tests/plugin_host_cli.rs using env!("CARGO_BIN_EXE_lantern") + --plugin-host stdio.
- Dev bridge mirror: scripts/dev-bridge.ts run_local_plugin_surface uses node:vm runInNewContext with same wrapper/context/only `lang` sandbox and sync readTracked (realpathSync/statSync/readFileSync, same guards) + timeout; this is what browser Playwright smoke exercises (desktop QuickJS path verified via cargo unit + CLI tests + manual `target/release/lantern --plugin-host` run, not automated in WebView).
- Frontend: bridge.runLocalPluginSurface; model.normalizeHostDocument sanitizes host docs (title required, lede, <=12 sections, <=40 rows, <=6 stats, caps, file safe relative path). PluginsView: LocalPluginSurface (loading "Running <entry> in the extension host…", error "The plugin stopped" + message + Try again button increments attempt, ready NativeDocument), PluginSurfaceStage gets `record` prop and dispatches entry plugins to LocalPluginSurface; eyebrow/sidebar chips "Extension host"; detail adds Runtime kv, updated local callout/fine print/review copy; Local tab + AddLocal modal copy updated. Marketplace coming soon: sidebar item `Soon` chip (.pg-side-soon) + title, Discover eyebrow chip "Marketplace · coming soon", callout starts "<b>Marketplace · coming soon.</b>" (still contains "online marketplace isn’t connected yet"), sidebar note "Marketplace is coming soon.", Settings empty line "No third-party plugins yet. Add a local plugin or open Plugins & Marketplace."
- Verification: Vitest 145/20 files (plugins.test 11 incl. entry + normalizeHostDocument); Cargo lib 38 passed 2 ignored + CLI integration 1 passed; tsc clean; build JS 718.07 kB gzip 200.34, CSS 203.43 kB gzip 30.73; Tauri debug 40.41 MiB, release 15.50 MiB; shell smoke 1632ms / 97.6MB; Playwright plugins-smoke 80/80 zero errors (fixtures TMP/plugins-local-js-stats with entry main.js using lang.tern.readFile + blocked ../../etc/passwd row, and plugins-local-js-error throwing "boom from the plugin"); plugins-1280 no overflow. Gotcha: writing fixture JS through JS template literals ate backslashes — use raw heredoc/@input for JS fixtures; release binary `--plugin-host` verified via python subprocess with JSON request.
