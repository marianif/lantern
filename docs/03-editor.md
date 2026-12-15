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
│ Architecture map: src/db [1]─calls→[2]─jump⇢[3] [4]  │ src/store [9]  Fit Current Expand │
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

### Architecture map (band under the header, expandable)

`<nav aria-label="Architecture map">` with a toolbar (`Fit`, `Current`, `Expand map` / `Collapse map`) and a pannable/zoomable canvas in a 230px band (190px under 820px). Expanded mode hides the code/guide panes and fills the tour area between header and footer; the footer stays.

- **Zones**: one column per architectural zone (`zoneForPath`: first two directory segments, e.g. `src/db`, `src/store`, `src`; root files `(root)`), ordered by the earliest tour stop in that zone (context-only zones after, by name). Each column has a compact header.
- **Nodes**: real `<button>`s positioned in their zone column. Tour stops are prominent nodes (index badge + symbol name + kind) with states: **current** — accent border/ring, filled index, bold, `aria-current="step"`; **visited** — filled muted index and visible border; **upcoming** — dashed border, outlined index, dimmed. Context nodes are smaller, dashed, muted nodes for up to 8 real graph neighbors of the current stop (calls/references, both directions); clicking a tour stop jumps to it, clicking a context node selects it.
- **Edges**: SVG layer behind the nodes. Tour edges are solid curves with relation labels (`calls`, `is called by`, `references`, `is referenced by`, italic dashed `conceptual jump` with the `jumpNote` in tooltip/sr-only text); context edges are thinner curves between the current stop and its real neighbors, with arrowheads. Hovering or selecting a node highlights its connected edges.
- **Inspector**: selecting a context node opens an overlay card on the right of the map with the symbol name, `kind`, `path:span`, relation to the current stop, `Open in file`, `Close` (`Escape` closes).
- **Camera**: drag to pan (background only), wheel to zoom (0.35×–1.6×); on stop change the camera centers the current stop (fit in expanded mode); `Fit` shows the whole map, `Current` re-centers; transitions respect `prefers-reduced-motion`.
- **Accessibility**: zone headers are text, nodes are focusable buttons with `aria-label="Stop {i}: {title}"` (stops) or `"{name}, {kind}, {path}:{span}"` (context), and an `sr-only` ordered list `Tour route` carries the stop sequence, relations and conceptual notes.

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
4. **Question block** — appears in the guide pane when a transition is pending (F3.5): prompt, then the input, then after answering the feedback (`Correct` / `Not quite`), the explanation, the correct (and chosen wrong) item marked, and `Continue`. `Skip question` is a ghost link under the input.
   - **Next-stop map** (when `question.map` exists): hint `Pick the next stop on the map from {current symbol}`, then candidate buttons stacked, each showing the symbol name and `path:span`; buttons act as a radio group (arrow keys move, Enter selects). After answering, the correct candidate shows `✓` and a wrong chosen candidate shows `✕`.
   - **Text options** (fallback): option buttons stacked as before.
5. **Ask** — conversation for the current stop: student messages (`You`) and guide answers (`Guide`) rendered as sanitized Markdown with clickable `path:line` references. Composer fixed at the bottom of the guide pane: text input/auto-growing textarea with placeholder `Ask something about this stop…`, button `Send` (becomes `Stop` while waiting), Enter sends, Shift+Enter newline, Cmd/Ctrl+Enter also sends. While waiting, the answer area shows the indicator `The guide is thinking…` and `Stop` cancels; the CLI delivers each text part complete, so the answer appears whole when it arrives (`docs/04-agent.md`).

### Footer (fixed)

`Back` (disabled on stop 1) and `Next` (`Finish tour` on the last stop). Buttons align left/right. The question block does not replace the footer buttons; `Next` with a pending question opens the question block and focuses its first option.

## Other states (same tab)

- **`indexing`** — centered: `Building the code map…`, muted note `Trail is indexing the repository.`, indeterminate progress bar; no other controls.
- **`proposing`** — heading `Choose a path`, subtitle `Reading the code map…`, 3 skeleton cards (no spinner-only screen).
- **`choosing`** — heading `Choose a path`, model indicator button, `Change backend` and `Regenerate` ghost buttons on the right; list of flow cards (single column, max width ~720px): title, goal, `Starts at {file}` in muted mono; the free-text row below (`Or describe what you want to understand…`, input, `Generate tour`); `Resume` section below when recent tours exist: rows with tour title, `Stop {i} of {n}`, `Continue`.
- **`generating`** — centered: chosen flow title, `Building the route…`, indeterminate progress bar, `Cancel`.
- **`error`** — centered card: message, muted detail (stderr summary if any), primary button (and optional secondary). Copy and actions: `docs/01-flow.md` Errors.
- **`touring` edge** — no separate empty state: a tour always has 3–10 stops.
- **Finish (F5)** — over the last stop: `Tour complete`, tour title, `{n} stops`, buttons `Start over`, `Choose another flow`, `Open last file`.
- **Stale banner** — full-width strip between header and timeline, warning colors from the theme, text + two inline buttons; dismissible with `Ignore`.

## Responsive and layout rules

- The tab fills the editor area. The two panes sit side by side at ≥ 820px of panel width; below 820px they stack (code pane on top, guide pane below, footer stays fixed). Header, architecture map band, footer never scroll with the content; code pane and guide pane scroll independently. Expanded map hides the panes while active.
- Header and footer are single rows, 40–44px tall.
- Minimum comfortable font: 13px UI, 13px code at default; respect the VS Code editor font size setting for code where practical (CSS variable).
- No layout shift when the ask answer arrives or a question reveals: answer area has natural overflow anchoring; the question block reserves its space once opened.

## Visual rules

- **Speak VS Code.** All colors come from theme variables (`--vscode-editor-background`, `--vscode-sideBar-background`, `--vscode-foreground`, `--vscode-descriptionForeground`, `--vscode-textLink-foreground`, `--vscode-button-*`, `--vscode-editorWarning-*`, `--vscode-focusBorder`, `--vscode-editor-selectionBackground`, etc.). Typography: `--vscode-font-family` for UI, `--vscode-editor-font-family` for code and paths. Radii 4–6px. No gradients, no decorative shadows, no brand color overriding the theme.
- Accent is used only for: current timeline node, highlighted span border, primary buttons (theme button color). Everything else is neutral.
- Syntax highlighting: two bundled Shiki themes picked from the VS Code theme kind (Light → light, Dark and High Contrast → dark); background transparent so the pane uses the editor background; span highlight drawn by our CSS, not by the theme.
- Density is a study surface: no hero, no illustration, no marketing copy. Whitespace separates regions; borders are subtle 1px theme separators.
- Motion: only functional (150ms hover/selection transitions, waiting indicator); respect `prefers-reduced-motion`.
- Icons: VS Code codicons where available; text labels for all primary actions.

## Accessibility and keyboard

- Real `<button>`, `<a>`, `<input>`, `<textarea>` elements; visible focus using `--vscode-focusBorder`; no click handlers on bare `<div>`.
- Architecture-map nodes are buttons: tour stops use `aria-label="Stop {i}: {title}"` and `aria-current="step"` on the current one; context nodes use `"{name}, {kind}, {path}:{span}"`. The map is a `<nav aria-label="Architecture map">`; edge labels are SVG text, the inspector has `aria-label="Node details"`, and an `sr-only` ordered list `Tour route` carries the full route for screen readers.
- Live region (`aria-live="polite"`) announces state transitions (`Tour ready`, `Stop i of n: title`), answer feedback, and ask completion.
- Question inputs (text options or map candidates) behave as a single-choice radio group (`role="radiogroup"`), arrow keys move, Enter selects; after answering, focus moves to `Continue`.
- Shortcuts while the webview has focus: Alt+Left `Back`, Alt+Right `Next`, Cmd/Ctrl+Enter send ask. Keys inside the ask textarea do not trigger tour navigation.
- Color is never the only signal: current stop has ring + bold; feedback has icon + `Correct` / `Not quite`; badges are text.
- Code pane is a `<pre>` with `aria-label="Code of {name}, {path}, lines {start}–{end}"`; line numbers are `aria-hidden`.

## UI copy (English)

These strings are the source of truth until implemented; code identifiers and message types stay English.

| Where | Copy |
|---|---|
| Command palette | `Lantern: Open guide`, `Lantern: Select guide model`, `Lantern: Select guide backend` |
| Guide backend | Header/choosing button `Change backend`; backend picker placeholder `Select the guide backend`, items `OpenCode`, `Codex`, current item description `Current`; error action `Change backend`; workspace override warning `This workspace overrides lantern.backend in its settings.` |
| Guide model | Header/choosing indicator `Guide: {Backend} · {model}` with `{Backend}` = `OpenCode` or `Codex` and `{model}` = `default model` or `provider · model#variant`; tooltip/aria `Change guide model`; error action `Change model`; picker first item `Use the default model` (description `OpenCode's configured default` / `Current · OpenCode's configured default`), current item description `Current`, placeholder `Select the guide model`, progress `Loading OpenCode models…`; manual fallback prompt `Could not list OpenCode models. Enter a model id (provider/model), or leave empty for the default.`; Codex manual prompt `Enter a model id for Codex, or leave empty for its default.`; workspace override warning `This workspace overrides lantern.opencodeModel in its settings.` (or `lantern.codexModel`) |
| Choosing heading | `Choose a path` |
| Choosing actions | `Change backend`, `Regenerate`, `Resume`, `Continue`, `Generate tour` |
| Choosing free text | `Or describe what you want to understand…` · placeholder `e.g. How is an expense saved?` |
| Flow card meta | `Starts at {file}` |
| Checking | `Checking the code map…` |
| Proposing | `Reading the code map…` |
| Generating | `Building the route…`, `Cancel` |
| Indexing | `Building the code map…`, `Trail is indexing the repository.` |
| Header | `Stop {i} of {n}`, `Change backend`, `Choose another flow` |
| Architecture map | Toolbar title/nav label `Architecture map`, buttons `Fit`, `Current`, `Expand map`, `Collapse map`; stop button aria `Stop {i}: {title}`; relation edge labels `calls` / `is called by` / `references` / `is referenced by` / `conceptual jump`; inspector `Node details`, `Open in file`, `Close`; sr-only list `Tour route` |
| Guide sections | `Why we are here`, `Where we came from`, `Start of the route`, `Who calls it`, `What it calls`, `None`, `and {n} more` |
| Relation badges | `calls`, `is called by`, `references`, `is referenced by`, `conceptual jump` |
| Code pane | `Show more context`, `Show less context`, `Open in file`, `⋯ {n} lines`, `Code unavailable.` |
| Footer | `Back`, `Next`, `Finish tour` |
| Question | `Where do we go next?`, `Pick the next stop on the map from {name}`, `Skip question`, `Correct`, `Not quite`, `Continue` |
| Ask | `Ask the guide…`, placeholder `Ask something about this stop…`, `Send`, `Stop`, `You`, `Guide`, `The guide is thinking…`, `The guide is not responding.`, `The guide could not complete the request.`, `The guide is not installed or not on PATH.`, `The guide returned an empty answer.`, `Retry` |
| Finish | `Tour complete`, `{n} stops`, `Start over`, `Choose another flow`, `Open last file` |
| Stale banner | from `docs/01-flow.md` (Errors) |