# 03 — Editor surfaces

> **Answers:** where Lantern lives, how the companion, native editor and wide tab are arranged, their states, visual rules, accessibility and UI copy.
> **Does not answer:** flows and the state machine (`docs/01-flow.md`), data shapes (`docs/02-model.md`), rendering stack (`docs/05-build.md`).
> **Backed by:** labels below are the copy source of truth; implemented in `webview/src` and `src/panel` (controller, companion provider, editor-tab panel, errors).

## Kind

Lantern has two surfaces over one shared `GuideSession` per workspace folder:

- **Primary — companion in the secondary sidebar** (`WebviewViewProvider` id `lantern.companion`, view container `lantern`, right side). A narrow, resizable (~320–520px) companion; the **native VS Code editor is the code stage**. `Lantern: Open guide` opens and focuses this companion, and the same command is contributed as a clickable **right-side title bar** book icon (`$(book)`, next to the Update/layout controls; uses the proposed `contribTitleBar` menu id with `--enable-proposed-api=local.lantern` in the Extension Development Host launch) and a **status bar item** on the right (`$(book) Lantern`, tooltip `Open Lantern`, always visible once the extension activates on startup). Once the secondary sidebar is open, its container icon is also available. In a tour, the extension opens the current stop's file in the native editor and highlights the span with a decoration (selection background, 3px left gutter bar, overview-ruler tick) and reveals it without stealing focus from the companion. Clicking a `path:line` reference opens that file/line in the native editor and shows a reference bar with `Back to stop` in the companion.
- **Secondary — wide editor tab** (`WebviewPanel` titled `Lantern`). `Lantern: Open in editor tab` opens the same session in the editor area with the webview code stage (syntax-highlighted read-only code) beside the companion. The state machine, copy and components are identical; only arrangement and the code stage differ.

Tours live in extension global storage; one shared host/controller serves all attached surfaces for a workspace folder.

## Companion anatomy (touring)

```
┌ Stop plate ────────────────────────────────────┐
│ 02 / 04   Stop 2 of 4                    ⋯    │
│           SmartCaptureBar                      │
│           Capture and save an expense          │
│           Guide: OpenCode · model              │
│           lines 36–41 · Read-only · Lantern…   │
│           ▬▬▬▬ ▬▬▬▬ ▬▬▬▬ ▬▬▬▬                 │
├ Stop | Glossary | Ask ─────────────────────────┤
│ Stop tab: Why we are here · Where we came from │
│           Who calls it / What it calls         │
│           or the question block when pending   │
│ Glossary tab: Build glossary / terms / error   │
│ Ask tab: thread (scrolls) + pinned composer    │
├ Back                                   Next ────┤
└────────────────────────────────────────────────┘
```

### Stop plate (fixed header)

- The stop plate is a rounded surface card inset on the companion canvas: top row with eyebrow `Stop {i} of {n}` and the `Guide actions` (`⋯` in a 28px icon button) menu; body with a large cobalt display ordinal (`02 / 04`, tabular) beside the stop title, tour/flow title and inline mono guide meta `{Backend} · {model}`; a 5px rounded progress rail (past ticks strong, current tick cobalt, future ticks soft); footer strip with the assurance line `lines {a}–{b} · Read-only · Lantern never edits your files`.
- The guide indicator is a pill in Choosing (`Guide` label, `{Backend}`, `{model}` in mono separated by a rule) and inline mono meta in the stop plate; its accessible label/tooltip still read `Guide: {Backend} · {model}` and `Change guide model` (`{Backend}` is `OpenCode` or `Codex`; `{model}` is `default model` or `provider · model#variant`). Menu uses `role="menu"`/`menuitem`, closes on Escape/outside click.
- Review due mini-tour: eyebrow `Review due`, plus position `Stop {i} of {n}`; no flow title; `03 / 03` and three ticks; Glossary tab is absent.
- In the sidebar target the native editor contains **no** Lantern-drawn strip, read-only pill, footer or Back-to-stop control. In the wide tab the code stage carries its own equivalents.

### Tabs (fixed under the plate)

`Stop`, `Glossary`, `Ask` (review mini-tour: `Stop`, `Ask`), rendered as a compact segmented pill control under the plate. Real `role="tablist"`/`tab`/`tabpanel`; roving `tabindex`; Arrow Left/Right/Up/Down, Home/End move and activate; `aria-selected`. The active panel owns the scrollable body; the footer stays pinned. Changing stop or tour resets to `Stop`; when a question is present the companion switches to `Stop`.

### Stop tab

- **No pending/answered question:** `Why we are here` (heading, stop title, `why`); `Where we came from` (relation badge + previous stop link, or `Start of the route` on stop 1; conceptual `jumpNote` when present); `Who calls it` and `What it calls` neighbor ledgers (name + `path:span`, up to 6 then `and {n} more`; `None` when empty; a neighbor that is a tour stop jumps, any other opens the native editor at its span).
- **Question block** (when `question` is present): prompt `Where do we go next?` and option rows with keycaps `A`, `B`, `C`…; options are `role="radio"` buttons inside `role="radiogroup"` (only the active option in the tab order; arrow keys/Home/End move focus, Enter/Space selects). Pending shows `Skip question`; footer forward button is disabled with screen-reader hint `Answer or skip the question to continue.`. After answering, the chosen/correct option carries icon + screen-reader text (`Correct answer` / `Your answer`), a feedback callout shows `Correct` or `Not quite` and the explanation (skipped feedback has no verdict title), and the footer forward button becomes `Continue`. Answering moves focus to that `Continue`. `Skip question` advances immediately per F3.5.
- The guide sections are not repeated in the Stop tab while a question is active; after `Continue` the next stop is shown.

### Glossary tab

`Glossary` heading; `Build glossary` when nothing is stored; `Building the glossary…` while building; ready `<dl>` list of terms, definitions and clickable `path:line` references; inline `role="alert"` error with optional detail and `Retry`. Not rendered in the review mini-tour; not shown on finish. Copy and behavior stay as F13.

### Ask tab

- Scrollable thread of `You` / `Guide` messages: the student question is a right-aligned cobalt bubble, Guide answers are surface cards with sanitized Markdown and clickable `path:line` reference chips; errors show inline with `Retry`. Waiting shows the accent-soft pill thinking indicator `The guide is thinking…`.
- **Pinned composer** at the bottom of the Ask tab (above the footer): rounded shell with mono label `Ask the guide…`, textarea placeholder `Ask something about this stop…`, and a `surface-2` footer row holding the accent-soft preset pill `Explain this syntax` (disabled while waiting; sends the built-in syntax question), helper `Enter to send · Shift+Enter for a new line`, and submit `Send` (becomes `Stop` while waiting). Enter sends; Shift+Enter newline; Cmd/Ctrl+Enter also sends. The thread scrolls independently; the composer never scrolls out of view.

### Footer (fixed)

`Back` (disabled on stop 1) and the single forward action: `Next`, `Finish tour` on the last stop, or `Continue` after an answered question. `aria-keyshortcuts` for Alt+Left/Right; Alt+Left/Alt+Right work outside text fields.

## Wide-tab code stage

In the editor-tab variant the left pane is a webview code stage (Shiki highlighting, read-only) styled as a rounded code panel that follows the active VS Code editor theme (light or dark Shiki tokens):

- breadcrumb row with repo-relative path and `Read-only` pill;
- path line with `Show more context` / `Show less context` and `Open in file` (opens the native editor with the span selected and focused);
- stop strip with `{i} / {n}`, stop name and `lines {a}–{b}` (review `03 / 03`); counts always match the companion plate;
- code body: default window 8 lines before/after the span, clamped; omitted regions show `⋯ {n} lines`; span lines get the selection background, 3px left accent and bold active line numbers; `Code unavailable.` when no code; footer status dot `Lantern never edits your files`.
- Reference clicks from the guide in the wide tab open the native editor at the referenced span (same as the sidebar target).

Below 820px panel width the wide layout stacks code above companion.

## Other states (same surfaces)

- **`checking`** — centered `Checking the code map…` + indeterminate progress; no other controls.
- **`indexing`** — `Building the code map…`, note `Trail is indexing the repository.`, indeterminate progress; no other controls.
- **`proposing`** — heading `Choose a path`, subtitle `Reading the code map…`, 3 skeleton cards (no spinner-only screen).
- **`choosing`** — heading `Choose a path`; header controls model pill (viz `Guide` + backend + model, accessible `Guide: {Backend} · {model}`), `Change backend`, `Regenerate` (in the sidebar they wrap under the heading). Content is ordered:
  1. Active-file ticket when the active workspace file has ≥3 symbol nodes: `Active file`, path, helper `Start with the file you are reading.`, primary `Start` (aria `Start a tour of {path}`) → F10. The ticket refreshes when the active editor changes.
  2. Review due row when items are due: count tile, `Review due`, `{n} missed question(s) from past tours`, button `Review due` (aria `Review due: {n} missed question(s) from past tours`) → F11. Not an action when nothing is due.
  3. `Flows` section with `Proposed by {backend}`: indexed ledger `01–03`; first flow featured, each shows title, goal, `Starts at {file}` and `Start`; no stop chain or recommendation badge. 3–5 flows.
  4. `Start a learning path` with helper `Walk {n} flows in order, then explain them back.` when ≥2 flows exist (`n = min(4, flows.length)`) → F8.
  5. Secondary starting points: in the sidebar an `Or start from` 2×2 tab set (`Entry points`, `Learning paths`, `Describe a goal`, `Recent tours`); in the wide tab all four are open in a second column.
     - **Entry points**: helper `Chosen by Trail, not the agent`; up to 4 rows with symbol tile, symbol name, accent reason pill, `{path}:{span}` and `Start` (aria `Start entry point {name}`); empty note `No entry points were found in this code map.` → F12.
     - **Learning paths**: cards with title, `{n} steps` badge, segmented progress, `{completed} of {n} steps done · {goal}`, button `Open path`; empty note `No saved learning paths yet.`.
     - **Describe a goal**: section heading `Describe a goal` (wide/minimal); display label `Or describe what you want to understand…`, a rounded field shell containing the textarea placeholder `e.g. How is an expense saved?` and the `Generate tour` button.
     - **Recent tours**: rows with title, `Stop {i} of {n}`, button `Continue`; empty note `No recent tours yet.`.
  - **Entry-point fallback** (`flows: []` with entry points): active file/review when present, calm note `No flows were proposed for this repository. Entry points come straight from the code map.`, the entry-point rows directly, and the remaining secondary tabs/columns; no flow cards or learning-path CTA.
  - **Minimal** (flows present, no active file, nothing due, no entry points/paths/recent tours): one flow ledger with primary `Start`, four quiet empty rows (`Review due` / `Nothing due right now.`, `Entry points` / `No entry points were found in this code map.`, `Learning paths` / `No saved learning paths yet.`, `Recent tours` / `No recent tours yet.`), and the `Describe a goal` section.
- **`path`** — `Learning path` kicker, heading (path title), goal subtitle, `Back to flows` ghost button; `Learning path complete` status when all steps are done; ordered step spine: number/check badge, title, goal, status `Completed` / `Next up` / `Upcoming`, actions `Review` (completed), `Start` or `Continue` (active step, `Continue` when a tour exists); upcoming steps have no action.
- **`generating`** — centered flow/goal/file chip, `Building the route…`, indeterminate progress bar, `Cancel`.
- **`error`** — shared centered card: error icon, message, muted detail (when any), primary action + optional secondary in `docs/01-flow.md` Errors order; `no-workspace` has no action.
- **Finish (F5)** — `Tour complete` eyebrow, tour title, `{n} stops` (`{n} stop` when 1), optional `Learning path · Step {i} of {n}: {title}`, actions `Start over`, optional `Continue path`, `Choose another flow`, `Open last file`; below, **Explain it back** (F9): heading + note `In 2–3 sentences: what does this flow do, in what order, and why does each step matter?`; labelled textarea placeholder `Write how this flow works in your own words…`; `Submit explanation`; evaluating shows the response and `The guide is reading your explanation…`; feedback shows `Your explanation`, sanitized Markdown with clickable `path:line` refs and `Try again`; error shows the response, message/detail and `Retry`. On a review finish `Start over` and `Explain it back` are hidden and `Choose another flow` is primary.
- **Stale banner** — warning surface between header and panes (sidebar: inside the companion above the plate; wide: full width below the tab strip): `The code changed after this tour was generated.` with `Regenerate tour` and `Ignore`; non-blocking.
- **Reference bar (sidebar)** — when a reference is open: `Reference · {path}:{line}` with `Back to stop` (focus moves there; returning reveals the current stop span and restores focus to the code region).

## Responsive and layout rules

- Companion width is fluid 320–520px (sidebar target); at ≤380px the stop plate tightens, the composer preset moves to its own row, review actions wrap and long paths/titles wrap with `overflow-wrap: anywhere` (no ellipsis on titles/paths). No horizontal scrolling at 320px.
- Wide tab fills the editor area; two panes side by side at ≥820px (`minmax(0,1fr) / 440px`), stacked below 820px. Header/footer/plate never scroll; bodies scroll independently.
- Minimum comfortable font 13px UI/code; headings 16–24px; micro labels 9.5–11px; paths/refs use the mono stack.
- No layout shift when an answer or question arrives; the Ask composer stays pinned.

## Visual rules

- **Lumen UI** design tokens live in `webview/src/styles.css` (`--l-*`): the modern form (radii 7–22px, spacing, pill tabs, cards, display headings, soft shadow) is fixed, while **every color role derives from the active VS Code theme** (`--vscode-*`): canvas from `sideBar-background` (companion) or `editor-background` (wide tab), ink/muted from `foreground` / `sideBar-foreground` / `descriptionForeground`, surfaces from a light `color-mix` of foreground on canvas, borders from `panel-border` / `editorWidget-border`, accent text from `textLink-foreground`, primary fills from `button-background` / `button-foreground` / `button-hoverBackground`, semantic ok/warn/err from `testing-iconPassed` / `editorWarning-foreground` / `errorForeground`, focus from `focusBorder`, shadows from `widget-shadow`, code from `editor-*` tokens. Light, Dark, High Contrast and any user-installed theme adapt automatically without webview theme branches; High Contrast flattens soft tints to the canvas and uses `contrastBorder` / `panel-border`. Native editor decorations still use VS Code theme APIs.
- UI font uses `--vscode-font-family` with the system UI fallback; code/path/ref uses `--vscode-editor-font-family` with the mono fallback; wide-stage code size respects `--vscode-editor-font-size`. Display headings are 600–700 weight with tight tracking (−0.02 to −0.04em), body 1.45–1.58 line height; micro labels are mono uppercase with 0.09–0.13em tracking.
- Radius scale 7–22px (pills/chips 7–999px, buttons/fields 10–17px, cards/callouts 13–20px, stop plate 22px); elevated cards, popovers and the error card use `--vscode-widget-shadow`; no fixed hex/oklch palette, illustration or custom typeface.
- The theme accent (`textLink-foreground`) is reserved for links, reference chips, selected tiles/tabs, the stop ordinal and the current rail tick; primary button fills use the VS Code button tokens. Status is paired with icon + text (`Correct`, `Not quite`, `Completed`, `Next up`, `Upcoming`, `Read-only`, badges) using VS Code semantic colors, with neutral outlined badges by default.
- Wide-tab webview code stage uses `--vscode-editor-*` tokens (selection band, line numbers, editor widgets) and Shiki light/dark highlighting chosen from the VS Code theme kind; it follows the user's theme instead of forcing a dark slab. The native editor beside the sidebar companion does the same.
- Motion: only functional transitions (120–260ms hover/press, indeterminate progress sweep, skeleton/thinking pulse). `prefers-reduced-motion` removes motion and shows a static progress fill.

## Accessibility and keyboard

- Real `<button>`, `<input>`, `<textarea>`, `role="tab"`, `role="tabpanel"`, `role="radio"`, `role="menu"`, `role="progressbar"`, `role="status"`/`role="alert"`; visible focus uses `--vscode-focusBorder` 2px with offset (fallback: theme accent). Programmatically focused `tabindex="-1"` headings/feedback titles draw **no** visible outline.
- Live region (`aria-live="polite"`) announces screen changes, stop position, answer outcomes, skips, references, native actions. Thinking/evaluating use `role="status"`; inline errors use `role="alert"`.
- Question options are a single-choice radiogroup: one option in the tab order, arrow keys/Home/End move, Enter/Space select, answered options are static `role="radio"` rows with `aria-disabled="true"`; focus moves to the footer `Continue` after answering.
- Tabs use roving `tabindex`, arrow keys/Home/End, `aria-selected`; the guide menu closes on Escape and returns focus to its trigger.
- Ask textarea keeps Enter/Shift+Enter/Cmd+Enter behavior; shortcuts are ignored while typing in inputs/textareas/selects.
- Status is never colour-only; icons have `aria-hidden` and paired screen-reader text or visible labels. Code regions carry an aria-label with file path and lines; line numbers are hidden.
- `prefers-reduced-motion` is respected; no focus traps exist in product surfaces.

## UI copy (English)

These strings are the source of truth until implemented; code identifiers and message types stay English.

| Where | Copy |
|---|---|
| Command palette and entry points | `Lantern: Open guide` (secondary-sidebar companion; right title bar `$(book)` icon near the Update/layout controls, tooltip `Open Lantern`; right status bar item `$(book) Lantern`, tooltip `Open Lantern`), `Lantern: Open in editor tab`, `Lantern: Select guide model`, `Lantern: Select guide backend`, `Lantern: Tour this file` (also editor/explorer file context menu) |
| Guide backend | Choosing/guide-menu `Change backend`; backend picker placeholder `Select the guide backend`, items `OpenCode`, `Codex`, current item description `Current`; error action `Change backend`; workspace override warning `This workspace overrides lantern.backend in its settings.` |
| Guide model | Indicator: pill in Choosing showing `Guide`, `{Backend}` and `{model}` (mono), inline mono meta in the stop plate showing `{Backend} · {model}`; accessible text/label `Guide: {Backend} · {model}` with `{Backend}` = `OpenCode` or `Codex` and `{model}` = `default model` or `provider · model#variant`; tooltip/aria `Change guide model`; guide-menu `Change model`; error action `Change model`; picker first item `Use the default model` (description `OpenCode's configured default` / `Current · OpenCode's configured default`), current item description `Current`, placeholder `Select the guide model`, progress `Loading OpenCode models…`; manual fallback prompt `Could not list OpenCode models. Enter a model id (provider/model), or leave empty for the default.`; Codex manual prompt `Enter a model id for Codex, or leave empty for its default.`; workspace override warning `This workspace overrides lantern.opencodeModel in its settings.` (or `lantern.codexModel`) |
| Choosing heading | `Choose a path` |
| Choosing actions | guide model pill (`Guide` / `{Backend}` / `{model}`), `Change backend`, `Regenerate`, `Start`, `Review due`, `Start a learning path`, `Open path`, `Continue`, `Generate tour`, `Back to flows` |
| Active file | `Active file`, `Start with the file you are reading.`, button `Start` (aria `Start a tour of {path}`) |
| Review due row | `Review due`, `{n} missed question(s) from past tours`, button `Review due` (aria `Review due: {n} missed question(s) from past tours`) |
| Flows | `Flows`, `Proposed by {backend}`, `Starts at {file}`, `Start`; no `Start here` badge and no stop chain |
| Entry points | `Entry points`, helper `Chosen by Trail, not the agent`, rows with symbol name, deterministic reason (e.g. `HTTP route`, `Request handler`, `UI root`, `App entry`, `UI route`, `Main entry point`, `CLI entry point`, `Scheduled or event handler`, `Route or controller`, `Handler`, `Background job`, `CLI or command`, `UI entry`, `Startup entry`, `Exported symbol with no internal callers`, `Exported symbol`, `Symbol entry candidate`) and `{path}:{span}`, `Start`; empty `No entry points were found in this code map.` |
| Learning paths | Section `Learning paths`; card badge `{n} steps`, `{completed} of {n} steps done · {goal}`, `Open path`; empty `No saved learning paths yet.`; CTA `Start a learning path`, helper `Walk {n} flows in order, then explain them back.` |
| Goal form | Section heading `Describe a goal`; label `Or describe what you want to understand…`, placeholder `e.g. How is an expense saved?`, button `Generate tour` |
| Recent tours | Section `Recent tours`; rows title, `Stop {i} of {n}`, button `Continue` (aria `Continue {title}`); empty `No recent tours yet.` |
| Choosing tabs / empty rows | `Or start from`; tabs `Entry points`, `Learning paths`, `Describe a goal`, `Recent tours`; minimal rows `Nothing due right now.`, `No entry points were found in this code map.`, `No saved learning paths yet.`, `No recent tours yet.`; entry fallback note `No flows were proposed for this repository. Entry points come straight from the code map.` |
| Path overview | Kicker `Learning path`, title, goal, `Back to flows`, `Completed`, `Next up`, `Upcoming`, `Review`, `Start`, `Continue`, `Learning path complete` |
| Stop plate | `Stop {i} of {n}`, review eyebrow `Review due` + position `Stop {i} of {n}`, stop title, flow title, `Guide: {Backend} · {model}`, `lines {a}–{b} · Read-only · Lantern never edits your files`, `Guide actions` menu (`Change backend`, `Change model`, `Choose another flow`) |
| Guide tabs | `Stop`, `Glossary`, `Ask` (review: `Stop`, `Ask`) |
| Guide sections | `Why we are here`, `Where we came from`, `Start of the route`, `Who calls it`, `What it calls`, `None`, `and {n} more`, relation badges `calls`, `is called by`, `references`, `is referenced by`, `conceptual jump` |
| Reference bar | `Reference · {path}:{line}`, `Back to stop` |
| Wide code stage | `Read-only`, `Show more context`, `Show less context`, `Open in file`, `⋯ {n} lines`, `Code unavailable.`, stop strip `{i} / {n}` + stop name + `lines {a}–{b}`, footer `Lantern never edits your files` |
| Footer | `Back`, `Next`, `Finish tour`, `Continue` |
| Question | `Where do we go next?`, `Skip question`, `Correct`, `Not quite`, `Continue`; screen-reader option marks `Correct answer`, `Your answer`; hint `Answer or skip the question to continue.` |
| Ask | Label/heading `Ask the guide…`, placeholder `Ask something about this stop…`, `Send`, `Stop`, `Explain this syntax`, helper `Enter to send · Shift+Enter for a new line`, `You`, `Guide`, `The guide is thinking…`, `The guide is not responding.`, `The guide could not complete the request.`, `The guide is not installed or not on PATH.`, `The guide returned an empty answer.`, `Retry` |
| Syntax side-note | Quick ask button `Explain this syntax`; sent question `Explain the syntax used in this stop, separately from the architecture.` |
| Glossary | `Glossary`, `Build glossary`, `Building the glossary…`, `Retry`, `The guide could not build the glossary.`, `The guide is not installed or not on PATH.`, `The guide is not responding.` |
| Question/Review/Finish | `Where do we go next?`, `Skip question`, `Correct`, `Not quite`, `Continue`; `Tour complete`, `{n} stops` (`{n} stop` when 1), `Start over`, `Continue path`, `Choose another flow`, `Open last file`; review finish hides `Start over` and `Explain it back` and makes `Choose another flow` primary |
| Explain it back | `Explain it back`, `In 2–3 sentences: what does this flow do, in what order, and why does each step matter?`, placeholder `Write how this flow works in your own words…`, `Submit explanation`, `The guide is reading your explanation…`, `Your explanation`, `Try again`, `Retry`, `The guide is not installed or not on PATH.`, `The guide is not responding.`, `The guide could not review the explanation.` |
| Spaced review | Choosing row `Review due` with `{n} missed question(s) from past tours` (shown only when due items exist); review mini-tour stop plate `Review due`, `Stop {i} of {n}`, later stops show `Review from "{title}"`; no Glossary tab; finish as above; no other copy |
| Checking / Proposing / Generating / Indexing | `Checking the code map…`; `Choose a path` / `Reading the code map…`; `Building the route…`, `Cancel`; `Building the code map…`, `Trail is indexing the repository.` |
| Stale banner | from `docs/01-flow.md` (Errors) |
