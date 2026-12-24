---
title: "Multi-provider ACP: OpenCode, Codex, Claude (spec 0062)"
author: Federica
date: 2026-12-24
branch: spec-0062-providers
id: l-d4ac3674
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/agent_provider.rs
  - app/src-tauri/src/acp.rs
  - app/src/components/AgentPanel.tsx
  - app/src/App.tsx
  - docs/04-agent.md
---

Multi-provider ACP (spec 0062): Lantern now speaks ACP to OpenCode, Codex (@agentclientprotocol/codex-acp 2.18.0, binary codex-acp) and Claude (@agentclientprotocol/claude-agent-acp 0.119.2, binary claude-agent-acp). The older @zed-industries/codex-acp and @zed-industries/claude-code-acp packages are deprecated by npm; use the @agentclientprotocol ones. Codex CLI has no native `codex acp`; its adapter depends on its own @openai/codex. Claude adapter is agent-SDK based and initializes/session-news without a separate claude binary. Do not carry this in code/docs as agent_provider.rs owns pinned versions. Codex configOptions use reasoning_effort (category thought_level) and collaboration_mode; normalize thought_level/reasoning_effort to id effort and hide unrelated options. Codex modes are read-only/workspace-write/agent/agent-full-access: keep Codex in provider read-only for Plan AND Build (workspace-write can edit cwd without asking and bypass the grant scope); Build only lifts the host grant gate so writes ask ACP permission. Claude starts at mode auto; force plan for Plan and default (always ask) for Build, never acceptEdits/auto/bypassPermissions. Host permission edits require logical Build mode + canonical grant (Plan must deny even when a grant is stored). agent_providers() is fast/no-install; agent_probe(provider) installs a missing adapter on demand into app_data/tools (LANTERN_TOOLS_DIR + LANTERN_NPM_BIN overrides for tests). Normalize mode options to Plan/Build and keep Agent models per provider (do not pass OpenCode model ids into Codex/Claude). History keys stay unchanged for opencode, suffix ::codex/::claude; thread JSON stores provider.
