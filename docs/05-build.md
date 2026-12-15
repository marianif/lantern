# 05 — Build plan

> **Answers:** stack, repo layout, planned extension manifest, external commands, milestones, acceptance checklist, deliberately deferred work.
> **Does not answer:** how it behaves (`docs/01-flow.md` to `docs/04-agent.md`).
> **Backed by:** `package.json` and the code in `src/` + `webview/`.

## Stack (decided for MVP)

- **Language:** TypeScript (strict), Node 24 (the machine has nvm node 24.21.0), npm.
- **Host:** VS Code Extension API, desktop; tested on VS Code **1.150.0**. Declare `engines.vscode` at the current version when scaffolding (minimum 1.90).
- **Host bundling:** esbuild (CJS, node target, `vscode` external).
- **Webview:** Vite + React + TypeScript, built to static assets under `dist/webview/`; plain CSS using VS Code theme variables; **Shiki** for read-only syntax highlighting (bundled, two themes); zod for shared schema validation; `markdown-it` with HTML disabled for ask answers; no UI component library.
- **Tests:** vitest — validation V1–V12, JSON extraction, adapters (fake process/event streams), storage, context builders, using fixtures cut from a real `wiring.json`.
- **Packaging:** `@vscode/vsce` for a local `.vsix`; no Marketplace publish in the MVP.
- **No** Python, no server of our own, no database: JSON files in `globalStorageUri`.

## Repo layout (target)

```
lantern/
  PRODUCT.md
  AGENTS.md
  README.md
  docs/01-flow.md … 05-build.md
  package.json
  tsconfig.json
  esbuild.mjs                    host bundle + watch
  src/
    extension.ts                 activate/deactivate, commands, settings, shell PATH
    panel/LanternPanel.ts        WebviewPanel lifecycle, message router, CSP
    trail/TrailAdapter.ts        status, build, map, ask, callers, skeleton, snapshot, graphStamp
    trail/graph.ts               wiring.json types, span parsing, neighbors
    agent/OpenCodeAdapter.ts     spawn, event parsing, sessions, abort
    agent/context.ts             proposal context, tour slice, ask context
    agent/prompts/               proposals.md, tour.md, ask.md, repair.md
    agent/json.ts                JSON extraction + repair loop
    tours/validate.ts            V1–V12
    tours/generate.ts            proposals + tour generation orchestration
    storage/store.ts             proposals, tours, progress (globalStorageUri)
    shared/schema.ts             zod schemas + TS types (host and webview contract)
    shared/messages.ts           host <-> webview message union
  webview/
    index.html
    src/main.tsx, App.tsx
    src/components/              Timeline, CodePane, GuidePane, AskBox, QuestionBlock, Proposals, StateSurfaces
    src/styles.css
  tests/
    fixtures/                    small wiring.json, sample source files, fake agent streams
    *.test.ts
  .vscode/launch.json            Extension Development Host
```

The layout is a plan; files may be renamed, but the contracts in `docs/02-model.md` and the host/webview boundary stay.

## Extension manifest (planned)

- `name`: `lantern`; `displayName`: `Lantern`; `publisher`: `local`; `main`: `./dist/extension.js`; activation on the commands.
- Contributes:
  - commands `lantern.open` — `Lantern: Open guide` — `lantern.selectModel` — `Lantern: Select guide model` — and `lantern.selectBackend` — `Lantern: Select guide backend`;
  - configuration: `lantern.trailPath` (string, default `trail`), `lantern.backend` (`opencode` default | `codex`), `lantern.opencodePath` (string, default `opencode`), `lantern.opencodeModel` (string, default `""`, uses OpenCode's default), `lantern.codexPath` (string, default `codex`), `lantern.codexModel` (string, default `""`, uses Codex's default). Picker selections update the Global target, never workspace settings;
  - no custom language, grammar or explorer view in the MVP.
- `extensionKind: ["workspace"]`. Webview with strict CSP (`default-src 'none'`, nonce for scripts, `style-src` with the webview's own stylesheet and inline style attributes needed by Shiki).

## External commands

- **Trail:** `trail status <root> --json`, `trail build <root>`, `trail map <root> --json --no-refresh`, `trail ask <goal> <root> --json --no-refresh -n 8`, `trail callers <symbol> <root> --json --no-refresh --direction in|out [--depth 1]`, `trail skeleton <file> <root> --json --no-refresh`; graph snapshot from `.trail/cache/.graph/wiring.json` behind `TrailAdapter`. Tested: Trail 0.30.5.
- **OpenCode:** `opencode run --format json [--session <id>] [--model <id>] [--title <text>]` in the repo root, and `opencode models` for the guide model catalog (M5). Tested: OpenCode 2.4.3. Exact flags and event schema confirmed in M0.
- **Codex:** `codex exec --json --skip-git-repo-check --sandbox read-only [--model <id>] -` and `codex exec resume --json --skip-git-repo-check [--model <id>] <sessionId> -` in the repo root with the prompt on stdin (M6). Tested: codex-cli 0.163.0 (real handshake/failure shape; live run requires `codex login`).
- No other external binaries yet; Claude Code and Gemini CLI adapters are pending M6b after their CLIs are available for spikes.

## Milestones

Each milestone runs through a spec in `specs/` (workflow, index and coverage map: `specs/README.md`).

**M0 — Spike (timeboxed).** On Trackly (Trail graph already present: 3,369 nodes, 6,047 edges):
- (a) run `opencode run --format json` with a self-contained JSON-only prompt; confirm the NDJSON event schema, session id, prompt delivery, tool behavior and latency on the student's default model;
- (b) load `wiring.json` with a throwaway script, resolve one real flow (e.g. how an expense is created/saved) into 3–10 validated stops;
- (c) write findings into `docs/04-agent.md` (or an ADR if a contract changes).
Exit: evidence that both adapters are feasible.

**M1 — Runs as an extension.** Scaffold extension + webview; command opens the tab; `checking` / `proposing` / error surfaces render from fake messages; `trail status` and `trail build` wired; settings and login-shell PATH resolution. Exit: F0 works in the Extension Development Host on Trackly.

**M2 — Graph and validation.** TrailAdapter snapshot + graphStamp + neighbor queries; zod schemas; validator V1–V12 with unit tests on fixture graph. Exit: tests green; a hand-written valid draft enriches to a Tour and invalid ones fail with codes.

**M3 — Agent and tour.** OpenCodeAdapter (spawn, NDJSON events, session, abort, timeouts); JSON extraction + repair; context builders; proposals → choosing → tour generation; persistence. Exit: a real flow generates on Trackly and appears in the timeline.

**M4 — Walk and ask.** Code pane (Shiki, context toggle, highlight, `Open in file`), guide pane (why, relation, neighbors), prediction questions, ask answers (waiting indicator, sanitized Markdown, clickable refs, wait state not token streaming), progress/resume, stale banner, finish state. Exit: the acceptance checklist passes on Trackly.

**M5 — Guide model selection.** `Lantern: Select guide model` command and header/error entry points; catalog from `opencode models` grouped by provider, default item, manual fallback, 60 s cache; selection persisted to the Global `lantern.opencodeModel` setting; provider-neutral guide copy and `Change model` error action. Exit: switching model refreshes open panels and subsequent runs use it.

**M6 — Agent backends.** Core agent contract in `src/agent/agent.ts`; `AgentBackend` capability descriptor and registry (`sessions`, `tools`, `modelCatalog`); `ConfiguredAgentRunner`; `OpenCodeAdapter` plus native `CodexAdapter` (`codex exec --json`, resume, read-only sandbox); generic `agentSession: { backend, sessionId }` with migration from `openCodeSessionId`; backend-aware picker (`Lantern: Select guide backend`, manual model input for Codex), `Guide: {Backend} · {model}` indicator, `agent-missing` dynamic copy/actions and `Change backend`. Exit: OpenCode remains verified end to end on Trackly; Codex is verified live on Trackly (fresh 7-stop tour and follow-up ask on the same session with codex-cli 0.163.0 logged in, `specs/0008-m6-codex-live.md`). Claude Code and Gemini CLI move to M6b.

**M6b — Claude Code and Gemini CLI backends (pending).** After per-CLI spikes on a machine where the CLIs are installed and logged in: add descriptors/adapters behind the same `AgentBackend` contract, extend `AGENT_BACKENDS`, update model picker/copy/tests, and verify a real tour + ask per backend on Trackly.

**M7 — Flow map.** Compact graph of the tour stops with Trail edges, visited/current/upcoming states and conceptual jumps, using VS Code theme variables and keyboard access; prediction questions also offered as `pick the next stop on the map` with deterministic graph validation. Exit: map renders and map-based answers are graded against the graph.

**M7b — Architecture map.** Replace the linear strip with a real architecture graph: zone columns by repo directory, tour stops as prominent nodes with relation edges and conceptual jumps, the current stop's real Trail neighbors as context nodes, pan/zoom/`Fit`/`Current`, expandable band, context node inspector with `Open in file`; pure layout helper, SVG + accessible buttons, theme variables only. Exit: map renders with zone columns and context nodes, answers stay on M7's map question, and the host smoke sees `mapGraph` on the real tour.

**M8 — Practice in the real editor.** Per-stop tasks that send the student into the native editor (`find the caller of…`, `open the definition of…`, `place the cursor on…`) and verify the active editor selection against real graph nodes/spans, with self-confirm fallback when automatic verification is not reliable. Exit: at least one task per tour can be completed and verified in the native editor.

**M9 — Learning paths across flows.** A repo mini-course of 2–4 flows in dependency order (entry point → store → database/model) with cross-tour progress and an overview of the path. Exit: a path is proposed or composed from existing flows, with completion and resume.

**M10 — Teach it back.** At the end of a tour (or stop) the student explains the flow in their own words; the guide evaluates the answer with a rubric grounded in the code and graph and replies with real references. Exit: responses and feedback persist, with no code changes by the agent.

## Acceptance checklist (MVP done when all true on Trackly)

- [ ] `Lantern: Open guide` on a repo without `.trail` offers `Build with Trail` and proceeds after the build.
- [ ] Proposals: 3–5 real flows, English titles, start nodes exist; `Regenerate` works.
- [ ] A tour on a chosen flow shows 3–10 stops; every stop opens the right file at the right span; 100% of stops pass V1–V12.
- [ ] Timeline jumps, `Back`/`Next`, Alt+Left/Right, current stop visual and ARIA state work.
- [ ] Relation badges show the true direction for graph edges and `conceptual jump` + note when no edge exists.
- [ ] At least one prediction question works end-to-end: answer, feedback, explanation, skip.
- [ ] Ask shows an English answer anchored to the current stop once the text part arrives (no token streaming in the MVP), sanitized, refs clickable, and `Stop` cancels while waiting.
- [ ] `Open in file` selects the span in the native editor and focuses it.
- [ ] Closing and reopening VS Code restores the tour and progress; changing the graph shows the stale banner and `Regenerate tour` succeeds.
- [ ] Every error in `docs/01-flow.md` (Errors) appears with the right message and action; cancel/timeout never crashes the tab.
- [ ] No network calls from the extension; no writes into the repo by Lantern.
- [ ] Light, Dark and High Contrast themes read correctly; readable at 13px; panes stack under 820px width.

## Deliberately later (not deleted)

Sidebar/Activity Bar view and status bar entry; a custom editor format for a shareable tour file; teacher-authored or curated tours; classroom mode and accounts; sharing/export of tours; learning diary or voice export; optional Trail `--deep` summaries; token-level answer streaming via the OpenCode server API/websocket (the MVP delivers complete text parts); a no-tools or read-only OpenCode agent profile; VS Code Language Model API (Copilot) as an agent backend; Windows/Linux testing; VS Code for the web; additional languages.

Parked for after the core e-learning features (not in M5–M10): per-stop notes and a spaced-review queue, Socratic ask mode with a hint ladder, a concept glossary, and an exportable end-of-tour summary card.

Claude Code and Gemini CLI native adapters are tracked as M6b (pending) until their CLIs are available for spikes; OpenCode already reaches Claude, Gemini, GPT and other provider models through its configuration and model picker.