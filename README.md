# Lantern

> **Your AI can write the code. But can you still read it?**

A new generation is learning to program in the age of AI. Syntax is no longer the bottleneck: the machine types faster, remembers every API, and never tires of boilerplate. So the same question starts to follow every student around: _why learn to code if the AI writes it?_

That question is real — and it is vocational. But it mistakes the skill for the syntax. The skill that stays rare is not typing code: it is **reading a system**. Knowing where a click turns into a request, where the data model is declared, who calls whom, why this file matters and that one does not.

Courses teach syntax on toy projects. Coding agents do the work and hide the map. Between the two, a student dropped into a real repository is left alone with thousands of files and no route.

**Lantern is that route.** Trail maps the code, a local agent (OpenCode by default, or Codex CLI) plans the walk, and a dedicated VS Code tab guides one stop at a time through the real lines and the system behind them. A few real flows to choose from, 3–10 stops with a reason to be there, a prediction question before the reveal, and room to ask why. The agent explains the code; it does not write the program for the student.

Because implementation is not learned by watching an agent do it. It is learned by walking the code — and learning to see what holds it together.

> **Status:** MVP implemented locally (M0–M4 verified against Trackly), guide model selection (M5 verified), pluggable agent backends with OpenCode and Codex CLI (M6 verified live on Trackly; Claude Code and Gemini CLI are M6b) and the flow map (M7 verified). Expect a local OpenCode installation and a Trail-indexed repository; Windows/Linux and a packaged `.vsix` are not part of this first build.

## What it does

- **Guided path proposals** — reads the repository's Trail graph and asks the local agent for 3–5 real flows (for example *Save a new expense through the store*). You can also describe a goal in your own words.
- **Validated tours** — the agent plans 3–10 stops; every stop is resolved to a real node, file and line span. Relations are checked against the graph (`calls`, `called_by`, `references`, `referenced_by`, or an explicit `conceptual jump` with a note). Invalid drafts get one repair retry.
- **A dedicated editor tab** — architecture map of the route, read-only code pane with Shiki highlighting and the exact span highlighted, and a guide pane with *Why we are here*, *Where we came from*, *Who calls it* / *What it calls*.
- **Architecture map** — the route grouped by repo directories as columns: tour stops are prominent nodes connected by labelled Trail edges (`calls`, `is called by`, `references`, `is referenced by`, dashed `conceptual jump` with its note), while the current stop's real graph neighbors appear as smaller context nodes. Pan, zoom, `Fit`, `Current`, expand the map to fill the editor, and click a context node to inspect its kind, `path:span`, relation and `Open in file`. Keyboard-accessible, theme-only styling.
- **Questions before the reveal** — before moving to the next stop you answer *Where do we go next?*, often by picking the next stop on a small map whose candidates are real Trail graph neighbors (the correct one is deterministically the next tour stop). Text-option questions remain the fallback, answers and visited stops are persisted, and you can skip.
- **Guide backend and model selection** — choose the agent backend with `Lantern: Select guide backend`: **OpenCode** (default) or **Codex CLI** (native backend, runs with a read-only sandbox). The header shows `Guide: OpenCode · provider · model` or `Guide: Codex · model`. `Lantern: Select guide model` (or the `Guide:` button) lists the models your OpenCode configuration exposes (for example OpenCode Go, Anthropic, OpenAI, Google or local models), grouped by provider, with OpenCode's default as an option; for Codex it asks for a model id (empty = Codex's default).
- **Ask the guide about the current stop** — answers are grounded in the current stop's code and graph context, rendered as sanitized Markdown, and `path:line` references open the native editor.
- **Open in file** — jumps to the real file with the stop span selected, keeping the Lantern tab open beside it.
- **Stale detection** — if the graph or the code changed after a tour was generated, a banner offers *Regenerate tour* or *Ignore*.
- **Local first** — Trail runs locally, the agent backend (OpenCode or Codex) runs locally with your configuration, and tours/progress live in VS Code's extension storage. Nothing is sent to a Lantern service.

## How it works

```
Trail graph  ──►  TrailAdapter  ──►  context builders  ──►  ConfiguredAgentRunner
                                                              ├─ OpenCode (`opencode run --format json`)
                                                              └─ Codex (`codex exec --json`, read-only sandbox)
                                                                      │
                                                                      ▼
                                                  validate V1–V12 + one repair retry
                                                                      │
                                                                      ▼
                                       Lantern tab (editor webview)  ◄──  LanternStore (global storage)
```

- `docs/04-agent.md` holds the Trail and agent backend integration details, context budgets, prompts and validation pipeline.
- `docs/02-model.md` is the Tour/Stop contract (including `agentSession`), validation rules V1–V12 and storage layout.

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

1. **VS Code Extension Development Host (recommended):** open the `lantern` folder in VS Code, press **F5** (*Run Extension*), and in the new window open the repository you want to read. Run **`Lantern: Open guide`** from the Command Palette.
2. **From a terminal on macOS:**
   ```bash
   "/Applications/Visual Studio Code.app/Contents/MacOS/Code" \
     --extensionDevelopmentPath="$PWD" \
     --disable-extensions \
     "/path/to/your/repository"
   ```
   Then run **`Lantern: Open guide`** from the Command Palette.

The F5 launch task runs `npm run build` first.

## Usage

1. Open a repository that has a Trail code map and run **`Lantern: Open guide`**.
2. Lantern checks the map, then asks the guide for the main flows (or proposes from your goal). If there is a current tour for the repo, it reopens at the saved stop.
3. Before generating, check the backend and model shown in the header (next to `Regenerate`). Click `Change backend` or run **`Lantern: Select guide backend`** to switch between OpenCode and Codex, and **`Lantern: Select guide model`** (or click the `Guide:` button) to pick another model. The active choice is shown as `Guide: OpenCode · provider · model`, `Guide: OpenCode · default model` or `Guide: Codex · default model`. The same `Guide:` and `Change backend` controls stay in the tour header, so they are available even when an existing tour reopens directly at its saved stop.
4. Pick a flow card or type a goal such as *How is an expense saved?*. The agent builds the tour; `Cancel` is available while it works.
5. Walk the architecture map:
   - **Map band:** zone columns with tour stops and current-stop graph neighbors, labelled edges, current/visited/upcoming states; drag to pan, wheel to zoom, `Fit`/`Current`, `Expand map` for the full-area view; click a stop to jump there, or a context node to inspect it and `Open in file`.
   - **Code pane:** `Show more context` / `Show less context`, `Open in file`.
   - **Guide pane:** why this stop matters, how you got here, graph neighbors, the prediction question (a candidate map when the graph provides neighbors), and the ask composer.
   - **Ask the guide:** press Enter or `Cmd/Ctrl+Enter` to send, `Shift+Enter` for a newline, `Stop` to cancel a pending request. The waiting indicator reads `The guide is thinking…`.
   - **Footer:** `Back` / `Next` (`Finish tour` on the last stop); `Alt+Left` / `Alt+Right` also move between stops when focus is outside an input.
6. On the last stop, `Finish tour` shows `Tour complete` with `Start over`, `Choose another flow`, and `Open last file`.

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
├── docs/                   sources of truth (flow, model, editor tab, agent, build plan)
├── specs/                  lean spec-driven work log, one file per milestone (M0–M7 + M7b verified; M6b pending)
├── src/
│   ├── extension.ts        activation, command, workspace folder picker
│   ├── panel/              webview panel, GuideSession state machine, error/copy mapping, model picker
│   ├── trail/              Trail CLI adapter, graph snapshot/stamp/neighbors, shell PATH
│   ├── agent/              agent contract, backend registry (OpenCode, Codex adapters), model catalog, JSON extraction, context builders, prompt files
│   ├── tours/              generator with one repair retry, validator V1–V12
│   ├── storage/            repo key + JSON store in VS Code global storage
│   └── shared/             message and zod schema contracts
├── webview/                Vite + React webview: state surfaces, code pane (Shiki), tour surface, architecture map + layout
├── tests/                  vitest unit/SSR suites + Extension Development Host smoke runner
└── spikes/m0/              M0 feasibility probe scripts and small evidence samples
```

Design documents:

- [PRODUCT.md](PRODUCT.md) — why Lantern exists, who it is for, what v1 does and does not do.
- [docs/01-flow.md](docs/01-flow.md) — flows F0–F7, tab states, error copy.
- [docs/02-model.md](docs/02-model.md) — Tour/Stop contract (`agentSession`), validation V1–V12, storage.
- [docs/03-editor.md](docs/03-editor.md) — editor tab anatomy, behavior, accessibility, UI copy.
- [docs/04-agent.md](docs/04-agent.md) — agent backends (OpenCode, Codex), context budgets, prompts, failure classes.
- [docs/05-build.md](docs/05-build.md) — stack, manifest, milestones, acceptance checklist, deferred work.
- [specs/README.md](specs/README.md) — how the lean spec workflow works and the M0–M7b work log.

## Testing

```bash
npm run typecheck
npm test
npm run build
```

The vitest suites cover the validator (V1–V12, one failing test per rule), graph snapshot/stamp/callers, storage and legacy session migration, OpenCode and Codex adapters with fake CLI streams, backend registry and configured runner, model catalog parsing/caching and pick items, context builders (including ask history fallback), generation repair loops, GuideSession state (architecture map building and map question grading), the pure architecture layout helper, SSR rendering of every surface (map zones/nodes/edges, map question), Markdown sanitization and Shiki highlighting.

`tests/host/smoke.cjs` is an Extension Development Host smoke runner used against a real Trail-indexed repository (see `specs/0002`–`0007` Findings for the commands and observed results).

## Known limitations (MVP)

- Only macOS + VS Code desktop has been exercised.
- OpenCode `--format json` delivers each text part whole (no token streaming), and the default OpenCode profile may use tools while planning; expect tour generation to take anywhere from tens of seconds to a few minutes with a local model. The tour timeout is 300 seconds.
- A tour needs a Trail code map; the graph is read from known Trail graph locations and resolved at generation time.
- OpenCode is the default backend and Codex CLI is the native alternative (verified live on Trackly: fresh tour and follow-up ask); Codex needs `codex login`. Claude Code and Gemini CLI adapters are pending M6b (those CLIs were not available on the development machine); their models remain reachable through OpenCode when configured there.
- Local models can occasionally produce an invalid draft even after the one repair retry (for example a missing node or a question on the last stop); the validator rejects it and `Retry` or `Choose another flow` starts a fresh attempt. This was observed with Codex on one Trackly flow while another flow succeeded.
- The OpenCode model picker lists exactly the models `opencode models` reports; Codex models are entered manually.
- Ask conversations stay in memory for the tab session and are not persisted.
- No `.vsix` packaging script yet; run from source via the Extension Development Host.
- Deferred features are listed in [docs/05-build.md](docs/05-build.md).

## Roadmap

- **M5 — Guide model selection** (done): pick any model your OpenCode configuration exposes; provider-neutral guide copy.
- **M6 — Agent backends** (done, live-verified with Codex): pluggable backend contract, native Codex CLI adapter, generic `agentSession` with migration, backend-aware picker and errors.
- **M6b — Claude Code and Gemini CLI backends** (pending): same contract once those CLIs are available for real-CLI spikes and verification.
- **M7 — Flow map** (done): route navigation with labelled edges and conceptual jumps; prediction questions answered by picking the next stop among real graph neighbors.
- **M7b — Architecture map** (done): zone-column architecture graph with current-stop real neighbors, pan/zoom, expandable band, inspector with `Open in file`.
- **M8 — Practice in the real editor** (next): tasks verified against real graph spans in the native editor.
- **M9 — Learning paths**: a mini-course that sequences several flows across tours.
- **M10 — Teach it back**: the student explains the flow in their own words and gets rubric-grounded feedback.

## License

[MIT](LICENSE) © Marianif. Trail, OpenCode and Codex are separate projects with their own licenses.
