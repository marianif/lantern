# 0109 — User permission prompts for folder reads and Plan edits

- **Status:** verified
- **Milestone:** Agent dock — ask the user instead of auto-blocking folder reads and Plan edits
- **Date:** 2026-12-30
- **Covers:** `docs/01-flow.md` (permission request/decision rows, composer slot), `docs/04-agent.md` (permission boundary, user permission prompts, allowed read folders, Agent panel), `docs/06-plugins.md` (host permission policy, plugin chat scope, skills), `docs/07-ui.md` (right dock permission dock, Settings → Agent allowed folders, component map), `docs/05-build.md` (status, tests, smoke matrix), `README.md`, `PRODUCT.md`
- **Preceded by:** spec 0056 (scoped plugin writes), spec 0062 (provider adapters), spec 0080 (Plan/Build, subagents), spec 0081 (ACP form questions), spec 0103 (multi-folder workspace), spec 0108 (OpenCode-style question dock)
- **Next step:** None; slice complete.

## Goal

Stop showing automatic `Blocked by permission policy` rows when the user could simply decide. Reading folders outside the chat's scope must ask the user first (`Allow once`, `Always allow this folder`, `Deny`), and an edit attempted in Plan inside the scope must ask `Allow and switch to Build` or `Deny`. In-scope reads stay silent and automatic, and the fixed safety boundaries stay host-denied.

## Scope

- **Permission policy classification:** `interactive_permission_decision` in `acp.rs` (dev mirror `interactivePermissionDecisionDev` in `dev-bridge.ts`) returns Allow / Ask / Deny. Interactive OpenCode now also asks for `read`, `glob`, `grep`, `list` (not only `edit`/`external_directory`) so the host can decide per path.
  - **Allow:** `read`/`search`/`think` (and file-read tools reported under a generic kind) whose resolved target paths are inside the session write root (repository root for repository chats, plugin workspace for plugin-scoped chats) or an allowed read root; Build edits inside the write root; repository Build shell and Build web; allowlisted subagents. Auto-allowed reads are silent (no permission event/row); auto-allowed edits keep their allowed row.
  - **Ask (`read`):** read targets outside the roots (paths resolved through symlinks/dot-dot; relative to the repository root) and pathless searches in plugin chats (asking for the repository root). `folders` are canonical target folders for `Always allow`, `targets` the resolved paths for display.
  - **Ask (`plan_edit`):** edits in Plan whose targets would be allowed in Build (inside the write root, `.git`/escapes excluded). The prompt lists the target files.
  - **Deny (fixed boundaries):** edits outside the authorised write scope or with no registered scope, shell in Plan or in plugin chats, web outside Build (including web search recognized under a `search` kind), unknown `other` tools, helper-session escalation. Reasons name the boundary in plain words.
  - **Helper sessions** (`permission_policy` for reading/narration/ask) remain read/search/think only; one-shot dev paths keep the existing `acpPermissionDecision`.
- **Pending permission lifecycle:** `session/request_permission` classified as Ask is stored in `PendingPermission` (JSON-RPC id, root session, subagent, promptKind, folders, targets, options) and emits `permission_request { requestId, toolCallId, title, kind, promptKind, reason, folders, targets, subagentId? }` without replying. `agent_answer_permission(repoPath, sessionId, requestId, decision, provider?)` accepts `allow_once` / `allow_always` (reads) / `deny`, picks the provider's `allow_once` / `allow_always` / reject option, writes the JSON-RPC result and emits `permission_resolved { decision, allowed, reason, folders, targets, promptKind }`. A `plan_edit` allow is refused while the session mode is not `build`; the frontend calls `agent_set_config mode=build` first (and keeps the mode state in sync). `allow_always` on a read adds the canonical folders to the session read grants. Pending asks are rejected/cancelled on turn end, new prompt, Stop, session delete, provider close and `$/cancel_request`; saved threads normalize pending prompts to `cancelled`.
- **Session read grants and persistence:** `AcpShared.session_read_grants` holds user-allowed folders per session; `agent_set_session_grants` accepts `readRoots` (canonical dirs, max 50) alongside the write roots (dev mirror and `bridge.ts` updated). The app persists always-allowed absolute folders globally in `localStorage` `lantern-agent-read-grants-v1` via `model/agentGrants.ts` (`normalizeAgentReadGrants`, `loadAgentReadGrants`, `saveAgentReadGrants`, `addAgentReadGrants`, `removeAgentReadGrant`); `App.tsx` owns the list and passes `readGrants` / `onGrantReadFolders` to `AgentPanel` (re-synced on change) and `readGrants` / `onRevokeReadGrant` to Settings → Agent. Settings → Agent shows `Allowed read folders` with a `Remove` button per folder.
- **Model and transcript:** `AgentPermissionItem` gains optional `requestId`, `status` (`pending` | `allowed` | `denied` | `cancelled`), `promptKind`, `folders`, `targets`, `byUser`, `decision`; new events `permission_request` and `permission_resolved`; reducer adds pending items (`permission:<requestId>`, unique suffix on reuse), resolves by requestId across root and subagent items, expires pending prompts on turn end, and `normalizeAgentThread` turns saved pending prompts into cancelled. `collectPendingPermissions` feeds the dock queue. Transcript rows show `Waiting for your permission · Answer below.`, `Allowed by you`, `Allowed by you for this folder.`, `Denied by you`, `Permission request cancelled`; policy denials keep `Blocked by permission policy`; subagent cards count pending permissions in their waiting note.
- **Permission dock UI:** `components/AgentPermissionCard.tsx` rendered in the composer slot by `AgentPanel` while a permission request is pending (composer hidden; question dock still takes precedence; queue line `1 of N`). Card: kicker `Permission · <provider>` (+ subagent suffix), amber `Needs your decision` badge, heading (`Read a folder outside this chat?` / `Allow this edit and switch to Build?` / `Allow this action?`), explanation, tool row with shield icon, scrollable mono path list, inline amber error; footer tray with `Deny` left and `Allow once` / `Always allow this folder` (read) or `Allow and switch to Build` (plan edit) right. Focus moves to the first action; keyboard/inline states use existing Lantern tokens (no new colors or card primitives); Agent workspace layout mirrors the question dock width and responsive padding.
- **Persistence and cleanup wiring:** legacy plugin chat cleanup calls to `agentSetSessionGrants(..., [])` now clear read grants too (empty `readRoots`); `answerPermission` refreshes session read grants after `allow_always`; revoking in Settings updates the App list and the panel's sync effect clears the backend grant.
- **Flow canvas skills:** `plugins/flow-canvas/skills/{flow-canvas,design-system,components}/SKILL.md` state that reads outside `.lantern/flow-canvas/` need the user's OK (Lantern asks) and that Plan should ask the user to switch to Build before writing; the files stay under the 8 KB per-skill cap by tightening existing prose.
- **Tests and smoke:** new Rust policy tests (`interactive_permission_asks_for_outside_reads_and_plan_edits`), Vitest tests for permission events/reducer/expiry/normalization/subagent routing and `agentGrants`, updated bridge payload test; `fake-opencode-acp.py` gains waiting permission scenarios (`PERMISSION_READ_INSIDE` 8101, `PERMISSION_READ_OUTSIDE` 8102, `PERMISSION_PLAN_EDIT` 8103) that answer in the prompt response; `smoke:agent` adds two steps (outside reads: silent in-scope, Allow once, Always allow + persisted grant + auto-allow + Settings Remove + re-prompt + Deny; Plan edits: Deny keeps Plan, Allow switches to Build before the allow response) and updates the Plan subagent expectations (edit is now an unanswered ask that expires to cancelled). `smoke:agent` now 13/13.

## Out of scope

- Remote/online permission revocation across projects: always-allowed read folders are a single global local allowlist on this Mac.
- Asking the user about shell, web, out-of-scope edits or unknown tools: those fixed boundaries stay host-denied with a visible reason.
- Changing provider adapters, Codex/Claude capability negotiation, or the ACP protocol beyond the existing permission request/response.
- Real OpenCode manual verification of read-tool permission requests (automated tests use the fake ACP provider and the dev mirror; the OpenCode config emits the documented `read`/`glob`/`grep`/`list` ask permissions).
- New visual primitives, site/launch changes, plugin version bumps or app version bumps.

## Contract delta

- Rust: `PermissionDecision`, `PendingPermission`, `AcpShared.{session_read_grants, permissions, next_permission}`, `interactive_permission_decision`, `permission_read_targets`, `read_target_folder`, `emit_permission_request`, `emit_permission_resolved`, `cancel_pending_permissions`, `agent_answer_permission`; `agent_set_session_grants(..., read_roots, ...)` and `AGENT_PERMISSIONS_JSON` read/glob/grep/list ask entries; `lib.rs` registers `agent_answer_permission`.
- Dev bridge: `DevPendingPermission`, runtime `sessionReadGrants`/`permissions`/`nextPermission`, `interactivePermissionDecisionDev`, cancel/emit/answer helpers, `agent_answer_permission` dispatch, `agent_set_session_grants` `readRoots`.
- `api/bridge.ts`: `agentAnswerPermission`, `AgentPermissionDecision`, `agentSetSessionGrants(..., readRoots = [])`.
- `model/agent.ts`: permission item fields, `permission_request`/`permission_resolved` events, reducer/resolve/expiry/normalize, `collectPendingPermissions`; new `model/agentGrants.ts` + `AGENT_READ_GRANTS_KEY = 'lantern-agent-read-grants-v1'`.
- UI: `components/AgentPermissionCard.tsx`; `AgentPanel.tsx` pending permission slot + `answerPermission` + read grants props; `AgentTranscriptItems.tsx` user permission rows + child waiting count; `SettingsView.tsx` allowed folders block + updated Agent copy; `App.tsx` persisted list; `styles.css` `Agent permission requests` section.
- Skills: three Flow canvas `SKILL.md` files; smoke fixture and `agent-build-smoke.cjs`; docs/spec files listed under Covers.

## Approach

- Keep the policy pure and mirror it in Rust and TypeScript so browser smokes and the desktop app decide identically; classify Ask only for decisions the user can safely make (outside-reads and Plan edits in scope).
- Hold pending ACP permission requests in the backend (like elicitations), emit request/resolved events, answer through one command that validates session, decision, provider options and Plan→Build ordering.
- Extend the reducer with explicit permission items so pending asks survive streamed updates, resolve in nested subagents and expire on turn end/reload; render them in a composer-slot dock reusing Lantern tokens.
- Persist always-allowed folders in localStorage, sync them into each session with the existing grants command, and expose Remove in Settings → Agent.
- Update both skills and tests/smokes, then rebuild and reinstall the desktop bundle.

## Tasks

- [x] T1 Rust policy classification (Allow/Ask/Deny), read target extraction, pending permission store, answer command, cancellation, read grants, policy tests.
- [x] T2 Dev-bridge mirror (classifier, pending store, events, answer, grants), bridge API, model events/item/reducer/normalization + tests.
- [x] T3 Permission dock UI, transcript rows, Settings → Agent allowed read folders, App persistence, CSS (dark/light, workspace layout).
- [x] T4 Flow canvas skill guidance within the 8 KB cap; fake ACP waiting-permission scenarios; `smoke:agent` permission steps + Plan expectation updates.
- [x] T5 Fold truth docs, write spec 0109, update specs index/current state, run full verification, rebuild/reinstall the app, commit.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app/src-tauri && cargo test --lib
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
cd app && NODE_PATH=$(npm root -g) npm run smoke:settings
cd app && NODE_PATH=$(npm root -g) npm run smoke:flow
cd app && NODE_PATH=$(npm root -g) npm run smoke:lume
cd app && NODE_PATH=$(npm root -g) npm run smoke:provider
cd app && NODE_PATH=$(npm root -g) npm run smoke:gitdesk
cd app && NODE_PATH=$(npm root -g) npm run smoke:workspace
cd app && NODE_PATH=$(npm root -g) npm run smoke:syllabus
cd app && NODE_PATH=$(npm root -g) npm run smoke:map
node scripts/spec-audit.mjs --strict
```

- `npx tsc --noEmit` clean; Vitest **340/340** across 34 files; Rust `cargo test --lib` **99 passed / 3 ignored**; `npm run build` clean.
- `smoke:agent` **13/13** (in-scope read silent; outside read Allow once / Always allow / persisted grant auto-allow / Settings Remove / re-prompt / Deny; Plan edit Deny keeps Plan, Allow sends `session/set_mode build` before the allow; existing question dock, activity trace and subagent steps).
- Regression smokes: `smoke:settings` 10/10, `smoke:flow` 20/20, `smoke:lume` 15/15, `smoke:provider` 8/8, `smoke:gitdesk` 13/13, `smoke:workspace` 14/14, `smoke:syllabus` 16/16, `smoke:map` 13/13; `spec-audit --strict` clean.
- `npm run tauri:build` produced the debug `Lantern.app`, copied to `/Applications/Lantern.app` and launched.

## Findings

- **Why the screenshot happened:** the Flow canvas chat was in Plan, so the two token edits after “Sì, crea” were auto-rejected by host policy (`read-only phase: edit request rejected`) and rendered as `Blocked by permission policy` rows with no way for the user to allow them. Reads had no permission gate at all (always allowed), so the agent also scanned repository folders without asking. Now the edit asks `Allow and switch to Build?` and repository reads outside `.lantern/flow-canvas/` ask for the folder.
- **Read asks need the provider to ask:** OpenCode was configured to ask only for edit/external_directory; without adding read/glob/grep/list to its ask set, in-repository reads from a plugin chat would never reach the host. The host answers in-scope reads silently so the extra asks do not flood the transcript.
- **Plan edit allow ordering:** the host enforces that a Plan edit answer is accepted only while the session mode is already `build`; the UI awaits `session/set_mode build` before calling `agent_answer_permission`, which the smoke asserts by log order. Denying never sends a mode change.
- **Silent in-scope reads versus visible decisions:** allowed reads emit no `permission` event, while edits keep the existing allowed rows; user decisions use a distinct item status and wording (`Allowed by you`, `Denied by you`) so they cannot be confused with automatic policy rows.
- **Test fixture timing:** the fake provider sends permission requests without waiting in the subagent scenario; an unanswered ask therefore expires with the turn and its response is the reject option. Waiting permission scenarios answer only after the host writes the JSON-RPC result, which exercises the real pending path.
- **Skill size cap:** all three Flow canvas skill files were near the 8 KB limit; the new consent/Plan guidance was added by tightening existing prose, keeping each file under 8192 bytes.

## Open questions

None.

## Runs

None.