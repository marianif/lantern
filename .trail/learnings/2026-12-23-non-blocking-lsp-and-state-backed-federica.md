---
title: Non-blocking LSP and state-backed Agent commands via shared Arc handles (spec 0049)
author: Federica
date: 2026-12-23
branch: main
id: l-0fa80aea
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/lsp.rs
  - app/src-tauri/src/acp.rs
  - docs/04-agent.md
---

Async LSP and state-backed agent commands (spec 0049). lsp.rs: LspManager derive(Default, Clone) with sessions: Arc<Mutex<HashMap<String, Arc<LspSession>>>>; lsp_open_file/lsp_diagnostics/lsp_hover/lsp_definition/lsp_shutdown are pub(crate) async wrappers cloning state.inner() then spawn_blocking on *_blocking(&LspManager, ...); lsp_shutdown must return Result<(),String> (async command with State ref). acp.rs: AgentManager is Clone wrapper around Arc<AgentManagerInner>; AgentManagerInner owns runtime Mutex<Option<Arc<AcpRuntime>>> + Drop stops runtime once (not per clone); agent_new_session/load_session/set_config/prompt/cancel/close are pub(crate) async wrappers cloning manager handle + spawn_blocking on *_blocking(&AgentManager, AppHandle, ...); agent_close returns Result<(),String>; agent_cancel reads manager.inner.runtime. Tests: lsp cloned_manager_handles_share_one_session_map; acp cloned_agent_manager_handles_share_one_runtime_slot. Gotcha: Tauri async command macro errors "async commands that contain references as inputs must return a Result" for ()-returning State commands. Invoke names unchanged; dev bridge untouched. Verify: cargo 46 passed 2 ignored; Vitest 155/155; tsc clean; build JS 725.47/CSS 217.07; Tauri debug 42.88MiB release 16.71MiB; smoke 1632ms RSS 96.4MB.
