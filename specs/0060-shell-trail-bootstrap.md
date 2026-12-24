# 0060 — Shell cleanup and automatic Trail provisioning

- **Status:** verified
- **Milestone:** Shell polish + required Trail dependency bootstrap
- **Date:** 2026-12-24
- **Covers:** `docs/01-flow.md` (top bar, Coverage surfaces), `docs/03-editor.md` (top bar), `docs/04-agent.md` (Trail dependency), `docs/02-model.md` (Trail map writes), `docs/05-build.md`, `docs/07-ui.md`, `PRODUCT.md`, `README.md`, `AGENTS.md`, `specs/README.md`
- **Preceded by:** spec 0059 (Agent composer controls).

## Context

Coverage was reachable from both the left rail and a top-bar pill, which duplicated navigation and crowded the top bar. Trail is a hard dependency of the code map and reading digest, but the app only resolved an existing `trail` binary and failed with “Run trail build first” when a repository had no `.trail/cache/.graph/wiring.json` or no Trail CLI was installed.

## Scope

- Remove the **Coverage** pill from `TopBar.tsx`; Coverage stays in the left rail (the only nav home), the breadcrumb when inside Coverage/Syllabus/Chapter/Tour, and the `⌘3` shortcut.
- Rust `trail.rs`: shared Trail bootstrap with app-data tools dir (`app_data_dir()/tools`, initialized in Tauri `setup`; `LANTERN_TRAIL_TOOLS_DIR` override for dev/tests), `LANTERN_TRAIL_BIN` override, managed executable lookup (`<tools>/node_modules/.bin/trail`), and `LANTERN_TRAIL_PACKAGE` override. Default package is pinned to `@trailhq/trail-code@0.32.0`.
- `ensure_trail_ready(root)`:
  1. Resolve `trail` (env override → managed tools dir → PATH/extra bins). If missing, resolve `npm` (env `LANTERN_NPM_BIN` → PATH/nvm/homebrew) and run `npm install --prefix <tools> --no-audit --no-fund --loglevel=error <package>`; verify the executable exists.
  2. If `.trail/cache/.graph/wiring.json` is missing, unreadable or has no nodes, prepare `.trail/cache` and write `.trail/.gitignore` (`cache/`) only if absent (so Trail uses `.trail/cache` instead of legacy `graft/`, without editing `.claude/` or global Trail wiring), then run `trail build`. Fail with the trimmed stderr when build fails or produces no readable map.
  3. Serialize concurrent ensures with a process mutex.
- Hook points: `open_repo` (on failure returns the existing unavailable snapshot with the real message and whether a Trail binary resolves), `refresh_code_map` (ensures Trail, forces `trail build`, reopens snapshot), `reading_digest` (ensures Trail/readable map before reading wiring, so agent reading no longer fails on a missing map). `env_with_trail_path` includes the managed bin directory. Reading/narration helper sessions keep their read-only ACP config.
- Dev bridge mirrors the same logic under `<app>/.lantern-dev-tools` (`LANTERN_TRAIL_TOOLS_DIR` / `LANTERN_NPM_BIN` / `LANTERN_TRAIL_PACKAGE` overrides) with `ensureTrailReadyDev` in `openRepoDev`, `refreshCodeMapDev` and `readingDigestDev`, including layout preparation and build verification.
- Unit tests in `trail.rs`: pinned package default, map readiness rejects missing/invalid/empty graphs, `run_trail_build` prepares `.trail/cache` + `.trail/.gitignore` and uses a fake `trail` script without legacy `graft/`.

## Out of scope

- Global/system-wide Trail installation, auto-installing npm/Node, auto-updating Trail beyond the pinned package, auto-rebuilding a stale “Behind” map on every open (explicit Refresh remains), Trail telemetry configuration, Flow canvas changes (spec 0061).

## Verification

- `npx tsc --noEmit` clean; `npm test` **177/177** across 22 files.
- Rust `cargo test --lib` → **64 passed, 2 ignored** (includes 3 new `trail` tests).
- Dev-bridge bootstrap test (Vite on 5216 with a fake `npm` and fake `trail`, isolated `HOME` + `LANTERN_TRAIL_TOOLS_DIR`, fresh git repo without `.trail`): `POST /__lantern/open_repo` returned `in_sync` with `trailAvailable: true`, installed `tools/node_modules/.bin/trail`, created `.trail/cache/.graph/wiring.json` + `.trail/.gitignore`, and did not create `graft/`; `reading_digest` then returned `lantern-reading-digest/v1` without “Run trail build first”.
- **Playwright regressions (fake ACP):** `composer-controls-smoke.mjs` **17/17** (new check C-1: no Coverage pill in the top bar, Coverage rail button present; plus composer/History regressions), `history-commands-smoke.mjs` **42/42**, `flow-canvas-smoke.mjs` **40/40** (spec 0061). Only expected console entry is the simulated missing-session HTTP 500.
- **Real Trail layout check:** dev bridge on a fresh temp git repo without `.trail` returned `in_sync` with 2 nodes after automatically running real Trail `build`, creating `.trail/cache` + `.trail/.gitignore` and no legacy `graft/`.
- **Build & install:** `npm run build` → JS **784.67 kB** (gzip 219.63), CSS **231.89 kB** (gzip 35.76); `npm run tauri:release` → **17.11 MiB** bundle installed as the single `/Applications/Lantern.app` (embedded `index-BSVhPfb5.js` + `index-BOWqPp3s.css`, new Trail strings present; duplicate debug/release bundles removed).
- Real OpenCode model interaction remains a manual follow-up (automated tests use fake ACP/trail/npm; never a paid model call).

## Findings

- **2026-12-24 — Trail falls back to legacy `graft/` unless the repo is on Trail.** In trail 0.30.5, `trail build` alone in a repo with no `.trail/cache` writes `graft/`, and `trail init` also writes `.claude/` + hook files. Creating `.trail/cache` and `.trail/.gitignore` (`cache/`) is enough for `trail build` to write the expected `.trail/cache/.graph/wiring.json` without extra agent wiring.
- **2026-12-24 — Install under app data, never sudo.** Installing the pinned package with `npm --prefix <app_data>/tools` avoids global permission failures and keeps the pinned version deterministic; PATH/nvm/homebrew are still searched first for an existing Trail, and any failure surfaces honestly in the code-map/reading error states.
- **2026-12-24 — One ensure point covers open, refresh and reading.** Hooking `ensure_trail_ready` into `open_repo`, `refresh_code_map` and `reading_digest` fixes both the repository snapshot and the agent reading failure (“No readable Trail code map … Run trail build first”). The dev bridge mirrors it so browser preview tests exercise the same bootstrap.
