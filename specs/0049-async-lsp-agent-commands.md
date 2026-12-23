# 0049 — Non-blocking LSP and state-backed Agent commands

- **Status:** verified
- **Milestone:** Efficiency — finish moving blocking work off Tauri's main thread
- **Covers:** `docs/04-agent.md` (command boundary), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0048 (review follow-ups).

## Goal

Spec 0047 moved stateless heavy commands onto `spawn_blocking`; LSP features and the state-backed Agent session commands still ran synchronously on the main thread. This slice makes every remaining blocking command async without changing invoke names or UI behavior.

## Scope

### Shared manager handles
- `LspManager` derives `Clone`; its `sessions` map is held in an `Arc<Mutex<HashMap<...>>>` so a cloned handle references the same running language-server sessions. `shutdown_all` still stops every session.
- `AgentManager` becomes a cheap `Clone` wrapper around `Arc<AgentManagerInner>`; `AgentManagerInner` owns the `Mutex<Option<Arc<AcpRuntime>>>` and its `Drop` stops the runtime only when the last handle is gone. `runtime_for`, `stop_current` and `stop_all` keep the same behavior.

### Async command wrappers
- LSP: `lsp_open_file`, `lsp_diagnostics`, `lsp_hover`, `lsp_definition`, `lsp_shutdown` are async Tauri commands that clone the manager handle and call their `*_blocking(&LspManager, …)` implementation on `tauri::async_runtime::spawn_blocking`. `lsp_shutdown` returns `Result<(), String>` (async commands with a `State` reference must return `Result`).
- Agent session: `agent_new_session`, `agent_load_session`, `agent_set_config`, `agent_prompt`, `agent_cancel`, `agent_close` clone the manager handle and run their `*_blocking(&AgentManager, AppHandle, …)` implementation on `spawn_blocking`. `agent_close` returns `Result<(), String>` for the same reason.
- Invoke names, payloads and UI behavior are unchanged; the dev bridge is unaffected.

## Verification

- `cargo test --lib` — **46 passed, 2 ignored** (new `cloned_manager_handles_share_one_session_map` in lsp.rs and `cloned_agent_manager_handles_share_one_runtime_slot` in acp.rs; all existing LSP/ACP tests pass).
- `npx tsc --noEmit` clean; `npm test` **155 passed across 20 files**.
- `npm run build` — JS **725.47 kB** (gzip **203.42 kB**), CSS **217.07 kB** (gzip **33.50 kB**); `npm run tauri:build` debug **42.88 MiB**; `npm run tauri:release` release **16.71 MiB**; `npm run smoke:shell` **1,632 ms**, RSS **96.4 MB**, bundle 16.7 MB.

## Findings

- **2026-12-23 — Async Tauri commands with `State` references must return `Result`.** `agent_close` and `lsp_shutdown` returned `()`; the macro rejects non-`Result` async commands taking references. Both now return `Result<(), String>`, which serializes as `null` for the existing frontend wrappers.
- **2026-12-23 — Manager Drop must not run per clone.** Deriving `Clone` directly on `AgentManager` with its existing `Drop` would stop the ACP runtime when a spawned blocking closure's handle is dropped. Moving state and `Drop` into `AgentManagerInner` behind `Arc` keeps the runtime alive until the managed state itself is dropped at app exit.
- **2026-12-23 — LSP sessions already used `Arc<LspSession>`.** Only the manager map needed an `Arc` wrapper for cloning; the per-session `Drop` still kills the child when the last map entry is removed or the manager shuts down.
- **2026-12-23 — Frontend unchanged.** The async conversion is transparent to `app/src/api/bridge.ts`; no Playwright behavior changed, so the dev-bridge smokes from 0048 remain valid.
