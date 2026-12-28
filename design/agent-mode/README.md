# Agent workspace — design study (static)

Design-only HTML for the **Workbench ⇄ Agent** evolution. The chosen direction is **B″** in `B-split.html`: the classic workbench with a top-bar mode toggle and repo pill, a light thread-only rail spanning **all working folders**, the thread in the middle, a per-thread **Context** toggle on the right, and a **working-folder selector under the composer**. Threads can be filtered by folder, archived (read-only), restored and deleted. Nothing here is wired into `app/` or `site/`; no spec or implementation exists yet.

Open `index.html` for the review page (notes in Italian; the mock UI copy stays in English), or `B-split.html` directly.

## Files

| File | Role |
| --- | --- |
| `index.html` | Review page (Italian): the B″ prototype, four focus cards (multi-repo overview, folder filter, working-folder selector, archive & delete), how to try it, archived studies. |
| `B-split.html` | **Primary prototype — B″ multi-repo Agent workspace.** Fully interactive in-memory demo. |
| `agent-workspace.js` | Behaviour for B″: folder + thread seed data, folder filter state, working-folder selector and drafts, archive / restore / delete with generalized Undo, stop confirmation, plus the earlier rail behaviour (pin, reorder, sort, rename, search, new thread, Context, composer chips). |
| `agent-mode.css` | Tokens from `app/src/styles.css` (dark + light) and styles for all screens; the B″ additions (filter row, folder selector, menus, archived rows) are appended at the end. |
| `agent-mode.js` | Shared: icon set (including `archive`, `archive-restore`, `folder-plus`), theme, composer sizing, overlay sheet, approve helpers, `window.LanternStudy.injectIcons` used by B″. |
| `previews/b*.jpg` | 2160×1350 (1440×900 viewport @ 1.5×) screenshots used by `index.html`: `b.jpg` default, `b-filter.jpg` folder filter, `b-folder.jpg` working-folder menu, `b-archive.jpg` archived thread with its menu. |
| `00-workbench.html` | Classic Workbench with the `Workbench / Agent` toggle in the top bar — still valid reference for the classic mode. |
| `A-evidence.html`, `C-inline.html`, `D-home.html` | Earlier studies, kept as archive; **not** updated with the light rail or multi-repo threads. |
| `README.md` | This file. |

## B″ at a glance

- **Top bar:** brand, workbench repository + branch, `Workbench ⇄ Agent` segmented toggle, thread breadcrumb, provider pill, jump button, theme and settings. The top-bar repo is the **workbench repo** and is independent from the Agent's working folder; it no longer binds threads.
- **Left rail (252 px, light):** `Threads` header with the count for the current view, search and blue `+`. Below it the folder filter button (`All folders ▾`, or the active folder / `Archived`) and the thread list: `Pinned` and `Recent` sections (sort: `Recent`, `Custom`, `A–Z`), or a single `Archived` section when the archived filter is active.
- **Thread rows:** title, state, folder badge + branch, time. The folder name is a button: clicking it filters the rail to that folder and opens that thread. Hover/focus reveals the drag grip, pin and `⋯`; archived rows have no grip or pin. There are no plugin groups and no Home / Automations / provider footer; plugin-scoped threads stay out of the global rail.
- **Folder filter:** the menu lists `All folders`, each folder with its active-thread count and path, and `Archived` with the archived count. Picking a folder shows only its threads and opens the first one (updating the composer's working folder); picking `Archived` shows archived threads and opens the first in read-only; `All folders` clears the filter.
- **Working-folder selector (under the composer):** shows a folder icon, the folder name, a caret and the full path. Its menu lists the folders with counts (the `lantern` workbench folder carries a `workbench` tag and the current folder a check), `Choose folder…`, and a short note that new threads run there. Picking a **different** folder starts a new `Untitled thread` draft in that folder (selected, inline rename focused, filter reset to `All folders` if needed). If the active thread is an **empty draft**, it is rebound to the new folder instead. Picking the active thread's own folder just closes the menu. `Choose folder…` opens a typed-path form (stand-in for the native picker): accepts `~`, `~/…` or absolute paths, strips trailing slashes, adds an unknown folder to the list and rebinds/creates a draft there; invalid input is marked and refocused.
- **Archive & delete:** the row `⋯` menu has `Pin to top / Unpin`, `Rename`, `Move up / Move down`, `Archive` (or `Stop & archive…` for a running thread) and `Delete thread` (or `Stop & delete…`), with a separator before the destructive pair. Running threads open an inline confirmation inside the menu (`Stop the running turn and archive this thread?` / `…delete…`). Archiving moves the thread to `Archived`; the archived view is read-only: composer and Send disabled, textarea placeholder `This thread is archived — restore it to continue`, hint line `Archived thread · read-only · restore from ⋯ to continue`, header/row show `Archived`, drag and pin are disabled. The archived row menu has `Restore to active`, `Rename` and `Delete permanently`.
- **Undo toast:** bottom of the rail, 7 s, with a matching icon. `Archived “…”` restores the thread and reselects it if it was active; `Deleted “…”` reinserts it at its old index; `Restored “…”` re-archives it and returns to the previous filter. Deleting permanently from `Archived` is also undoable.
- **Context toggle:** a `Context` button in the thread header (active blue-soft when open) controls the right pane with per-thread tabs (`Flow canvas`, `System map`, `Files`). Each thread remembers `contextOpen` and `contextTab`; with Context closed the thread takes the full width. `⤢` opens the Flow canvas artifact overlay; the footer follows the active tab.
- **Thread content & composer:** unchanged from B′. `Workbench ⇄ Agent toggle` is the rich thread (user message, assistant reply, collapsible tool steps, 4-step plan with `Adjust` / `Approve & build`; approving moves it to `Working` and updates the status bar). Context chips are per thread, `Add context` opens Context, the hint line reflects the thread state (archived, working, plan, idle).
- **Search:** the rail magnifier (or `⌘K`) filters within the current folder/archive view and shows `matched/base` next to `Threads`, with an empty state and `Clear search`. Drag is disabled while filtering.
- **Status bar:** `Agent mode · 9 threads` counts active (non-archived) threads, plus `n running` / `n needs you` counters.

## Seed data

4 folders, **9 active threads + 1 archived**:

| Folder | Path | Active threads |
| --- | --- | --- |
| `lantern` (workbench) | `/Users/marianif/Developer/lantern` | 4 — `Thread rail — pinned & order` (Working, pinned), `Workbench ⇄ Agent toggle` (Plan ready, default active, Context open on Flow canvas), `Fix markdown table scroll` (Done), `Context chips · plugin artifacts` (Needs approval) |
| `storyroom` | `/Users/marianif/Developer/storyroom` | 2 — `Film score sync check` (Done), `Narration prompt cleanup` (Idle); plus **archived** `Old timeline spike` |
| `portfolio` | `/Users/marianif/Developer/portfolio` | 1 — `Portfolio copy pass` (Done) |
| `Desktop` | `/Users/marianif/Desktop` | 2 — `Export poster stills` (Done, no git repo), `Notes folder triage` (Idle, no git repo) |

## Try it

1. Open `All folders ▾` in the rail: the menu lists the four folders with counts and `Archived`. Pick `Desktop` — the rail shows its 2 threads and opens `Export poster stills`; the composer selector switches to `Desktop` with its path.
2. With `All folders`, hover `Film score sync check` and click the `storyroom` badge in its row: the rail filters to storyroom and opens that thread. (Any row's folder badge does the same.)
3. Open `Archived` from the filter: `Old timeline spike` opens read-only (disabled composer, archived hint, `Archived` badge). Its `⋯` menu offers `Restore to active`, `Rename`, `Delete permanently`. Restore it, then press `Undo` on the toast to send it back.
4. Back on `All folders`, archive `Portfolio copy pass` from its `⋯` menu and press `Undo`. Then try `Workbench ⇄ Agent toggle` (Working): the menu shows `Stop & archive…`, and choosing it asks `Stop the running turn and archive this thread?` before doing anything.
5. Click the working-folder selector under the composer and pick `portfolio`: a new `Untitled thread` draft opens in inline rename. Reopen the selector, choose `Choose folder…`, type `/Users/marianif/Notes/agent-demo` and submit: the folder is added (count 1, the rebound draft) and appears in the filter.
6. The rest of the rail keeps working: `+` creates a thread with inline rename; `⋯` offers Pin/Unpin, Rename, Move up/down, Archive and Delete; drag reorders within Pinned or Recent (and switches sort to `Custom`); search (`⌘K`) matches title, folder, branch, state; `Approve & build` on `Workbench ⇄ Agent toggle` moves it to `Working`.
7. Refresh to reset the seed data. Thread, folder and filter state is in memory only; the light/dark choice persists in `localStorage` (`lantern-study-theme`).

## Viewing

Any static server works; no build step, no external fonts or scripts.

    cd design/agent-mode
    python3 -m http.server 5410
    # http://127.0.0.1:5410/index.html   or   /B-split.html

## Scope and truth

- Static design study: no app code, specs or site changes. Threads, folder paths, file paths, diff stats and agent replies are sample data. The working-folder `Choose folder…` picker is simulated by a typed path; in the app it would use the native folder picker.
- Product UI copy is English; the review page (`index.html`) is in Italian for the design review.
- B″ supersedes B′ in `B-split.html` (same file, revised in place); A/C/D were not updated with the light rail or multi-repo threads and remain archived studies. `00-workbench.html` remains valid for the classic Workbench mode.
- Checks run against B″: 179 Playwright checks passed with zero console, page or failed-request errors — functional run at 1440×900 (initial seed, filter menu and counts, folder filter, row folder badge, search inside a folder, archived read-only view and menu, restore + undo, archive/delete with and without Stop confirmation, folder selector drafts and rebinding, typed folder path, Context/approve regression), layout runs at 1440×900, 1280×800 and 1024×768 in dark and light (no horizontal overflow, rail/thread/context geometry, folder selector under the composer, filter and folder menus inside the viewport, Context close), and review-page checks at 1440, 1024 and 390 px (no horizontal overflow, all four previews load, structure, theme toggle, linked files return HTTP 200).
