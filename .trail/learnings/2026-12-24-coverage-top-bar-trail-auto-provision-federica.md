---
title: "Coverage top bar, Trail auto-provision, Flow canvas authoring (specs 0060-0061)"
author: Federica
date: 2026-12-24
branch: main
id: l-c37835b7
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/lib.rs
  - app/scripts/dev-bridge.ts
  - app/src/components/TopBar.tsx
  - plugins/flow-canvas/ui/app.js
  - docs/08-flow-canvas.md
---

Specs 0060 + 0061.

## Decided
- Coverage has no top-bar pill; the left rail and Cmd+3 are the only navigation (breadcrumb inside stays).
- Trail is a required dependency. Rust trail.rs + dev bridge: resolve env override -> app-data tools/node_modules/.bin/trail -> PATH; if missing install @trailhq/trail-code@0.32.0 with npm --prefix <app_data>/tools (no sudo); if .trail/cache/.graph/wiring.json is missing/unreadable/invalid, create .trail/cache + .trail/.gitignore (cache/) and run trail build; serialized by mutex. Hooks: open_repo, refresh_code_map (forces rebuild), reading_digest. Tauri setup initializes tools dir. Dev overrides: LANTERN_TRAIL_TOOLS_DIR, LANTERN_TRAIL_PACKAGE, LANTERN_NPM_BIN.
- Flow canvas: empty new project (Untitled flow, 0 artifacts/links) + Initial project revision; legacy demo artifacts removed on load/reload by exact seed match (ignore x/y), links cleaned, one Removed demo artifacts revision; schema allows empty arrays, bounds 160-520 x 140-680.
- Canvas editing: multi-selection (selectedArtifacts + single element), Shift/Cmd-click, marquee on empty drag, Space+drag/middle-mouse pan, group drag, arrow nudge, inline-confirm delete (removes links), Cmd+D duplicate (remaps internal links), align/distribute, z-order, rename, 4-handle resize, multi Send to Agent; skill updated.

## Tried and ruled out
- trail build alone in a repo without .trail/cache writes legacy graft/; trail init writes .claude/ hooks too. Preparing .trail/cache + .trail/.gitignore is the minimal official-trail layout without touching Claude wiring.
- window.confirm is unreliable in the sandboxed plugin iframe; delete uses inline inspector confirmation.

## Watch out
- A click after drag/resize/marquee collapses selection unless suppressed: keep the click-suppression timestamp.
- Vite dev-bridge keeps plugin/state memory across smokes: restart it between flow-canvas-smoke and composer/history smokes after clearing .lantern-dev-*.
- Legacy restore of a demo snapshot is cleaned again on next load/reload; old revision files are not rewritten.

Verification: tsc clean; Vitest 177/177; Rust 64 passed/2 ignored; flow-canvas-smoke 40/40, composer-controls-smoke 17/17, history-commands-smoke 42/42; build JS 784.67kB gzip 219.63, CSS 231.89kB gzip 35.76; release 17.11 MiB installed once at /Applications/Lantern.app. Automated tests use fake ACP/trail/npm.
