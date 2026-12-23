---
title: "Scoped agent writes: edit permission only inside a granted plugin workspace (spec 0056)"
author: Federica
date: 2026-12-23
branch: main
id: l-8d2bdda1
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/acp.rs
  - app/scripts/dev-bridge.ts
  - app/src/components/AgentPanel.tsx
  - app/src/App.tsx
  - app/src/model/agent.ts
  - docs/06-plugins.md
---

Scoped agent writes (spec 0056). Rust acp.rs: AGENT_PERMISSIONS_JSON for interactive ACP runtime (edit ask, external_directory ask, shell/webfetch/websearch/subagent deny); READ_ONLY_PERMISSIONS_JSON still used by spawn_readonly_acp helper sessions. AcpShared.session_grants map per session + session_grants_for/set_session_grants; command agent_set_session_grants(repo_path, session_id, roots) registered in lib.rs (<=4 canonical existing dirs; empty clears). Dev bridge: ACP_INTERACTIVE_PERMISSIONS vs ACP_READ_ONLY_PERMISSIONS, acpEnv config arg, DevAcpRuntime.sessionGrants, command agent_set_session_grants mirror; bridge.ts agentSetSessionGrants. permission_policy(params, allowed_roots, repo_root): read/search/think allowed; edit allowed only if session has grants and every target path from tool.locations[].path or rawInput filePath/filepath/path/file resolves inside canonical root; relative paths resolved from repo cwd; resolve_permission_target canonicalizes existing path or climbs longest existing ancestor via parent/, refusing existing-but-unresolvable (dangling symlink); strict starts_with root && != root; symlinks/dotdot/escapes refused; reason allowed edit inside the granted plugin workspace vs read-only rejected. Dev permissionPathWithin mirrors. Unit test covers inside/no-grant/outside/dotdot/repo/symlink escape/shell. Frontend: App pluginWorkspaceInfo effect when plugin open and capabilities.workspace.write; activePluginWorkspacePath only granted && write; onWorkspaceChanged tick from RichPluginSurface after workspace.pick granted; PluginsView passes callback; App passes threadWorkspacePath to AgentPanel only plugin view. AgentPanel prop threadWorkspacePath/workspaceRoot; effect agentSetSessionGrants on sessionId/workspaceRoot changes; scope cleanup cancels + clears grants; buildAgentPrompt(text, attachment, preamble, workspaceRoot) adds host block [Lantern granted plugin workspace · writable]/Edits allowed only inside this folder/path/Do not edit repository files or any other path/[End workspace access] between skill preamble and question; helper buildPluginWorkspaceNote. UI readonly tag becomes workspace edit when path; hint edits only in granted workspace; empty state explains; allowed edit permission row Write allowed in granted plugin workspace. CSS readonly-tag.workspace. Fake ACP extended with EDIT_PROBE branch: parses workspace note path, sends two edit permission requests inside (allowed; writes out/agent-probe.txt after allow) and outside parent (denied), logs fake-edit-decisions.jsonl. Smoke ui-plugin-scoped-write.mjs 17/17: repo read-only denied both; grant writable workspace -> workspace edit tag/note/prompt block; inside allowed/outside denied + no escape file; revoke -> read-only/no note/both denied; read-only grant -> read-only/both denied. Regressions fake ACP: 0055 20/20, 0054 15/15, 0053 25/25, 0052 17/17, legacy 80/80. tsc clean; Vitest 169/169 (22 files); cargo lib 56 passed 2 ignored + integration 1; build JS 756.56kB gzip 212.28, CSS 219.58kB gzip 33.94; Tauri debug 43.62MiB release 17.02MiB; shell smoke 1845ms RSS 97.3MB. Caveat: real OpenCode binary interactive behavior not run; fake ACP permission exchange tested; future real test must use DeepSeek V4.1 Flash 1214 or free model, never Kimi. Pending: Flow canvas plugin (0057).
