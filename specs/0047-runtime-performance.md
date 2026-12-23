# 0047 — Runtime performance quick wins: non-blocking commands, VCS cache, streaming batching and lazy panels

- **Status:** verified
- **Milestone:** Efficiency — keep the UI thread free and stop repeating expensive local work
- **Covers:** `docs/02-model.md` (storage, VCS payloads, dock prefs, repository access), `docs/04-agent.md` (command boundary), `docs/01-flow.md` (Agent panel lifecycle), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0046 (agent cache and session reuse).

## Goal

Heavy local work no longer blocks Tauri's main thread, repeated `read_change_set` calls stop re-forking git for an unchanged working tree, agent streaming stops re-rendering per token, and hidden Agent docks stop opening ACP sessions until first shown. Structural graph/IPC work stays a tracked follow-up.

## Scope

### Non-blocking Tauri commands
- Added blocking implementations (`*_blocking`) and `#[tauri::command]` async wrappers using `tauri::async_runtime::spawn_blocking` for: `open_repo`, `refresh_code_map`, `read_repo_file`, `get_app_state`, `set_app_state`, `detect_local_agents` (lib.rs); `agent_probe`, `agent_ask`, `reading_models` (acp.rs); `reading_digest` (reading.rs); `read_change_set`, `read_history`, `read_commit_detail`, `read_commit_file_diff` (vcs.rs). Internal callers and tests use the blocking functions; the invoke names stay the same.
- `walk_repo_files` ignores additional generated/dependency folders: `target`, `vendor`, `Pods`, `.gradle`, `.dart_tool`, `.cache`, `tmp` (cap 5000 unchanged).

### VCS change-set cache
- `read_change_set_blocking` caches the last `ChangeSet` per repository (up to 8 repos) keyed by branch + HEAD hash + porcelain status + mtime/size of every changed path. A hit returns the cached files with a refreshed `fetchedAt` (the change-set fingerprint ignores `fetchedAt`); any content, status, branch or HEAD change misses and recomputes. This removes the N+1 git diff fan-out on repeated Changes clicks/reopens for an unchanged working tree.
- `openRepository` no longer eagerly loads history: `read_history` runs lazily when a Git surface opens (existing `openHistory` / tab / palette paths already call it).

### Streaming, rendering and lazy Agent panel
- `AgentPanel` event subscription batches incoming ACP events into ~33 ms windows before one `setConv` reduction, and `AgentMessageBody` is wrapped in `React.memo` so unchanged messages skip re-parsing on streamed chunks.
- The Agent panel initializes its ACP session only after it becomes active (dock open): `active` comes from `agentDockOpen`, an internal `activated` latch keeps the session/transcript alive after the first open, and a closed dock at repository open spawns no panel child or `session/new`. The default dock is open, so the visible panel still initializes immediately.
- `GitSidebar` precomputes the known repository path set once per `(codeGraph, repoFiles)` via `buildKnownPaths` and passes it to `reasoningCheckForDecision`, instead of rebuilding a Set over all graph nodes and files for every decision on every render.
- Dock resize preferences are written to `localStorage` after a 150 ms debounce instead of on every pointer move.

### Out of scope (tracked as pending follow-ups)
- Compact graph projection over IPC, parsed graph caching in Rust and a node cap for very large repos.
- LSP commands (`lsp_open_file`, `lsp_diagnostics`, …) and state-backed agent session commands (`agent_new_session`, `agent_load_session`, `agent_prompt`, …) remain sync Tauri commands (AgentManager state is not freely cloneable); lazy panel init keeps them off the repo-open path while the dock is hidden.
- Moving full-graph derivations into a worker; per-area incremental reading regeneration (pending row in the index).

## Contract delta

- No invoke-name changes. New internal `*_blocking` functions; async command wrappers.
- `read_change_set` may return a cached result with refreshed `fetchedAt`; `read_history` is no longer requested at repository open.
- Agent panel `active` prop / activation latch; message batching (~33 ms); dock prefs persistence debounce.

## Verification

- `npx tsc --noEmit` clean; `npm test` **155 passed across 20 files** (new `buildKnownPaths` assertion in `v22.test.ts`).
- `cargo test --lib` **44 passed, 2 ignored** — new `change_set_cache_hits_and_invalidates_when_a_file_changes` (cache hit returns the same diff; editing the file invalidates and returns the new diff); existing reading/ask/digest tests call the blocking implementations and pass.
- `npm run build` — JS **724.86 kB** (gzip **203.28 kB**), CSS **217.07 kB** (gzip **33.50 kB**).
- `npm run tauri:build` — debug **42.05 MiB**; `npm run tauri:release` — release **16.19 MiB**; `npm run smoke:shell` — launched, **1,788 ms**, idle RSS **98.2 MB**, bundle 16.2 MB.
- **Playwright regressions:** `reading-resilience.mjs` **37/37**, `cache-smoke.mjs` **12/12**.
- **Playwright `perf-smoke.mjs` (Vite dev bridge, fake OpenCode, 1440×1000): 6/6 passed, zero errors** — with the dock saved closed, opening a repository spawns **no** panel `session/new`; opening the dock initializes it once; a submitted message streams through the batched reducer and renders the answer plus the rejected-write permission row; closing and reopening the dock keeps the transcript and does not spawn another session.

## Findings

- **2026-12-23 — Tauri command macro vs `pub async fn`.** In this Tauri version a `pub async fn` with `#[tauri::command]` in the crate root collides on the generated macro names (`__cmd__*` defined twice); private async wrappers in `lib.rs` and `pub(crate) async fn` in submodules compile cleanly. Heavy work stays in named `*_blocking` functions so tests and internal callers keep working without a runtime.
- **2026-12-23 — Change-set cache key must include file stats, not only git status.** Porcelain status alone cannot see a second edit to an already-modified file, so the key adds branch, HEAD and each changed path's mtime nanos + size; the test edits the same file twice and asserts the diff updates. `fetchedAt` is refreshed on a hit and stays out of `changeSetFingerprint`.
- **2026-12-23 — History was loaded on every repository open.** The Git surface already loads it on demand (`openHistory`/tab/palette), so removing the eager `loadHistory` call in `openRepository` drops a 40-commit multi-branch `git log` from the open path without changing any view.
- **2026-12-23 — Lazy Agent panel only helps when hidden.** `DEFAULT_AGENT_DOCK_PREFS.open` is true, so a fresh profile still initializes the panel right after repo open (the dock is visible). The `activated` latch prevents re-initialization on dock toggles and keeps the transcript; a saved-closed dock now spawns no ACP child until the user opens it.
- **2026-12-23 — Streaming batching stays UI-only.** Rust still emits one Tauri event per chunk; batching in the panel listener (33 ms) plus memoized message bodies removes the per-token render/citation parse while keeping event order through the existing reducer.
- **2026-12-23 — Structural graph work deferred honestly.** Compact graph IPC / parsed-graph cache / worker-side derivations are larger contract changes and are recorded as a pending row rather than half-done; current measurements reflect only the quick wins above (bundle grew ~0.5 MB from the async wrappers).
