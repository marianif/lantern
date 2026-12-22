---
title: "Plugins & Marketplace page (Hybrid E) with separate install, enable and uninstall lifecycle"
author: Federica
date: 2026-12-22
branch: main
id: l-899765c7
scope: repo
status: active
src: agent
touches:
  - app/src/components/Rail.tsx
  - app/src/components/SettingsModal.tsx
  - app/src/App.tsx
  - app/src-tauri/src/lib.rs
  - app/scripts/dev-bridge.ts
---

Plugins & Marketplace page (spec 0041, Hybrid E): implemented plugin registry/lifecycle in app/src/model/plugins.ts (built-in plugins system/files/git/coverage with disable-only rule; bundled preview catalog = Spec visualizer 1.0.0; local plugins parsed from plugin.json via parseLocalPluginManifest; PluginsState{builtins, installed} in AppState.plugins, persisted as opaque `plugins` JSON in Rust AppState + localStorage). Lifecycle is three separate operations: installBundledPlugin/installLocalPlugin (create enabled record), togglePluginEnabled (switch only), uninstallPlugin (third-party only; no-op for built-ins). Views added to WorkbenchView: 'plugins' (page) and 'plugin' (plugin surface); NavLocation adds pluginTab/pluginDetail/activePluginId with navKey `plugins|tab|detail` and `plugin|id`.
- UI: PluginsStage + PluginsSidebar + PluginSurfaceSidebar + PluginSurfaceStage in app/src/components/PluginsView.tsx; modals in PluginDialogs.tsx (install permissions/lifecycle copy, uninstall copy with switch-off hint, add-local with folder path + pickPluginFolder + inline manifest errors). SettingsModal got Plugins group at TOP OF RIGHT COLUMN above Code map (real modal has Agent in left column, unlike the mock) with third-party rows, built-in switches, Add local plugin… (modal opens above Settings, returns to Settings) and Open Plugins & Marketplace. Rail.tsx now registry-driven via builtinsEnabled + plugins + activePluginId (data-rail / data-rail-plugin attrs for tests); puzzle icon opens page. TopBar breadcrumbs Plugins › name.
- Built-in disable: disabling hides rail icon; an effect + handlers fall back to plugins page (view 'plugins', pluginDetail=id) if the active surface belongs to the disabled built-in/plugin. View families: system=overview/area/flow/stop/blast, git=changes/history, coverage=coverage/syllabus/chapter/tour.
- Spec visualizer: model/specVisualizer.ts selects specs/*.md + docs/adr/*.md (excludes README.md/TEMPLATE.md, max 8 specs / 6 ADRs newest first), parses first `# ` title, a forgiving `Status:` line (strip markdown, map verified/accepted/in progress/pending/superseded/rejected) and first substantive paragraph as tl;dr; renders native blocks in PluginSurfaceStage via readRepoFile (read-only bridge), stats + sections In force/Decisions, "Open file" → openFile(path). Empty/loading/error states. Local plugins render manifest.blocks with same renderer, eyebrow marks Local · unreviewed.
- Backend: Tauri command read_local_plugin_manifest(folder_path) in lib.rs (expand_repo_path, plugin.json only, ≤64KB, UTF-8) + dev-bridge mirror; bridge.ts readLocalPluginManifest + pickPluginFolder (native dialog Tauri only). Rust AppState got opaque `plugins` serde_json::Value (#[serde(default)]) next to syllabus_progress. AppState TS normalize calls normalizePluginsState.
- Honesty: no marketplace backend exists, so Discover shows one bundled plugin (Spec visualizer) plus "online marketplace isn't connected yet — Preview catalog" callout; no fake catalog entries. Local plugins are declarative only (blocks rendered; no code execution; storage/network permissions declared but not granted). Reserved ids: built-ins + bundled ids rejected for local manifests.
- Icons: Icon.tsx added puzzle→PuzzlePiece, download→Download, trash→Trash2, play→Play, folderPlus→FolderPlus, ban→Ban.
- Verification gotchas: Settings modal right column starts with Plugins group (`.st-body > div:nth-child(2) > section:first-child .st-label` = PLUGINS); rail buttons use data-rail="system|files|git|coverage|plugins|settings" and data-rail-plugin="<id>"; innerText uppercase on `.pg-side-title`/st labels — smoke comparisons need toLowerCase. Fixture TMP/plugins-fixture = clone of git-v2-fixture + sample specs/ADR files; local plugin fixtures TMP/plugins-local-course-notes (valid) and plugins-local-invalid (reserved id). Test commands: `LANTERN_OPENCODE_BIN=<TMP>/lantern-fake-opencode-git.py npx vite --port 5212 --strictPort true` then `node plugins-smoke.mjs` (68 checks). Final: Vitest 143/20 files, Cargo 33 pass/2 ignored, JS 713.19 kB gzip 199.30, CSS 203.13 kB gzip 30.71, debug 38.27 MiB, release 14.24 MiB, shell smoke 737 ms / 97.6 MB RSS.
