# 05 — Build plan

> **Answers:** stack, repo layout, planned extension manifest, external commands, milestones, acceptance checklist, deliberately deferred work.
> **Does not answer:** how it behaves (`docs/01-flow.md` to `docs/04-agent.md`).
> **Backed by:** `package.json` and the code in `src/` + `webview/`.

## Stack (decided for MVP)

- **Language:** TypeScript (strict), Node 24 (the machine has nvm node 24.21.0), npm.
- **Host:** VS Code Extension API, desktop; tested on VS Code **1.150.0**. Declare `engines.vscode` at the current version when scaffolding (minimum 1.90).
- **Host bundling:** esbuild (CJS, node target, `vscode` external).
- **Webview:** Vite + React + TypeScript, built to static assets under `dist/webview/`; plain CSS with the Lumen UI token layer whose color roles derive from VS Code theme variables (plus VS Code font variables); **Shiki** for read-only syntax highlighting (light/dark according to the VS Code theme kind); zod for shared schema validation; `markdown-it` with HTML disabled for ask answers; no UI component library.
- **Tests:** vitest — validation V1–V13, JSON extraction, adapters (fake process/event streams), storage, context builders, using fixtures cut from a real `wiring.json`.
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
    trail/entryPoints.ts         deterministic entry-point discovery (graph + source windows)
    agent/OpenCodeAdapter.ts     spawn, event parsing, sessions, abort
    agent/context.ts             proposal context, tour slice, ask, teach-back and glossary contexts
    agent/prompts/               proposals.md, tour.md, filetour.md, ask.md, teachback.md, glossary.md, repair.md
    agent/json.ts                JSON extraction + repair loop
    tours/validate.ts            V1–V13
    tours/generate.ts            proposals + tour generation orchestration
    review/schedule.ts           spaced repetition intervals, review items and due selection
    glossary/validate.ts, generate.ts  glossary anchor validation + on-demand generation with repair
    storage/store.ts             proposals, tours, progress, reviews, glossaries (globalStorageUri)
    shared/schema.ts             zod schemas + TS types (host and webview contract)
    shared/messages.ts           host <-> webview message union
  webview/
    index.html
    src/main.tsx, App.tsx
    src/components/              TouringSurface, PathSurface, TeachBackSection, CodePane, question/ask blocks, state surfaces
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
  - commands `lantern.open` — `Lantern: Open guide` — `lantern.selectModel` — `Lantern: Select guide model` — `lantern.selectBackend` — `Lantern: Select guide backend` — and `lantern.tourFile` — `Lantern: Tour this file` (editor and explorer file context menus);
  - menus: `lantern.tourFile` in `editor/context` and `explorer/context` for file resources;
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

**M3 — Agent and tour.** OpenCodeAdapter (spawn, NDJSON events, session, abort, timeouts); JSON extraction + repair; context builders; proposals → choosing → tour generation; persistence. Exit: a real flow generates on Trackly and appears in the editor tab.

**M4 — Walk and ask.** Code pane (Shiki, context toggle, highlight, `Open in file`), guide pane (why, relation, neighbors), prediction questions, ask answers (waiting indicator, sanitized Markdown, clickable refs, wait state not token streaming), progress/resume, stale banner, finish state. Exit: the acceptance checklist passes on Trackly.

**M5 — Guide model selection.** `Lantern: Select guide model` command and header/error entry points; catalog from `opencode models` grouped by provider, default item, manual fallback, 60 s cache; selection persisted to the Global `lantern.opencodeModel` setting; provider-neutral guide copy and `Change model` error action. Exit: switching model refreshes open panels and subsequent runs use it.

**M6 — Agent backends.** Core agent contract in `src/agent/agent.ts`; `AgentBackend` capability descriptor and registry (`sessions`, `tools`, `modelCatalog`); `ConfiguredAgentRunner`; `OpenCodeAdapter` plus native `CodexAdapter` (`codex exec --json`, resume, read-only sandbox); generic `agentSession: { backend, sessionId }` with migration from `openCodeSessionId`; backend-aware picker (`Lantern: Select guide backend`, manual model input for Codex), `Guide: {Backend} · {model}` indicator, `agent-missing` dynamic copy/actions and `Change backend`. Exit: OpenCode remains verified end to end on Trackly; Codex is verified live on Trackly (fresh 7-stop tour and follow-up ask on the same session with codex-cli 0.163.0 logged in, `specs/0008-m6-codex-live.md`). Claude Code and Gemini CLI move to M6b.

**M6b — Claude Code and Gemini CLI backends (pending).** After per-CLI spikes on a machine where the CLIs are installed and logged in: add descriptors/adapters behind the same `AgentBackend` contract, extend `AGENT_BACKENDS`, update model picker/copy/tests, and verify a real tour + ask per backend on Trackly.

**M7 — Flow map (dropped).** Tried as a linear flow strip and an architecture map; removed after manual review because it was redundant with the guided walk. The timeline strip was removed too: walk with `Back`/`Next`, keyboard shortcuts and guide-pane links.

**M8 — Practice in the real editor (dropped).** Implemented deterministic per-stop editor tasks and selection verification, then removed after review as too trivial.

**M9 — Learning paths across flows.** Implemented in `src/panel/learningPaths.ts`: deterministic ordering of 2–4 proposed flows by outgoing graph reachability (bounded BFS, stable Kahn), persisted `LearningPath` (`learningPaths/<id>.json`), choosing list + `Start a learning path`, path overview with completed/active/upcoming steps from tour progress (`TourProgress.completed`), lazy step tour generation with `tourId`, `Review`/`Start`/`Continue`, `Continue path` from finish. Exit achieved: paths are composed from existing flows, generated lazily, completed and resumed.

**M10 — Teach it back.** Implemented as `Explain it back` on TourComplete: `buildTeachBackContext` (tour stops + why + excerpts within 14k), `prompts/teachback.md` rubric prompt, 120 s timeout, session reuse on matching backend, persisted `teachBacks/<tourId>.json`, sanitized Markdown with clickable `path:line` references (`Try again`), inline timeout/missing/error handling (`Retry`), restored on reopen. Exit achieved: responses and feedback persist, live-verified on Trackly (`specs/0011-m9-m10-path-teachback.md`), no code changes by the agent.

**M11 — Tour this file.** A lean guided tour of the active workspace file, in addition to flow tours. Implemented: `Tour.scope` + `goalSource: "file"`; `buildFileTourContext` (symbol nodes of the file, internal relations, numbered source within 32k) + `prompts/filetour.md`; `generateTour` accepts `filePath` and rejects files with fewer than 3 symbol nodes before any agent call (`file-not-tourable`); V13 enforces that every stop belongs to the scoped file; `Lantern: Tour this file` command (editor/explorer context menu + palette) and `Tour the file you're reading` row in `choosing` when the active workspace file has at least 3 symbol nodes; active-file tracking in `LanternPanel` refreshes the row on editor changes; retry/regenerate/cancel keep the file scope. Exit achieved: real file tour generated and walked on Trackly (`specs/0012-file-tour.md`). Deferred enrichment (role/layer tags, contract lines, boundary explainer) is recorded under Deliberately later.

**M12 — File tour explanations enriched (prompt-only).** Updated `src/agent/prompts/filetour.md` so each stop's existing `why` (still 1–3 sentences, ≤ 400 chars via V7) also explains, when relevant and supported by the code: the part's role or layer, the data contract at that boundary (inputs/outputs, payload/record), and why the part is separate from its caller or callee when a step could look redundant. No schema, validator, state or UI changes; contract stays unchanged. Exit: prompt tests assert the guidance; live Trackly file-tour smoke inspected the generated `why` texts (`specs/0013-file-tour-enrichment.md`).

**M13 — Spaced review (`Review due`).** Implemented in `src/review/schedule.ts` + `src/storage/store.ts` (`reviews.json`) + `src/panel/guideSession.ts`: missed or skipped prediction questions are queued due in 1 day at box 0; correct review answers widen intervals over 1/3/7/16/35 days and wrong/skipped answers reset to box 0 due +1 day; `choosing` shows `Review due` with the due count; starting it builds an ephemeral in-memory mini-tour of up to 3 earliest-due distinct stops reusing the `touring` surface, questions and finish (no persistence of the review tour/progress, no agent call, no teach-back/start-over), and leaving recomputes the due count. Exit achieved: unit/session/SSR tests green (`specs/0014-spaced-review.md`); no live LLM check needed because no prompt/agent call changed.

**M14 — Entry-point discovery (deterministic).** Implemented in `src/trail/entryPoints.ts` (`discoverEntryPoints`): deterministic candidates by kind/path exclusions, bounded source-window signals (App entry, UI root, CLI/command, scheduled/event, HTTP/Next routes, request handler, main — generic timers excluded after a Trackly false positive), route-directory hints (`app/pages/routes/screens` → `UI route`), basename/token hints, no-incoming-calls/exported/outgoing-reach graph terms and stable sorting; proposal context lists `Entry-point chapters` (top 20) and the proposals prompt anchors flows at them; `choosing` shows up to 4 chapter cards (`Start from an entry point`) and `choose-entry-point` starts a tour from the chosen node; proposal failures `no-proposals`/`agent-nonjson` fall back to choosing with chapter cards when discovery finds at least one. Exit achieved: tests green + live probe/trackly smoke (`specs/0015-entry-point-discovery.md`).

**M15 — Concept glossary + syntax side-note.** Implemented on-demand tour glossary: `GlossaryRecord`/`GlossaryTerm` in `src/shared/schema.ts`, `buildGlossaryContext` (stops + numbered excerpts, 16k) and `prompts/glossary.md`, `validateGlossaryDraft` (terms/definitions limits, no HTML, unique, anchors inside tour stop spans and real files), `generateGlossary` (JSON extraction, one repair retry in the same session, 120 s timeout, session reuse), `glossaries/<tourId>.json` storage, `TouringState.glossary` + `build-glossary` message; guide-pane `Glossary` section with `Build glossary` / `Building the glossary…` / definition list + clickable `path:line` / error `Retry`, restored on reopen, disabled in review/finish. Ask composer gets the `Explain this syntax` preset and `ask.md` a focused syntax side-note rule. Exit achieved: tests green + live Trackly glossary smoke (`specs/0016-glossary-syntax-side-note.md`).

**M16 — Interface redesign (sidebar companion + native editor).** Implemented the accepted V1 interface redesign on one shared `LanternController` per workspace folder (`src/panel/LanternController.ts`): a secondary-sidebar `WebviewViewProvider` (`lantern.companion`, `src/panel/LanternCompanion.ts`) is the primary surface opened by `Lantern: Open guide`; the wide editor tab (`LanternPanel`) stays as the secondary variant via `Lantern: Open in editor tab`; `Lantern: Tour this file` targets the companion. The native editor is the code stage in the sidebar target (controller opens/reveals the stop span with a `TextEditorDecorationType` selection background, 3px gutter bar and overview-ruler tick; reference clicks open the target line and show a companion `Reference · path:line` bar with `Back to stop`); the wide tab keeps the webview Shiki code stage with stop strip, read-only pill and footer. The webview (`webview/src`) was redesigned: stop plate + tabs `Stop` / `Glossary` / `Ask`, pinned footer and pinned Ask composer (with `Explain this syntax`), choosing ledger with active-file ticket, review row, `Start a learning path` and `Or start from` tabs/columns, entry-point rows, question radiogroup with keycaps, Markdown teach-back, path spine, loading/error surfaces. Copy/layout/accessibility folded into `docs/03-editor.md` and `docs/01-flow.md`. Exit achieved: `npm run typecheck`, `npm test` (28 files / 244 tests), `npm run build`, Extension Development Host smoke (sidebar companion state + native open-in-file + wide tab command); temporary `design/` handoff artifacts removed. (`specs/0017-interface-redesign.md`).

**M17 — Right-side entry points.** Kept the companion in `viewsContainers.secondarySidebar` and made it reachable with one click from the normal VS Code UI: `lantern.open` contributes a `$(book)` action to the right-side `titleBar` menu (`navigation`, order 20000) with tooltip `Open Lantern` — a proposed `contribTitleBar` menu id enabled with `--enable-proposed-api=local.lantern` in `.vscode/launch.json` (Extension Development Host) — and `src/extension.ts` creates an always-visible right status bar item (`$(book) Lantern`, tooltip `Open Lantern`, command `lantern.open`) activated via `onStartupFinished`. The earlier `editor/title` contribution was removed because VS Code's native title bar actions (e.g. Open in Agents) occupy that slot. Added `tests/manifest.test.ts`; docs updated (`specs/0018-right-side-trigger.md`).

**M18 — Lumen UI restyle.** Applied the Lumen UI modern-minimal visual direction to the webview (`webview/src/styles.css`, small markup updates in `TouringSurface.tsx`, `StateSurfaces.tsx`, `CodePane.tsx`, `GuideModelButton.tsx`, new `Icon.tsx`): own oklch token layer for light/dark + High Contrast, rounded surface cards and soft shadows, editorial cobalt stop ordinal and pill progress rail, segmented pill tabs, pill guide-model indicator, task/flow/entry/path cards and tiles, display goal shell, question/answer/feedback cards, chat-style Ask thread with footer composer pill, numbered glossary, notebook teach-back, and an always-dark rounded wide-tab code stage with Shiki dark tokens. Copy, state machine, DOM roles, keyboard behavior and native editor decorations are unchanged. Refreshed the temporary onboarding handoff gallery/brief to the new look. Exit achieved: `npm run typecheck`, `npm test` (29 files / 246 tests), `npm run build` (host 931.1 kB), SSR previews in Light/Dark/High Contrast and Extension Development Host smoke on Trackly with `--enable-proposed-api=local.lantern` (`LANTERN_SMOKE_OK touring`, `LANTERN_WIDE_TAB_OK`, `EXIT=0`). (`specs/0020-lumen-ui-restyle.md`).

**M19 — Lumen UI on VS Code theme tokens.** Kept the Lumen UI geometry (radii, pills, cards, typography, composer, stop plate) and replaced the fixed oklch light/dark palette with color roles derived from the user's VS Code theme (`--vscode-*`): sidebar/editor backgrounds, foreground/description, panel/widget borders, textLink/button accent split, testing/validation semantic tokens, widget shadow and editor code tokens; High Contrast flattens soft tints and uses contrast borders. Restored theme-aware Shiki light/dark highlighting and VS Code editor colors for the wide-tab code stage; neutral outlined badges by default, semantic keys with contrasting glyphs, focus from `focusBorder`. SSR previews verified against Dark+, Light+, High Contrast Black and a Monokai-style theme; onboarding gallery and brief updated to VS Code theme tokens. Exit achieved: `npm run typecheck`, `npm test` (29 files / 246 tests), `npm run build`, host smoke unchanged. (`specs/0021-theme-native-style.md`).

**M20 — Flow simplification: Choose a path V2.** Replaced the crowded Choose screen with the V2 layout from the Open Design prototype (`lantern-choose-a-path.html`): app header with brand + repo pill, kicker, `Choose a path`, and three doors — `Resume` (in-progress tour card with stop title/span, rail and primary `Continue`; active-file row; up to two other recent tours), `Flows` (sub-line, `Regenerate` text action, numbered flow rows with `Starts at` and one `Start` each) and `Describe a goal` (single-line growing composer with round arrow button and note). The header model pill/backend controls, `Or start from` tabs, entry-point rows, learning paths and the `Review due` row are no longer rendered on Choose (state fields and session handlers remain for the later V2 pass). Startup (`GuideSession.check`) never reopens a saved tour by itself: it lands on Choose with proposals (cache or agent) and an unfinished current tour appears as `Resume`; `ChoosingState` gained `currentTour` (`stopTitle`, `stopSpan`) and `repoName`. Colors stay on VS Code theme tokens (no accent fix in this pass), the V2 layout reflows by container width (480/640px) and caps at 720px in the wide tab. Exit achieved: `npm run typecheck`, `npm test` (29 files / 243 tests), `npm run build`, SSR previews on Dark Modern + Trackly overrides, Light Modern and High Contrast Black, host smoke on Trackly (`LANTERN_SMOKE_OK touring`, `LANTERN_WIDE_TAB_OK`, `EXIT=0`). (`specs/0022-flow-simplification.md`).

## Acceptance checklist (MVP done when all true on Trackly)

- [ ] `Lantern: Open guide` on a repo without `.trail` offers `Build with Trail` and proceeds after the build.
- [ ] Proposals: 3–5 real flows, English titles, start nodes exist; `Regenerate` works.
- [ ] A tour on a chosen flow shows 3–10 stops; every stop opens the right file at the right span; 100% of stops pass V1–V13.
- [ ] `Back`/`Next` and Alt+Left/Right move between stops; guide-pane stop links jump directly (no timeline strip).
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

Parked for after the core e-learning features (not in M5–M15): per-stop notes, Socratic ask mode with a hint ladder, and an exportable end-of-tour summary card.

Deferred from the onboarding brainstorm (not in M11–M15, not deleted): **cross-language / framework idiom translator** (translate language/framework mechanisms into the student's existing mental model); structured role/layer tags per stop (M12 ships prose role/layer guidance inside `why` for file tours; structured fields remain deferred); dependency and blast-radius preview; structured data contract and payload tracker across nodes (M12 explains the contract at each file-tour boundary in `why`; tracking is deferred); structured boundary explainer (M12 includes the why-separate explanation in file-tour `why`; general flow/module surface deferred); guided read order for a module or folder (generalizing the file tour). On the interface side, the Copilot-style secondary-sidebar companion with the native editor code stage and the visual redesign shipped in M16; further UI work is limited to fixes and V2 features.

Note: the file tour in M11 is the lean version (context, prompt, V13, command, choosing row). M12 enriches its explanations prompt-only inside `why`; structured role/layer/contract fields remain deferred.

Claude Code and Gemini CLI native adapters are tracked as M6b (pending) until their CLIs are available for spikes; OpenCode already reaches Claude, Gemini, GPT and other provider models through its configuration and model picker.