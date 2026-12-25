# 0078 — Agent workspace: light thread rail, Context toggle and thread actions

- **Status:** verified
- **Milestone:** Agent workspace mode (B′ shell) — Workbench ⇄ Agent
- **Date:** 2026-12-25
- **Covers:** `docs/01-flow.md`, `docs/04-agent.md`, `docs/07-ui.md`, `docs/05-build.md`
- **Preceded by:** spec 0058 (history persistence), spec 0059 (composer controls), spec 0077 (per-repo plugin enablement). Design study: `design/agent-mode/`.

## Context

The Agent dock is still a 340 px column beside the workbench: following a thread at length means shrinking it into the dock, and there is no way to keep the object it refers to beside it. The approved B′ prototype puts threads first without turning Lantern into a chat app: a top-bar `Workbench ⇄ Agent` toggle, a light thread-only rail, the same live Agent panel in the centre, and a per-thread `Context` toggle that opens the reference workbench surface on the right.

## Scope

### Shell mode

- Top-bar segmented toggle `Workbench | Agent` (after repository / before the rest of the chrome), persisted in `localStorage` under `lantern-shell-mode-v1`. Classic mode keeps today's layout unchanged.
- In Agent mode the existing DOM is re-laid out with CSS (no second Agent panel): `.workspace.shell-agent` is a three-column grid — thread rail, the same `AgentDock`/`AgentPanel` instance as the central column, and an optional right-hand context column. The classic rail/sidebar card is hidden; the live workbench stage is wrapped in `.stage-wrap` so it can become the context pane. `AgentPanel` stays mounted across the toggle, so its session and transcript survive.
- In Agent mode the central `AgentPanel` hides its History/New/Clear actions (the rail replaces them), keeps its provider selector and composer, and is centred at max 880 px. Top-bar breadcrumb, sync pill, sidebar toggle and dock toggle are hidden; the repo pill, reading pill, Jump to, theme and settings remain.

### Light thread rail

- `AgentThreadRail` (in `AgentWorkspace.tsx`) lists the active repository/provider history from `AgentPanel`'s existing `AgentHistoryIndex`: no Home, plugin groups, provider footer or Automations. Header: `Threads`, count, search icon and blue `+`.
- Only threads: a `New thread` draft row while the current conversation is blank, `Pinned` (manual order), `Recent` with sort `Recent` (updatedAt desc) · `Custom` (manual order, new unlisted ids first) · `A–Z` (display title). Rows show title, state (`Idle`, `Working`, `Opening…`, `Draft`), model/provider and time. Hover/focus reveals drag grip, pin and `⋯`; actions replace the time only while active.
- Actions: pin/unpin (section order manual), drag reorder within the same section (recent drag switches sort to `Custom`), `Move up` / `Move down`, inline `Rename` (`Enter`/blur saves, `Esc` cancels; an empty or original title clears the override), delete with a 7 s `Undo` toast, and search filtering title/preview/model/custom title.
- Deletion of a `Working` thread asks `Stop & delete` in the menu; switching or starting a thread stays disabled while a turn is running (single-session AgentPanel behaviour unchanged). Delete calls the new workspace API backed by the real history store; Undo stores the raw `agent_history_get` record before deletion and restores it with `agent_history_save` + `agent_history_set_active`.
- UI-only metadata (pinned ids, custom order, title overrides, sort) is persisted separately from conversation history in `localStorage` `lantern-agent-workspace-v1`, keyed `repoPath::historyScope`. Conversations remain the source of truth; unknown ids are ignored.
- Agent mode lists and operates on the **repository chat** scope (`threadScope = null`); plugin-scoped chats remain in the Workbench dock for this slice (an agent mode entered from a plugin view still shows the repository chat).

### Per-thread Context toggle

- `AgentThreadHeader` sits at the top of the central column in Agent mode: title (custom override or history title, or `New thread`), repo / branch / state, `Context` toggle and `Open in workbench` (switches back to Workbench mode on the current view).
- `Context` opens/closes the right column with a real workbench surface plus an `AgentContextBar` tab row: `Flow canvas` (only when the Flow canvas plugin is installed + enabled for the repo), `System map` (system built-in enabled), `Files` (files built-in enabled). Tabs use existing navigation (`openPluginSurface`, `openBuiltinSurface`); the stage is the real live surface, not a mock. Default tab is `System map` when available; the pane closes from its `×` or the header toggle and the thread gets the full width.
- Context preference `{ open, tab }` is persisted per thread in `localStorage` `lantern-agent-context-v1`, keyed `repoPath::historyScope::conversationId` (or `blank` for a new thread). Switching threads loads that thread's preference; when open, the view follows its tab (guarded by the last-applied key so it does not fight manual navigation while open). The pane starts closed on a new thread.
- Context width `clamp(420px, 40vw, 620px)`; rail widths 252 / 244 / 232 / 220 px at the existing breakpoints; the stage's own container queries keep the live surface usable.

### AgentPanel workspace bridge

- `AgentPanel` gains `syncWorkspace`, `onWorkspaceSync` and `workspaceApiRef` props. A snapshot (`AgentWorkspaceSnapshot`: repo, history scope, provider, ready, conversation id, history index, loading/error, running, initializing, switching) is published while `syncWorkspace` is true, with a signature that ignores `updatedAt` churn while a turn is running. The ref exposes `openConversation`, `startNewSession`, `deleteConversation` (returns a `DeletedAgentConversation` snapshot), `restoreConversation` and `refreshHistory`. No history file format changes.

## Out of scope

- Background/parallel turns and switching threads while one is running (single ACP session per panel remains; spec 0058/0062 history rules apply).
- Merging plugin-scoped chats into the Agent-mode rail (they stay in the Workbench dock).
- Moving the existing scoped plugin history to new storage formats; renaming/deleting files or plugin artifacts; exporting threads.
- A new Agent home screen or Automations.

## Contract delta

- New localStorage keys: `lantern-shell-mode-v1` (shell mode), `lantern-agent-workspace-v1` (UI metadata per repo + scope), `lantern-agent-context-v1` (per-thread Context preference).
- New model module `app/src/model/agentWorkspace.ts` (shell mode, metadata, sorting/filtering, context keys, workspace bridge types).
- No Rust commands, Tauri capabilities, schema or history file changes.

## Approach

- `model/agentWorkspace.ts` holds pure parsing/ordering helpers + bridge types with Vitest coverage; localStorage stays behind small component helpers.
- `AgentPanel` publishes snapshots and exposes rail actions from its existing history functions; deleted-thread undo captures raw history JSON before deleting.
- `AgentWorkspace.tsx` renders the rail, thread header and context tab bar; `AgentDock` gets a `workspace` variant with a header slot and no dock chrome/resizer.
- `App.tsx` adds shell mode, workspace snapshot/api refs, context store, CSS-grid layout wrapping the existing stage in `.stage-wrap`; `TopBar` gets the mode toggle; `styles.css` adds the Agent-mode layout, rail, menus, header and context styles in dark + light parity.
- `Icon.tsx` adds Reicon outline icons (pin, more, sort, arrowUp/Down, sparkle, layers) through the existing adapter.

## Tasks

- [x] T1 Model + tests (parsing, pins, ordering, sorting, filtering, context keys, titles).
- [x] T2 AgentPanel workspace bridge (snapshot sync, delete/restore API, refresh).
- [x] T3 TopBar mode toggle + App shell-mode grid + persistent stage-wrap/context tab bar.
- [x] T4 AgentThreadRail (sections, search, sort, pin, drag/menu reorder, rename, delete + Undo, new thread).
- [x] T5 AgentThreadHeader + per-thread Context pane + live surfaces + responsive widths.
- [x] T6 Verification (Vitest, tsc, build, dev-bridge UI run) and docs/spec fold-back.

## Verification

- Vitest: **210/210** across 26 files (new `agentWorkspace.test.ts`, 8 tests: shell-mode parsing, workspace-state parsing/round-trip, pin/unpin/reorder, sort modes Recent/Custom/A–Z, list moves, title overrides, filtering, model labels + per-thread Context store). `npx tsc --noEmit` clean; `npm run build` clean.
- Dev-bridge Playwright run on `~/Developer/lantern` with seeded real history (**27/27** checks, zero page errors, zero console/network errors once the dev fixture's missing plugin folder is not opened): open repo → Workbench → Agent; rail lists the six seeded conversations; active thread resolves and header shows title / repo / branch / state; Context starts closed at full width; opening defaults to System map; Files tab renders the live file tree + FilesView; per-thread memory (another thread stays closed; switching back restores Files); close button restores full width; pin moves to Pinned and persists in localStorage; row menu has the 5 actions; inline rename updates the row and the active header; Move down reorders Recent and switches sort to Custom; A–Z sorts; search filters and Esc restores; delete shows Undo toast and Undo restores the conversation; new thread shows the selected Draft row and header; Workbench restores the classic layout, returning to Agent reuses the same AgentPanel without errors.

## Findings

- Real history metadata titles are re-derived from the first user message when the active transcript is re-saved by AgentPanel; custom rail titles are therefore kept as a separate localStorage override rather than mutating history metadata.
- The Flow canvas plugin surface in the Context pane can surface its own workspace errors when a repository lacks the plugin workspace folder (dev fixture); this is existing plugin behaviour, not shell wiring.
- Two metadata mutations fired from one rail action (`setMeta` for custom order + `setSort` to Custom) lost the order because both used the render-time state closure; `useAgentWorkspaceState` now commits through one functional updater so both changes merge and persist together.
- The Files stage is not self-contained in the classic app (its file tree lives in the left sidebar, hidden in Agent mode), so the Files Context tab renders `FilesSidebar` in a narrow column beside the stage.
- The dev bridge creates `.lantern/flow-canvas` when the Flow canvas Context tab is opened against a repo without plugin data; remove that test artifact before committing (not part of the slice).
