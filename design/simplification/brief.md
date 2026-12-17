# Lantern — Design brief: simplify Choose and Touring

> **Companion files**
> - `current-states.html` — static reference gallery of the **shipped** companion and wide editor tab (Lumen UI geometry on VS Code theme tokens, M19), with a **Show problems** toggle that overlays numbered callouts on Choose and Touring. The numbers match the problem inventory in §2 of this brief. Light / Dark / High Contrast and Sidebar 390 / Wide tab 1120 switches work as before. Previews are SSR snapshots: syntax colours are not rendered in the code stage and controls inside previews are inactive.
> - This folder (`design/simplification/`) is a temporary handoff; it is deleted once the resulting design is implemented and verified.
>
> This brief is self-contained for the design work. It describes what the product does today, what is wrong with it and how people use it, not the data schema.

---

## 1. Why this brief exists

The companion works, but it is **too crowded to orient yourself in** — the person who built and uses Lantern daily loses track of where to click and where they are mid-tour. Nothing is broken; everything is visible at once and has the same weight. Start, configuration, review, learning paths, entry points, a goal form, recent tours, progress shown three ways, repeated headings and two neighbor lists all compete on one narrow panel.

A second, behavioural problem: **at startup Lantern does not land on `Choose a path`.** When a tour is saved in progress, opening the companion reopens `Touring` directly at the saved stop (`guideSession.check()`); the student sees Choose only when no tour exists. The product owner wants startup to **always** show `Choose a path`, with an in-progress tour offered as an explicit choice.

This brief asks for a **design of the simplified Choose and Touring surfaces** — hierarchy and visibility, not new features. Implementation follows after this design is reviewed.

## 2. The problem, with evidence

Turn on **Show problems** in `current-states.html` and open `Choosing — full` and `Tour — default stop` (try both Sidebar 390 and Wide tab 1120). The callouts map to this inventory of the shipped UI (source: `webview/src/components/StateSurfaces.tsx`, `TouringSurface.tsx`, `docs/03-editor.md`).

### 2.1 Choosing (`Choose a path`) — inventory

In the sidebar at 390px, the full state stacks all of the following in one column:

| # | Element | What it shows today | Why it adds noise |
|---|---|---|---|
| 1 | Header actions | `Guide` model pill, `Change backend`, `Regenerate` beside the heading | Three configuration controls sit beside the title with the same weight as starting a tour; they wrap under the heading in the sidebar |
| 2 | Active-file ticket | `Active file` eyebrow, file icon, path, helper `Start with the file you are reading.`, primary `Start` | A full-width card with its own primary button that competes with the flows |
| 3 | Review due row | Count tile, `Review due`, `{n} missed question(s) from past tours`, button `Review due` | Appears only when something is due, but as another full-width action row |
| 4 | Flows header | `Flows` heading + helper `Proposed by OpenCode` / `Proposed by Codex` | Provenance helper adds noise to the one list that should be primary |
| 5 | Flow card (×3–5) | Index `01`, title, goal paragraph, `Starts at {file}`, `Start` button (the first is featured; the others add a second `Start →` ghost button on the row head) | Five pieces of information per card; two lines (title + goal) plus a clear click target would do |
| 6 | `Start a learning path` | Button + helper `Walk {n} flows in order, then explain them back.` (when ≥2 flows) | A third start control with explanatory text between the flows and the other ways in |
| 7 | `Or start from` | Kicker + segmented tabs `Entry points` / `Learning paths` / `Describe a goal` / `Recent tours` | Four more entry modes, tabs visible at equal weight in the first view (in the wide tab they are a whole second column, all open at once) |
| 8 | Active panel content | Today the first tab `Entry points`: up to 4 rows with symbol tile, name, reason pill, `{path}:{span}`, `Start` | Five pieces of information per row; also the panel is invisible until the tab is chosen, yet the four tabs still compete |

Counting the things a first-time user can click to start something: **active file, review due, a flow, start a learning path, and four secondary ways — six parallel entrances**, plus three configuration controls. Nothing tells them which one is the normal path.

### 2.2 Touring (`Touring`) — inventory

In the sidebar at 390px, the Stop tab shows:

| # | Element | What it shows today | Why it adds noise |
|---|---|---|---|
| 1 | Stop-top row | Eyebrow `Stop {i} of {n}` (review: `Review due` + position), `Guide actions` menu button (`Change backend`, `Change model`, `Choose another flow`) | Progress is stated here, again in the ordinal and again in the rail |
| 2 | Ordinal | `02 / 04` | Third copy of the same progress |
| 3 | Stop identity block | Stop title, flow title, `Guide: {Backend} · {model}` pill | Title + flow title + a model indicator stacked in the same plate; the model pill belongs to settings, not to the stop |
| 4 | Progress rail | Segmented ticks (`is-done` / `is-next`) | More progress, repeated on every stop |
| 5 | Assurance line | `lines {a}–{b} · Read-only · Lantern never edits your files` | Static reassurance repeated on every stop; the wide code stage already carries `Read-only` and `Lantern never edits your files` |
| 6 | `Why we are here` | Section heading, stop title repeated verbatim, why paragraph | The stop title already sits 40px above; a heading + repeated title wrap one paragraph |
| 7 | `Where we came from` | Section heading, `Start of the route` or relation badge + previous-stop link + optional jump note | A whole section for one line of context |
| 8 | `Who calls it` / `What it calls` | Two neighbor lists (up to 3 rows each + `and {n} more` + `Open in file` when expanded) | Two more sections between the why and the footer; when a question is present they are gone, but the header chrome still sits above the question |

On the `Question — pending` state in the gallery, callouts 1–5 repeat on the stop plate and callout 6 marks the question block itself — the one decision that the header pushes down.

When a stop has a question, the `Stop` tab shows only the question block (prompt `Where do we go next?`, options A/B/C, `Skip question`), yet the full stop plate (items 1–5) still stands above it, so on a 390×780 screen the question competes with a large header before it is even visible. The footer (`Back` / `Next` / `Finish tour` / `Continue`) is already good and stays.

### 2.3 Startup — what happens today

- On activation `check()`: no workspace → error; code map missing → error; **saved current tour → `touring` directly at `progress.currentStop`**; otherwise `proposing` → `choosing` (cached proposals are reused when the graph stamp matches).
- Result: once you have a tour in progress, you never land on `Choose a path` again unless the tour is cleared or you pick `Choose another flow` from the guide menu / `Tour complete`.
- The desired behavior: **startup always lands on `Choose a path`**. An interrupted tour is offered as an explicit `Continue` choice on that screen, with the flow title, stop position and stop count. Reopening the companion during the same session doesn't have to jump back to Choose; `Choose another flow` still goes to Choose.

### 2.4 What already works (keep it)

- The learning loop itself: one stop at a time, real code highlighted in the native editor, question → answer/skip → explanation, `Stop` / `Glossary` / `Ask` tabs, pinned footer, `Guide actions` menu, `Explain it back` on finish, learning-path overview, `Review due` mini-tour.
- The visual language: modern Lumen geometry (rounded cards, pills, type scale) on VS Code theme tokens; Light / Dark / High Contrast and any user theme already adapt.
- Copy is plain, calm and specific (no exclamation marks, no gamification).

## 3. Decisions already made (constraints, not options)

1. **Startup always shows `Choose a path`.** In-progress tour = one explicit `Continue` row on Choose. Nothing auto-resumes without the student choosing it.
2. **Active file stays**, as a **secondary** row (not a primary card).
3. **Entry points stay**, among the secondary ways in — they are not removed, only made secondary.
4. **No color/theme change.** Keep the shipped VS Code theme tokens and Lumen geometry; the accent unification is deliberately out of this pass.
5. **No new features and no state-machine change** other than the startup landing. Every capability reachable today must stay reachable (within a couple of interactions).
6. **Copy stays English**; existing control labels in the gallery stay unless the design explicitly proposes a change and lists it.

## 4. What the design must achieve

**Principle: one screen = one decision.**

### 4.1 `Choose a path` (home)

- **One primary list: the proposed flows.** Card = title + one line of goal (or equivalent), whole card is the target. No index numbers, no `Starts at`, no `Proposed by …`, no duplicate `Start →` affordance. The list stays scannable with 3–5 flows, long titles and long goals.
- **One quiet header secondary control** for configuration: the model/backend indicator and `Change model` / `Change backend` / `Regenerate` live behind a single overflow control (e.g. a menu); the heading carries the screen. No pill + two ghost buttons on the first view.
- **In-progress tour**: one `Continue` row with the tour title, stop position and stop count, placed where the student sees it first without it overshadowing the flows. Decide and state clearly **what the screen's primary action is when a tour is in progress**.
- **Everything else behind one quiet disclosure** ("other ways to start" or similar), closed by default: `Active file` (secondary row), `Review due` (only when due > 0, with count), `Entry points`, `Learning paths`, `Describe a goal`, `Recent tours`. Inside it, the entries are compact; entry-point rows stay readable and startable without five competing signals per row.
- **Empty states**: when a secondary way has nothing, don't show a "nothing here" row. The `minimal` state (flows only) must not turn into a list of four empty notices.
- **First view at 390×780**: heading, [Continue row], the flows, and the single disclosure control. Nothing else has button-level weight.

### 4.2 `Touring` (companion)

- **Header, two levels**: position + flow context (e.g. `Stop 2 of 5 · Capture and save an expense`) and the stop title as the one big element, plus the progress rail (or an equally quiet single progress expression). Pick **one** way to say progress; eliminate the duplicates.
- **No repeated title**: `Why` content is just the why paragraph under a quiet label (or no label); the stop title appears once.
- **Supporting context is subordinate**: `Where we came from` becomes a single optional line (link to previous stop, jump note only when relevant); `Who calls it` / `What it calls` stay reachable but quiet (a compact block/disclosure below the why, not two more full sections competing with the question). The designer decides the exact pattern.
- **Assurance / read-only** is not repeated on every stop in the header; if kept at all, once and quietly (e.g. footer note).
- **Model/backend** indicator is not part of the stop plate; the `Guide actions` menu already exposes `Change model` / `Change backend` / `Choose another flow`.
- **When a stop has a question**, the question and its options are the main content of first view at 390px: header chrome must not push them below the fold.
- **Keep**: tabs `Stop` / `Glossary` / `Ask` (review: `Stop` / `Ask`), pinned footer `Back` / `Next` / `Finish tour` / `Continue`, stale banner, reference bar, `Guide actions` menu. `Glossary` and `Ask` content is fine as is unless it inherits the repetition.
- **Wide tab (1120px)**: same simplified companion beside the webview code stage; the header density problems are identical there.

## 5. Facts the design must respect

- **Surfaces**: primary is the companion in VS Code's secondary sidebar on the right (fluid ~320–520px, design at **390px**; check 320px). Secondary is the wide editor tab (design at **1120px**: companion 440px + webview code stage; below 820px they stack).
- **What the extension can draw**: webview UI inside the companion and wide tab only; the native editor is VS Code's (Lantern highlights spans there, cannot draw inside it); title bar / status bar / command palette are native contributions. No new native surfaces are proposed by this brief.
- **State machine and data** (unchanged; the designer sees the same information):
  - `choosing` receives: 3–5 proposed `flows` (id, title, goal, startPath), `recentTours` (id, title, currentStop, stopCount; up to 5), `paths` (title, goal, completedSteps, stepCount; up to 5), `activeFile` (path + available; only when the open file has ≥3 symbols), `reviewDue` (count, 0 means hidden), `entryPoints` (up to 4: name, reason, path, span), `guideModel`, `guideBackend`. For the new startup rule, the in-progress tour is available as `{id, title, currentStop, stopCount}` when a saved tour exists.
  - `touring` receives the tour (title, stops), current stop (title, why, span, path, relation to previous, optional jump note), neighbors (`incoming` / `outgoing`: name, path, span, relation, stop index or null), optional question at this stop, stale flag, optional reference bar, guide model/backend.
  - Loading states stay: `checking`, `indexing`, `proposing` (three skeleton cards under `Choose a path` / `Reading the code map…`), `generating` (`Building the route…` + Cancel). With the new startup rule, a cold cache with a saved tour may briefly show `proposing` before Choose; design Choose to be recognizable under the same heading.
- **Theme and tokens**: Lumen UI roles derived from `--vscode-*` variables (canvas, ink/muted, surfaces, borders, accent, semantic ok/warn/err, focus, shadow). No fixed palette, no new brand, no illustrations/mascots/custom typefaces. Must read in **Light, Dark and High Contrast**.
- **Accessibility and keyboard**: real buttons/inputs, visible focus from `focusBorder`, ARIA roles and live announcements, status never colour-only, 13px minimum, no horizontal scroll at 320px, respects `prefers-reduced-motion`, existing shortcuts (`Alt+Left`/`Alt+Right` Back/Next, Enter send in ask) preserved, menus close on Escape and return focus. Disclosures need keyboard support and an announced state.
- **Security/performance**: strict CSP (no remote assets), React + Vite + plain CSS, no heavy UI dependency; no layout shift when a question/answer arrives; Ask composer stays pinned.

## 6. States to design

Design these for the simplified surfaces; use `current-states.html` for the exact shipped copy and look of every control you keep.

**Choose**
1. Full home — flows + in-progress `Continue` row + active file + review due + paths + recent + entry points, sidebar 390 and wide 1120.
2. Home without an in-progress tour; with/without active file; with/without review due; 3 flows and 5 flows; long titles/goals.
3. Disclosure closed (default) and open, with each secondary way selected/expanded: `Active file`, `Entry points` (populated and empty), `Learning paths` (populated and empty), `Describe a goal` (textarea + `Generate tour`), `Recent tours` (populated and empty).
4. Header overflow/menu open with `Change model`, `Change backend`, `Regenerate` (real actions; current controls show the active backend/model).
5. Entry-point fallback (flows empty, entry points present) and minimal (flows only, nothing else available).
6. `proposing` skeleton (existing behavior, may be restyled only if hierarchy demands it).
7. Review due present (with count) and absent.

**Touring**
1. Default stop without question — stop 1 (`Start of the route`) and a middle stop (previous stop link), including a conceptual jump note and with/without `Who calls it` / `What it calls` items.
2. Stop with a question: pending, answered correct, answered not quite, skipped — at 390px the question block must be in the first view.
3. Stale banner and reference bar in the simplified layout.
4. `Review due` mini-tour (no Glossary tab; `Review due` eyebrow + position; later stops show `Review from "{title}"`).
5. Glossary tab (empty / loading / ready / error) and Ask tab (empty / conversation / waiting / error) if affected by the header simplification.
6. Wide tab: companion + code stage; stale banner placement.
7. `Tour complete` is **not** in scope unless the startup change alters its `Choose another flow` path (it just returns to the new home).

## 7. Deliverables

1. **Annotated mockups** for every state in §6, sidebar 390 and wide 1120, Light and Dark (High Contrast notes where structure changes). Controls and copy must map to real actions.
2. **Element-to-fate map** for the current inventory (§2): for each current element — `primary` / `secondary` / `header menu` / `behind disclosure` / `removed` — and its new home. This is what implementation will follow.
3. **Copy list**: every new, changed or removed string (English), including the `Continue` row, the disclosure label/pattern and the new header labels. Say explicitly which current strings disappear from the UI so docs and UI-copy tables can be updated.
4. **Behavior notes**: what `Continue` does and where it sits relative to flows; disclosure default state and label; how the header overflow behaves; what the minimal state shows; keyboard/focus order and announcements; empty/edge behavior (no active file, 0 due, long text, 320px).
5. **Open-question answers**: see §8.

## 8. Open questions for you

1. **Primary action when a tour is in progress**: is the `Continue` row the first, primary thing, or a calm row above/below the flows while starting a new flow remains primary? Pick one and justify in one line.
2. **Pattern for the other ways in**: how do we keep `Entry points` (and paths, goal, recent) reachable without them competing with the flows — single collapsed disclosure row, inline link row, or another pattern? Entry points must stay plainly reachable.
3. **Touring supporting context**: where do `Where we came from`, `Who calls it` and `What it calls` go — a quiet block under the why, a compact disclosure, or links — without pushing the question down? Where does the assurance/read-only line live, if anywhere?
4. **Model and backend**: one overflow menu in both Choose and Touring? Does the active model need to be visible at all times, or is it enough inside the menu (the picker shows the current value)?
5. **Current tour in Recent tours**: when an in-progress tour is shown as the `Continue` row, should it also appear in `Recent tours`, or only there?

## 9. How the work will be judged

- **Orientation test (Choose)**: a first-time student looking at 390px can answer "what do I click to start?" in a few seconds; there is one dominant list, and no more than one quiet control besides it. The author opening the companion always recognizes the home screen; an interrupted tour is obviously one click away, not in the way.
- **Orientation test (Touring)**: at a glance the student knows where they are (stop x of n, which flow), what this stop is, why it matters and what the next action is. Progress is stated once. The stop title is stated once. With a question present, prompt and options are visible in the first view at 390px.
- **Completeness**: every capability from §3 (decision 5) still exists and is reachable in ≤2 interactions; every visible control maps to a real action.
- **Restraint**: no new features, no fixed colours, no marketing patterns, no decorative assets; Lumen geometry and VS Code theme tokens preserved.
- **Robustness**: holds in Light / Dark / High Contrast, 320/390/1120px, long flow titles and paths, empty and fallback states; keyboard and screen-reader usable.

## Appendix A — Where current copy lives

- `docs/03-editor.md` — `UI copy (English)` tables and the choosing/touring anatomy (source of truth for shipped labels and behaviors).
- `webview/src/components/StateSurfaces.tsx` (`ChoosingSurface`, `ChooseTabs`, `EntryPointsSection`, `LearningPathsSection`, `RecentToursSection`, `GoalForm`, `PathSurface`), `webview/src/components/TouringSurface.tsx` (stop plate, tabs, question, ask, glossary, footer, menu, stale/reference bars), `webview/src/components/CodePane.tsx` (wide code stage), `webview/src/styles.css` (Lumen geometry + `--l-*` tokens from `--vscode-*`).
- `specs/0020-lumen-ui-restyle.md` and `specs/0021-theme-native-style.md` — how the current look was reached (verified; frozen).
- `specs/README.md` — `0022-flow-simplification` pending row (this work item; design first, spec written when implementation starts).
- `design/onboarding/` — separate handoff for the first-run feature tour (`0019-onboarding-tour`, paused until this simplification ships so the tour teaches the simplified UI).
