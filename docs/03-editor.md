# 03 — Editor tab

> **Answers:** the dedicated editor tab — where it lives, its regions, interactions, states, visual rules, accessibility, Italian UI copy.
> **Does not answer:** flows and the state machine (`docs/01-flow.md`), data shapes (`docs/02-model.md`), rendering stack (`docs/05-build.md`).
> **Backed by:** student-facing labels below are the copy source of truth until they live in code; error copy lives in `docs/01-flow.md`.

## Kind

A VS Code **webview panel opened in the editor area** (`ViewColumn.Active`), one per workspace folder, with `retainContextWhenHidden: true`. It is not a `CustomTextEditor` and not a sidebar view: for the MVP the tab is opened by command, not by a file on disk; tours live in the extension's global storage. Tab title: `Waymark`.

## Anatomy (touring)

```
┌ Waymark ────────────────────────────────────────────────────────────────────┐
│ Come nasce una spesa                      Tappa 3 di 7    [Scegli altro flusso] │
│ ●──────●──────●──────○──────○──────○──────○                                  │
├──────────────────────────────────────────────┬──────────────────────────────┤
│ src/features/expense/save.ts   [Apri nel file]│ Perché siamo qui             │
│ [Mostra più contesto]                        │ Dove nasce la spesa          │
│  42  export async function saveExpense(...)  │ ...                          │
│  43    const total = ...                     │ Da dove arriviamo            │
│  44  ██ await repo.insert(expense) ██        │ [chiama] · calculateTotal    │
│  45    return expense                        │ Chi lo chiama (2)            │
│                                              │ Cosa chiama (1)              │
│                                              │                              │
│                                              │ Dove andiamo adesso?         │
│                                              │ ( ) ... ( ) ... ( ) ...      │
│                                              │                              │
│                                              │ Chiedi a OpenCode…           │
├──────────────────────────────────────────────┴──────────────────────────────┤
│ [Indietro]                                                       [Avanti]    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Header (fixed)

Tour title (single line, ellipsis), `Tappa {i} di {n}`, `Scegli altro flusso`. In `choosing` / `generating` / `indexing` it shows the state surface instead (see below).

### Timeline (fixed, under the header)

One item per stop: a node (dot) and the stop title, connected by a line; horizontally scrollable when it overflows. States:

- **current** — filled accent dot with outer ring, bold title, `aria-current="step"`;
- **visited** — filled muted dot;
- **upcoming** — hollow dot, dimmed title;
- **answered / skipped** are not encoded on the timeline itself in the MVP.

Clicking a stop jumps to it (F3).

### Code pane (left, ~62% width)

- Header line: repo-relative `path`, then buttons `Mostra più contesto` / `Mostra meno contesto` and `Apri nel file`.
- Body: the file's lines with the real 1-based line numbers, read-only, syntax highlighted (Shiki, static). Default window: 8 lines before and after the stop's symbol span, clamped to the file; omitted regions render as a thin `⋯` row (e.g. `⋯ 12 righe`). The symbol span is always fully included; if it is longer than the viewport the pane scrolls and auto-scrolls to the start of the span on stop change. Expanded mode shows the whole file.
- Highlight: the span lines get a subtle background derived from the editor selection color plus a 2px left accent border. The line-number gutter for the span uses the same accent.
- No cursor, no edits, no hover docs, no minimap. `Apri nel file` is the door to editing/opening the native editor with the range selected.

### Guide pane (right, ~38%, min 320px, scrollable)

1. **`Perché siamo qui`** — stop title (strong) and `why`.
2. **`Da dove arriviamo`** — relation badge + previous stop title as a link; on stop 1 `Inizio del percorso`. Badges:
   - `calls` → `chiama`
   - `called_by` → `è chiamato da`
   - `references` → `riferisce`
   - `referenced_by` → `è riferito da`
   - `conceptual` → `salto concettuale`, followed by the `jumpNote`.
3. **`Chi lo chiama`** and **`Cosa chiama`** — incoming and outgoing flow neighbors from the graph (calls + references; `contains` excluded). Each item: symbol name and `path:span` in muted text. A neighbor that is a stop in this tour jumps to that stop; any other opens in the native editor at its span. Up to 6 items per list, then `e altri {n}` expands the rest. Empty lists show `Nessuno` in muted text.
4. **Question block** — appears in place of the ask composer's top slot only when pending (F3.5): prompt, option buttons stacked, then after answering the feedback (`Giusto` / `Non proprio`), the explanation, the correct option marked, and `Continua`. `Salta la domanda` is a ghost link under the options.
5. **Ask** — conversation for the current stop: student messages (`Tu`) and OpenCode answers (`OpenCode`) rendered as sanitized Markdown with clickable `path:line` references. Composer fixed at the bottom of the guide pane: text input/auto-growing textarea with placeholder `Chiedi qualcosa su questa tappa…`, button `Invia` (becomes `Ferma` while streaming), Enter sends, Shift+Enter newline, Cmd/Ctrl+Enter also sends. While streaming the answer shows a caret/indicator; `Ferma` cancels.

### Footer (fixed)

`Indietro` (disabled on stop 1) and `Avanti` (`Fine percorso` on the last stop). Buttons align left/right. The question block does not replace the footer buttons; `Avanti` with a pending question opens the question block and focuses its first option.

## Other states (same tab)

- **`indexing`** — centered: `Costruisco la mappa del codice…`, muted note `Trail sta indicizzando il repository.`, indeterminate progress bar; no other controls.
- **`proposing`** — heading `Scegli un percorso`, subtitle `Sto leggendo la mappa del codice…`, 3 skeleton cards (no spinner-only screen).
- **`choosing`** — heading `Scegli un percorso`, `Rigenera` ghost button on the right; list of flow cards (single column, max width ~720px): title, goal, `Parte da {file}` in muted mono; the free-text row below (`Oppure descrivi cosa vuoi capire…`, input, `Genera percorso`); `Riprendi` section below when recent tours exist: rows with tour title, `Tappa {i} di {n}`, `Continua`.
- **`generating`** — centered: chosen flow title, `Costruisco il percorso…`, indeterminate progress bar, `Annulla`.
- **`error`** — centered card: message, muted detail (stderr summary if any), primary button (and optional secondary). Copy and actions: `docs/01-flow.md` Errors.
- **`touring` empty/edge** — no separate empty state: a tour always has 3–10 stops.
- **Finish (F5)** — over the last stop: `Percorso completato`, tour title, `{n} tappe`, buttons `Ricomincia`, `Scegli un altro flusso`, `Apri l'ultimo file`.
- **Stale banner** — full-width strip between header and timeline, warning colors from the theme, text + two inline buttons; dismissible with `Ignora`.

## Responsive and layout rules

- The tab fills the editor area. The two panes sit side by side at ≥ 820px of panel width; below 820px they stack (code pane on top, guide pane below, footer stays fixed). Header, timeline, footer never scroll with the content; code pane and guide pane scroll independently.
- Header and footer are single rows, 40–44px tall.
- Minimum comfortable font: 13px UI, 13px code at default; respect VS Code editor font size setting for code where practical (CSS variable).
- No layout shift when the ask answer streams or a question reveals: answer area has `overflow-anchor` natural behavior; question block reserves its space once opened.

## Visual rules

- **Speak VS Code.** All colors come from theme variables (`--vscode-editor-background`, `--vscode-sideBar-background`, `--vscode-foreground`, `--vscode-descriptionForeground`, `--vscode-textLink-foreground`, `--vscode-button-*`, `--vscode-editorWarning-*`, `--vscode-focusBorder`, `--vscode-editor-selectionBackground`, etc.). Typography: `--vscode-font-family` for UI, `--vscode-editor-font-family` for code and paths. Radii 4–6px. No gradients, no decorative shadows, no brand color overriding the theme.
- Accent is used only for: current timeline node, highlighted span border, primary buttons (theme button color). Everything else is neutral.
- Syntax highlighting: two bundled Shiki themes picked from the VS Code theme kind (Light → light, Dark and High Contrast → dark); background transparent so the pane uses the editor background; span highlight drawn by our CSS, not by the theme.
- Density is a study surface: no hero, no illustration, no marketing copy. Whitespace separates regions; borders are subtle 1px theme separators.
- Motion: only functional (150ms hover/selection transitions, streaming caret); respect `prefers-reduced-motion`.
- Icons: VS Code codicons where available; text labels for all primary actions.

## Accessibility and keyboard

- Real `<button>`, `<a>`, `<input>`, `<textarea>` elements; visible focus using `--vscode-focusBorder`; no click handlers on bare `<div>`.
- Timeline items are buttons with `aria-label="Tappa {i}: {title}"` and `aria-current="step"` on the current one; the timeline is a `<nav aria-label="Tappe del percorso">`.
- Live region (`aria-live="polite"`) announces state transitions (`Percorso pronto`, `Tappa i di n: titolo`), answer feedback, and ask completion.
- Question options behave as a single-choice radio group (`role="radiogroup"`), arrow keys move, Enter selects; after answering, focus moves to `Continua`.
- Shortcuts while the webview has focus: Alt+Left `Indietro`, Alt+Right `Avanti`, Cmd/Ctrl+Enter send ask. Keys inside the ask textarea do not trigger tour navigation.
- Color is never the only signal: current stop has ring + bold; feedback has icon + `Giusto` / `Non proprio`; badges are text.
- Code pane is a `<pre>` with `aria-label="Codice di {name}, {path}, righe {start}–{end}"`; line numbers are `aria-hidden`.

## UI copy (Italian)

These strings are the source of truth until implemented; code identifiers and message types stay English.

| Where | Copy |
|---|---|
| Command palette | `Waymark: Apri guida` |
| Choosing heading | `Scegli un percorso` |
| Choosing actions | `Rigenera`, `Riprendi`, `Continua`, `Genera percorso` |
| Choosing free text | `Oppure descrivi cosa vuoi capire…` · placeholder `Es. Come viene salvata una spesa?` |
| Flow card meta | `Parte da {file}` |
| Proposing | `Sto leggendo la mappa del codice…` |
| Generating | `Costruisco il percorso…`, `Annulla` |
| Indexing | `Costruisco la mappa del codice…`, `Trail sta indicizzando il repository.` |
| Header | `Tappa {i} di {n}`, `Scegli altro flusso` |
| Guide sections | `Perché siamo qui`, `Da dove arriviamo`, `Inizio del percorso`, `Chi lo chiama`, `Cosa chiama`, `Nessuno`, `e altri {n}` |
| Relation badges | `chiama`, `è chiamato da`, `riferisce`, `è riferito da`, `salto concettuale` |
| Code pane | `Mostra più contesto`, `Mostra meno contesto`, `Apri nel file`, `⋯ {n} righe` |
| Footer | `Indietro`, `Avanti`, `Fine percorso` |
| Question | `Dove andiamo adesso?`, `Salta la domanda`, `Giusto`, `Non proprio`, `Continua` |
| Ask | `Chiedi a OpenCode…`, placeholder `Chiedi qualcosa su questa tappa…`, `Invia`, `Ferma`, `Tu`, `OpenCode`, `OpenCode non risponde.`, `Riprova` |
| Finish | `Percorso completato`, `{n} tappe`, `Ricomincia`, `Scegli un altro flusso`, `Apri l'ultimo file` |
| Stale banner | from `docs/01-flow.md` (Errors) |