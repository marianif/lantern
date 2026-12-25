# Agent workspace — design study (static)

Design-only HTML for the **Workbench ⇄ Agent** evolution. The chosen direction is **B′** in `B-split.html`: the classic workbench with a top-bar mode toggle, a light thread-only rail, the thread in the middle and a per-thread **Context** toggle that opens the reference pane on the right. Nothing here is wired into `app/` or `site/`.

Open `index.html` for the review page (notes in Italian; the mock UI copy stays in English), or `B-split.html` directly.

## Files

| File | Role |
| --- | --- |
| `index.html` | Review page: the B′ prototype, the three changes (light rail, Context toggle, thread lifecycle), how to try it, archived studies. |
| `B-split.html` | **Primary prototype — B′ Agent workspace.** Fully interactive in-memory demo. |
| `agent-workspace.js` | Behaviour for B′: thread store (seed data in memory), rail rendering, search, pin/unpin, drag and menu reorder, sort, inline rename, delete + Undo, new thread, per-thread Context, tabs, footer, composer chips. |
| `agent-mode.css` | Tokens from `app/src/styles.css` (dark + light) and styles for all screens, including the B′ additions at the end. |
| `agent-mode.js` | Shared: icon set, theme, composer sizing, overlay sheet, approve helpers, plus `window.LanternStudy.injectIcons` used by B′. |
| `previews/b*.jpg` | 1440×900 screenshots used by `index.html` (default, menu, files, undo, closed). |
| `00-workbench.html` | Classic Workbench with the `Workbench / Agent` toggle in the top bar — still valid reference for the classic mode. |
| `A-evidence.html`, `C-inline.html`, `D-home.html` | Earlier studies, kept as archive; **not** updated with the light rail. |
| `README.md` | This file. |

## B′ at a glance

- **Top bar:** brand, repository + branch, `Workbench ⇄ Agent` segmented mode toggle, thread breadcrumb, provider pill, jump button, theme and settings.
- **Left rail (252 px, lighter):** `Threads` header with count, search icon and blue `+`; no Home, All threads, Automations, provider footer, repo groups or plugin groups. Sections are `Pinned` (manual order) and `Recent` (with a sort dropdown: `Recent`, `Custom`, `A–Z`). Rows show title, status, repo/branch or a small Flow canvas glyph for plugin-scoped threads, and time. Hover/focus reveals a drag grip, pin and `⋯` (actions replace the time). Pinned threads keep their own manual order.
- **Context toggle:** a `Context` button in the thread header (active blue-soft when open) controls a right pane with tabs rendered per thread (`Flow canvas`, `System map`, `Files`). Each thread remembers `contextOpen` and `contextTab`. The pane closes from its `×` or the header toggle; the thread then gets the full width (content stays centred at 840 px). The `⤢` button opens the artifact overlay on Flow canvas, and the pane footer follows the active tab.
- **Thread content:** the `Workbench ⇄ Agent toggle` thread is the rich example (user message, assistant reply, collapsible tool steps, inline 4-step plan with `Adjust` / `Approve & build`, and an inline reference pill for the Flow canvas artifact). `Approve & build` turns the plan green/Approved and moves the thread to `Working` (the status bar counters update). The other threads use compact conversation templates from the seed data.
- **Composer:** context chips are per thread (`Workbench shell`, `AgentPanel.tsx`, …), removable with `×`; `Add context` opens the Context pane (and focuses its first tab if already open). The hint line changes with thread state. Shared composer behaviour enables Send when you type; `Enter` in the mock sends nothing, `Shift+Enter` adds a line.

## Try it

1. `Context` in the header closes/reopens the pane; switch threads and come back to `Workbench ⇄ Agent toggle` to see it remembered. Tabs switch Flow canvas / System map / Files. The inline `Agent mode — layout study` pill opens Context on Flow canvas.
2. Hover a row → grip, pin, `⋯`. The row menu has **Unpin/Pin to top**, **Rename**, **Move up / Move down** (disabled at the edges), **Delete thread** — or **Stop & delete…** for a running thread, which asks for confirmation in the menu.
3. **Rename** swaps the row title for an inline input: `Enter` or blur commits, `Esc` cancels; the thread header and top breadcrumb follow if it is the active thread.
4. **Drag** a row using its grip/title: within `Pinned` it reorders the pinned list; within `Recent` it reorders and switches the sort to `Custom` (the sort label updates). Dropping across sections is ignored; pin/unpin moves threads. Drag is disabled while searching or renaming.
5. **Delete** removes a thread immediately and shows an `Undo` toast in the rail for 7 s; deleting the active thread selects its neighbour; Undo restores order and (if it was active) reselects it. Deleting a `Working` thread requires the inline confirm.
6. `+` starts a new `Untitled thread` with an inline rename focused, selects it, closes Context, and shows a clean empty thread; its composer has no chips and `Add context` opens Context on System map.
7. **Search** (magnifier in the rail header, or `⌘K` outside inputs) filters title, repo, branch, state and plugin thread scope; shows `n/total` next to `Threads` and an empty state with Clear search; `Esc` closes. Drag is disabled while filtering.
8. Refresh the page to reset the seed data (7 threads: 2 pinned, 5 recent). Thread state is in memory only; the light/dark choice persists in `localStorage` (`lantern-study-theme`).

## Viewing

Any static server works; no build step, no external fonts or scripts.

    cd design/agent-mode
    python3 -m http.server 5410
    # http://127.0.0.1:5410/index.html   or   /B-split.html

## Scope and truth

- Static design study: no app code, specs or site changes. Threads, file paths, diff stats and agent replies are sample data.
- Product UI copy is English; the review page (`index.html`) is in Italian for the design review.
- B′ supersedes the earlier split layout that was also in `B-split.html`; A/C/D were not updated with the light rail and remain archived studies.
- Checks run against B′: Playwright at 1440×900, 1280×800 and 1024×768 (dark + light) — 47 interaction checks for the thread rail / Context / delete / undo / search / approve and 13 layout checks, zero console/page/network errors. The review page was checked at 1440, 1024 and 390 px.
