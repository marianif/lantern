---
title: "Agent composer controls: mode, model, effort (spec 0059)"
author: Federica
date: 2026-12-24
branch: main
id: l-1b4db9e7
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/acp.rs
  - app/src/components/AgentPanel.tsx
  - app/src/model/agent.ts
  - app/scripts/dev-bridge.ts
  - docs/04-agent.md
  - docs/06-plugins.md
---

Agent composer controls (spec 0059): the Agent panel now matches the designed composer prototype. Real OpenCode ACP 2.4.4 configOptions expose only model, effort (default/low/high/max) and mode (build/plan) — no variant — so no Variant/overflow menu was added. Rust acp.rs + dev-bridge: agent_new_session/agent_load_session accept optional effort; apply_session_config applies model then effort (only when advertised/supported) and forces initial plan mode; agent_set_config accepts mode only plan/build and rejects build unless the ACP runtime holds a granted workspace for that session (mode_change_error helper + test); agent_set_session_grants unchanged. Frontend model/agent.ts adds sessionConfigOption/configOptionsFor/currentConfigValue/withConfigValue; AgentThread gains optional effort (legacy normalizes to null) and buildAgentThread trailing effort. AgentPanel: removed header model select + readonly tag/row; composer box now holds skill/context chips inside it, auto-growing single-row textarea, footer tools (attach +, Mode Plan/Build popover, Model searchable grouped popover with Go/Free badge, Effort popover) and send/stop; popovers close on Escape/outside and Escape returns focus; Mode popover disables Build without a granted workspace; mode sync effect sets session grants first then session/set_mode build only when workspaceRoot && selectedMode build (defaults Build when a grant appears, Plan on revoke/absent; Plan keeps grant); config error/fallback uses inline amber note; thread saves model+effort and restores effort via new/load args; placeholder shortened. No Variant, no @ palette, no prototype-local slash commands. Verification: tsc clean, Vitest 177/177 (22 files), cargo test --lib 61 passed/2 ignored (flaky reading memo test passed rerun), build JS 784.94kB gzip 219.68 CSS 231.89kB gzip 35.89, composer-controls-smoke 16/16, flow-canvas-smoke 23/23 (granted workspace starts Build, Plan/Build switches send set_mode), history-commands-smoke 42/42; release 17.12 MiB installed as single /Applications/Lantern.app (embedded index-MyL1nDHz.js/index-BOWqPp3s.css). Only fake ACP automated; live OpenCode manual check with DeepSeek V4.1 Flash 1214 or free model (never Kimi) remains. Docs/spec 0059 updated.
