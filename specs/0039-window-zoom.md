# 0039 — Window zoom

Status: verified
Milestone: Shell fixes after Syllabus & guided tour (after 0037)
Summary: The workbench handles window zoom itself: `⌘=` / `⌘+` zoom in, `⌘-` zoom out, `⌘0` resets, in 10% steps from 70% to 150%, applied through Tauri's webview zoom and persisted locally. Previously Tauri's `zoomHotkeysEnabled` was off by default, so `⌘+` did nothing in the desktop webview.
Covers: `app/src/model/zoom.ts` (+ `zoom.test.ts`), `app/src-tauri/capabilities/default.json`, `app/src/App.tsx`, `docs/03-editor.md`, `docs/05-build.md`.

## Goal

Match the VS Code-style window zoom the user expects: `⌘+` must zoom in (including Italian layout Shift+= and numpad +), `⌘-` zooms out, `⌘0` returns to 100%, and the level survives a restart. Tauri 2.13 has `zoomHotkeysEnabled` (default false) whose polyfill only ships fixed 20% steps, resets on reload and can miss layout variants, so the app controls zoom directly.

## Scope

- **Pure model (`model/zoom.ts`):** `ZOOM_MIN = 0.7`, `ZOOM_MAX = 1.5`, `ZOOM_STEP = 0.1`, `DEFAULT_ZOOM = 1`, `ZOOM_STORAGE_KEY = 'lantern-zoom-v1'`; `normalizeZoom` (clamp + 2-decimal rounding, non-finite → 1), `nextZoom(current, 'in' | 'out' | 'reset')`, `zoomPercent`, `parseStoredZoom`, `zoomActionFromEvent(event, isMac)`. The modifier is Meta on macOS and Ctrl elsewhere; Alt is rejected; Shift is allowed (`+`); `=`/`+`/`Equal`/`NumpadAdd` → in, `-`/`_`/`Minus`/`NumpadSubtract` → out, `0`/`Digit0`/`Numpad0` → reset.
- **Tauri permission:** `app/src-tauri/capabilities/default.json` adds `core:webview:allow-set-webview-zoom` (not part of `core:default`).
- **App wiring:** `zoomLevel` state is lazily read from localStorage (`lantern-zoom-v1`); an effect persists it and calls `getCurrentWebview().setZoom(zoomLevel)` from `@tauri-apps/api/webview` only in the Tauri runtime (browser dev preview keeps native browser zoom); a capture-phase `keydown` listener maps keys with `zoomActionFromEvent`, calls `preventDefault` + `stopPropagation` and updates the level, so it works while Monaco or the terminal has focus. Restoring happens on mount because Tauri does not restore zoom by itself.
- **Out of scope:** per-editor font size, pinch/ctrl-wheel zoom, zoom UI buttons/settings row.

## Verification

- `npx vitest run src/model/zoom.test.ts` — **22 passed**.
- `npm run typecheck` — pass.
- `cargo test` — 33 passed, 0 failed, 2 ignored (capability JSON changed only).
- Builds: JS **635.24 kB** (gzip 179.91 kB), CSS **188.44 kB** (gzip 28.56 kB); Tauri debug **38.24 MiB**, release **14.19 MiB**; shell smoke `LANTERN_PAGE_LOADED` at **1,376 ms**, idle RSS **96.3 MB**.
- Manual check in the built Tauri app: `⌘=`, `⌘+` (Shift+=), numpad +, `⌘-`, `⌘0`; restart keeps the zoom level; browser preview is unaffected.

## Findings

- **2026-12-22 — Tauri's stock zoom polyfill was off and too coarse.** `zoomHotkeysEnabled` defaults to false; enabling it only gives fixed 20% steps, resets to 100% on reload and its polyfill does not fit the app's responsive breakpoints. Handling zoom ourselves through `core:webview:allow-set-webview-zoom` + `getCurrentWebview().setZoom` gives VS Code-like shortcuts (`⌘=`, `⌘+` via Shift+=, numpad +, `⌘-`, `⌘0`), 10% steps from 70% to 150%, and persistence across launches. The listener runs in the capture phase so Monaco and the terminal keep focus; the browser dev preview keeps native browser zoom.
