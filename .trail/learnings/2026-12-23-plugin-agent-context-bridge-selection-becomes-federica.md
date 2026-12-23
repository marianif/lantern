---
title: "Plugin agent context bridge: selection becomes a native composer chip (spec 0054)"
author: Federica
date: 2026-12-23
branch: main
id: l-4ffd473e
scope: repo
status: active
src: agent
touches:
  - app/src/components/RichPluginSurface.tsx
  - app/src/components/AgentPanel.tsx
  - app/src/App.tsx
  - app/src/components/PluginsView.tsx
  - app/src/model/plugins.ts
  - docs/06-plugins.md
---

Plugin agent context bridge (spec 0054). Manifest capabilities.agent boolean (defaults false; strict boolean; required in PluginCapabilities; all local manifests normalized). permissionSummary adds Agent context. Detail PermissionsList adds row Shares context with the Agent; PluginAccessCard hasAgent info row; card renders for agent-only. RichPluginSurface adds agent.attachContext {key?,label,text} and agent.clearContext gated by capabilities.agent with error "This plugin did not declare agent context access."; label whitespace-collapsed 1-80, text nonempty clipped 6000 by makeAgentAttachment, key slug sanitized <=48 prefixed plugin:<pluginId>:; refs onAgentAttach/onAgentClear; unmount clears plugin context via onAgentClearRef. PluginsView SurfaceProps onAgentAttach/onAgentClear passed through to RichPluginSurface. App: agentFocusSignal gains setter; pluginAgentAttachment + agentClearSignal state; attachPluginAgentContext sets attachment, opens Agent dock, increments focus signal; clearPluginAgentContext clears plugin attachment and increments clear signal {pluginId,seq}; activePluginId effect resets title and plugin attachment; agentAttachment memo returns pluginAgentAttachment only when view==='plugin'; App passes pluginContextClear to AgentPanel. AgentPanel new pluginContextClear prop effect removes attached chip only if key startsWith plugin:<pluginId>:; existing focusSignal effect attaches prop and focuses composer; existing prompt context block [Lantern context attached · label] reused. No ACP permission changes; agent remains read-only; scoped agent write pending separate row. Fake ACP extended to log normal chat prompts as JSON lines to TMP/fake-agent-prompts.txt (only fake script in TMP). Fixtures plugins-local-agent-demo + plugins-local-no-agent. Smoke ui-plugin-agent-bridge.mjs 15/15 with fake ACP only, zero console errors: attach chip + focus, prompt contains context block, replace chip, clear, leave plugin clears, undeclared denied. Regressions with fake ACP: ui-plugin-capabilities 25/25, ui-plugins-smoke 17/17, legacy plugins-smoke 80/80. Vitest 163/163; tsc clean; cargo lib 54 passed 2 ignored + integration 1; build JS 747.10kB gzip 209.33 CSS 218.34 gzip 33.73; Tauri debug 43.44MiB release 16.92MiB; shell smoke 999ms RSS 97.9MB. Screenshot TMP/ui-plugins-shots/agent-01-context-sent.png. Pending: scoped agent write, plugin skills (SKILL.md/plugin-scoped chat), Flow canvas plugin. Rule: never use Kimi/paid models in tests; fake ACP or DeepSeek V4.1 Flash 1214/free.
