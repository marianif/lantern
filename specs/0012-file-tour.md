# 0012 — M11 Tour this file (lean)

Status: verified
Milestone: M11
Covers: `docs/01-flow.md` (F1 choosing row, F10 file tour, Errors `file-not-tourable`), `docs/02-model.md` (Tour.scope, goalSource `file`, V13), `docs/03-editor.md` (choosing file tour row, command copy), `docs/04-agent.md` (file tour context/prompt, `file-not-tourable`, failure classes), `docs/05-build.md` (M11, deferred backlog), `README.md`, `AGENTS.md`
Next step: done; deferred enrichment (role/layer tags, contract lines, boundary explainer) and the rest of the onboarding backlog are recorded in `docs/05-build.md` (Deliberately later); M6b Claude Code + Gemini CLI stays pending.

## Goal

Add the lean guided tour of the file the student is reading, alongside flow tours: 3–10 stops inside one active workspace file planned by the guide from the Trail graph, validated to stay in that file, and started from the editor/explorer/palette command or the `choosing` surface. It should work in the existing tab immediately; role tags, data-contract lines and boundary explanations are deliberately deferred to a follow-up increment, and the visual redesign/sidebar remains later.

## Scope

- `src/shared/schema.ts`: `Tour.goalSource` adds `"file"`; optional `Tour.scope: { kind: "file"; path: string }` (`tourScopeSchema`/`TourScope`).
- `src/shared/messages.ts`: `ErrorClass` adds `file-not-tourable`; `ChoosingState.activeFile?: { path: string; available: boolean } | null` (`ActiveFileChoice`); webview message `tour-file { filePath }`.
- `src/agent/context.ts` + `prompts.ts` + `prompts/filetour.md`: `FILE_TOUR_CONTEXT_BUDGET = 32_000`; `fileTourNodes(snapshot, filePath)` returns non-`file` symbol nodes ordered by span; `buildFileTourContext` lists repo/file header with symbol count, compact node lines (cap 120), internal `calls`/`references` edges between those nodes (cap 120), numbered source clipped to the remaining budget; `buildFileTourPrompt` with path + context and rules for a single-file reading tour (3–10 stops from listed ids, start with the part to read first then cover other important parts, same draft shape/relations/questions, never modify files).
- `src/tours/validate.ts`: `TourContext.filePath?`; `ValidationCode` adds `V13`; every stop must resolve to a node whose `path === filePath`; valid file-scoped tours get `scope: { kind: "file", path }`.
- `src/tours/generate.ts`: `TourRequest.filePath?`; defaults `goalSource` to `"file"`; rejects files with fewer than 3 symbol nodes with `GenerationError("file-not-tourable", ...)` before any agent call; builds the file prompt instead of the flow/goal slice; passes `filePath` to validation (V13) and `agentSession` as before.
- `src/panel/guideSession.ts`: `getActiveFile?` option; choosing attaches `activeFile` (path + available when file has ≥3 non-file graph nodes via `<repo>/<file>` snapshot check); `refreshActiveFile()` updates choosing after editor changes; `startFileTour(path)` normalizes and calls `startTour({ filePath })` (error `no-workspace` when no root); `generating.flowTitle` may be the file path; `retry`, `Cancel` previous state and `regenerateCurrentTour` preserve/recover file scope; `toErrorState` maps `file-not-tourable` with detail.
- `src/panel/LanternPanel.ts`: tracks the last focused workspace file editor (`activeTextEditor` + `onDidChangeActiveTextEditor`, relative path inside root), disposes the listener, passes `getActiveFile`, refreshes choosing; `tour-file` message route; static `openFileTour` creates/reveals the panel and runs or queues the file tour until the webview is ready; `open-file` behavior unchanged.
- `src/extension.ts` + `package.json`: command `lantern.tourFile` — `Lantern: Tour this file` — in Command Palette plus `editor/context` and `explorer/context` for files; resolves the workspace folder/relative path and calls `LanternPanel.openFileTour`; activation event added.
- `src/panel/states.ts` + debug state: copy for `file-not-tourable`.
- Webview: `ChoosingSurface` renders `Tour the file you're reading` + path when `activeFile?.available`, sent as `tour-file`; `StateSurfaces`/`App.tsx` wiring; `.file-tour-row`/`.file-tour-path` CSS using VS Code variables.
- Tests: context/prompt tests for file context; validator V13 tests; generator file-tour tests; `tests/fileTour.test.ts` GuideSession tests (active file + refresh, live scripted file tour persistence/reopen, not-tourable error without agent call, V13 repair retry + regenerate preserving file scope); SSR tests for the file row; smoke runner optional `LANTERN_SMOKE_FILE_TOUR=1` runs the real command on a real file.
- Docs/README/AGENTS/spec index fold-back including deferred backlog.

## Out of scope

- Role/layer tags per stop, data-contract/payload tracker lines, why-is-it-here boundary explainers (deferred follow-up), cross-language/framework idiom translation, syntax side-notes, deterministic entry-point discovery as proposal anchors, blast-radius preview, node glossary, module/folder read order.
- New tour state or separate surface for file tours (they reuse `touring`, questions, ask, teach-back, finish, stale detection and recent tours).
- Learning paths containing file tours.
- UI redesign or sidebar/panel hosting (deferred; recorded in `docs/05-build.md`).

## Contract delta

- `Tour.goalSource: "proposal" | "student" | "file"`; optional `Tour.scope: { kind: "file"; path: string }`.
- Validation V1–V13 (new V13 file scope).
- Error class `file-not-tourable`; copy `This file cannot be toured with the current code map.` with detail (`Only {n} symbols in {path}; a tour needs at least 3.` or `No symbols were found in {path}.`) and action `Choose another flow`.
- `ChoosingState.activeFile: { path, available } | null`; message `tour-file { filePath }`.
- Command `Lantern: Tour this file` (`lantern.tourFile`); choosing row `Tour the file you're reading` + path.
- No storage schema changes: file tours are ordinary `tours/<id>.json` records with optional `scope`; proposals, progress and teach-back are unchanged.

## Approach

- Keep file tours as normal `Tour` documents with additive metadata (`scope`, `goalSource: "file"`) so walking, persistence, teach-back and stale detection reuse the existing surface with zero new states.
- Ground the plan deterministically: extract the file's graph nodes and internal edges, list them with signatures and the real numbered source in a 32k context, and validate every stop against the same graph (V1–V4, V6, V13); reject files under 3 symbol nodes before spending an agent call.
- Both entry points resolve to one host operation: `GuideSession.startFileTour(path)`; the VS Code command finds the workspace folder/file, opens or reveals the panel, and the choosing row uses the tracked active file (which survives webview focus loss).
- Keep the UI addition minimal (one row + styles, existing `touring` surface) and hand visual polish/sidebar to the later design pass.

## Tasks

- [x] T1 Schema, messages, error copy and V13 validation with tests.
- [x] T2 File tour context builder, prompt and generator branch with tests.
- [x] T3 GuideSession file flows (active file, refresh, start, error, retry/regenerate) and panel active-file tracking.
- [x] T4 Command `lantern.tourFile` in palette/context menus and choosing row in React.
- [x] T5 Unit/SSR tests, build, live Extension Development Host smoke with a real file tour.
- [x] T6 Fold back docs, README, AGENTS, spec index and deferred backlog; mark verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: **22 files, 205 tests** green (up from 21 files / 193 tests): new `tests/fileTour.test.ts` (4 tests); context tests for `buildFileTourContext`/`buildFileTourPrompt`; validator V13 accept/reject; generator file-tour success + pre-agent rejection; SSR file row available/unavailable/absent.
- `npm run build` passes; host bundle **890.7 kB** (webview unchanged).
- Extension Development Host smoke on Trackly (`LANTERN_SMOKE_EXPECT=touring LANTERN_SMOKE_ASK=0 LANTERN_SMOKE_TEACH_BACK=0 LANTERN_SMOKE_FILE_TOUR=1`, persisted profile `/private/var/folders/_h/f4n5k0q12_d_5b9bpdtywx9m0000gn/T/opencode/lantern-host-m3`):
  - Existing tour walk, model/backend refresh, select-stop, question/answer, skip, open-in-file, finish/start over and learning path creation all passed (`LANTERN_SMOKE_TOUR_OK`, `LANTERN_PATH_OK`, `LANTERN_SMOKE_OK touring`).
  - The real `lantern.tourFile` command on `src/db/sqlite.ts` finished in **38,429 ms** as a 9-stop tour (`scope.path = src/db/sqlite.ts`, `goalSource = file`, every stop inside the file, code pane `src/db/sqlite.ts`), logged with `LANTERN_FILE_TOUR_OK`.
  - Not visually inspected: pixel-level file-row layout in Light/Dark/High Contrast and narrow widths (SSR + VS Code variables only); command palette/editor context menu wiring was exercised via `executeCommand("lantern.tourFile")`, not manual menu clicks.

## Findings

- When focus moves into the Lantern webview, `vscode.window.activeTextEditor` becomes undefined; tracking the last focused repo file in `LanternPanel` via `activeTextEditor` + `onDidChangeActiveTextEditor` (ignoring non-file schemes) keeps the choosing row on the file the student was reading.
- The choosing row is shown only when the tracked file has at least 3 non-`file` symbol nodes in the graph, matching the minimum valid tour length (3 stops); invoking the command on a smaller/unknown file instead yields the explanatory `file-not-tourable` error with the exact symbol count.
- The repair prompt carries the V13 message on the first retry (`stops[i]: node "…" is not in …`), and both explicit `Retry` after an invalid draft and `Regenerate tour` recover the file path (`lastRequest.filePath` or `tour.scope.path`).
- The smoke runner now accepts `LANTERN_SMOKE_FILE_TOUR=1`; after the learning-path check it opens the target file in a native editor and runs the command, waiting for a `touring` state whose `tour.scope.kind === "file"`. A real local OpenCode run on a 693-line file with 31 symbols produced a coherent 9-stop tour in ~38 s.

### Fold-back

- `docs/01-flow.md`: tab states wording (flow/goal/file), F1 choosing row, F2 generating subject, new F10 file tour, Errors `file-not-tourable`.
- `docs/02-model.md`: `Tour.goalSource` adds `"file"`, optional `Tour.scope`, validation V1–V13 and V13 rule, header implementation note.
- `docs/03-editor.md`: choosing surface row, UI copy Command palette (`Lantern: Tour this file`) and file tour row.
- `docs/04-agent.md`: file tour context builder/budget, prompt `filetour.md`, validation pipeline step 2 (V13), failure classes, timeout note, prompt files list (also adds `teachback.md`).
- `docs/05-build.md`: stack/layout V1–V13 + prompt files, manifest command/menus, M11 implemented section, acceptance checklist V1–V13, Deliberately later deferred backlog and lean-vs-enrichment note.
- `README.md`: status, feature list, diagram V1–V13 / `scope`, usage entry step, layout/spec ranges, docs list F0–F10 and V1–V13, testing coverage and smoke env, limitations, roadmap M11 + deferred backlog + design pass.
- `AGENTS.md`: current state M0–M6 + M9–M11 verified, file pointers (V1–V13, `filetour.md`, panel/active-file/command), deferred backlog, next step.
- `specs/README.md`: 0012 verified row and coverage map rows.
- No ADR needed: additive optional schema fields and a new command; no hard-to-reverse storage or provider commitment.
