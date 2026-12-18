# Lantern

> **Your AI can write the code. But can you still read it?**

A new generation is learning to program in the age of AI. Syntax is no longer the bottleneck: the machine types faster, remembers every API, and never tires of boilerplate. So the same question starts to follow every student around: _why learn to code if the AI writes it?_

That question is real — and it is vocational. But it mistakes the skill for the syntax. The skill that stays rare is not typing code: it is **reading a system**. Knowing where a click turns into a request, where the data model is declared, who calls whom, why this file matters and that one does not.

Courses teach syntax on toy projects. Coding agents do the work and hide the map. Between the two, a student dropped into a real repository is left alone with thousands of files and no route.

**Lantern is that route.** Trail maps the code, a local agent (OpenCode by default, or Codex CLI) plans the walk, and a dedicated VS Code tab guides one stop at a time through the real lines and the system behind them. A few real flows to choose from, 3–10 stops with a reason to be there, a prediction question before the reveal, and room to ask why. The agent explains the code; it does not write the program for the student.

Because implementation is not learned by watching an agent do it. It is learned by walking the code — and learning to see what holds it together.

> **Status:** MVP implemented locally (M0–M4 verified against Trackly), guide model selection (M5 verified), pluggable agent backends with OpenCode and Codex CLI (M6 verified live on Trackly; Claude Code and Gemini CLI are M6b), plus learning paths and explain-it-back (M9+M10 verified live), the lean file tour (`Lantern: Tour this file`, M11 verified live), its prompt-only explanation enrichment (M12 verified live), spaced review (`Review due`, M13 verified by tests), deterministic entry-point discovery (M14 verified live on Trackly), a concept glossary + syntax side-note preset (M15 verified live) and the interface redesign with a secondary-sidebar companion plus native editor code stage (M16 verified by tests, build and Extension Development Host smoke), now reachable from a right-side title bar book icon and status bar item (M17), restyled with the modern Lumen UI components (M18), driven by the user's VS Code theme tokens (M19) and now with the simplified V2 'Choose a path' screen whose startup always lands on Choose (M20 verified by tests, build, theme previews and Extension Development Host smoke). M7 map and M8 editor-practice experiments were removed. Expect a local OpenCode installation and a Trail-indexed repository; Windows/Linux and a packaged `.vsix` are not part of this first build.

## What it does

- **Guided path proposals** — reads the repository's Trail graph and asks the local agent for 3–5 real flows (for example *Save a new expense through the store*). You can also describe a goal in your own words.
- **Deterministic entry-point chapters** — `discoverEntryPoints` reads the Trail graph and bounded source windows to find real starting points (HTTP/Next route handlers, request handlers, CLI/main, UI roots and app entries, route directories like `app/`/`pages/`) without an agent call. The top 4 are carried in `choosing.entryPoints` (not rendered on the V2 Choose yet); clicking one still builds a tour from that node through the session API. The top 20 also anchor the agent's proposal context/prompt, and if proposal generation fails with `no-proposals` or `agent-nonjson` while chapters exist, `choosing` opens with the chapter cards instead of an error.
- **Tour the file you're reading** — lean file tour of the active workspace file, either from the `Active file` row inside `Resume` on the V2 Choose screen (shown when the file has at least 3 symbol nodes in the graph) or from the `Lantern: Tour this file` command/palette/editor and explorer context menus. The guide plans a reading tour of that single file across its different parts, and every stop is validated to belong to the file (V13). Within the existing `why`, it also explains the part's role/layer, the data contract entering/leaving that boundary, and why the part is separate when an intermediate step could look redundant. Files with fewer than 3 symbol nodes show a clear error instead of calling the agent.
- **Validated tours** — the agent plans 3–10 stops; every stop is resolved to a real node, file and line span. Relations are checked against the graph (`calls`, `called_by`, `references`, `referenced_by`, or an explicit `conceptual jump` with a note). Invalid drafts get one repair retry.
- **A dedicated editor tab** — read-only code pane with Shiki highlighting and the exact span highlighted, and a guide pane with *Why we are here*, *Where we came from*, *Who calls it* / *What it calls*.
- **Questions before the reveal** — before moving to the next stop you answer *Where do we go next?*, get immediate feedback and the explanation, or skip. Answers and visited stops are persisted.
- **Guide backend and model selection** — choose the agent backend with `Lantern: Select guide backend`: **OpenCode** (default) or **Codex CLI** (native backend, runs with a read-only sandbox). The header shows a model pill with the guide backend and model (`Guide` / `OpenCode` / `provider · model`, or `Codex` / model; accessible label `Guide: OpenCode · provider · model`). `Lantern: Select guide model` (or the `Guide:` button) lists the models your OpenCode configuration exposes (for example OpenCode Go, Anthropic, OpenAI, Google or local models), grouped by provider, with OpenCode's default as an option; for Codex it asks for a model id (empty = Codex's default).
- **Ask the guide about the current stop** — answers are grounded in the current stop's code and graph context, rendered as sanitized Markdown, and `path:line` references open the native editor. The composer's **`Explain this syntax`** quick button asks for a focused side-note on the smallest syntax fragment of the current stop, kept separate from the architecture.
- **Concept glossary** — in the guide pane, `Build glossary` asks the local guide for 5–10 domain/framework/project terms that matter for the current tour, each defined for this codebase and anchored to a validated `path:line` inside a tour stop (clickable to open the native editor). It reuses the tour session, repairs one invalid draft, stores the result in `glossaries/<tourId>.json`, restores it on reopen and shows inline errors with `Retry`; it is on demand (no automatic call) and disabled in review/finish.
- **Open in file** — jumps to the real file with the stop span selected, keeping the Lantern tab open beside it.
- **Learning paths** — turn 2–4 proposed flows into a mini-course ordered by real graph reachability (`Start a learning path`); an overview shows completed/active/upcoming steps, lazily generates each step's tour, tracks completion, and lets you `Review`, `Start`/`Continue`, or `Continue path` from the end of a tour.
- **Explain it back** — at `Tour complete` you write a 2–4 sentence explanation of the flow; the local guide evaluates it against the tour and real code excerpts with a rubric (verdict, what you got right with `path:line` citations, one gap, a follow-up question), shows the Markdown feedback, and persists it per tour. Errors keep your text for `Retry`; `Try again` submits a new version.
- **Spaced review (`Review due`)** — prediction questions you answer wrong or skip enter a review queue due the next day. The due count is carried in `choosing.reviewDue` (not rendered on the V2 Choose yet); the session starts an ephemeral mini-tour of up to 3 past stops (their `why` and question, no agent call). Correct review answers push the next review to 3, 7, 16 and then 35 days; wrong or skipped answers reset it to 1 day. It reuses the normal tour surface and finish; `Start over`/`Explain it back` are hidden in review.
- **Stale detection** — if the graph or the code changed after a tour was generated, a banner offers *Regenerate tour* or *Ignore*.
- **Local first** — Trail runs locally, the agent backend (OpenCode or Codex) runs locally with your configuration, and tours/progress live in VS Code's extension storage. Nothing is sent to a Lantern service.

## How it works

```
Trail graph  ──►  TrailAdapter  ──►  context builders  ──►  ConfiguredAgentRunner
                                                              ├─ OpenCode (`opencode run --format json`)
                                                              └─ Codex (`codex exec --json`, read-only sandbox)
                                                                      │
                                                                      ▼
                                                  validate V1–V13 + one repair retry
                                                                      │
                                                                      ▼
                                       Lantern tab (editor webview)  ◄──  LanternStore (global storage)
```

- `docs/04-agent.md` holds the Trail and agent backend integration details, context budgets, prompts and validation pipeline.
- `docs/02-model.md` is the Tour/Stop contract (including `agentSession` and file `scope`), validation rules V1–V13 and storage layout.

## Requirements

| Requirement | Notes |
|---|---|
| macOS | Tested on macOS with VS Code desktop; other platforms are not verified yet. |
| VS Code | `^1.150.0` (desktop, not web). |
| Node.js + npm | Node 24 (tested with `v24.21.0`). |
| [Trail](https://github.com/trailhq/Trail-Code) CLI | Tested with Trail 0.30.5. Must be reachable from your login-shell `PATH`, or set `lantern.trailPath`. The target repo needs a Trail code map (`.trail/cache/.graph/wiring.json` or `graft/.graph/wiring.json`); the tab can run *Build with Trail* if it is missing. |
| OpenCode CLI | Default backend. Tested with OpenCode 2.4.3 and a configured model. Must be on your login-shell `PATH`, or set `lantern.opencodePath`. Uses your OpenCode configuration and exposes its model catalog through `opencode models`; no API key lives in Lantern. |
| Codex CLI (optional) | Native backend. Tested live with codex-cli 0.163.0 (tour generation and follow-up ask); must be logged in (`codex login`). Must be on your login-shell `PATH`, or set `lantern.codexPath`. Runs with `--sandbox read-only`; model entered manually. |

## Development setup

```bash
git clone https://github.com/marianif/lantern.git
cd lantern
npm install
npm run build
```

Then either:

1. **VS Code Extension Development Host (recommended):** open the `lantern` folder in VS Code, press **F5** (*Run Extension*), and in the new window open the repository you want to read. The companion is on the right (secondary sidebar); open it from the book icon on the right side of the title bar, the right status bar item `Lantern`, or **`Lantern: Open guide`** from the Command Palette. The title bar icon uses VS Code's proposed `contribTitleBar` menu id, so the launch configuration passes `--enable-proposed-api=local.lantern`.
2. **From a terminal on macOS:**
   ```bash
   "/Applications/Visual Studio Code.app/Contents/MacOS/Code" \
     --extensionDevelopmentPath="$PWD" \
     --enable-proposed-api=local.lantern \
     --disable-extensions \
     "/path/to/your/repository"
   ```
   Then open Lantern from the title bar icon, the right status bar item `Lantern`, or **`Lantern: Open guide`** from the Command Palette.

The F5 launch task runs `npm run build` first. Without `--enable-proposed-api=local.lantern` the title bar icon is not shown, but the right status bar item and command palette still work.

## Usage

1. Open a repository that has a Trail code map and open Lantern from the right-side title bar book icon, the right status bar item `Lantern`, or **`Lantern: Open guide`** (the companion opens in the secondary sidebar on the right; **`Lantern: Open in editor tab`** opens the wide editor-tab variant with the webview code stage).
2. Lantern checks the map, then asks the guide for the main flows (or proposes from your goal). If there is a current tour for the repo, it reopens at the saved stop. The companion uses the native editor as its code stage: the current stop's file opens and its span is highlighted and revealed without stealing focus.
3. Before generating, pick the backend and model from the stop plate's `Guide actions` menu (once in a tour) or with **`Lantern: Select guide backend`** / **`Lantern: Select guide model`** from the command palette. The V2 `Choose a path` screen no longer carries model/backend controls in its header. The active choice is shown as `Guide: OpenCode · provider · model`, `Guide: OpenCode · default model` or `Guide: Codex · default model`.
4. Pick where to start: `Continue` in the `Resume` card when a tour is in progress, the `Active file` row or a recent tour inside `Resume`, a flow in the `Flows` list, or `Describe a goal` with a goal such as *How is an expense saved?*. The agent builds the tour; `Cancel` is available while it works. To walk the file you are reading instead, click the `Active file` row's `Start` (or right-click a file / run `Lantern: Tour this file`). Learning paths and entry points still exist in the session API but are not rendered on the V2 Choose.
5. Walk the tour in the companion:
   - **Stop plate:** `02 / 04`, `Stop i of n`, stop title, flow, `Guide:` model, `lines a–b · Read-only · Lantern never edits your files`, progress rail and `Guide actions` menu (`Change backend`, `Change model`, `Choose another flow`).
   - **Stop tab:** why this stop matters, where it came from, and `Who calls it` / `What it calls` neighbors; the prediction question appears here when pending (`Correct` / `Not quite`, `Continue`, `Skip question`).
   - **Glossary tab:** click `Build glossary` to generate the tour's concept glossary on demand; terms list their definition and a clickable `path:line` reference; errors keep the tour usable and offer `Retry`.
   - **Ask tab:** press Enter or `Cmd/Ctrl+Enter` to send, `Shift+Enter` for a newline, `Stop` to cancel a pending request; the composer stays pinned above the footer and the waiting indicator reads `The guide is thinking…`. Click `Explain this syntax` for a focused syntax side-note on the current stop. Clicking a `path:line` opens that file/line in the native editor and shows `Reference · path:line` with `Back to stop` in the companion.
   - **Footer:** `Back` / `Next` (`Finish tour` on the last stop; `Continue` after an answered question); `Alt+Left` / `Alt+Right` also move between stops when focus is outside an input.
6. On the last stop, `Finish tour` shows `Tour complete` with `Start over`, `Choose another flow`, and `Open last file` (plus `Continue path` when the tour is a path step). Under those actions, `Explain it back` asks for a 2–3 sentence explanation of the flow and replies with Markdown coaching feedback citing `path:line` references; use `Try again` to rewrite it.
7. Questions you answer wrong or skip are scheduled for spaced review. The due count stays in `choosing.reviewDue` (not rendered on the V2 Choose yet): the review mini-tour walks up to 3 due stops from earlier tours. Correct review answers widen the interval (1 → 3 → 7 → 16 → 35 days); wrong or skipped answers reset it to 1 day. Leaving review with `Choose another flow` returns to `choosing` with the due count refreshed.

### Settings

| Setting | Default | Purpose |
|---|---|---|
| `lantern.trailPath` | `trail` | Path or name of the Trail CLI binary. |
| `lantern.backend` | `opencode` | Agent backend: `opencode` or `codex`. `Lantern: Select guide backend` updates it at the user level (never workspace settings). |
| `lantern.opencodePath` | `opencode` | Path or name of the OpenCode CLI binary. |
| `lantern.opencodeModel` | `""` | Model id passed to `opencode --model`; empty uses OpenCode's configured default. `Lantern: Select guide model` updates this setting at the user level (never workspace settings). |
| `lantern.codexPath` | `codex` | Path or name of the Codex CLI binary. |
| `lantern.codexModel` | `""` | Model id passed to `codex --model`; empty uses Codex's configured default. |

Paths are resolved through your login-shell `PATH` so nvm/Homebrew binaries work even when VS Code is launched from the Dock.

## Architecture

```
.
├── PRODUCT.md              product truth: problem, thesis, MVP scope, metrics, risks
├── docs/                   sources of truth (flow, model, editor surfaces, agent, build plan)
├── specs/                  lean spec-driven work log, one file per milestone (M0–M6, M9–M20 verified; M6b pending)
├── src/
│   ├── extension.ts        activation, commands (companion, editor tab, model/backend, file tour), workspace folder picker
│   ├── panel/              shared controller, sidebar companion provider, editor-tab panel, GuideSession state machine, error/copy mapping, model picker
│   ├── trail/              Trail CLI adapter, graph snapshot/stamp/neighbors, entry-point discovery, shell PATH
│   ├── agent/              agent contract, backend registry (OpenCode, Codex adapters), model catalog, JSON extraction, context builders, prompt files
│   ├── tours/              generator with one repair retry, validator V1–V13
│   ├── review/             spaced repetition intervals, review items and due selection
│   ├── glossary/           glossary anchor validation + on-demand generation with repair
│   ├── storage/            repo key + JSON store in VS Code global storage
│   └── shared/             message and zod schema contracts
├── webview/                Vite + React webview: companion/wide surfaces, tabs, code stage (Shiki), stop plate
├── tests/                  vitest unit/SSR suites + Extension Development Host smoke runner
└── spikes/m0/              M0 feasibility probe scripts and small evidence samples
```

Design documents:

- [PRODUCT.md](PRODUCT.md) — why Lantern exists, who it is for, what v1 does and does not do.
- [docs/01-flow.md](docs/01-flow.md) — flows F0–F13, surface states, error copy.
- [docs/02-model.md](docs/02-model.md) — Tour/Stop, file `scope`, LearningPath, TeachBackRecord, ReviewItem, GlossaryRecord, `agentSession`, validation V1–V13, storage.
- [docs/03-editor.md](docs/03-editor.md) — companion and wide-tab anatomy, native editor stage, behavior, accessibility, UI copy.
- [docs/04-agent.md](docs/04-agent.md) — agent backends (OpenCode, Codex), context budgets, prompts (including explain-it-back, file tour and glossary), failure classes.
- [docs/05-build.md](docs/05-build.md) — stack, manifest, milestones, acceptance checklist, deferred work.
- [specs/README.md](specs/README.md) — how the lean spec workflow works and the M0–M20 work log (M7/M8 dropped).

## Testing

```bash
npm run typecheck
npm test
npm run build
```

The vitest suites cover the validator (V1–V13, one failing test per rule), graph snapshot/stamp/callers, storage (including learning paths, teach-back records and legacy session migration), OpenCode and Codex adapters with fake CLI streams, backend registry and configured runner, model catalog parsing/caching and pick items, context builders (ask history, teach-back, file tour and glossary context), learning path ordering/builder, generation repair loops, glossary validation/generation/storage, GuideSession state (path creation/steps/completion, teach-back evaluation/retry, glossary build/restore/retry, file tour, spaced review and entry-point chapters/fallback), spaced-review schedule/storage, deterministic entry-point discovery (synthetic Nest/Next/Lambda/CLI/UI cases + tiny fixture), SSR rendering of every surface in sidebar and wide modes (choosing ledger/tabs/minimal/fallback, active-file ticket, review row, entry-point rows, path overview, finish teach-back form/feedback/errors, glossary states, question radiogroup, tabs, pinned Ask composer, syntax preset, native-only sidebar touring vs wide code stage, reference bar), Markdown sanitization and Shiki highlighting.

`tests/host/smoke.cjs` is an Extension Development Host smoke runner used against a real Trail-indexed repository (see `specs/0002`–`0017` Findings for the commands and observed results). It opens the sidebar companion via `lantern.open`, verifies the wide tab variant via `lantern.openInEditor`, and keeps the `lantern.tourFile` / glossary checks below. Set `LANTERN_SMOKE_FILE_TOUR=1` to also run a real tour of the active file through the `lantern.tourFile` command; `LANTERN_SMOKE_GLOSSARY=1` builds a real glossary on the tour and checks that every `path:line` anchor falls inside a stop span.

## Known limitations (MVP)

- Only macOS + VS Code desktop has been exercised.
- OpenCode `--format json` delivers each text part whole (no token streaming), and the default OpenCode profile may use tools while planning; expect tour generation to take anywhere from tens of seconds to a few minutes with a local model. The tour timeout is 300 seconds.
- A tour needs a Trail code map; the graph is read from known Trail graph locations and resolved at generation time.
- OpenCode is the default backend and Codex CLI is the native alternative (verified live on Trackly: fresh tour and follow-up ask); Codex needs `codex login`. Claude Code and Gemini CLI adapters are pending M6b (those CLIs were not available on the development machine); their models remain reachable through OpenCode when configured there.
- Local models can occasionally produce an invalid draft even after the one repair retry (for example a missing node or a question on the last stop); the validator rejects it and `Retry` or `Choose another flow` starts a fresh attempt. This was observed with Codex on one Trackly flow while another flow succeeded.
- The OpenCode model picker lists exactly the models `opencode models` reports; Codex models are entered manually.
- Ask conversations stay in memory for the session and are not persisted.
- A file tour plans 3–10 stops across the file's symbol nodes (at least 3 required) and shows the same tour surfaces as a flow tour. Its role/layer, data-contract and why-separate explanations live inside the stop `why` text (prompt-only since M12; structured role/contract fields remain deferred). Large files have their numbered source clipped to the 32k context budget.
- Learning paths are ordered deterministically by graph reachability of the proposed flows (not agent-authored); each step's tour is generated lazily, so starting a step costs one tour-generation call.
- Explain-it-back feedback keeps only the latest successful attempt per tour and cannot be cancelled while evaluating (120 s timeout).
- Entry-point chapters are deterministic heuristics over the graph and bounded source windows (top 120 candidates, 80 lines each), not full AST/framework analysis: uncommon frameworks can be missed and generic exported symbols can appear lower in the list. Up to 4 cards are shown in choosing; proposal fallback applies only to `no-proposals`/`agent-nonjson` failures while at least one chapter exists.
- The glossary is generated only on demand, one call per tour (120 s timeout, no cancel or partial streaming; building again while pending is ignored), asks for 5–10 terms (validator accepts 1–12, term ≤ 60 chars, definition ≤ 300 chars), cannot be edited, and is not shared across tours. The `Explain this syntax` preset rides the normal ask flow (answers are not persisted); no live check of that preset was run in M15, only prompt/SSR/session tests.
- Spaced review queues only prediction questions answered wrong or skipped (not correct first-time answers or teach-back gaps). Due dates use the local wall clock; the first review is due the next day, a session reviews up to 3 distinct due stops, and the ephemeral `Review due` mini-tour is not resumed across reloads (schedules are saved per answer). There is no review command or reminder.
- No `.vsix` packaging script yet; run from source via the Extension Development Host.
- Deferred features are listed in [docs/05-build.md](docs/05-build.md).

## Roadmap

- **M5 — Guide model selection** (done): pick any model your OpenCode configuration exposes; provider-neutral guide copy.
- **M6 — Agent backends** (done, live-verified with Codex): pluggable backend contract, native Codex CLI adapter, generic `agentSession` with migration, backend-aware picker and errors.
- **M6b — Claude Code and Gemini CLI backends** (pending): same contract once those CLIs are available for real-CLI spikes and verification.
- **M7 — Flow map** (dropped): removed after review; the tour is walked with `Back`/`Next`, shortcuts and guide-pane links.
- **M8 — Practice in the real editor** (dropped): removed after review as too trivial.
- **M9 — Learning paths** (done): 2–4 flows ordered by graph reachability, step progress across tours, lazy tour generation.
- **M10 — Teach it back** (done): end-of-tour written explanation with rubric feedback, real `path:line` citations, retry and persistence.
- **M11 — Tour this file** (done, live-verified on Trackly): lean guided tour of the active file via `Tour the file you're reading` or `Lantern: Tour this file`; 3–10 stops validated to stay inside the file (`scope`, `goalSource: "file"`, V13); `file-not-tourable` for files with fewer than 3 symbol nodes.
- **M12 — File tour explanations enriched** (done, prompt-only): the existing `why` on each file-tour stop also makes role/layer, in/out data contract and why-separate reasoning explicit when supported by the code; no schema or UI change.
- **M13 — Spaced review** (done, verified by tests): missed/skipped questions queue `Review due` mini-tours with 1/3/7/16/35-day intervals; up to 3 due stops per session; host-first with a small choosing row and review finish.
- **M14 — Entry-point discovery** (done, verified live on Trackly): deterministic chapters from graph + source windows (`HTTP route`, `UI route`, `Request handler`, `CLI entry point`, `UI root`, `App entry`, ...); top 4 cards in `choosing`, top 20 anchors in proposal context/prompt, fallback on proposal failures.
- **M15 — Concept glossary + syntax side-note** (done, glossary verified live on Trackly): on-demand tour glossary with validated `path:line` anchors and persistence; `Explain this syntax` preset with a focused syntax rule in the ask prompt.
- **M16 — Interface redesign** (done, verified by tests, build and host smoke): secondary-sidebar companion as the primary surface with the native editor as the code stage; wide editor tab kept as the secondary variant; redesigned companion surfaces with stop plate, `Stop` / `Glossary` / `Ask` tabs, pinned Ask composer, choosing ledger and question radiogroup (see [docs/03-editor.md](docs/03-editor.md) and [specs/0017-interface-redesign.md](specs/0017-interface-redesign.md)).
- **M17 — Right-side entry points** (done): companion stays in the secondary sidebar on the right; `Lantern: Open guide` is clickable from a right-side title bar book icon (proposed `contribTitleBar` menu id; launch config passes `--enable-proposed-api=local.lantern`) and a right status bar item (`Lantern`) without the command palette.
- **M18 — Lumen UI restyle** (done, verified by tests, build, SSR previews and host smoke): modern-minimal Lumen UI palette and components across choosing, tour companion, question/ask/glossary/teach-back and an always-dark wide-tab code stage; flow, copy and keyboard behavior unchanged (see [docs/03-editor.md](docs/03-editor.md) and [specs/0020-lumen-ui-restyle.md](specs/0020-lumen-ui-restyle.md)).
- **M19 — Lumen UI on VS Code theme tokens** (done, verified by tests, build, theme previews and host smoke): the same modern Lumen geometry and components, now with all color roles derived from the active VS Code theme (Light, Dark, High Contrast and user themes); wide-tab code stage follows the editor theme with light/dark Shiki highlighting (see [specs/0021-theme-native-style.md](specs/0021-theme-native-style.md)).
- **M20 — Flow simplification: Choose a path V2** (done, verified by tests, build, theme previews and host smoke): the crowded Choose screen is now three doors — `Resume` (in-progress tour card with primary `Continue`, active file row, up to two recent tours), `Flows` (numbered list + `Regenerate`) and `Describe a goal`; startup always lands on Choose and never reopens a saved tour by itself, while header controls, `Or start from` tabs, entry-point rows, learning paths and the `Review due` row leave the surface (state and handlers kept for the later V2 pass). Colors stay on VS Code theme tokens (see [specs/0022-flow-simplification.md](specs/0022-flow-simplification.md)).
- **Deferred backlog** (not scheduled): cross-language/framework idiom translator, structured role/layer tagging, dependency & blast-radius preview, data-contract tracker, boundary explainer, module/folder read order, Socratic hint ladder, per-stop notes, exportable summary (see [docs/05-build.md](docs/05-build.md)).

## License

[MIT](LICENSE) © Marianif. Trail, OpenCode and Codex are separate projects with their own licenses.
