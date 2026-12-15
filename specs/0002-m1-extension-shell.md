# 0002 — M1 extension shell

Status: verified
Milestone: M1
Covers: `docs/01-flow.md` (F0, tab states), `docs/03-editor.md` (shell, state surfaces, visual rules, accessibility, UI copy), `docs/05-build.md` (Stack, Extension manifest, M1)
Next step: done; next increment is 0003 (pending until M2 starts).

## Goal

Make Lantern exist as a real VS Code extension: the dedicated tab opens, F0 runs against the workspace through Trail (`trail status`, `trail build`), binaries resolve through settings and the login-shell PATH, and the checking / indexing / proposing / error surfaces render from host state messages.

## Scope

- Scaffold the extension: `package.json`, TypeScript strict, esbuild host bundle, Vite + React webview build, vitest, `.vscode/launch.json`.
- Host: command `lantern.open`, workspace root resolution (single and multi-root Quick Pick), one panel per repo root, webview lifecycle with strict CSP and nonce, output channel, settings (`lantern.trailPath`, `lantern.opencodePath`, `lantern.opencodeModel`), login-shell PATH resolution.
- `TrailAdapter` M1 subset: `status(root)` and `build(root)` through the resolved binary and login-shell PATH, typed errors (`trail-missing`, `build-failed`), stderr summary.
- F0 state flow in the panel: `checking` → `proposing` placeholder when `codeMap` is present; `graph-missing` when `codeMap` is null; `indexing` while `trail build` runs, then back to `checking`; error surfaces with working `Open settings` / `Build with Trail` / `Retry` actions; no-workspace error.
- Webview: React app with message handshake and the `checking`, `indexing`, `proposing`, `error` surfaces (copy, skeleton cards, indeterminate bar, theme variables, accessibility).
- A development-only env hook `LANTERN_DEBUG_STATE` (`checking`, `indexing`, `proposing`, `error-trail-missing`, `error-graph-missing`, `error-build-failed`, `error-agent-timeout`, `error-agent-error`, `error-agent-nonjson`, `error-tour-invalid`, `error-no-proposals`, `error-unsupported-graph-layout`, `error-no-workspace`) to render fake states in the Extension Development Host without running Trail.
- Tests for shell helpers, TrailAdapter (fake binary and real `trail` on a temp repo), state mapping and copy, webview state rendering.

## Out of scope

- OpenCode calls, context builders, proposals, choosing/generating/touring, persistence (M3–M4).
- Graph snapshot, `wiring.json` parsing, validation V1–V12, storage (M2).
- Shiki, code pane, guide pane, question block, ask box (M4).
- Product UI for faking states (the env hook is development-only and not contributed in the manifest).

## Contract delta

- `checking` had no copy in `docs/03-editor.md`: `Checking the code map…` added to the UI copy table at fold-back.
- Graph location is not hardcoded in M1: `trail status --json` is the source for graph presence. Observed in this slice: `trail build` on an unwired repo writes `<root>/graft/.graph/wiring.json` (plus `.ignore` / `.gitignore`), while a Trail-wired repo keeps `.trail/cache/.graph/wiring.json`; recorded in `docs/02-model.md` (Graph facts) and `docs/04-agent.md` (TrailAdapter) so M2 resolves the graph dir instead of assuming `.trail/cache`.
- No other contract changes.

## Approach

- Host files: `src/extension.ts`, `src/panel/LanternPanel.ts`, `src/panel/guideSession.ts`, `src/panel/states.ts` (failure/status → `UiState` copy and actions), `src/trail/TrailAdapter.ts`, `src/trail/shell.ts`, `src/shared/messages.ts`; webview: `webview/index.html`, `webview/src/main.tsx`, `App.tsx`, `components/StateSurfaces.tsx`, `styles.css`, `vite.config.mts`.
- Build: esbuild bundles the host to `dist/extension.js` (CJS, external `vscode`); Vite builds the webview to `dist/webview/` with relative asset URLs and `modulePreload: false`; the panel reads `dist/webview/index.html`, rewrites asset URIs with `webview.asWebviewUri`, injects the CSP nonce into script tags and adds the CSP meta tag.
- Shell: read `lantern.trailPath` from settings; if the value has no path separator, search it on the PATH captured once from `/bin/zsh -ilc 'print -r -- "$PATH"'`; spawn every child with that PATH.
- State flow lives in `GuideSession` (pure, testable) driven by `LanternPanel`: the webview posts `{ type: "ready" }`, the panel replies with the current `UiState`; the webview posts `{ type: "action", action }`, the panel runs `build` / `retry` / `open-settings`. In M1 reaching `proposing` shows the placeholder surface (no agent call yet).
- Dev hook: when `process.env.LANTERN_DEBUG_STATE` is set, the panel posts the matching fake state instead of running F0.

## Tasks

- [x] T1 — Scaffold: package.json (manifest: `lantern`, `Lantern`, publisher `local`, engines `^1.150.0`, command `lantern.open` title `Lantern: Open guide`, 3 settings), tsconfig, esbuild config, Vite config, vitest config, `.vscode/launch.json` + tasks, `.gitignore` updates; `npm install`.
- [x] T2 — Host foundation: `shell.ts`, `TrailAdapter.ts` M1, `states.ts`, `messages.ts`; unit tests for shell PATH parsing, binary resolution, status/build success and error mapping.
- [x] T3 — Panel and F0: `LanternPanel.ts` webview lifecycle/CSP/messages; `guideSession.ts`; `extension.ts` command, root resolution, settings/action handling, output channel, open-settings action, debug hook; tests for F0 state transitions with a fake trail binary and the real CLI.
- [x] T4 — Webview shell: React app + `StateSurfaces` for checking, indexing, proposing, error; copy exactly from `docs/03-editor.md` (+ checking row); VS Code theme CSS, visible focus, `prefers-reduced-motion`, ARIA live/alert; SSR render tests.
- [x] T5 — Build and verify: `npm run typecheck`, `npm test`, `npm run build`; verify F0 in Extension Development Host on Trackly (real trail: proposing; no-graph temp repo: graph-missing → Build with Trail → proposing; debug fake states; tab present).
- [x] T6 — Fold back: update `docs/03-editor.md` (checking copy), `docs/02-model.md` / `docs/04-agent.md` (graph location observation); set verified; update index/coverage; commit.

## Verification

- `npm run typecheck`, `npm test`, `npm run build` pass; `dist/extension.js`, `dist/webview/index.html` and hashed assets exist.
- Unit tests cover: login-shell PATH capture and binary resolution (including settings with absolute path), `trail status` JSON parse, `codeMap: null` → graph-missing, status/build process failure → typed errors, build failure with stderr detail, state-to-copy mapping for every error class, SSR render of checking / indexing / proposing / error surfaces.
- Extension Development Host on Trackly: `Lantern: Open guide` opens the tab and reaches the proposing surface after real `trail status`; on a temp repo without a graph it shows `Trail cannot find the code map.` with `Build with Trail`, and the build action runs real `trail build` and reaches proposing; `LANTERN_DEBUG_STATE` renders a fake state.
- No network calls; Lantern writes nothing into the repo (Trail's own `trail build` output is the only write and only after the student presses the button).
- `git status` clean after the fold-back commit; spec `verified`; index updated.

## Findings

Append-only while `doing`.

### Implementation

- Stack installed: TypeScript 7.0.2, Vite 8.4.4, React 19.3.1, esbuild 0.28.2, vitest 5.1.2, `@types/vscode` 1.150.0; `engines.vscode` is `^1.150.0`. Vite config renamed to `webview/vite.config.mts` (ESM warning gone); `build.modulePreload: false` keeps the CSP to a single nonce'd script; `webview/src/env.d.ts` declares `*.css`.
- Build output: `dist/extension.js` ~20.5 KB (+ sourcemap), `dist/webview/index.html` + `assets/index-*.css` (3.00 KB) + `assets/index-*.js` (221 KB, 68.88 KB gzip). The built HTML has one module script and one stylesheet, both rewritten to `vscode-webview-resource` URIs and the script given the CSP nonce.
- Host split: `GuideSession` is a vscode-free state machine so F0 transitions can be tested with vitest; `LanternPanel` owns the webview lifecycle, CSP, message handshake and the dev hook; `TrailAdapter` owns process spawning and binary resolution.
- Login-shell PATH: `/bin/zsh -ilc 'print -r -- "$PATH"'` returns nvm `node v24.24.0` bin first on this machine (the shell tool uses v24.21.0); spawning `trail` with that PATH works. `captureLoginShellPath` takes the last PATH-looking line of shell output so startup banners are ignored.
- `trail status <root> --json` on a folder with no graph exits 0 and returns `{"codeMap":null,"learnings":null,"workspace":null,"week":{"savedTokens":0}}` → mapped to `graph-missing`. A non-zero status or non-JSON output maps to `unsupported-graph-layout`.
- Graph location (folded back): `trail build` on an unwired temp repo wrote `graft/.graph/wiring.json` and added `graft/`, `.ignore`, `.gitignore`; Trackly (Trail-wired) keeps `.trail/cache/.graph/wiring.json`. M1 never reads the graph file; M2 must resolve the graph directory.
- Dev hook: `LANTERN_DEBUG_STATE` values are mapped in `src/panel/states.ts` (`debugState`); `error-build-failed` carries detail `trail build exited with code 1`; `open-settings` works in debug mode, other actions are no-ops. Not in the manifest, not a product contract.
- `activate` returns a small `LanternApi` (`getStates()`, `dispatchAction(root, action, setting?)`) used by the host smoke test; it is an internal test surface, not a product contract. The webview button and `dispatchAction` both call the same `GuideSession.handleAction`.
- Tests: 6 vitest files, 30 tests green (`tests/states.test.ts`, `shell.test.ts`, `trailAdapter.test.ts`, `guideSession.test.ts`, `webviewStates.test.tsx`, `trailReal.test.ts`). `tests/trailReal.test.ts` runs the real Trail CLI on a temp repo: status codeMap null → build → status nodes ≥ 1. `tests/host/smoke.cjs` is the Extension Development Host runner.

### Extension Development Host smoke (VS Code 1.150.0)

Command shape (temp `--user-data-dir` / `--extensions-dir`, `--disable-extensions`):

```
"/Applications/Visual Studio Code.app/Contents/MacOS/Code" \
  --extensionDevelopmentPath="$PWD" --extensionTestsPath="$PWD/tests/host/smoke.cjs" \
  --user-data-dir="$T/ud" --extensions-dir="$T/ext" --disable-extensions \
  --disable-workspace-trust --skip-welcome --skip-release-notes <workspace>
```

- **Trackly (real graph):** `Lantern: Open guide` opened the `Lantern` tab; host state `{"kind":"proposing"}`. Because the session starts only on the webview's `ready` message, this also proves the webview bundle loaded and ran under the CSP and the ready/state handshake works.
- **Temp repo without graph:** state `{"kind":"error","errorClass":"graph-missing","message":"Trail cannot find the code map.","actions":[{"id":"build","label":"Build with Trail"}]}`; after `dispatchAction(root, "build")` (same path as the button) real `trail build` ran and state became `{"kind":"proposing"}`; the temp repo gained `graft/`, `.ignore`, `.gitignore` (Trail's own output).
- **Debug fake state:** `LANTERN_DEBUG_STATE=error-build-failed` rendered state `{"kind":"error","errorClass":"build-failed","message":"Trail could not build the code map.","detail":"trail build exited with code 1","actions":[{"id":"build","label":"Retry"}]}` and tab present.
- VS Code's own agent-host logs are noisy and unrelated; the test runner exits 0 on success. Temp dirs were removed after the runs.

### Fold-back

- `docs/03-editor.md`: added `Checking | Checking the code map…` to the UI copy table.
- `docs/02-model.md` (Graph facts) and `docs/04-agent.md` (TrailAdapter): graph directory can be `.trail/cache/.graph/wiring.json` (wired) or `<root>/graft/.graph/wiring.json` (plain `trail build`); resolve through Trail, never hardcode.
- `README.md`, `AGENTS.md`, `specs/README.md`: status, index row 0002 verified, next increment 0003 pending.
- No ADR: no hard-to-reverse decision beyond the scaffold already fixed in `docs/05-build.md`.