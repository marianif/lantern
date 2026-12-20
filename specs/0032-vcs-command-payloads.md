# 0032 — Fix VCS bridge payloads (`repoPath`) for Change entry & History in Tauri

Status: verified
Milestone: Hotfix after Overview V3.3 (Change entry / History in the desktop app)
Summary: Fixes the Tauri command argument mismatch that made Change entry (and History & why / commit detail) fail in the desktop app with `invalid args 'repoPath' for command 'read_change_set': missing required key repoPath`. `api/bridge.ts` now sends `{ repoPath }` to `read_change_set`, `read_history` and `read_commit_detail` (matching the Rust `repo_path` parameters via Tauri camelCase), and the dev bridge accepts `repoPath` (with `path` fallback). Adds a Vitest regression test for the three payloads.
Covers: `app/src/api/bridge.ts`, `app/scripts/dev-bridge.ts`, `app/src/api/bridge.test.ts`, `specs/README.md`.

## Goal

Make the Change entry section work again in the real Tauri app: the view failed before loading because the frontend called `read_change_set` with `{ path }` while `vcs::read_change_set(repo_path: String)` expects Tauri's camelCase key `repoPath`. The same mismatch affected `read_history` and `read_commit_detail` (History & why and commit detail). The dev browser bridge did not show the bug because it read `body.path`.

## Scope

- `app/src/api/bridge.ts`: `readChangeSet` → `call('read_change_set', { repoPath: path })`; `readHistory` → `call('read_history', { repoPath: path })`; `readCommitDetail` → `call('read_commit_detail', { repoPath: path, hash })`.
- `app/scripts/dev-bridge.ts`: `read_change_set`, `read_history`, `read_commit_detail` handlers read `String(body.repoPath ?? body.path ?? '')` so both browser preview and desktop payloads work.
- New `app/src/api/bridge.test.ts`: stubs fetch in browser-preview mode and asserts the three command URLs and bodies (`{ repoPath }`, `{ repoPath, hash }`).
- No Rust changes: `vcs.rs` command signatures and `ChangeEntryView`/`HistoryView` were already correct.

## Verification

- `npm run typecheck` — pass. `npm test` — **55/55 passed** across 10 files (new bridge payload regression test).
- `cargo test` — 29 passed, 0 failed, 2 ignored.
- `npm run build` — pass; main JS 548.22 kB (gzip 151.06).
- `npm run tauri:build` — debug 37.76 MiB; `npm run tauri:release` — release 14.03 MiB; `npm run smoke:shell` — launched 1,900 ms, idle RSS 96.0 MB, `LANTERN_PAGE_LOADED`.
- **Dev Playwright smoke on Story Room** (bridge payload now `repoPath`): Change entry loaded `branch main · 1 changed files · +31 −0 diff lines`, sidebar `Changes · 1 files · SAFE TO SKIM settings.json +31 −0`, no `Changes unavailable`; `Diff proof` opened `.vscode/settings.json` (untracked, safe to skim, real diff); History & why loaded `6 recorded decisions (ADRs) · 20 recent commits · 292 files`, sidebar populated; zero page/console errors.
- Story Room untouched.

## Findings

- 2026-12-20 — Tauri `#[tauri::command]` Rust parameters named `repo_path` are invoked from JS with camelCase `repoPath`; the bridge had `{ path }`, which worked only in the dev bridge (`body.path`). Fixed all three VCS commands and added a Vitest guard.
- 2026-12-20 — Docs folded back: `specs/0032-vcs-command-payloads.md` (verified), `specs/README.md` (0032 verified). No behavior/surface changes.
