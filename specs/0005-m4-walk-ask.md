# 0005 — M4 walk and ask

Status: verified
Milestone: M4
Covers: `docs/01-flow.md` (F3–F6, Errors), `docs/03-editor.md` (touring panes, question, ask, finish, accessibility, UI copy), `docs/05-build.md` (M4, acceptance checklist)
Next step: done; all MVP specs are verified. Next: manual MVP test on Trackly; fix any bugs that emerge.

## Goal

Finish the MVP walking experience: real code with Shiki highlighting in the code pane, the full guide pane (why, relation, neighbors), prediction questions with persisted feedback, the ask conversation with OpenCode, finish/restart, the stale banner, and the remaining error/accessibility behaviors.

## Scope

- `src/shared/messages.ts`: `TouringState` now carries `visited`, `code`, `neighbors`, `question`, `messages`, `asking`, `finished`, `stale`; new webview messages `back`, `next`, `answer-question`, `skip-question`, `continue-question`, `start-over`, `ask`, `stop-ask`, `open-in-file`.
- `src/panel/guideSession.ts`: code loading (`lines` content without the trailing empty segment), neighbors from the snapshot with tour stop mapping, question state and answer/skip/continue, Back/Next/Finish, Start over, selectStop, restore of the current tour and progress on `check()`, stale check (graph stamp + node existence + file/span bounds), Ignore / Regenerate tour, in-memory ask messages anchored to stop, ask via OpenCode with session continuation, Stop ask, inline timeout/error messages with Retry data.
- `src/tours/generate.ts`: optional `goalSource` on `TourRequest` so stale regeneration preserves the original source.
- `src/panel/LanternPanel.ts`: CSP `style-src` allows inline style attributes for Shiki token colors; routes the new messages; `openInFile` validates workspace-relative paths, opens the native editor beside the Lantern tab with the span range selected and revealed.
- Webview: `codeWindow.ts` (span parse + ±8 context window / expanded), `highlight.ts` (Shiki core + JavaScript regex engine + explicit two themes and language modules; light/dark mapping from VS Code theme kind), `markdown.ts` (markdown-it sanitized rendering, raw HTML disabled, `path:line` links), `components/CodePane.tsx`, `components/TouringSurface.tsx` (header, stale banner, timeline, code pane, guide pane, question block, ask conversation/composer, footer, finish), `components/StateSurfaces.tsx` (new handlers), `App.tsx` (new messages), `styles.css` (two-pane grid, guide/code, question, ask, finish, stale, responsive stack under 820px, sr-only).
- Tests: M4 GuideSession flows (code/neighbors/questions/back/skip/restore/stale/regenerate/ask), SSR TouringSurface states, code window, markdown sanitization, Shiki highlighting; host smoke with real native editor, questions, skip, ask, finish/start over.

## Out of scope

- Packaging as `.vsix` (optional, not required for the MVP test in the Extension Development Host).
- Persisting ask conversations (they stay in memory for the tab session per `docs/01-flow.md` F4.4).
- Token streaming (not available through `--format json`, see 0001).
- New UI beyond the copy listed in `docs/03-editor.md`.

## Contract delta

- `docs/03-editor.md`: added the two new fallback copies used by the implementation — `Code unavailable.` (code pane when the file cannot be read) and `OpenCode returned an empty answer.` (ask answer empty); Backed by now says copy lives in `webview/src` + `src/panel/states.ts`.
- `TouringState` shape changed in `src/shared/messages.ts` (see Scope); `docs/02-model.md` data contract (Tour/Stop/Progress) is unchanged.
- `docs/05-build.md` acceptance checklist remains for the manual Trackly test (visual theme/contrast and responsive checks are verified by CSS/SSR/host state, not by screenshots in the automated run).

## Approach

- Host is the owner of question gating, navigation, progress, stale state and ask messages; the webview renders `TouringState` and posts intent messages. Every state change goes through `GuideSession` and is persisted via `LanternStore` (progress/current tour), except ask messages.
- Question flow: `next()` opens the question block when the current stop has a question without an answer; an answer is recorded as `{chosenIndex, correct}`; `continue-question` advances (or finishes if on the last stop); `skip-question` records `{chosenIndex: -1, correct: false, skipped: true}` and advances immediately; direct timeline jumps never gate on questions.
- Finish: `next()` on the last stop sets `finished: true`; the finish surface offers Start over (resets progress/visited/answers/currentStop, keeps messages), Choose another flow, Open last file.
- Stale: `computeStale(tour)` checks graph stamp equality, node/path resolution and every stop file/span bound (`text.split('\n').length`); banner shown unless the tour id is ignored for this tab session; Regenerate tour reuses the current first stop/title/goal and preserves `goalSource`, replaces the tour on success, resets progress, and shows error surfaces on failure.
- Restore: `check()` looks up `store.getCurrentTourId()`; if the tour exists, restores it at the saved progress stop instead of proposing flows. Existing M1 tests without a store/agent keep the placeholder path.
- Code pane: Shiki is built from `shiki/core`, explicit language modules, `github-light`/`github-dark` themes and the JavaScript regex engine (one bundle, no runtime wasm fetch, CSP-safe); inline token colors need `style-src 'unsafe-inline'` in the webview CSP. Code window is computed in a pure helper (`computeCodeWindow`): span ±8 lines, `⋯ {n} lines` omitted rows, expanded shows the whole file; highlighted span lines are scrolled into view.
- Ask: `buildAskContext` + `buildAskPrompt` → `collectRun` with the tour's `openCodeSessionId` (if any), `ASK_TIMEOUT_MS`; the user message and `asking` state post before awaiting; answers append as sanitized markdown; errors append an inline error message with the question for Retry; `stop-ask` aborts and clears the waiting state without an error message; a second ask is ignored while one is pending.
- Markdown: markdown-it with `html: false`, `linkify: false`, `breaks: true`; `renderAnswerMarkdown` splits rendered HTML into tags/text segments and wraps `path:line` occurrences in `<a class="lantern-code-ref" data-path data-line data-end-line>`; clicks on those links in the conversation post `open-in-file` with the derived span.
- Tests include pure helpers plus SSR rendering of every TouringSurface state; host smoke runs in the Extension Development Host on Trackly.

## Tasks

- [x] T1 — Shared message types, GuideSession M4 state/navigation/questions/ask/stale/restore/open-in-file host support, Panel routing/CSP/openInFile, generate `goalSource`.
- [x] T2 — Webview code pane (Shiki, window/ellipsis, highlight, scroll, Open in file), guide pane, question block, ask conversation/composer, finish, stale banner, handlers, App, CSS responsive/accessibility.
- [x] T3 — Unit/SSR tests: GuideSession M4, TouringSurface, code window, markdown, Shiki; update existing tests.
- [x] T4 — Validate: typecheck, tests, build; Extension Development Host smoke on Trackly (restore from persisted tour): select-stop, Next/question/answer/continue, skip, open-in-file native selection, real ask, finish/start over.
- [x] T5 — Fold back copy/backed-by updates; set verified; update index/status; commit.

## Verification

- `npm run typecheck`, `npm test`, `npm run build` pass.
- GuideSession: code lines/neighbors mapped to stop indices; Next opens a question without advancing; answer recorded correctly (wrong vs right); Continue advances; Skip records skipped and advances; Back/selectStop; finish and start over reset progress; reopen restores current tour at saved stop without calling the agent; stale on stamp mismatch and out-of-bounds span; Ignore hides banner; Regenerate replaces tour; ask builds context, posts asking + user message, appends answer with session continuation, maps timeout/error to inline messages with Retry data, blocks a second ask and Stop cancels without an error.
- SSR: TouringSurface renders header/timeline/guide/code window/ellipsis/highlighted lines/footer; None and relation/jumpNote cases; 6-item neighbor cap with `and N more`; pending/answered question feedback (correct and not quite); ask messages/sanitized markdown/code links/error Retry/composer; thinking indicator + Stop + disabled input; stale banner; finish actions; code unavailable.
- Helpers: `computeCodeWindow` default/expanded/clamped; `renderAnswerMarkdown` escapes HTML/script/javascript links, renders markdown and code references; Shiki `highlightLines` returns colored tokens for light and dark and falls back for unknown extensions.
- Extension Development Host on Trackly (M4 smoke, persisted temp profile from the M3 run):
  - Reopened the guide: restored the 9-stop tour `Boot from saved database into typed store` at `currentStop: 1`, `visited: [1]` (no agent call for restore).
  - `TouringState`: code path `src/db/sqlite.ts` with 692 lines, incoming neighbor 1, outgoing 0, not stale, not finished.
  - select-stop 1 → 0: state currentStop/code path updated; Next opened question `Where do we go next?` with options `["readAll","migrate","hydrateAll"]`; answered with the correct index; `Continue` advanced to stop 1; Next + Skip advanced to stop 2 (state logged `LANTERN_SKIP_OK currentStop=2`).
  - Open in file for `src/db/sqlite.ts` span `L298-L300`: native editor opened beside, selection start line 297 / end 299 (zero-based), Lantern tab still present (`LANTERN_OPEN_IN_FILE_OK`, `LANTERN_SMOKE_OK touring`).
  - Ask to the real local OpenCode: `LANTERN_ASK_OK` in 7,051 ms; messages contained the `you` message and an `openCode` markdown answer anchored to stop title `Repo's read entry point` (answer cited `src/db/sqlite.ts:...`); `asking` cleared.
  - Finish: jump to last stop + Next → `finished: true`; Start over → `finished: false`, `currentStop: 0`, `visited: []`.
- `git status` clean after the fold-back commit (only the user's untracked `.vscode/settings.json` remains); spec verified; index updated.

## Findings

Append-only while `doing`.

### Implementation

- Host `src/panel/guideSession.ts`: tour session fields (`tour`, `currentStop`, `progress`, `pendingQuestionStop`, `finished`, `askMessages`, `asking`, `askAbort`, `tourStale`, `ignoredStaleTourIds`); `makeTouringState()` loads code lines from disk (`text.endsWith("\n")` strips the trailing empty segment), builds incoming/outgoing neighbor refs from `neighbors(snapshot, stop.nodeId, { direction: "both" })` with `stopIndex` when the neighbor node is a tour stop, builds `QuestionBlock` from the pending stop + stored answer, copies messages and asking/finished/stale flags; `postTouring()` posts it. `normalizeProgress` clamps restored progress to valid stops/orders.
- Restore on `check()`: after `trail.status` reports a graph, `store.getCurrentTourId()` + `store.loadTour()` restore the saved tour at `progress.currentStop` before proposing; a fresh store still goes proposing → proposals. This makes `Lantern: Open guide` reopen the current tour at its saved stop (F6.1) and also means the host smoke with the reused temp profile restores the M3 tour.
- Navigation: `next()` opens the question block instead of advancing while a question is unanswered; `answerQuestion` records `{chosenIndex, correct}` (ignores repeated answers/out-of-range indexes); `continueAfterQuestion` advances only when answered and not skipped; `skipQuestion` records `{chosenIndex: -1, correct: false, skipped: true}` and advances; `back()` stops at 0; `selectStop` allows direct jumps even over unanswered questions, clears the pending question, and records visited; `goToStop` keeps visited sorted/unique and persists `currentStop/visited/answers`; `next()` on the last stop sets `finished`; `startOver()` resets `{currentStop:0, visited:[], answers:{}}`, clears the question and finished, keeps messages.
- Stale: `computeStale(tour)` returns true on graph stamp mismatch, missing node or path mismatch, unparseable span, missing file, or span outside `text.split('\n').length`; checked on restore/enter/resume and on regeneration; `Ignore` adds the tour id to `ignoredStaleTourIds`; `Regenerate tour` builds a flow from the current tour's first stop/title/goal and passes `goalSource` to `generateTour` (new optional field in `TourRequest`, default preserved), shows `generating`, replaces tour/progress/current id on success, and maps failures to error surfaces.
- Ask: messages are `{id, role: "you" | "openCode" | "error", stopIndex, stopTitle, text, detail?, question?}` in memory; user message + `asking` post before the run; `collectRun` gets `sessionId: tour.openCodeSessionId` (updated + tour saved if OpenCode returns a new session id), `timeoutMs: ASK_TIMEOUT_MS`, title `Lantern — ask`; `AgentError` timeout → `OpenCode is not responding.`, other AgentError → `OpenCode could not complete the request.` with detail; unexpected errors also produce the second form; `stopAsk()` aborts and posts asking cleared; a second ask returns immediately while pending.
- Host `LanternPanel`: CSP `style-src ${webview.cspSource} 'unsafe-inline'` (Shiki token colors); message routes for `back`, `next`, `answer-question`, `skip-question`, `continue-question`, `start-over`, `ask`, `stop-ask`, `open-in-file`; `openInFile(relativePath, span)` rejects paths outside root, opens the document in `ViewColumn.Beside` (Lantern tab stays open), selects the 1-based span lines (zero-based `Range`), reveals it; failures go to the output channel.
- Webview code pane: `codeWindow.ts` (`computeCodeWindow`: ±8 lines, clamped, expanded whole file, returns above/below counts and clamped highlight range); `highlight.ts` uses `createHighlighterCore` from `shiki/core` + `createJavaScriptRegexEngine` + explicit `github-light`/`github-dark` theme modules and 22 language modules (typescript, tsx, javascript, jsx, json, swift, bash, python, markdown, go, java, kotlin, php, css, html, sql, yaml, ruby, rust, c, cpp, csharp), maps extensions, falls back to plain tokens; `CodePane.tsx` renders header (path, `Show more context`/`Show less context`, `Open in file`), lines with real 1-based numbers, `⋯ {n} lines` rows, highlighted span lines (`data-line`, `code-line highlighted`), `aria-label="Code of {name}, {path}, lines {start}–{end}"`, scrolls the span start into view on stop change, observes `document.body` theme class for light/dark switching. Static fallback (no tokens yet) shows plain line text so SSR tests work without running effects.
- Bundle size: importing full `shiki` produced a 10.0 MB JS bundle; moving to `shiki/core` + explicit modules reduced it to **2,925.65 kB (446.19 kB gzip)** plus CSS 14.37 kB; host bundle 840.1 kB (zod + prompt text). No code splitting, so the single nonce'd module script stays CSP-safe.
- Webview markdown: `markdown.ts` uses markdown-it (`html:false, linkify:false, breaks:true`), then splits the rendered HTML on tags and wraps `path:line(-End)?` in text segments with `<a class="lantern-code-ref" data-path data-line data-end-line>`; raw HTML is escaped by markdown-it and `javascript:` links are rejected by markdown-it. The conversation delegates clicks on `.lantern-code-ref` and posts `open-in-file` with `Lline-Lend`.
- Webview TouringSurface: full anatomy with header, stale banner, timeline (`aria-current`, visited/current/upcoming), code pane + guide pane grid, `Why we are here`, `Where we came from` (badge + previous stop link + jumpNote), `Who calls it` / `What it calls` (max 6 + `and {n} more`, `None`), question block (`radiogroup`, arrow keys, focus first option on open / Continue after answer, feedback `Correct`/`Not quite`, explanation, `Skip question`/`Continue`), ask conversation + composer fixed at bottom of guide pane (Enter/Cmd/Ctrl+Enter send, Shift+Enter newline, `Send`/`Stop`, waiting indicator, Retry on error), footer Back/Next/Finish tour, finish state with `Tour complete`, `{n} stops`, `Start over`, `Choose another flow`, `Open last file`, window Alt+Left/Right shortcuts ignoring inputs/textareas, sr-only live announcements. Responsive CSS stacks the panes under 820px and keeps header/timeline/footer fixed; only VS Code theme variables and no decorative shadows/gradients.
- Tests: 17 vitest files, **152 tests green**: new `guideM4.test.ts` (10 tests: touring state code/neighbors, Next/question/answer/continue/skip/finish/start over, correct answer, selectStop/Back, reopen restore, stale/ignore/regenerate, out-of-bounds span stale, ask success + session/context, timeout/error inline messages, second ask blocked + Stop cancels), `codeWindow.test.ts` (code window/span/markdown escaping & code refs), `highlight.test.ts` (Shiki tokens light/dark/fallback), rewritten `webviewStates.test.tsx` (19 tests incl. all TouringSurface states), existing suites all pass. `npm run typecheck`, `npm run test`, `npm run build` pass.

### Extension Development Host smoke on Trackly (M4)

Ran `tests/host/smoke.cjs` with `LANTERN_SMOKE_EXPECT=touring` using the persisted temp profile from the M3 run (real saved tour + progress restored; real local OpenCode for ask):

- Restore: state `touring` with tour `Boot from saved database into typed store` (9 stops), `currentStop: 1`, `visited: [1]`, `code.path = src/db/sqlite.ts`, `code.lines.length = 692`, incoming neighbors 1, outgoing 0, `stale: false`, `finished: false` → proves F6.1 restore across VS Code process restarts.
- `select-stop` 1 → 0 updated currentStop and code path; Next opened the question block (`Where do we go next?`, options `readAll`, `migrate`, `hydrateAll`); answering with `correctIndex` produced `answered: true, correct: true`; `continue-question` advanced to stop 1; Next + `skip-question` advanced to stop 2 (`LANTERN_SKIP_OK currentStop=2`).
- `open-in-file` on stop `src/db/sqlite.ts` `L298-L300`: native editor became active with selection start line 297 / end 299 (zero-based), document path matched; Lantern tab remained open in the tab groups (`LANTERN_OPEN_IN_FILE_OK`).
- Ask via real OpenCode: `LANTERN_ASK_OK` after 7,051 ms; `messages` ended with the `you` question and an `openCode` answer anchored to stop title `Repo's read entry point` (answer referenced `src/db/sqlite.ts:...`), `asking` cleared; tour and progress untouched.
- Finish: jump to last stop + Next → `finished: true`; `start-over` → `finished: false`, `currentStop: 0`, `visited: []` (`LANTERN_FINISH_OK`, `LANTERN_START_OVER_OK`, `LANTERN_SMOKE_OK touring`).
- Not covered by the automated host run: pixel-level Light/Dark/High Contrast appearance and responsive stacking below 820px (implemented with VS Code theme variables, Shiki light/dark mapping, and the `@media (max-width: 819px)` stack rule; structure is covered by SSR tests). Manual MVP test on Trackly is the next step.

### Fold-back

- `docs/03-editor.md`: Backed by points to the implemented webview/panel files; UI copy adds `Code unavailable.` and `OpenCode returned an empty answer.`.
- `README.md`, `AGENTS.md`, `specs/README.md`: M4 verified, MVP implementation complete, all specs verified; next step manual MVP test on Trackly.
- No ADR needed.
