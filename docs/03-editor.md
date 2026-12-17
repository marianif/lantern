# 03 — Editor tab

> **Answers:** the dedicated editor tab — where it lives, its regions, interactions, states, visual rules, accessibility, UI copy.
> **Does not answer:** flows and the state machine (`docs/01-flow.md`), data shapes (`docs/02-model.md`), rendering stack (`docs/05-build.md`).
> **Backed by:** labels below are the copy source of truth; implemented in `webview/src` (surfaces) and `src/panel/states.ts` (errors). Error copy lives in `docs/01-flow.md`.

## Kind

A VS Code **webview panel opened in the editor area** (`ViewColumn.Active`), one per workspace folder, with `retainContextWhenHidden: true`. It is not a `CustomTextEditor` and not a sidebar view: for the MVP the tab is opened by command, not by a file on disk; tours live in the extension's global storage. Tab title: `Lantern`.

## Anatomy (touring)

```
┌ Lantern ────────────────────────────────────────────────────────────────────┐
│ How an expense is saved    Stop 3 of 7   [Guide: provider · model] [Choose another flow] │
├──────────────────────────────────────────────┬──────────────────────────────┤
│ src/features/expense/save.ts   [Open in file]│ Why we are here              │
│ [Show more context]                          │ Where the expense is born    │
│  42  export async function saveExpense(...)  │ ...                          │
│  43    const total = ...                     │ Where we came from           │
│  44  ██ await repo.insert(expense) ██        │ [calls] · calculateTotal     │
│  45    return expense                        │ Who calls it (2)             │
│                                              │ What it calls (1)            │
│                                              │                              │
│                                              │ Where do we go next?         │
│                                              │ ( ) ... ( ) ... ( ) ...      │
│                                              │                              │
│                                              │ Ask the guide…               │
├──────────────────────────────────────────────┴──────────────────────────────┤
│ [Back]                                                           [Next]      │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Header (fixed)

Tour title (single line, ellipsis), `Stop {i} of {n}`, the guide indicator button `Guide: {Backend} · {model}` (tooltip/aria-label `Change guide model`; `{Backend}` is `OpenCode` or `Codex`; `{model}` is `default model` or `provider · model#variant`), `Change backend`, `Choose another flow`. In `choosing` / `generating` / `indexing` it shows the state surface instead (see below).

There is no timeline strip between header and panes: the header's `Stop {i} of {n}` is the only global position indicator.

### Code pane (left, ~62% width)

- Header line: repo-relative `path`, then buttons `Show more context` / `Show less context` and `Open in file`.
- Body: the file's lines with the real 1-based line numbers, read-only, syntax highlighted (Shiki, static). Default window: 8 lines before and after the stop's symbol span, clamped to the file; omitted regions render as a thin `⋯` row (e.g. `⋯ 12 lines`). The symbol span is always fully included; if it is longer than the viewport the pane scrolls and auto-scrolls to the start of the span on stop change. Expanded mode shows the whole file.
- Highlight: the span lines get a subtle background derived from the editor selection color plus a 2px left accent border. The line-number gutter for the span uses the same accent.
- No cursor, no edits, no hover docs, no minimap. `Open in file` is the door to opening the native editor with the range selected.

### Guide pane (right, ~38%, min 320px, scrollable)

1. **`Why we are here`** — stop title (strong) and `why`.
2. **`Where we came from`** — relation badge + previous stop title as a link; on stop 1 `Start of the route`. Badges:
   - `calls` → `calls`
   - `called_by` → `is called by`
   - `references` → `references`
   - `referenced_by` → `is referenced by`
   - `conceptual` → `conceptual jump`, followed by the `jumpNote`.
3. **`Who calls it`** and **`What it calls`** — incoming and outgoing flow neighbors from the graph (calls + references; `contains` excluded). Each item: symbol name and `path:span` in muted text. A neighbor that is a stop in this tour jumps to that stop; any other opens in the native editor at its span. Up to 6 items per list, then `and {n} more` expands the rest. Empty lists show `None` in muted text.
4. **Question block** — appears in the guide pane when a transition is pending (F3.5): prompt, option buttons stacked, then after answering the feedback (`Correct` / `Not quite`), the explanation, the correct option marked, and `Continue`. `Skip question` is a ghost link under the options.
5. **Glossary** — after the neighbor lists, a `Glossary` section: `Build glossary` ghost button when nothing is stored for this tour; while building, muted `Building the glossary…`; when ready, a definition list with each term in strong text, its definition in muted copy and a clickable `path:line` reference that opens the native editor at that line; on error an inline `role="alert"` block with message, optional muted detail and `Retry`. On a Review due mini-tour the section shows only the heading/empty state (no build button); it is not shown on finish.
6. **Ask** — conversation for the current stop: student messages (`You`) and guide answers (`Guide`) rendered as sanitized Markdown with clickable `path:line` references. Composer fixed at the bottom of the guide pane: a ghost preset button `Explain this syntax` at the left (disabled while waiting; sends the built-in question about the current stop's syntax), text input/auto-growing textarea with placeholder `Ask something about this stop…`, button `Send` (becomes `Stop` while waiting), Enter sends, Shift+Enter newline, Cmd/Ctrl+Enter also sends. While waiting, the answer area shows the indicator `The guide is thinking…` and `Stop` cancels; the CLI delivers each text part complete, so the answer appears whole when it arrives (`docs/04-agent.md`).

### Footer (fixed)

`Back` (disabled on stop 1) and `Next` (`Finish tour` on the last stop). Buttons align left/right. The question block does not replace the footer buttons; `Next` with a pending question opens the question block and focuses its first option.

## Other states (same tab)

- **`indexing`** — centered: `Building the code map…`, muted note `Trail is indexing the repository.`, indeterminate progress bar; no other controls.
- **`proposing`** — heading `Choose a path`, subtitle `Reading the code map…`, 3 skeleton cards (no spinner-only screen).
- **`choosing`** — heading `Choose a path`, model indicator button, `Change backend` and `Regenerate` ghost buttons on the right; when the active workspace file has at least 3 symbol nodes in the graph, a `Tour the file you're reading` row with the file path; when at least one review question is due, a row with button `Review due` and muted `{n} missed question(s) from past tours`; list of flow cards (single column, max width ~720px): title, goal, `Starts at {file}` in muted mono; when deterministic entry-point discovery finds chapters (or when proposals fail and it falls back), a `Start from an entry point` section below the flow cards with up to 4 flow-style cards showing the symbol name, its reason (e.g. `HTTP route`, `CLI entry point`, `UI root`) and `path:span` in muted mono; clicking a card starts the tour from that node; when ≥2 flows exist, a `Start a learning path` button with `Walk {n} flows in order, then explain them back.`; `Learning paths` section below when paths exist: rows with title, `{completed} of {n} steps done · {goal}`, `Open path`; the free-text row (`Or describe what you want to understand…`, input, `Generate tour`); `Resume` section below when recent tours exist: rows with tour title, `Stop {i} of {n}`, `Continue`.
- **`path`** — `Learning path` kicker, heading (path title), goal subtitle, `Back to flows` ghost button; `Learning path complete` status line when all steps are completed; ordered step list (single column, max ~760px): number/check badge, step title and goal, meta label (`Completed`, `Next up`, `Upcoming`), and action `Review` (completed), `Start` or `Continue` (active step, `Continue` when a tour was already generated). Upcoming steps have no action.
- **`generating`** — centered: chosen flow title, `Building the route…`, indeterminate progress bar, `Cancel`.
- **`error`** — centered card: message, muted detail (stderr summary if any), primary button (and optional secondary). Copy and actions: `docs/01-flow.md` Errors.
- **`touring` edge** — no separate empty state: a tour always has 3–10 stops.
- **Finish (F5)** — over the last stop: `Tour complete`, tour title, `{n} stops` (`{n} stop` when 1), optional line `Learning path · Step {i} of {n}: {title}`, buttons `Start over`, optional `Continue path`, `Choose another flow`, `Open last file`; below them the **Explain it back** section (F9): heading + `In 2–3 sentences: what does this flow do, in what order, and why does each step matter?`; form with textarea placeholder `Write how this flow works in your own words…` and `Submit explanation`; while evaluating shows the response and `The guide is reading your explanation…`; after feedback shows `Your explanation`, sanitized Markdown with clickable `path:line` references and `Try again`; on error shows the response, detail/message and `Retry`.
- **Stale banner** — full-width strip between header and panes, warning colors from the theme, text + two inline buttons; dismissible with `Ignore`.

## Responsive and layout rules

- The tab fills the editor area. The two panes sit side by side at ≥ 820px of panel width; below 820px they stack (code pane on top, guide pane below, footer stays fixed). Header and footer never scroll with the content; code pane and guide pane scroll independently.
- Header and footer are single rows, 40–44px tall.
- Minimum comfortable font: 13px UI, 13px code at default; respect the VS Code editor font size setting for code where practical (CSS variable).
- No layout shift when the ask answer arrives or a question reveals: answer area has natural overflow anchoring; the question block reserves its space once opened.

## Visual rules

- **Speak VS Code.** All colors come from theme variables (`--vscode-editor-background`, `--vscode-sideBar-background`, `--vscode-foreground`, `--vscode-descriptionForeground`, `--vscode-textLink-foreground`, `--vscode-button-*`, `--vscode-editorWarning-*`, `--vscode-focusBorder`, `--vscode-editor-selectionBackground`, etc.). Typography: `--vscode-font-family` for UI, `--vscode-editor-font-family` for code and paths. Radii 4–6px. No gradients, no decorative shadows, no brand color overriding the theme.
- Accent is used only for: highlighted span border and primary buttons (theme button color). Everything else is neutral.
- Syntax highlighting: two bundled Shiki themes picked from the VS Code theme kind (Light → light, Dark and High Contrast → dark); background transparent so the pane uses the editor background; span highlight drawn by our CSS, not by the theme.
- Density is a study surface: no hero, no illustration, no marketing copy. Whitespace separates regions; borders are subtle 1px theme separators.
- Motion: only functional (150ms hover/selection transitions, waiting indicator); respect `prefers-reduced-motion`.
- Icons: VS Code codicons where available; text labels for all primary actions.

## Accessibility and keyboard

- Real `<button>`, `<a>`, `<input>`, `<textarea>` elements; visible focus using `--vscode-focusBorder`; no click handlers on bare `<div>`.
- There is no timeline navigation landmark; stop position is announced through the header and live region.
- Live region (`aria-live="polite"`) announces state transitions (`Tour ready`, `Stop i of n: title`), answer feedback, and ask completion.
- Question options behave as a single-choice radio group (`role="radiogroup"`), arrow keys move, Enter selects; after answering, focus moves to `Continue`.
- Learning path steps are real buttons (`Review`, `Start`, `Continue`); status text is visible (not color-only), and the complete state uses a `role="status"` message.
- Explain it back uses a labelled textarea, submit button and inline `role="alert"` errors; feedback Markdown links open the native editor like ask.
- The glossary uses a definition list (`<dl>`), real buttons for `Build glossary`/`Retry` and clickable `path:line` references; its error block uses `role="alert"`; the `Explain this syntax` preset is a real button disabled while an ask is pending.
- Shortcuts while the webview has focus: Alt+Left `Back`, Alt+Right `Next`, Cmd/Ctrl+Enter send ask. Keys inside the ask textarea do not trigger tour navigation.
- Color is never the only signal: feedback has icon + `Correct` / `Not quite`; badges are text.
- Code pane is a `<pre>` with `aria-label="Code of {name}, {path}, lines {start}–{end}"`; line numbers are `aria-hidden`.

## UI copy (English)

These strings are the source of truth until implemented; code identifiers and message types stay English.

| Where | Copy |
|---|---|
| Command palette | `Lantern: Open guide`, `Lantern: Select guide model`, `Lantern: Select guide backend`, `Lantern: Tour this file` (also editor/explorer file context menu) |
| Guide backend | Header/choosing button `Change backend`; backend picker placeholder `Select the guide backend`, items `OpenCode`, `Codex`, current item description `Current`; error action `Change backend`; workspace override warning `This workspace overrides lantern.backend in its settings.` |
| Guide model | Header/choosing indicator `Guide: {Backend} · {model}` with `{Backend}` = `OpenCode` or `Codex` and `{model}` = `default model` or `provider · model#variant`; tooltip/aria `Change guide model`; error action `Change model`; picker first item `Use the default model` (description `OpenCode's configured default` / `Current · OpenCode's configured default`), current item description `Current`, placeholder `Select the guide model`, progress `Loading OpenCode models…`; manual fallback prompt `Could not list OpenCode models. Enter a model id (provider/model), or leave empty for the default.`; Codex manual prompt `Enter a model id for Codex, or leave empty for its default.`; workspace override warning `This workspace overrides lantern.opencodeModel in its settings.` (or `lantern.codexModel`) |
| Choosing heading | `Choose a path` |
| Choosing actions | `Change backend`, `Regenerate`, `Resume`, `Continue`, `Generate tour`, `Start a learning path`, `Open path` |
| Entry points | Section heading `Start from an entry point`; up to 4 cards with symbol name, deterministic reason (e.g. `HTTP route`, `Request handler`, `UI root`, `App entry`, `UI route`, `Main entry point`, `CLI entry point`, `Scheduled or event handler`, `Route or controller`, `Handler`, `Background job`, `CLI or command`, `UI entry`, `Startup entry`, `Exported symbol with no internal callers`, `Exported symbol`, `Symbol entry candidate`) and `{path}:{span}` |
| File tour row | `Tour the file you're reading` + active workspace file path (shown when the file has at least 3 symbol nodes in the graph) |
| Learning path | Choosing list `Learning paths`, `{n} of {m} steps done`, `Start a learning path`, `Walk {n} flows in order, then explain them back.`; overview kicker `Learning path`, `Back to flows`, `Completed`, `Next up`, `Upcoming`, `Review`, `Start`, `Continue`, `Learning path complete`; finish line `Learning path · Step {i} of {n}: {title}`, `Continue path` |
| Explain it back | `Explain it back`, `In 2–3 sentences: what does this flow do, in what order, and why does each step matter?`, placeholder `Write how this flow works in your own words…`, `Submit explanation`, `The guide is reading your explanation…`, `Your explanation`, `Try again`, `Retry`, `The guide is not installed or not on PATH.`, `The guide is not responding.`, `The guide could not review the explanation.` |
| Choosing free text | `Or describe what you want to understand…` · placeholder `e.g. How is an expense saved?` |
| Flow card meta | `Starts at {file}` |
| Checking | `Checking the code map…` |
| Proposing | `Reading the code map…` |
| Generating | `Building the route…`, `Cancel` |
| Indexing | `Building the code map…`, `Trail is indexing the repository.` |
| Header | `Stop {i} of {n}`, `Change backend`, `Choose another flow` |
| Guide sections | `Why we are here`, `Where we came from`, `Start of the route`, `Who calls it`, `What it calls`, `None`, `and {n} more` |
| Relation badges | `calls`, `is called by`, `references`, `is referenced by`, `conceptual jump` |
| Code pane | `Show more context`, `Show less context`, `Open in file`, `⋯ {n} lines`, `Code unavailable.` |
| Footer | `Back`, `Next`, `Finish tour` |
| Question | `Where do we go next?`, `Skip question`, `Correct`, `Not quite`, `Continue` |
| Ask | `Ask the guide…`, placeholder `Ask something about this stop…`, `Send`, `Stop`, `You`, `Guide`, `The guide is thinking…`, `The guide is not responding.`, `The guide could not complete the request.`, `The guide is not installed or not on PATH.`, `The guide returned an empty answer.`, `Retry` |
| Syntax side-note | Quick ask button `Explain this syntax`; sent question `Explain the syntax used in this stop, separately from the architecture.` |
| Glossary | `Glossary`, `Build glossary`, `Building the glossary…`, `Retry`, `The guide could not build the glossary.`, `The guide is not installed or not on PATH.`, `The guide is not responding.` |
| Finish | `Tour complete`, `{n} stops` (`{n} stop` when 1), `Start over`, `Choose another flow`, `Open last file`; on a review finish `Start over` and `Explain it back` are hidden and `Choose another flow` is primary |
| Spaced review | Choosing row `Review due` with muted `{n} missed question(s) from past tours` (shown only when due items exist); review finish as above; no other copy |
| Stale banner | from `docs/01-flow.md` (Errors) |