# 0056 — Scoped agent writes in granted plugin workspaces

- **Status:** verified
- **Milestone:** Platform evolution — the agent may edit only inside a user-granted plugin workspace
- **Date:** 2026-12-23
- **Covers:** `docs/06-plugins.md` (scoped agent writes, permissions policy, prompt note, UI), `PRODUCT.md`, `README.md`, `AGENTS.md`, `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0055 (plugin skills and scoped Agent chats).

## Context

Plugin chats can carry selection context and plugin skills but the agent stayed strictly read-only. A design plugin needs the agent to edit artifacts, yet repository files must remain untouchable. This slice lets the host allow ACP `edit` requests only when the active plugin-scoped conversation has a declared `capabilities.workspace.write` and a user-granted read/write folder, checking every target path against canonical grants. Shell, web, subagent, repository edits and read-only grants stay denied.

## Scope

### ACP permission configuration and per-session grants (Rust + dev)
- Interactive `AgentManager` runtime starts OpenCode with `AGENT_PERMISSIONS_JSON` (`edit` = ask, `external_directory` = ask, `shell`/`webfetch`/`websearch`/`subagent` = deny). Reading, narration and one-shot ask sessions keep `READ_ONLY_PERMISSIONS_JSON` (`edit` denied). Dev bridge splits `ACP_INTERACTIVE_PERMISSIONS` / `ACP_READ_ONLY_PERMISSIONS` the same way.
- `AcpShared` gains `session_grants: Mutex<HashMap<String, Vec<PathBuf>>>` with `session_grants_for` / `set_session_grants`; dev `DevAcpRuntime` gains `sessionGrants: Map<string, string[]>`.
- New command `agent_set_session_grants(repo_path, session_id, roots)` (Rust async wrapper + dev command + `bridge.ts` `agentSetSessionGrants`): validates session id, ≤ 4 roots, canonicalizes each existing folder, stores per session or removes for empty roots.
- `permission_policy(params, allowed_roots, repo_root)`:
  - read/search/think remain allowed;
  - `edit` is allowed only when the session has a grant and every target path from `toolCall.locations[].path` (fallback `rawInput.filePath|filepath|path|file`) resolves inside a granted root; relative paths resolve from the repository cwd;
  - `resolve_permission_target` canonicalizes the full path when it exists, otherwise climbs to the longest existing ancestor with OS symlink/`..` semantics, refuses existing-but-unresolvable entries (dangling symlinks), and rejects anything whose resolved path is not strictly under a canonical grant;
  - allowed plugin edits report `allowed edit inside the granted plugin workspace: edit`; denied edits report `read-only phase: edit request rejected`; all non-read/search/think kinds remain rejected. Unit test covers inside, no-grant, outside, dot-dot, repo target, symlink escape and shell denial.

### Frontend wiring
- App loads `pluginWorkspaceInfo(pluginId)` while a plugin surface is open when the plugin declares `capabilities.workspace.write`; stores `activePluginWorkspacePath` only when `granted && write`; refreshes when RichPluginSurface calls new `onWorkspaceChanged` (after an in-surface `workspace.pick` grants a folder). Passes `threadWorkspacePath` to `AgentPanel` only for the active plugin view.
- `AgentPanel`:
  - new prop `threadWorkspacePath`; derives `workspaceRoot` (trimmed or null);
  - calls `agentSetSessionGrants(repoPath, sessionId, workspaceRoot ? [workspaceRoot] : [])` whenever the active session id or workspace root changes;
  - on scope change/unmount cancels the old session and clears its grants with an empty root list;
  - `buildAgentPrompt(text, attachment, preamble, workspaceRoot)` adds the trusted host block `[Lantern granted plugin workspace · writable] / Edits are allowed only inside this folder: <path> / Do not edit repository files or any other path. / [End workspace access]` before the question (after any plugin skill preamble);
  - UI: header tag shows `workspace edit` when a writable path is active (else `read-only`), scoped empty state explains the workspace boundary, permission rows show `Write allowed in granted plugin workspace` for allowed edits (denied rows stay `Read-only · write blocked`), hint reads “edits only in granted workspace · shell/web tools disabled” while writable.
- `model/agent.ts`: `buildPluginWorkspaceNote(root)` exported; `buildAgentPrompt` optional fourth parameter; agent tests cover ordering (skill preamble → workspace note → question → attached context).
- Read-only grants (`write: false`), missing grants, plugins without workspace write capability, repository chats and other plugin chats never receive a workspace path or grants. Skills/context cannot change permissions.

## Verification

- `npx tsc --noEmit` clean; `npm test` **169 passed across 22 files** (agent prompt/scope test extended with the workspace note).
- `cargo test` **lib 56 passed, 2 ignored** (+1 ACP permission policy test with granted root/symlink/escape checks), integration **1 passed**.
- `npm run build` — JS **756.56 kB** (gzip **212.28 kB**), CSS **219.58 kB** (gzip **33.94 kB**); `npm run tauri:build` debug **43.62 MiB**; `npm run tauri:release` **17.02 MiB**; `npm run smoke:shell` **1,845 ms**, idle RSS **97.3 MB**, bundle 17.0 MB.
- **New Playwright `ui-plugin-scoped-write.mjs`** (Vite 5216, fake ACP with an `EDIT_PROBE` sequence — no real model calls; fresh repo + workspace copies; 1440×1000): **17/17 passed, zero unexpected errors**. Checks: repo chat starts read-only; repo edit probe prompt has no workspace note and both inside/outside attempts are denied with blocked UI rows; granting the writable workspace to Workspace demo flips the plugin chat to `workspace edit`, adds the host note with the exact granted path, allows the edit inside the grant (fake writes `out/agent-probe.txt` only after host approval) and denies the outside escape attempt (no escape file created); transcript shows “Write allowed in granted plugin workspace” and “Read-only · write blocked” without leaking repo transcript; revoking the grant returns the plugin chat to read-only, removes the prompt note and denies both edit probes; a read-only workspace capability/grant shows `Read only` and keeps the chat read-only with no note and both probes denied. Screenshots `TMP/ui-plugins-shots/write-01-repo-denied.png`, `write-02-plugin-allowed.png`, `write-03-readonly-grant.png`.
- **Regressions** (all with the fake ACP binary): `ui-plugin-skills.mjs` **20/20**, `ui-plugin-agent-bridge.mjs` **15/15**, `ui-plugin-capabilities.mjs` **25/25**, `ui-plugins-smoke.mjs` **17/17**, legacy `plugins-smoke.mjs` **80/80**.
- **Real OpenCode note:** automated tests exercise the permission exchange with the fake ACP (which emits `session/request_permission` edit requests with locations/rawInput and waits for the selected option). The interactive OpenCode config (`edit`/`external_directory` ask) and actual OpenCode edit tool execution were not run against the real binary in this slice; any real-agent check must use OpenCode Go / DeepSeek V4.1 Flash 1214 or a free model (never Kimi) and is a manual follow-up.

## Findings

- **2026-12-23 — Interactive ask, everything else deny.** Letting OpenCode ask for edit/external_directory permission is required so the host can decide per path; shell, web and subagent stay denied in config, and read-only helper sessions keep the old deny-edit config. The dev bridge mirrors the split so browser smoke stays faithful.
- **2026-12-23 — Path containment must follow OS resolution.** Lexical `..` collapse was unsafe with symlinks and macOS `/var` → `/private/var`: the first test implementation rejected valid `/var/...` targets against a canonical `/private/var/...` root and the second allowed a dangling symlink. Final `resolve_permission_target` canonicalizes existing paths, climbs to the longest existing ancestor preserving suffix, rejects existing-but-unresolvable entries and checks strict containment under the canonical grant; dev mirrors the same algorithm.
- **2026-12-23 — Grants are per session, transient.** The write permission lives on the ACP session grants map, not on the plugin manifest or a global config. The active plugin chat sets its root when the session/workspace changes; switching scope or unmounting clears the old session's grants, and revoking/regranting (or read-only grants) never produce a writable path. Repository chats always pass an empty root list.
- **2026-12-23 — The agent needs to know where it may write.** Because OpenCode runs in the repository cwd and the plugin workspace is external, the host adds the canonical workspace note to the prompt only when a writable grant is active; the smoke's fake derives its edit target from that note and verifies the allowed path.
- **2026-12-23 — Test model rule.** All automated runs used the fake ACP binary (zero paid model calls). Any real-agent check must use OpenCode Go / DeepSeek V4.1 Flash 1214 or a free model, never Kimi.
