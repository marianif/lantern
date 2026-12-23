---
title: "Runtime performance quick wins: non-blocking commands, VCS cache, batched streaming, lazy Agent panel (spec 0047)"
author: Federica
date: 2026-12-23
branch: main
id: l-0cc3b402
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/lib.rs
  - app/src-tauri/src/vcs.rs
  - app/src-tauri/src/acp.rs
  - app/src-tauri/src/reading.rs
  - app/src/App.tsx
  - app/src/components/AgentPanel.tsx
  - app/src/components/GitViews.tsx
  - docs/02-model.md
  - docs/04-agent.md
---

Runtime performance quick wins (spec 0047). Rust async commands: Tauri #[tauri::command] + pub async fn in crate root causes __cmd__ name duplicate macro errors; private async wrapper fns in lib.rs and pub(crate) async fn in submodules work. Added *_blocking fns + spawn_blocking wrappers: lib.rs open_repo/refresh_code_map/read_repo_file/get_app_state/set_app_state/detect_local_agents (tests updated to *_blocking); vcs.rs read_change_set/read_history/read_commit_detail/read_commit_file_diff; reading.rs reading_digest; acp.rs agent_probe/agent_ask/reading_models. Tests use *_blocking. vcs.rs: change_set_cache() global Mutex<HashMap<repo,(key,ChangeSet)>> cap 8; key = branch+HEAD+porcelain status + per-path mtime_nanos/size; hit returns clone with refreshed fetched_at; cache test change_set_cache_hits_and_invalidates_when_a_file_changes. IGNORED_DIRS add target, vendor, Pods, .gradle, .dart_tool, .cache, tmp. Frontend: App.tsx removed eager loadHistory in openRepository (lazy via openHistory/tabs/palette), dock prefs localStorage write debounced 150ms, AgentPanel gets active={agentDockOpen}; AgentPanel.tsx adds active prop + activated latch (hidden dock defers agent_new_session/load_session until first open; stays mounted after), pendingEventsRef + 33ms flush timer batches agent events into one setConv reduce, AgentMessageBody wrapped React.memo, imports AgentEvent; history.ts buildKnownPaths(graph, repoFiles) + reasoningCheckForDecision optional known override; GitViews GitSidebar memoizes knownPaths per codeGraph/repoFiles and passes to decision checks. Gotchas: DEFAULT_AGENT_DOCK_PREFS.open is true so fresh profile still initializes panel on open; perf-smoke sets localStorage lantern-agent-dock-v1 {open:false} via addInitScript to verify hidden dock spawns 0 session/new then opening dock spawns 1; topbar dock toggle aria-label Open/Close agent panel; AgentDock close also has same aria-label (use .first()). Fake opencode counts session/new to TMP/fake-session-new.txt. Deferred pending: graph IPC compact projection/parsed cache/worker derivations, LSP + state-backed agent commands async. Tests: tsc clean; Vitest 155/155 (v22 buildKnownPaths); cargo 44 passed 2 ignored; reading-resilience 37/37; cache-smoke 12/12; new perf-smoke.mjs 6/6; build JS 724.86kB gzip 203.28, CSS 217.07 gzip 33.50; Tauri debug 42.05MiB release 16.19MiB; smoke 1788ms RSS 98.2MB.
