# 0103 — Agent workspace: multi-folder threads, folder filter and archive

- **Status:** verified
- **Milestone:** Agent workspace B″ — multi-folder threads
- **Date:** 2026-12-28
- **Covers:** `docs/01-flow.md` (Workbench ⇄ Agent mode), `docs/04-agent.md` (ACP interactive agent, Agent workspace rail and per-thread Context), `docs/02-model.md` (multi-folder Agent workspace model), `docs/07-ui.md` (Agent workspace mode), `docs/05-build.md` (status, tests, verification gates), `README.md` (Agent workspace mode, development checks), `PRODUCT.md` (Agent workspace scope)
- **Preceded by:** spec 0078 (Agent workspace B′), spec 0058 (history persistence), spec 0102 (startup provider choice). Design study: `design/agent-mode/` B″.
- **Next step:** None. Implemented in `app/`; the fake-provider workspace smoke and full unit/type/Rust checks cover the slice.

## Goal

In Agent mode the thread rail was bound to the repository open in the Workbench: every thread belonged to that repo and the composer had no way to say which folder the Agent works in. Follow the approved B″ design so an Agent thread belongs to a **working folder**, the rail spans all known folders with a folder filter and an Archive, and the Workbench repository (top bar) stays independent from where the Agent runs.

## Scope

- **Working folders:** known folders = open workbench repository + extra folders chosen by the user + recent repositories (`buildWorkspaceFolders`, deduplicated by canonical path; workbench first). New backend command `agent_resolve_folder(repo_path)` canonicalizes a chosen folder (Rust `expand_repo_path`, dev-bridge mirror returning the same `Folder not found` message). Extra folders and the active selection persist in `localStorage` `lantern-agent-workspace-v2` (global, not per repo). The old single-folder `lantern-agent-workspace-v1` entry for the workbench repo + provider is migrated once into composite keys.
- **Per-thread working folder:** history keeps its existing per-folder storage and commands (`agent_history_*` with `repoPath` = the thread's folder, provider scope unchanged; no history file format change). `AgentPanel` runs in the selected thread's folder; its write scope is that folder. A working-folder selector under the composer shows the active thread/draft folder name and path. Choosing another folder starts a blank draft there; if the active selection is already a blank draft it is rebound instead; choosing the active live thread's own folder is a no-op. `+` starts a draft in the active folder. `Choose folder…` uses the native directory picker in the desktop app (`pickWorkingFolder`) and a path dialog (`AgentFolderDialog`) in the browser/dev preview; resolved folders are added to the extra folder list and then selected. Composer, empty state and Build scope copy name the working folder.
- **Multi-folder rail:** `useAgentWorkspaceController` lists every valid folder's history for the active provider in parallel (missing folders are skipped; workbench failure is shown), merges conversations into folder-tagged `AgentWorkspaceThread` objects keyed `folder::conversationId`, and drives the controlled `AgentPanel` target. The rail lists the active provider's threads across all folders (plugin-scoped chats stay out), with a folder filter button (`All folders` / folder / `Archived`), active counts per folder, Archived count, and a filter menu. Clicking a row's folder badge filters to that folder and opens that thread. Search stays inside the current view and shows `matched/base`. Pinned/Recent/sort/rename/pin/drag-or-menu reorder work across folders: reordering a filtered view only permutes the visible subset within the full manual order (`mergeVisibleOrder`), leaving hidden folders' rows in their slots.
- **Controlled panel target:** Agent mode passes `workspaceTarget { conversationId | null, nonce }` and the session folder as `repoPath` to the mounted `AgentPanel`. The init effect opens exactly that conversation (or a blank draft) and syncs the folder's history active pointer; target change flushes, cancels the old turn and clears grants before re-initialising. While a new target is pending (render before the effect) the composer/tools are locked and the snapshot reports the target's conversation id + `initializing`, never the previous thread's id under the new nonce. The snapshot carries `workspaceNonce`; the controller trusts panel running/busy state only when folder, scope and nonce match. After the first turn in a draft is saved, the draft is adopted as a real thread without re-initialising the panel (same nonce, conversation id updated). `AgentWorkspaceApi` adds `flushActiveThread`; the active thread's delete still goes through the panel API so its state is reset before switching.
- **Archive, restore and delete:** `⋯` menu on active rows: Pin/Unpin, Rename, Move up/down, Archive, Delete thread (or `Stop & archive…` / `Stop & delete…` for the running active thread, with an inline confirmation that cancels the turn and moves away on confirm). Archiving adds the composite key to `meta.archived` only (history, pins, order and titles stay untouched) and moves the selection to the next visible active thread in view or a draft in the view's folder. `Archived` is a read-only view: `AgentArchivedThread` loads the stored transcript with `agent_history_get` + `normalizeAgentThread` and renders `AgentTranscriptItems` without mounting `AgentPanel`, without an ACP session and with a locked bar + archived hint in place of the composer; Context is hidden. Archived rows have no pin/grip and a menu with Restore to active, Rename, Delete permanently. Restore removes the key, switches the filter to `All folders`, opens the live thread, and shows a `Restored “…”` toast whose Undo re-archives it and returns to the previous filter. Delete permanently captures the raw record, deletes it via `agent_history_delete`, removes any provider session best-effort, and moves to the next archived thread or returns to `All folders` with an active thread/draft when the view becomes empty. Undo (7 s) re-saves the raw record, resets that folder's active pointer, refreshes the list, reselects it and restores the previous filter. Undo for archive restores the thread and reopens it when it was active.
- **Context:** the right-hand Context pane still uses the live workbench surfaces of the open repository, so in Agent mode it is available only for live threads (and drafts) whose working folder is the workbench repository; for other folders or archived threads the toggle is disabled with an explanatory title and Context stays closed. Per-thread prefs key remains workbench repo + provider + conversation id (draft = `blank`).
- **Unchanged contracts:** single-session rule (no background/parallel turns; switching, new thread, and auto-open triggered by filter/folder changes are blocked while a turn runs or the panel is pending), classic Workbench dock behavior and plugin-scoped chats, provider selection and per-provider histories, history storage/commands.

## Out of scope

- Running multiple ACP sessions or folders in parallel (single `AgentManager` runtime; switching folders still closes/reuses the provider runtime as before).
- Plugin-scoped chats in the global Agent rail; merging histories across providers (the rail lists the active provider's threads, like B′).
- Cross-folder search in one query (search is scoped to the current filter view), exposing Context surfaces for a non-workbench folder, exporting threads or syncing them.
- Changing the ACP permission model: Build still writes inside the session folder (the working folder) with shell/web, `.git` and escapes refused by the existing policy.
- Rebuilding/installing `/Applications/Lantern.app`, version bumps, releases or site changes.

## Contract delta

- New Rust command `agent_resolve_folder(repo_path)` (`acp.rs`, registered in `lib.rs`, mirrored in `scripts/dev-bridge.ts`, wrapped by `resolveAgentFolder` in `api/bridge.ts`) + `pickWorkingFolder` dialog helper (title `Choose a working folder`).
- `model/agentWorkspace.ts`: `AgentWorkspaceMeta` gains `archived: string[]`; workspace state storage moves to `lantern-agent-workspace-v2` with `{ sort, folders, meta, active }`; new types/helpers `AgentWorkspaceFolder`, `AgentWorkspaceThread`, `AgentWorkspaceFilter`, `workspaceThreadKey`, `buildWorkspaceFolders`, `partitionWorkspaceThreads`, `orderedActiveThreads`, `mergeVisibleOrder`, `setArchived`, `migrateLegacyWorkspaceState`; `AgentWorkspaceSnapshot` adds `workspaceNonce`, `AgentWorkspaceApi` adds `flushActiveThread`.
- `AgentPanel` props add `workspaceTarget`, `folderSlot`, `workspaceFolderName`; controlled init/target locking and `workspaceNonce` snapshots; composer/hint/empty-state/Build copy names the working folder when set.
- New `components/useAgentWorkspace.ts` (`useAgentWorkspaceController`), `components/AgentArchivedThread.tsx`, `components/AgentFolderDialog.tsx`; `AgentWorkspace.tsx` rail/header/folder selector rewritten for the controller; `AgentThreadHeader` props change; `Icon` adds `archive` and `archiveRestore`; CSS section `Agent workspace B″` in `styles.css`.
- New browser smoke `scripts/smoke/workspace-smoke.cjs` / `npm run smoke:workspace`.

## Approach

- Extend `model/agentWorkspace.ts` with composite-key threads, folder lists, archive meta, visible-subset reorder merge and legacy migration; add model tests.
- Add `agent_resolve_folder` in Rust + bridge, and `pickWorkingFolder`/`resolveAgentFolder` in the frontend bridge.
- Build `useAgentWorkspaceController` to own workspace state, folder history listing/refresh, selection/filter, archive/delete/undo actions and the controlled panel target; keep `AgentPanel` as the single-session engine, adding target handling, target-pending lock, flush API and folder copy.
- Rewrite the rail/header and add the folder selector, archived read-only viewer and folder dialog; wire them in `App.tsx` (Agent-mode grid, context availability, dock header/body).
- Verify with Vitest, TypeScript, Rust tests, a multi-folder Playwright smoke, existing smokes and the spec audit; fold truth docs and close the spec.

## Tasks

- [x] T1 Model: multi-folder state, composite keys, archive meta, visible-subset order merge, legacy migration + tests.
- [x] T2 Backend/bridge: `agent_resolve_folder`, `pickWorkingFolder`, `resolveAgentFolder` (Rust + dev bridge).
- [x] T3 Controller hook: folder aggregation, selection/filter, controlled target, archive/restore/delete/undo, errors.
- [x] T4 AgentPanel target handling (init, pending lock, snapshot nonce, flush API, folder copy).
- [x] T5 UI: multi-folder rail, folder filter, working-folder selector, folder dialog, archived viewer, CSS dark/light.
- [x] T6 Smoke `smoke:workspace` + full verification.
- [x] T7 Fold back docs, index/coverage and spec status.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app/src-tauri && cargo test --lib
cd app && NODE_PATH=$(npm root -g) npm run smoke:workspace
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
cd app && NODE_PATH=$(npm root -g) npm run smoke:provider
node scripts/spec-audit.mjs --strict
```

- Typecheck clean, Vitest 310/310 across 32 files (5 new workspace model tests, legacy migration and visible-subset reorder cases), `npm run build` clean, Rust `cargo test --lib` 98 passed / 3 ignored.
- `smoke:workspace` **14/14** at 1440×900 with zero page errors and only the expected dev-bridge 500 for the invalid-folder dialog check (agent mode, context toggle/disable outside the workbench folder, filter menu counts, invalid + valid folder dialog, draft creation/rebinding, folder badge + in-view search, archive/Undo, Archived read-only view/menu, Restore/Undo restore, Delete permanently/Undo, running Stop & archive + Stop & delete confirmations, draft adoption after the first turn, rename/pin, reload persistence). Existing smokes stay green: `smoke:agent` 11/11, `smoke:provider` 8/8, `smoke:settings` 9/9, `smoke:flow` 20/20, `smoke:lume` 11/11, `smoke:gitdesk` 13/13. `node scripts/spec-audit.mjs --strict` clean.
- Visual review at 1440×900 of Agent mode (dark), Context open, folder selector menu, filter menu, folder dialog error, draft views, archived view + menu, running confirmations, saved draft, after-reload; styles use existing tokens for dark and light parity.

## Findings

- **Render-before-effect target race:** because the controlled target arrives as props, the first render after a target change still carried the previous thread's enabled composer and then its snapshot under the new nonce. The composer could submit into the old session and the controller could adopt the old conversation id as the draft's saved thread. Fixed with `initializedTargetNonce` (tools/composer locked while pending), reporting the target's own conversation id while pending, and adopting only non-initializing snapshots.
- **Archive running threads via cleanup:** archiving the active running thread relies on `AgentPanel` flushing the transcript and cancelling/clearing grants when the target changes; adding `workspaceTargetNonce` to the flush and cancel effect dependencies keeps the in-flight turn saved and stopped without a dedicated backend command. Delete still routes the active thread through the existing panel delete API so its state resets before another target opens.
- **Canonical paths on macOS:** `/var` vs `/private/var` proved that folder identity must be canonical everywhere (workbench folder, chosen folders, history records and seeded fixtures); `agent_resolve_folder` and history commands use the same canonical path.
- **Context is repository-bound:** Flow canvas / System map / Files render live workbench surfaces for the open repository, so the B″ Context pane is available only for live threads whose working folder is that repository; other folders get the disabled toggle + explanation instead of a misleading stage.
- **Theme timing after the new controller:** the added hook shifted passive-effect timing enough that `smoke:settings` caught the theme preference no longer being applied before its immediate assertion. `patchAppState`/`toggleTheme` now set `resolvedTheme` in the same event and a `useLayoutEffect` writes `data-theme`/`colorScheme` in the same commit; the settings smoke passes unchanged.
- **Folder filter + action:** inside a folder filter, `+` starts its draft in that filtered folder (even when the folder has no threads yet), matching the empty-state copy; outside a folder filter it uses the active thread/draft folder.
- **Visible-subset reorder:** filtering a folder and dragging/reordering a row must not shuffle other folders' rows in `meta.pinned`/`meta.order`; `mergeVisibleOrder` fills only the visible ids' existing slots and appends new ids, preserving hidden rows.

## Open questions

## Runs
