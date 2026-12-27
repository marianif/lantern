---
title: "Lume 0.1: learning paths plugin, calibration, host theme push (specs 0087/0088)"
author: Federica
date: 2026-12-27
branch: main
id: l-af330326
scope: repo
status: active
src: agent
touches:
  - README.md
  - app/package.json
  - app/src/App.tsx
  - app/src/components/PluginsView.tsx
  - app/src/components/RichPluginSurface.tsx
  - docs/05-build.md
  - docs/06-plugins.md
  - docs/07-ui.md
  - specs/README.md
---

Lume 0.1.0 (specs 0087 + 0088) is the second first-party local UI plugin, plugins/lume, built only on the public bridge. Theme push for sandboxed UI plugins lives in app/src/model/pluginTheme.ts (PLUGIN_THEME_TOKENS, 43 bounded tokens; buildThemePayload trims and omits empty/non-string values; collectThemePayload reads computed root custom properties) and RichPluginSurface pushes init.theme plus a deferred { type: 'event', name: 'theme' } until document.documentElement.dataset.theme matches the requested theme, naming the payload after the applied theme so name and tokens always agree. Frontend-only: no dev-bridge or Rust changes were needed because both host and iframe run the same React code; smoke:lume proves host/iframe --panel and --blue-fill equality, and smoke:flow still passes 19/19. Lume content cannot be fetched (connect-src 'none'), so plugins/lume/content/*.json is validated by ui/schema.js (UMD: classic script in the browser, CommonJS in Node) and scripts/build-content.mjs compiles it to ui/content.js; --check fails on drift and runs in Vitest. Real plugin decisions that differ from the static design: no mock topbar/dock/study pill inside the iframe (native sidebar through surface.setPanel/panel.select, titles via surface.setTitle, honest toasts); calibration probe is a deterministic single-choice IAM-role question (wrong option = misconception) instead of sample free-text interviewer replies, while interviewer/sparring are optional chat skills driven by agent.attachContext; review cards are scheduled when a lesson is marked done and Review shows an empty state until due (smoke edits dueAt in .lantern/plugin-data/lume.json while the surface is closed to grade); generate-a-path polls workspace.files/readText every 2.5 s and re-validates files with normalizeTrack. Gotchas: browser workspace.files returns HTTP 500 for a missing folder, so probing tracks/custom before it exists logs a known console error the smokes filter; fill templates may repeat a blank id, so typing mirrors the value into every matching input; guided lab dist/server.js must only be syntax-checked because running it starts a listening server; the default workbench stage is ~766x820 px, so the table grid stays two-column down to 600 px. Verification: Vitest 286/286 across 31 files, tsc/build clean, smoke:lume 11/11, smoke:flow 19/19, package dist/plugins/lume-0.1.0.zip (sha256 82c913eb…97e169). Real provider turns for tutor/examiner/track-author/interviewer/sparring remain manual follow-up.
