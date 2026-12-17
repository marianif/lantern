# Lantern — Design brief for the first-run feature tour

> **Companion files**
> - `current-states.html` — static reference gallery of the **shipped** companion and wide editor tab (Lumen UI geometry on VS Code theme tokens, M19) (Choose, Path, Tour, Question, Ask, Glossary, Finish, Review, Loading, Errors). It has Light / Dark / High Contrast and Sidebar (390px) / Wide tab (1120px) switches. Previews are SSR snapshots: syntax colours are not rendered in the code stage and controls inside previews are inactive. In real VS Code the native editor supplies the code colours and the wide code stage follows the active editor theme.
> - The product leaves every existing product screen as shown in `current-states.html`; onboarding sits on top of, or alongside, those screens.
>
> This brief is self-contained for the design work. It describes what the product does and how people use it, not the data schema.

---

## 1. What it is

**Lantern** is a VS Code extension that teaches a developer or student to read a real codebase. A deterministic map of the repository (Trail) grounds the screens; a local coding agent (OpenCode by default, or Codex CLI) plans guided tours and answers questions; the student walks real code one stop at a time, answers prediction questions, asks the guide, builds a glossary, and explains the flow back in their own words. Lantern never edits code.

The shipped interface has two surfaces over one session:

- **Primary — companion in the secondary sidebar (right side):** a narrow resizable column (~320–520px) with a stop plate, tabs `Stop` / `Glossary` / `Ask`, and a pinned footer. The **native VS Code editor is the code stage**: in a tour the extension opens the current stop's file, highlights the span in the editor and reveals it. `Lantern: Open guide` is also clickable from a book icon on the right side of the title bar (near the Update/layout controls) and a right-hand status bar item `Lantern`.
- **Secondary — wide editor tab:** the same companion beside a webview code stage, opened from `Lantern: Open in editor tab`.

**The missing piece this brief is for:** on first run it is not clear what Lantern can do or where to start. Design a **skippable, replayable first-run feature tour** that teaches the product's capabilities using the real interface, without becoming a marketing page or a fake demo. The tour is a presentation layer; the learning state machine, data and agent behavior do not change.

## 2. What it must let people do

1. **Understand quickly** — in about 30 seconds, tell what Lantern is (reads your real repo, walks real code, explains, quizzes, never edits code) and what its main capabilities are.
2. **Know where to start** — see the one next action on a real repository: start with the `Active file`, pick a proposed flow, or use a secondary way in (entry points, learning paths, goal, recent tours).
3. **Recognize the tools while touring** — understand the stop plate and editor highlight, `Stop` / `Glossary` / `Ask`, prediction questions, `Explain this syntax`, clickable `path:line` references, `Explain it back`, learning paths, `Review due`, and `Lantern: Tour this file`.
4. **Stay in control** — skip, go back/forward, finish, and replay the tour later; never lose their place or real work; know it is local-first and read-only.
5. **Feel at home in VS Code** — Light, Dark and High Contrast themes; narrow sidebar and wide tab; keyboard and screen-reader usable; no clutter.

## 3. Who uses it

- **One first-time user** on VS Code desktop inside a repository they want to understand: a student, a new teammate, or a developer switching stack/codebase.
- **Context:** they just installed/enabled Lantern and clicked the book icon, the status bar item, or ran `Lantern: Open guide`. The repository may have no Trail code map yet, may be indexing/proposing, may already have a saved tour, or may show an error (`No folder is open`, `Trail is not installed…`, etc.). They have a real editor open.
- **Session:** first launch usually happens in the first 1–2 minutes; they want to start reading, not read documentation. After work/between tasks they read for 10–40 minutes.
- **What they fear:** drowning in files, feeling stupid asking basics, losing their place, or being handed a wall of generated text with no next action.
- **What they need from onboarding:** one short, concrete path through the capabilities; plain language; proof that it refers to real code; confidence that nothing in their repo will change; an easy way out.

## 4. Constraints (facts, not to redesign)

- **Language:** all interface copy is **English**. Existing product controls keep the labels in `current-states.html`; onboarding copy is new and must be listed with any proposed additions/changes. No new feature promises.
- **VS Code native, no invented brand:** reuse the shipped Lumen UI components and tokens (`--l-*` roles derived from VS Code theme variables `--vscode-*`, so Light/Dark/High Contrast and user themes apply automatically) and UI/code font variables (`--vscode-font-family`, `--vscode-editor-font-family`). No additional logo, mascot, brand palette, custom typeface, decorative illustration, confetti or marketing hero. Must read in **Light, Dark and High Contrast**.
- **What the extension can and cannot draw (important):**
  - It can render webview UI inside the **secondary-sidebar companion** and the **wide editor tab**, with overlays/coach marks/highlights inside those webviews.
  - The **native editor** is VS Code's editor: Lantern can highlight spans with decorations, reveal/select ranges, and open files, but it **cannot draw custom coach marks, arrows, labels or cards inside the native editor**. Any pointer to the editor's highlight must be explained from the companion or with native VS Code affordances.
  - **Title bar, status bar, secondary-sidebar container icon and command palette** are native VS Code surfaces: Lantern contributes commands/items there (the right-side title bar action uses VS Code's proposed `contribTitleBar` menu id in the Extension Development Host), not custom-drawn pixels. The left Activity Bar has no Lantern container icon (the companion is in the secondary sidebar on the right).
  - A **VS Code Walkthrough** (`contributes.walkthroughs`) is a native Get Started-style multi-page surface in the editor area; it supports Markdown pages, small media files and command links. It is not an overlay on the live companion.
- **Real controls only:** every button, link and menu item must map to an action that exists: next/back step, skip, finish, replay, open companion, run a real command (`Lantern: Open guide`, `Lantern: Open in editor tab`, `Lantern: Tour this file`), or open a documented surface. No fake tabs/toggles/placeholder navigation.
- **Persistence and lifecycle:** first-run state is per user/installation (not per repository); completion/skip is remembered; the tour is always replayable from a clear entry (command and/or a link in the companion). It must not block the learning state machine, trigger agent calls, or require network/accounts/telemetry; it must behave when there is no workspace, when Trail is missing, while checking/indexing/proposing, when a saved tour exists, and when an error is shown.
- **Assets and security:** the webview runs under a strict CSP — no remote scripts, fonts, images, CDNs or network calls. Implementation uses React + Vite + plain CSS, no heavy UI dependencies. Avoid inline script hacks; native VS Code surfaces use VS Code's own rendering.
- **Accessibility and keyboard:** real `<button>`/`<input>` elements, visible focus using the theme focus color, correct ARIA roles/live regions, no color-only signals, readable at 13px, working at both narrow (~320–520px) and wide (≥1100px), respects `prefers-reduced-motion`. Existing shortcuts: `Alt+Left`/`Alt+Right` for Back/Next; `Cmd/Ctrl+Enter` sends an ask; Enter sends in ask. The tour itself needs a clear keyboard model (Next/Back/Skip/Finish/Escape) and screen-reader announcements.
- **State machine and behavior are fixed** (see §5). The redesign changes presentation and onboarding only.
- **Reference caveat:** `current-states.html` shows the current components as static snapshots. The native editor highlight in the sidebar target is a VS Code decoration; the gallery only shows the companion and, for the wide tab, the webview code stage.

## 5. States to design

### 5.1 Shipped product states the tour may appear over or reference

`checking` → `indexing` (optional) → `proposing` → `choosing` → `generating` → `touring` → `Tour complete`; `touring` has `asking`, `question` (pending / answered correct / answered not quite / skipped), `Glossary` tab (empty / loading / ready / error), and the ephemeral `Review due` mini-tour; `path` overview (mixed / complete); `error` surfaces (no workspace, Trail missing, graph missing, backend missing, timeout, invalid tour, file not tour-able). `choosing` variants: full, entry-point fallback (flows empty, entry points present), minimal (no active file/review/secondary surfaces).

Existing surfaces the tour explains (use the copy in `current-states.html`):

| Area | What the student sees today | What the tour should make clear |
|---|---|---|
| Starting — `choosing` | `Choose a path`; `Guide: …`, `Change backend`, `Regenerate`; `Active file` ticket with primary `Start`; `Review due` row when due; `Flows` ledger (`01–03`, `Proposed by …`, `Starts at …`, `Start`); `Start a learning path`; `Or start from` tabs or wide columns (`Entry points` / `Learning paths` / `Describe a goal` / `Recent tours`) | Several valid entrances exist; the file being read is the fastest start; flows are agent proposals; entry points are chosen by Trail; paths and goal are other ways in |
| Tour — companion | Stop plate: ordinal `02 / 04`, `Stop i of n`, title, flow, `Guide: Backend · model`, assurance line `lines a–b · Read-only · Lantern never edits your files`, progress rail, `Guide actions` menu. Tabs `Stop` / `Glossary` / `Ask`. `Stop`: `Why we are here`, `Where we came from`, `Who calls it` / `What it calls`. Pinned footer `Back` / `Next` (`Finish tour`) | Where they are, why these lines matter, what came before/after; one stop at a time; the editor beside is showing the real highlighted code |
| Question | In `Stop`: `Where do we go next?` radiogroup with keycaps A/B/C, `Skip question`; after answering: `Correct` / `Not quite`, explanation, footer `Continue` | A safe learning check; wrong/skip still teaches and never punishes |
| Ask | `Ask` tab: thread with `You` / `Guide`, Markdown answers with clickable `path:line` refs, thinking indicator, inline error + `Retry`; pinned composer with `Explain this syntax` preset, `Ask the guide…`, `Ask something about this stop…`, `Send`/`Stop` | They can ask basics without shame; the preset gives a focused syntax side-note; references connect to real code |
| Glossary | `Glossary` tab: `Build glossary` when empty, loading text, ready definition list with clickable `path:line` refs, error + `Retry` | Domain/framework terms are collected on demand for this tour and anchored to real lines |
| Finish + explain it back | `Tour complete`, title, `{n} stops`, optional `Learning path · Step i of n: …`, actions `Start over`, `Continue path`, `Choose another flow`, `Open last file`; `Explain it back` form (`Submit explanation`), evaluating status, Markdown coaching feedback with refs + `Try again`, error + `Retry` | Walking is not the end: explaining in their own words checks the mental model with coaching, not a grade |
| Learning paths | `path` overview: `Learning path`, title/goal, `Back to flows`, ordered steps with `Completed` / `Next up` / `Upcoming` and `Review` / `Start` / `Continue`; `Learning path complete` | Multi-flow routes connect the system; upcoming steps wait intentionally |
| Review due | Mini-tour with stop plate `Review due`, `Stop i of n`, no Glossary tab, later stops `Review from "{title}"`, normal question; finish hides `Start over`/`Explain it back` | Missed questions come back later as a short recall session, not a new course |
| File tour | Command `Lantern: Tour this file` (editor/explorer context menu + palette) and `Active file` ticket with `Start` | Any readable file with enough symbols can get its own guided tour |
| Controls / recovery | `Guide actions` menu: `Change backend`, `Change model`, `Choose another flow`; stale banner with `Regenerate tour` / `Ignore`; shared error card with docs actions | Backend/model and recovery are one glance away; errors say what happened and what to do next |
| Principles | Local-first; agent plans/explanations; code is read-only; no repo edits; no remote assets in product | The student stays in control of their editor and repository |

### 5.2 Onboarding states and variants to design

Every onboarding surface needs **first run**, **in progress**, **skipped**, **completed**, **replay** and **already seen** states. Empty must never look like an error; loading/unknown is not needed unless the design introduces a deferred step.

- **Entry points / first-run selection:** how the user sees the tour on first use; how it coexists with real workspace states (no workspace / error / checking / indexing / proposing / choosing / saved tour / touring); how it is surfaced from the right-side title bar book icon / right status bar item / companion menu / command palette. Show a calm non-blocking prompt or native walkthrough trigger rather than hijacking a real tour.
- **Tour steps (suggested 6–8, you may restructure):** welcome/value; where to start in `choosing`; walking a stop in companion + native editor highlight; question feedback; `Ask` + `Explain this syntax` + `Glossary`; finish + `Explain it back`; learning paths + `Review due` + `Lantern: Tour this file`; controls/recovery and read-only promise. Pick the smallest sequence that teaches the capabilities without a carousel of walls of text.
- **Step controls:** progress indicator (never color-only), `Back`, `Next`, `Skip` / exit, keyboard shortcuts, focus order, live announcement, reduced-motion behavior, touch target at narrow width, and where focus returns on exit.
- **Completion / replay:** what the user sees after finishing or skipping; how to reopen the tour later (command/menu/link); confirmation that the state they were in was not lost.
- **Format comparison (design and recommend):**
  1. **Native VS Code Walkthrough** — Get Started-style pages with small media/commands; auto-open once; native, accessible, nothing drawn over the live product; teaches features but not the live companion positions.
  2. **In-product coach marks / overlay on the real companion** — sequential cards highlighting the actual regions in the sidebar (and explaining the native editor highlight from the companion, since coach marks cannot be drawn inside the native editor); interactive, teaches by seeing the real screen; must handle the current state (not every state has every section).
  3. **Hybrid** — native walkthrough for the overview plus a short in-companion replayable coach-mark tour / "New here?" callout; or a persistent help entry in `Guide actions`.
  Deliver a comparison with trade-offs and a clear recommendation; one format should be designed to high fidelity (the others may be lower-fidelity options if the prototype is navigable).
- **Primary and secondary surfaces:** design the onboarding for the secondary-sidebar companion (~320–520px) + native editor code stage, and say how it adapts (or is intentionally omitted) in the wide editor tab (~1120px). The left Activity Bar has no Lantern icon. Light / Dark / High Contrast.
- **Tour copy states:** welcome title/subtitle, each step title/body, controls, skip/finish, replay label, entry tooltip/label for native surfaces, and any command title (e.g. replay command). Use plain English, short sentences, no hype; list all new strings and any old → new copy changes.
- **Demo data:** use the real Trackly data/copy visible in `current-states.html` (flows “Capture and save an expense”, “Read the home period dashboard”, “Review history and past expenses”; stop `SmartCaptureBar`; tabs; glossary terms; review due; path “Main flows of this repository”; commands). No lorem ipsum, no “John Doe”, no invented features, keep real `path:line` references.

## 6. Non-goals (do not design)

- No new learning or product features (no cross-language idiom translator, blast-radius map, payload tracker, role/layer tags, Socratic hint ladder, per-stop notes, exportable summary, module/folder read order).
- No code editing, patches, diffs, or an agent that writes files.
- No timeline strip, flow map, graph visualisation or editor practice tasks (deliberately removed earlier).
- No marketing landing page, hero illustration, mascot, confetti, onboarding carousel inside a fake landing site, custom brand palette/typeface or logo; the old Bracketflame proposal is not in the product.
- No accounts, login, cloud, telemetry, network calls, remote fonts/images/CDNs, or a second AI backend.
- No changes to the learning state machine, agent prompts, data schema, stored records, existing product copy meaning, or the two shipped surfaces; onboarding must not replace or hide real controls.
- No fake demo data that pretends to be the student's repository, no dead links or fake toggles, no blocking modal that prevents using Lantern without finishing.
- Do not redesign the shipped companion, wide tab, choice lists, stop plate, tabs or other screens; only add the onboarding layer/entry/exit and reuse them as reference.

## 7. Open problems the design must solve

1. **Discovery on a real VS Code window.** The companion lives on the right (secondary sidebar); the left Activity Bar has no Lantern icon. How should a first-time user learn that the book icon on the right side of the title bar, the right status bar item `Lantern`, or the command palette opens it — and where should the first-run tour itself be discoverable without adding clutter?
2. **Timing vs. real state.** On first open the product may be showing no workspace, Trail missing, checking/indexing/proposing, a saved tour, or an error. Where does onboarding appear so it is helpful rather than blocking the real state or getting lost behind errors? How does it wait, defer, or explain simple prerequisite steps?
3. **Native walkthrough vs. in-product coach marks vs. hybrid.** Native walkthroughs are familiar and accessible but cannot point at the live companion; coach marks teach the real screen but can only be drawn inside the companion webview, not inside the native editor. Which format teaches the major capabilities fastest with least noise? Justify it.
4. **Explaining what lives in the editor.** The editor highlight is a decoration in native VS Code, not webview pixels. How do you make the link between the companion text and the highlighted code obvious without drawing fake arrows or overlays over the editor? What belongs in the onboarding copy vs. static diagrams?
5. **Talking about abstract states before data exists.** `Review due`, learning paths, teach-back, glossary and question feedback may be empty on a new repository. How do you explain them with real copy/compact schematics rather than walls of text or a pretend demo, and avoid faking data?
6. **Persistence, replay, accessibility, and narrow/wide fit.** How is “seen” stored per user without blocking real work? What does replay look like later from the companion? How do focus, Escape/Next/Back, screen-reader announcements, reduced motion and 320–520px / 1120px layouts work in every onboarding state?
7. **Copy length in a narrow column.** Design a hierarchy and sentence budget so each step fits a 320px sidebar alongside the real UI or in a native walkthrough page, without duplicating the entire product manual.

## 8. Deliverable

**Format:** one self-contained, navigable HTML prototype (a folder with `index.html`, or a single HTML file) that opens in a browser **without a server or network**. Include a theme switcher (Light / Dark / High Contrast) and a width toggle (sidebar ~390px / wide tab ≥1100px), plus page/screen navigation. Static linked screens are acceptable; clickable Next/Back/Skip/replay interactions are welcome when feasible.

**Include at minimum:**

1. Format comparison (native walkthrough / in-product overlay / hybrid) with trade-offs and a recommendation.
2. First-run entry and coexistence states: no workspace / error / checking-indexing-proposing / choosing / saved tour / replay prompt.
3. The complete tour sequence (6–8 steps max, grouped logically): welcome, where to start, walking a stop, questions, asking/syntax/glossary, finishing/teach-back, learning paths/review/file tour, controls/read-only; with Next/Back/Skip/Finish, progress, focus and keyboard notes.
4. Completion, skipped, already-seen and replay states, and the replay entry point (command/menu/link).
5. Sidebar and wide-tab adaptations (or an explicit statement that wide uses the same pattern with the code stage beside it).
6. Light / Dark / High Contrast variants; narrow and wide widths.
7. **Component inventory** (entry prompt, step card/coach mark, progress, buttons, media/diagram, replay link, walkthrough page if used, native entry tooltips/labels, live regions) with states (default, hover, focus, disabled, skipped/completed, loading if any, error/empty guidance).
8. **Design tokens** mapped to the shipped Lumen UI tokens and their VS Code theme roles (no fixed brand palette), spacing/type/radii/motion; notes for Light / Dark / High Contrast.
9. **Interaction and accessibility notes:** focus order, keyboard (Next/Back/Skip/Finish/Escape), ARIA/live announcements, `prefers-reduced-motion`, how the native editor highlight is referenced, how onboarding pauses/resumes without losing state.
10. **Copy table** with every new English string and any old → new change; keep existing product labels unchanged. Use the Trackly sample data/copy in `current-states.html`; no lorem ipsum, no fake names/features.

## 9. How the work will be judged

In thirty seconds per screen, a reviewer should answer yes to all:

1. **Clarity:** can a first-time user tell what Lantern is and what the main capabilities are without reading external docs?
2. **Starting action:** is the first thing to click on a real repository obvious (and does it work even if the repository is still loading or shows an error)?
3. **Native fit:** does it feel like part of VS Code — not a landing page or a modal over the editor — in Light, Dark and High Contrast, at 320–520px and wide?
4. **Honesty:** are all controls real, all data plausible and from the real product, all references `path:line`, and empty/error/skipped states calm and actionable?
5. **Control:** can the user skip, go back, finish, and replay later without losing their place or the real state?
6. **Hierarchy:** in a narrow sidebar, is the current step obvious before secondary content, and is each sentence short enough to read while working?
7. **Accessibility:** keyboard-only and screen-reader flows, visible focus, no color-only signals, reduced motion, and focus return all hold.
8. **Integration reality:** does it respect what the extension can actually draw (webview companion/wide tab, native editor decorations, native title bar/status bar/walkthrough/commands) without inventing overlays inside the native editor or left Activity Bar?

---

## Appendix A — Current product facts to anchor the tour

- **Commands:** `Lantern: Open guide` (focuses the secondary-sidebar companion; also the right title bar book icon with tooltip `Open Lantern` and right status bar item `$(book) Lantern`), `Lantern: Open in editor tab` (wide variant), `Lantern: Tour this file` (editor/explorer context menu), `Lantern: Select guide model`, `Lantern: Select guide backend`.
- **Read-only/local:** Lantern never edits repository files; Trail maps the repo locally; the guide model runs through a local CLI the student already configured (OpenCode or Codex CLI); no accounts/telemetry inside Lantern.
- **One shared session per workspace folder:** companion and wide tab show the same state; opening one does not reset a tour.
- **Choice surfaces:** `Active file` ticket (start with the file being read when it has enough symbols), `Review due`, `Flows` (agent-proposed), `Entry points` (deterministic by Trail), `Learning paths`, `Describe a goal`, `Recent tours`.
- **During a tour:** stop plate (`02 / 04`, `Stop i of n`, title, flow, guide model, `lines a–b · Read-only · Lantern never edits your files`, progress rail, `Guide actions` menu), tabs `Stop` / `Glossary` / `Ask` (review has `Stop` / `Ask` only), native editor highlighted span with `Back to stop` reference bar when opening a `path:line`, pinned `Back` / `Next` (`Finish tour`), prediction questions (`Correct` / `Not quite` / `Continue`, `Skip question`), `Explain this syntax` preset, on-demand glossary, Markdown answers/feedback with `path:line` links.
- **After a tour:** `Tour complete`, `Start over` / `Continue path` / `Choose another flow` / `Open last file`; `Explain it back` form, evaluating status, Markdown coaching with `Try again`, error `Retry`; learning path overview; `Review due` mini-tour and review finish.
- **Errors/loading:** shared error card (no workspace, Trail missing, graph missing, backend missing, timeout, invalid tour, file not tour-able) with docs actions; `Checking the code map…`, `Building the code map…`, `Choose a path` / `Reading the code map…` skeletons, `Building the route…` + `Cancel`; stale banner `The code changed after this tour was generated.` with `Regenerate tour` / `Ignore`.

## Appendix B — Where current copy lives

Every visible string used by the shipped product is shown in `current-states.html` (the static reference). Keep those labels unchanged. New onboarding copy should be concise, plain English, sentence case; never promise code modifications, online services, grading, or features not listed in Appendix A. If you propose changing an existing label, list the exact old → new string and why in the copy table.
