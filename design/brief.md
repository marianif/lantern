# Lantern — Design brief for the V1 interface redesign

> **Companion files**
> - `design/gallery.html` — interactive reference gallery: 34 states rendered from the current webview components with Light / Dark / High Contrast and Sidebar (390px) / Wide tab (1120px) toggles. Open it in any browser; no server is needed.
> - `docs/03-editor.md` — current layout rules, accessibility rules and the UI copy table (the source of truth for every visible string).
> - `docs/01-flow.md` — flows F0–F13 (behavior and states).
>
> This brief is self-contained for the design work. It describes **how the product is used**, not the data schema.

---

## 1. What it is

**Lantern** is a VS Code extension that teaches a developer or student to read a real codebase. A deterministic map of the repository (Trail) grounds every screen; a local coding agent (OpenCode by default, or Codex CLI) plans and explains guided tours; the student walks real code one stop at a time, answers prediction questions, asks for explanations, builds a glossary, and explains the flow back in their own words.

Target surface for this redesign: a **Copilot-style guide companion in the secondary sidebar** (narrow, resizable, ~320–520px) with the **native editor as the code stage** (the file open, the current stop's span highlighted / revealed). The current wide editor-tab layout (code pane + guide pane side by side, ≥820px; stacked below 820px) is the **secondary variant** to keep working.

It is **not**: a coding assistant, a chat that writes or patches code, a documentation site, a marketing page, a graph/flow-map viewer, an onboarding carousel, or a dashboard with metrics.

## 2. What it must let people do

1. **Orient** — see where to start: agent-proposed flow cards, deterministic entry-point chapters, the file currently being read, saved learning paths, recent tours, and which missed questions are due for review.
2. **Walk real code** — move through 3–10 stops, one at a time, always seeing why this stop matters, where it came from, who calls it / what it calls, and the exact real lines in the editor.
3. **Check understanding** — answer a prediction question before moving on, explain the whole flow at the end and get rubric feedback, and later recall missed questions in a short review mini-tour.
4. **Ask and unpack** — ask the guide about the current stop (with `path:line` references that open the editor), get a focused syntax side-note on demand, and build a glossary of the tour's domain/framework terms anchored to real lines.
5. **Stay in control** — change backend/model, cancel generation, switch flows or files, resume later, and understand errors in one glance.

## 3. Who uses it

- **One person at a time**, on VS Code desktop, inside the repository they want to understand: a student, a new teammate, or a developer changing stack or codebase.
- **Session:** 10–40 minutes of focused reading, often after work or between tasks. They have the editor open; the guide is a companion, not a destination.
- **What they fear:** drowning in thousands of files, not knowing where to start, feeling stupid for asking basic things, losing their place, or being handed a wall of generated text with no next action.
- **What they need:** one obvious next step, a short answer to “why this line?”, a trustworthy check that their mental model is right, and confidence that everything refers to real code.
- **Context:** any VS Code theme (Light, Dark, High Contrast), keyboard and accessibility settings, possibly a narrow sidebar beside an editor split.

## 4. Constraints (facts, not to redesign)

- **Language:** all interface copy is **English**. The current copy table is `docs/03-editor.md`; use the labels in the gallery. You may propose a clearer hierarchy or shorter layout copy, but list every changed or removed string and keep the meaning identical. No new feature copy.
- **VS Code native, no invented brand:** colors come from VS Code theme variables (`--vscode-*`), UI font `--vscode-font-family`, code font `--vscode-editor-font-family`. There is no logo, palette or custom typeface to create. Must read correctly in **Light, Dark and High Contrast**.
- **Assets and security:** the webview runs under a strict CSP — no remote scripts, fonts, images, CDNs or network calls. No decorative illustration or icon library that needs a network. The implementation uses React + Vite + plain CSS and Shiki for code highlighting; avoid heavy UI dependencies.
- **Code is read-only:** Lantern never edits the repository. The UI never offers code changes, patches or an agent chat that writes files.
- **Real controls only:** every button, link and menu item must map to an action that exists in the states below. No fake tabs, fake toggles, or placeholder navigation.
- **Accessibility and keyboard:** visible focus using the theme focus color, real `<button>`/`<input>`/`<textarea>` elements, correct ARIA roles and live regions, no color-only signals, readable at 13px, working at both narrow and wide widths, respect `prefers-reduced-motion`. Existing shortcuts: `Alt+Left` / `Alt+Right` for Back/Next, `Cmd/Ctrl+Enter` to send an ask.
- **Demo data:** use the Trackly expense-tracker sample data shown in `design/gallery.html` (flows, entry points, tour “Capture and save an expense”, the words SmartDraft / AppThunk / Slice reducer, etc.). No lorem ipsum, no “John Doe”, no invented product features. Keep the real `path:line` style references.
- **Target surfaces:**
  - **Primary:** secondary sidebar companion (~320–520px wide, resizable) + native editor code stage. Design how the editor presents the stop (highlighted span, line context, optional decorations or sticky label) versus what stays in the sidebar.
  - **Secondary:** the current wide editor-tab layout (two panes side by side at ≥820px, stacked below 820px).
- **State machine and behavior are fixed** (see §5). The redesign changes presentation and hierarchy, not how states transition or what the agent does.
- **Gallery caveat:** `design/gallery.html` renders the real components as static snapshots. Code lines are shown without Shiki token colors, and controls inside previews are inactive. The extension applies real highlighting and theme colors.

## 5. States to design

Main state machine:

```
checking ─► indexing (optional) ─► proposing ─► choosing ─► generating ─► touring ─► Tour complete
                                              │                 │            ├─ asking (substate)
                                              └► path overview  │            ├─ glossary build (section)
                                                                │            └─ Review due mini-tour
Errors recover from any state with one primary action (and optional secondary).
```

Every data surface needs **empty**, **full** and **error** states; empty must never look like an error.

| State | What the student sees | What design must make obvious |
|---|---|---|
| `checking` | Centered status + indeterminate progress | Nothing to do; short wait |
| `indexing` | “Building the code map…” + note + progress | Trail is working; no other controls |
| `proposing` | Heading + subtitle + 3 skeleton cards | Content is coming; no spinner-only screen |
| `generating` | Chosen flow/file title, “Building the route…”, progress, `Cancel` | What is being built; how to stop |
| `choosing` | Active-file tour row, `Review due` row, flow cards, entry-point chapter cards, learning paths, free-text goal, resume list | Where to start among several valid entries; primary path is clear, not a dashboard. Variants: full, entry-point fallback with no flow cards, minimal. |
| `path` | Path title/goal, `Back to flows`, ordered steps with `Completed` / `Next up` / `Upcoming`, `Review` / `Start` / `Continue`; complete state | Progress, next step, and that upcoming steps wait on purpose |
| `touring` | Header (title, `Stop i of n`, guide indicator, `Change backend`, `Choose another flow`), code pane/editor stage, guide pane: `Why we are here`, `Where we came from`, neighbors, `Glossary`, question block, ask conversation/composer, footer `Back` / `Next` (`Finish tour`) | Which lines matter, why this stop matters now, how to move, where to ask; the guide should not become an endless scroll |
| `asking` | Composer shows `Stop`; guide pane shows `The guide is thinking…` | One request at a time; cancel is available |
| `question` | Prompt `Where do we go next?`, option buttons, `Skip question`; after answering: `Correct` / `Not quite`, explanation, correct option marked, `Continue` | A learning moment, not a quiz widget: feedback is legible, wrong is safe |
| `Glossary` section | Empty (`Build glossary`), loading (`Building the glossary…`), ready (term, definition, clickable `path:line`), error (`Retry`) | On-demand, per tour, secondary to the stop; references look trustworthy |
| `Review due` tour | Same touring surface with `Review due` title, review note, no glossary build; finish hides `Start over` and `Explain it back` | A short recall session, not a new course |
| `Tour complete` | Title, stop count, actions `Start over`, optional `Continue path`, `Choose another flow`, `Open last file`; `Explain it back`: form, evaluating, feedback with `path:line` links + `Try again`, error + `Retry` | Completion and the next step; feedback feels like coaching, not grading |
| `error` | Centered card: message, muted detail, primary action + optional secondary (`Open settings`, `Build with Trail`, `Retry`, `Change model`, `Change backend`, `Choose another flow`, `Describe a goal yourself`) | What happened, what to do next; never a dead end |
| stale banner | Full-width warning strip with `Regenerate tour` and `Ignore` | Non-blocking: the tour is still readable |

See `design/gallery.html` for the full inventory: it lists **every** state and variant, including question pending/correct/not quite, ask conversation/thinking/error, glossary loading/ready/error, teach-back evaluating/feedback/error, learning-path finish, review finish, stale banner, and the error classes (Trail missing, graph missing, OpenCode missing, timeout, invalid tour, file not tour-able, no workspace).

## 6. Non-goals (do not design)

- No new features from the V2 backlog: no cross-language/framework idiom translator, no blast-radius/dependency map, no structured role/layer tags or payload tracker, no Socratic hint ladder, no per-stop notes, no exportable summary, no module/folder read-order builder.
- No code editing, patches, diffs or an agent that writes files.
- No timeline strip, flow map, graph visualisation, or practice tasks in the editor (these were tried and deliberately removed).
- No marketing landing page, hero illustration, onboarding carousel, confetti, mascots, or decorative icon set.
- No custom brand identity, no light-only or dark-only design, no remote fonts/images.
- No changes to copy meaning, state machine, data, or controls that do not exist in §5.
- No new settings, accounts, telemetry, cloud or collaboration surfaces.

## 7. Open problems the design must solve

1. **Guide + native editor as one reading surface.** In the target sidebar + editor layout, how do the guide and the editor share attention? What belongs to the editor (span highlight, gutter/line treatment, sticky context, open-file behavior) and what stays in the 390px companion, so the student never feels the code is cramped or hidden?
2. **Hierarchy in a narrow column.** During a tour the guide can show why, origin, neighbors, glossary, a question, an ask composer and an answer with Markdown. How do you give one clear focus at a time without losing access to the rest, and without the pane becoming a 3000px scroll?
3. **Choosing without dashboard noise.** `choosing` can contain flow cards, deterministic entry-point chapters, the active-file tour, due reviews, learning paths, a free-text goal and resume rows. How do you make the start point obvious and still let the student choose among valid entries?
4. **Learning moments over forms.** Questions and teach-back are the heart of the product. How should asking, answering, `Correct` / `Not quite`, explanation, explaining back, evaluating and rubric feedback feel like a guided conversation rather than a form or a grade?
5. **Trustworthy references and long text.** How do `path:line` references, glossary anchors, Markdown answers and feedback remain scannable and obviously connected to real code when the code is in the editor beside them (and in the wide-tab variant)?
6. **Theme, keyboard and dual surfaces.** How do the sidebar companion and the wide-tab variant share one component language across Light, Dark and High Contrast at 390px and 1120px, with visible focus, keyboard shortcuts and no layout shift when answers or questions appear?

## 8. Deliverable

**Format:** one self-contained, navigable HTML prototype (a folder with `index.html`, or a single HTML file) that opens in a browser **without a server or network**. Include a theme switcher (Light / Dark / High Contrast) and a width toggle (sidebar ~390px / wide tab ≥1100px), plus page navigation between screens. Static screens may be linked instead of a live app; clickable interactions are welcome but not required.

**Minimum high-fidelity screens (22):**

1. Choosing — full (file tour row, Review due, flows, entry points, learning paths, goal form, resume), sidebar/narrow and wide.
2. Choosing — entry-point fallback (no flow cards, chapters still present).
3. Choosing — minimal (flows only; empty surfaces visible but calm).
4. Path overview — mixed states.
5. Path overview — complete.
6. Tour guide — default stop with sidebar companion + editor stage mock (or wide tab).
7. Question — pending.
8. Question — correct.
9. Question — not quite.
10. Ask — conversation with Markdown and clickable references.
11. Ask — waiting (`The guide is thinking…`, `Stop`).
12. Ask — error with `Retry`.
13. Glossary — ready.
14. Glossary — empty / loading / error variants.
15. Tour complete — teach-back form.
16. Teach-back — evaluating.
17. Teach-back — feedback (rubric + references + `Try again`).
18. Teach-back — error + `Retry`.
19. Tour complete — learning path step (`Continue path`).
20. Review due — mini-tour + review finish.
21. Loading family (checking, indexing, proposing, generating) and stale banner.
22. Error family (at least agent missing, timeout, invalid tour, file not tour-able, Trail/graph missing) — show the shared card pattern.

**Also deliver:**

- A **component inventory** (cards, buttons primary/secondary/ghost, badges, inputs, textareas, question options, Markdown block, glossary definition list, code-stage treatment, status/live regions) with states (default, hover, focus, disabled, loading, error/empty).
- **Design tokens** (colors mapped to VS Code theme roles, spacing, type scale, radii, motion), plus notes for Light / Dark / High Contrast.
- **Interaction and accessibility notes**: focus order, keyboard behavior, ARIA/live announcements, `prefers-reduced-motion`.
- A short note on how the **sidebar + editor** concept adapts to the **wide-tab** variant.
- Use the sample copy and data from `design/gallery.html`; list any copy changes you propose.

## 9. How the work will be judged

In thirty seconds per screen, a reviewer should answer yes to all of these:

1. **Orientation:** can I tell where I am in the state machine and what the single next action is?
2. **Code connection:** can I tell which file/lines are the current stop and how they relate to the guide text?
3. **Understanding:** if I answer wrong or skip, do I learn something and still feel safe moving on?
4. **Hierarchy:** in a 390px column, is the current task obvious before secondary sections (glossary, neighbors, resume, etc.)?
5. **Native fit:** does it feel at home in VS Code in Light, Dark and High Contrast, at both widths, without brand noise?
6. **Honesty:** are all controls real, all data plausible, all references `path:line`, and empty/error states calm and actionable?

---

## Appendix A — Demo data snapshot

Use these names from the sample repository (Trackly, an expense tracker) so screens look real:

- **Flows:** “Capture and save an expense”, “Read the home period dashboard”, “Review history and past expenses”.
- **Entry points:** `GET` (`website-next/app/llms.txt/route.ts`, `HTTP route`), `HomeScreen` (`src/app/(tabs)/index.tsx`, `UI route`), `HistoryScreen` (`src/app/(tabs)/history.tsx`, `UI route`), `MonthScreen` (`src/app/settings/month.tsx`, `UI route`).
- **Active file row:** `src/db/sqlite.ts`.
- **Learning path:** “Main flows of this repository” — 4 steps: “Boot the app from the saved database” (completed), “Capture and save an expense” (next up), “Read the home period dashboard”, “Publish the month to the home-screen widget”.
- **Sample tour:** “Capture and save an expense” with stops `CaptureScreen` → `SmartCaptureBar` → `ConfirmScreen` → `addExpense`; guide model `OpenCode · opencode-go/deepseek-v4.1-flash`.
- **Glossary terms:** `SmartDraft`, `Serialized draft route param`, `SmartCaptureBar`, `Slice reducer`.
- **Review due:** 2 missed questions from past tours; mini-tour of up to 3 past stops.
- **Errors:** as listed in `docs/01-flow.md` (Errors).

## Appendix B — Copy and current UI

Every visible string currently in the product is in `design/gallery.html`. The canonical copy table and current layout/accessibility rules are in `docs/03-editor.md`. When the prototype changes or drops a label, include the exact replacement in your hand-off notes so the docs and tests can follow.
