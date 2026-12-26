# 0080 — Agent Build mode always selectable, with repository and plugin scopes

- **Status:** verified
- **Milestone:** Agent Plan/Build policy — Build is always selectable; repository scope vs plugin workspace scope; shell + web in Build; subagent permissions
- **Date:** 2026-12-26
- **Covers:** `docs/01-flow.md`, `docs/02-model.md`, `docs/04-agent.md`, `docs/05-build.md`, `docs/06-plugins.md`, `docs/07-ui.md`, `PRODUCT.md`, `README.md`, `site/`, `app/src/components/AgentPanel.tsx`, `app/src/components/Welcome.tsx`, `app/src/components/AgentTranscriptItems.tsx`, `app/src-tauri/src/acp.rs`, `app/scripts/dev-bridge.ts`
- **Preceded by:** spec 0062 (multi-provider ACP), spec 0075 (repository plugin data), spec 0079 (Flow canvas hardening)

## Context

The composer previously disabled Build unless a plugin chat declared `capabilities.workspace.write` and showed “Grant a writable folder for this plugin to unlock Build.” Repository chats (Workbench and Agent mode) therefore stayed read-only, while interactive OpenCode also denied shell and web everywhere. Product direction: Build is always selectable, the user decides Plan vs Build, repository chats can edit the repository and run shell and use web, and plugin workspace chats keep the narrower plugin-workspace boundary.

## Scope

- **Mode UI:** Plan and Build are both always selectable in the interactive composer; Plan is the default in repository chats and plugin chats without a writable workspace, plugin workspace chats may start in Build. The grant note and disabled state are removed; copy names the active scope (repository vs plugin workspace). The Mode button/hint reflect the scope. Subagents are allowed in both modes and inherit the parent mode and write scope.
- **Scope registration:** repository chats (Workbench and Agent mode) register the canonical repository root through `agent_set_session_grants` (`AgentPanel` receives `pluginWorkspaceScoped` from `App.tsx`); plugin chats whose plugin declares `workspace.write` register the plugin workspace root returned by `plugin_workspace_agent_root`; plugins without `workspace.write` use repository scope. A plugin-scoped chat never registers the repository as a fallback when its workspace root is unresolved.
- **Host policy (Rust `acp.rs` + `dev-bridge.ts`):** interactive OpenCode config changes `shell`, `webfetch`, `websearch` and `subagent` from deny to ask; helper reading/narration/ask profiles stay fully read-only. `agent_set_config mode=build` still requires a registered write scope. `permission_policy_core` allows:
  - read/search/think in both modes;
  - web fetch/search in Build for both repository and plugin scopes (rejected in Plan, including web search reported as a `search` kind);
  - repo-wide Build (`edit` inside the canonical repository root, any `.git` path component refused, symlink/dot-dot escapes refused; shell kinds `execute`/`shell`/`terminal`; web);
  - plugin-scoped Build (`edit` only inside the registered plugin workspace root; web allowed; shell denied);
  - allowlisted subagent delegation tools (kind aliases, raw input markers or generic `other` with known Task/Subagent titles) in both modes; children inherit root grants/mode, so they cannot escalate;
  - unknown `other` tools and helper-session subagents stay rejected.
- **Permission rows:** allowed labels distinguish `Write allowed`, `Shell allowed in Build`, `Web access allowed in Build`, `Read allowed`; denied rows show `Blocked by permission policy` with the host reason.
- **Copy/docs/site:** `AgentPanel` empty state, Mode popover, button/hint; `Welcome` hint; `PRODUCT.md`, `README.md`, `docs/01-flow.md`, `docs/02-model.md`, `docs/04-agent.md`, `docs/05-build.md`, `docs/06-plugins.md`, `docs/07-ui.md`, `site/index.html`, `site/app.js`.

## Out of scope

- OS sandboxing of shell commands (Build shell runs with the user's privileges in the repository; documented).
- Interactive per-request approve/deny UI; host policy answers ACP permissions.
- Manual subagent picker; provider-native delegation tools decide when to spawn child sessions.

## Contract delta

- `AgentPanelProps.pluginWorkspaceScoped` (boolean) plus `AgentPanel` mode sync registering `[repoPath]` for repository scope and `[workspaceRoot]` for plugin scope.
- Interactive initialize capabilities split from read-only helper initialize params.
- Interactive OpenCode permissions JSON / `ACP_INTERACTIVE_PERMISSIONS` changed to ask for shell/web/subagent; host permission policy and permission event payload (`sessionId` root, optional `subagentId`).
- No new Tauri command for this slice.

## Tasks

- [x] T1 UI mode gating removed; scope copy/popover/hint/empty state updated; default mode by scope.
- [x] T2 Host + dev-bridge permission policy, interactive OpenCode config, scope detection, `.git` guard, web-search detection, subagent spawn allowlist.
- [x] T3 Permission row labels and subagent-attributed events integration.
- [x] T4 Docs/site/product copy updates.
- [x] T5 Tests: Rust policy tests + dev-bridge smoke Plan/Build/permission checks.

## Verification

- Vitest **239/239** across 28 files; `npx tsc --noEmit` clean; `node --check` clean for scripts/site.
- Rust `cargo test --lib`: **78 passed, 3 ignored** (includes new interactive capability, repository/plugin Build policy, `.git`, shell/web search detection, helper read-only and subagent spawn tests).
- `npm run smoke:agent` **8/8** in real Workbench layout at 1440×900 with fake OpenCode: Plan default, Build always selectable (no folder grant copy), repository scope registered, Build allows child shell/repo-edit/web and rejects outside-repo edit; Plan rejects all five child permission requests; question flow checks included in spec 0081.
- `npm run smoke:flow` remains **18/18**.

## Findings

- The screenshot that prompted this slice was a repository chat, where `threadWorkspacePath` is null, so Build had always been disabled by the old `workspaceRoot` gate; enabling Build without a write scope would have left the toggle fake, so repository scope registration and host policy were part of the same slice.
- Plugin-scoped Build cannot safely allow shell without an OS sandbox: the provider runs shell commands at the repository cwd, so host policy keeps shell denied in plugin scope while allowing edits inside the workspace and web fetch/search.
- Web search can surface under the ACP `search` kind; host policy recognizes web-oriented titles, URLs and query-only raw input so Plan cannot be bypassed while ordinary grep/file search stays allowed in Plan.
- Codex still runs provider `read-only` in Build; Build only lifts the host policy gate. Real-provider verification of what Codex emits for edit/shell/web in Build remains a manual follow-up (documented in docs/04).
