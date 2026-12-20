---
title: OpenCode ACP interactive agent integration and read-only enforcement
author: Federica
date: 2026-12-20
branch: main
id: l-43ff3f22
scope: repo
status: active
src: agent
touches:
  - app/scripts/dev-bridge.ts
  - app/src/App.tsx
---

OpenCode is the primary local agent through `opencode acp` (newline-delimited JSON-RPC 2.0): initialize -> session/new returns sessionId + configOptions (model/effort/mode); set mode via session/set_mode modeId=plan and model via session/set_config_option configId=model; session/prompt streams session/update (agent_message_chunk, tool_call, tool_call_update); session/cancel is a notification. session/load replays history updates before its result, so suppress updates while loading and keep the local thread. Permission requests must be answered with {outcome:{outcome:"selected",optionId}}; our dev bridge initially sent the inner outcome directly and broke handling.
Critical read-only pitfall: OpenCode plan mode still permits shell commands (plan's default permissions have * allow with only edit denied) and ran `trail ...` without asking ACP permission. Spawn the ACP child with OPENCODE_CONFIG_CONTENT containing V2 `permissions` rules: action "shell"/"edit"/"webfetch"/"websearch"/"subagent" (not v1 "bash"/"task"), resource "*", effect "deny". Then plan mode + ACP permission rejection still apply, and a live write probe does not create the file. This is config + protocol enforcement, not an OS sandbox. Verified with opencode v2.4.3 and OpenCode Go model opencode-go/deepseek-v4.1-flash.
Panel and Ask are separate ACP processes: panel uses agent_new_session/load/prompt/poll events with per-repo thread in app_data_dir()/agents/<hash>.json; scoped Ask uses agent_ask one-shot dedicated session and keeps the existing claims+anchor validator. Dev bridge mirrors with an event queue drained by agent_poll; do not delete a dead runtime before pending turn_finished error events are drained. For tests use fake ACP with LANTERN_OPENCODE_BIN (detect JSON prompts containing ALLOWED ANCHORS to return claims) and real OpenCode for a final safe probe; smoke should click the Inspector tab after navigating because the right dock remembers the last tab.
