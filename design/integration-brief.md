# Lantern — Integration brief (round 2)

> **Companion files (now provided):** `docs/03-editor.md` (layout, accessibility, UI copy source of truth), `docs/01-flow.md` (flows F0–F13 and the Errors table), `design/gallery.html` (current states). If a label in this brief conflicts with those files, those files win; record the old → new replacement in `HANDOFF.md §8`.

## Prerequisite

- Keep the current visual direction exactly: stop plate/rail, focus band, choosing ledger, ruled headings, conversation-style feedback, theme tokens, and the 36-state structure. This round fixes contracts and gaps, not look-and-feel.
- Edit the current prototype in place; update `HANDOFF.md` sections 3, 4, 6, 8 and 9 where behavior changes. Same deliverable format: one self-contained HTML prototype, no server or network, Light / Dark / High Contrast, Sidebar 390 / Wide tab 1120.
- Do not add features or screens beyond what this brief asks. Prefer restyling an existing component over creating a new one.

## Block 1 — Sidebar target: the native editor owns only code + decoration

**Where:** sidebar workbench mock in every tour, question, ask, glossary, stale and review state; `HANDOFF.md §6.1`; component inventory row "Code stage".

**Why:** in the secondary-sidebar target the editor is VS Code's native editor. An extension cannot draw a header strip, `Read-only` pill, footer or `Back to stop` inside it; it can only add decorations and reveal/select the range.

**Change:**

1. In the sidebar mock remove from the editor region: the stop strip (`02 / 04 ...`), `Read-only` pill, `Lantern never edits your files` footer, and `Back to stop`. Leave only native editor chrome and content: tab/breadcrumb, code lines, highlighted stop span (selection background + 3px gutter bar + bold active line numbers), optional overview-ruler tick.
2. Move file identity and read-only assurance into the companion stop plate or a single muted line in the companion (e.g. `lines 36–41 · Read-only · Lantern never edits your files`); keep it out of the editor. Static sidebar screens (choosing, path, complete) also show no Lantern strip inside the editor.
3. Reference mode in the sidebar: clicking a `path:line` opens the native editor at that file/line (highlighted line); the companion shows a slim `Reference · {path}:{line}` bar with `Back to stop` (above the tabs or inside the stop plate). No control is drawn inside the editor.
4. The wide-tab variant keeps the designed webview code stage (breadcrumb, stop strip, read-only pill, footer, back-to-stop). Fix the stop strip to use the current stop: `{i} / {n}`, stop title, lines range — never hardcoded `02 / 04`. In the Review due mini-tour both companion and wide code stage show `03 / 03`, `Stop 3 of 3`.

**States:** all tour-family screens (default, question, ask, glossary, stale, review) plus reference mode; static sidebar screens.

**Acceptance:**

- The sidebar mock has zero Lantern controls or chrome inside the editor region in all 36 screens.
- Stop position, title, lines, read-only status and reference/back-to-stop are present in the companion.
- Wide code-stage counts always equal companion counts, including review `03 / 03`.
- `HANDOFF.md §6.1/§6.2` states the split explicitly; preview window bar and tab strip are marked preview-only, not product UI.

## Block 2 — Restore existing controls and behaviors

**Where:** Ask composer, Choosing, settings actions and errors, Review due, Question, Teach-back.

**Change:**

1. **Ask composer (all Ask states):** add the existing ghost preset button `Explain this syntax` at the left of the composer (disabled while asking; sends the built-in syntax question). Restore the existing copy and behavior from `docs/03-editor.md`: placeholder `Ask something about this stop…`, submit button `Send` (becomes `Stop` while waiting), Enter sends, Shift+Enter newline, Cmd/Ctrl+Enter also sends, waiting indicator `The guide is thinking…`, roles `You` / `Guide`. Keep the new composer shell; keep the preset visible and disabled in waiting/error states.
2. **Choosing (full, entry-point fallback, minimal):** add the header controls that exist today: `Guide: {Backend} · {model}` indicator (aria/tooltip `Change guide model`), `Change backend`, `Regenerate`. Add `Start a learning path` with helper `Walk {n} flows in order, then explain them back.` when at least 2 flows exist (full/wide; not the entry fallback with no flows). Keep the new hierarchy; every control is real.
3. **Settings actions:** remove the in-webview `<dialog>` (`Lantern settings`, Backend, Model, Cancel, Save) from the product frame. `Change backend`, `Change model` and `Open settings` are VS Code native actions (QuickPick / settings page) outside the webview; in the prototype they may be non-navigating buttons with a preview-only annotation in the review chrome, never a product modal. Error copy and actions must match the `docs/01-flow.md` Errors table exactly, including action order and dynamic backend name: e.g. `agent-missing`: primary `Open settings`, secondary `Change backend`; `file-not-tourable` detail includes `Only {n} symbols in {path}; a tour needs at least 3.` or `No symbols were found in {path}.`; no-workspace, trail-missing, graph-missing, timeout, invalid-tour and stale-banner copy use the docs strings. No hardcoded `OpenCode` when the backend can be Codex.
4. **Review due mini-tour:** remove `You missed this on 12 Dec` and `Show the answer you missed` (new data and control not in the contract). Use only existing review framing: stop plate `Review due`, `Stop i of n`, later stops show `Review from "{title}"` in `Where we came from`; no Glossary tab or build; missed questions are re-asked through the normal Question block when the student presses Next; review finish keeps `Start over` and `Explain it back` hidden.
5. **Question options:** keep the designed rows and key letters, but preserve single-choice semantics from `docs/03-editor.md`: `role="radiogroup"` + `role="radio"`, arrow keys move, Enter/Space selects, after answering focus moves to `Continue`; copy `Where do we go next?`, `Skip question`, `Correct`, `Not quite`, `Continue` (new framing such as `Check yourself` only if listed as a copy change).
6. **Teach-back:** clarification — "rubric" in the brief means coaching feedback written by the guide, not a new structure. Feedback is the agent's Markdown rendered with the same Markdown block and clickable `path:line` references, followed by `Try again`; remove the structured `Got it` / `Partly` rows, badges and invented headline/notes. Keep the form, evaluating, feedback and error states with the docs copy: `Explain it back`, note, placeholder, `Submit explanation`, `The guide is reading your explanation…`, `Your explanation`, `Try again`, `Retry`, error strings.

**Acceptance:** every control above is present and maps to an existing action; no control invents a feature. The Ask preset is visible and disabled while asking; choosing exposes model, backend, regenerate and start-a-learning-path; no settings modal; review has no new disclosure; options keep radiogroup and arrow-key semantics; teach-back feedback is Markdown only.

## Block 3 — Only data the product actually has

**Where:** Choosing flow cards, entry-point rows, sidebar width.

**Change:**

1. **Flow cards** show only `title`, `goal`, `Starts at {startPath}` (muted mono) and `Start`. Remove the stop chain (`CaptureScreen → ...`) and the `Start here` recommendation badge: `FlowProposal` has no stops and no ranking. Keep index and visual emphasis without claiming a recommendation; `Proposed by {backend}` is allowed.
2. **Entry-point rows** show symbol name, reason badge and `{path}:{span}` (keep the span; do not truncate it away); up to 4.
3. **Sidebar width:** add reflow rules for the resizable 320–520px companion (stop plate, 2×2 tab grid, footer, long titles and paths); check the layout at 320 and 520 as well as 390 and note it in `HANDOFF.md`. Wide 1120 is unchanged.

**Acceptance:** every value on screen is traceable to `FlowProposal`, `Stop`, `LearningPath`, `ReviewItem`, `GlossaryRecord`, `TeachBackRecord` or the demo code sample; no invented chain, ranking, rubric or date; narrow-width behavior is documented.

## Block 4 — Prototype hygiene and copy reconciliation

1. Remove the duplicate `Describe a goal` heading/label in minimal and wide/tab forms (keep one).
2. Fix wrong link targets: active-file `Start` and entry-point `Start` must not land on the `Capture and save an expense` path overview; recent `Resume` must not land on a different tour. Either add the matching target screen or make the control preview-only (non-navigating); no wrong-destination links.
3. Do not draw a visible focus outline around programmatic `tabindex="-1"` headings or feedback titles; keep focus for screen readers without making headings look like inputs.
4. Mark preview-only chrome explicitly (window bar, wide tab strip, review toolbar, screen list); no simulated VS Code chrome inside the product frame.
5. **Copy:** using the now-provided docs, add a complete old → new table to `HANDOFF.md §8` covering every changed, added or removed string, or restore the original; meaning must stay identical. All functional labels, errors, actions, placeholders and button names follow `docs/03-editor.md` and `docs/01-flow.md`. Keep proposed structural microcopy only when it is listed in that table. Update the screen inventory and §9 gaps (remove the "source files unavailable" caveat).
6. **Brand:** Bracketflame logo, fixed ink/paper/amber hexes and serif wordmark are outside the product UI. Drop them from product screens and product CSS; if you keep the mark, leave it only as an optional extension-icon proposal outside the product frame. The brief asked for no invented brand.

**Acceptance:** prototype navigable with no dead or wrong links; no duplicated label; no heading focus boxes; copy diff complete against the docs; 36 states + Design notes still present; `HANDOFF.md` updated.

## Out of scope — do not touch

- Visual direction, theme token system and screens that already pass: stop plate/rail, focus band, choosing hierarchy, glossary, loading/error family, path overview, complete states, wide-tab layout.
- No new features or data: no flow chains or ranking, no structured teach-back rubric, no missed-answer reveal or date, no in-webview settings dialog, no new settings, accounts, cloud or telemetry, no code editing.
- No changes to state machine transitions, agent prompts, schema, or copy meaning beyond the reconciliation in Block 4.
- Do not redesign the review chrome or the proposal sheets; they are not product UI.
