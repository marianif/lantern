---
title: Agent history and OpenCode commands/skills (spec 0058)
author: Federica
date: 2026-12-24
branch: main
id: l-c4c55f6a
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/acp.rs
  - app/src/components/AgentPanel.tsx
  - app/src/model/agent.ts
  - docs/04-agent.md
---

Agent conversation history + OpenCode commands/skills (spec 0058). Backend acp.rs: per-(repo,scope) history store under app_data/agents/<scopeHash>/ (index.json + conversations/<id>.json, atomic writes, lazy legacy migration to id legacy, 100-entry prune, validate ids, empty threads rejected); Tauri+dev commands agent_history_list/get/save/set_active/delete + agent_delete_session (ACP session/delete best-effort). Relays available_commands_update as commands_update event (name/description/inputHint) even during session/load replay suppression. Frontend: bridge functions, types; AgentPanel scoped history state (History popover with search, day groups, Current tag, preview, inline delete confirm, loading/error/empty; History header button, Escape close), New chat preserves prior conversation & clears active pointer & creates new ACP session, Clear retained: deletes current conversation from History + best-effort provider session delete + closes ACP + blank; reopen renders stored transcript, marks active, session/load with stored session id/model (replay suppressed, fallback notice+new session on failure), follow-up keeps title; 280ms debounced saves + scope/unmount flush; first message assigns conversation id; legacy agent_store_get/set remain unused by panel. Commands: per-session catalog map from commands_update; '/' bare prefix opens Commands & skills palette over composer (filter name/description, arrows/Enter/Tab/Esc, click insert), Enter inserts '/name ', sends raw '/name args' when leading token matches catalog, bypasses buildAgentPrompt/preamble/context, records command field + 'OpenCode command' tag, completion notice '/<name> completed.' when no output; normal prompts unchanged; @ remains context-only. model/agent.ts helpers (commandPaletteQuery, filterAgentCommands, openCodeCommandFor, buildAgentConversationMeta, newAgentConversationId, agentHistoryGroup, command item normalization, commands_update ignored); Icon history. CSS for history popover/command palette/command bubble. Tests: Vitest 176/176 (22 files), Rust lib 60 passed/2 ignored (history roundtrip/migration/prune + available_commands test; one unrelated reading memo test flaked once then passed), tsc+build JS 771.18kB gzip 216.06 CSS 225.12kB gzip 34.70; Playwright history-commands-smoke 42/42 (fake ACP, expected console HTTP 500 from simulated missing session), flow-canvas-smoke 20/20. Only fake ACP; live OpenCode probes read-only (no model calls). Manual live check /compact + skill with DeepSeek V4.1 Flash 1214 or free, never Kimi. Docs/spec 0058 updated. Deferred: session/list import, fork UI, compaction/config/session-info update rendering, prototype local commands.
