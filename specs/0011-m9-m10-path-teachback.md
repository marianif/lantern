# 0011 — M9 learning path + M10 explain it back

Status: verified
Milestone: M9 + M10
Covers: `docs/01-flow.md` (F8 learning path, F9 explain it back, tab states), `docs/02-model.md` (LearningPath, TeachBackRecord, TourProgress.completed, storage), `docs/03-editor.md` (choosing paths, path state, TourComplete teach-back, UI copy), `docs/04-agent.md` (teach-back context/prompt/timeout), `docs/05-build.md` (M9/M10), `README.md`
Next step: done; M6b (Claude Code + Gemini CLI) remains pending until those CLIs are available.

## Goal

Join the two remaining high-value e-learning features in one increment:
1. **Learning path** — a persisted mini-course of 2–4 proposed flows ordered by real graph reachability, showing step status across tours, lazily generating each step's tour and tracking completion on the tour surface.
2. **Explain it back** — at TourComplete the student writes a 2–4 sentence explanation of the flow; the local guide evaluates it against a rubric grounded in the tour stops and real source excerpts (citing `path:line`), with retry on error, persistence and restoration.

## Scope

- `src/shared/schema.ts`: `TourProgress.completed?`; `LearningPath`, `LearningPathStep` (2–4 steps, optional `tourId`); `TeachBackRecord`.
- `src/storage/store.ts`: `normalizeProgress` preserves `completed`; `saveLearningPath`/`loadLearningPath`/`listLearningPaths` (`learningPaths/<id>.json`, newest first); `saveTeachBack`/`loadTeachBack` (`teachBacks/<tourId>.json`).
- `src/panel/learningPaths.ts`: pure `sortFlowsForLearningPath` (outgoing calls/references BFS up to depth 6 / 300 nodes between start nodes, mutual pairs keep proposal order, Kahn stable by index) and `buildLearningPath` (deduped? no — first 2–4 ordered flows, title `Main flows of this repository`, dependency-order goal, injected now/newId).
- `src/shared/messages.ts`: `LearningPathSummary`, `LearningPathContext`, `PathStepView`, `PathState`, `TeachBackBlock`; `ChoosingState.paths`; `TouringState.learningPath` + `teachBack`; `UiState` adds `path`; messages `create-path`, `open-path`, `start-path-step`, `teach-back`.
- `src/panel/guideSession.ts`:
  - Choosing includes `recentPaths`; `createLearningPath`, `openPath`, `startPathStep` (reuses existing tour if `step.tourId` loads, otherwise generates via `startTour` and saves `tourId`, then re-posts touring state so `learningPath` context is present).
  - Finish (`advanceAfterStop` on last stop) saves `completed: true`; restore/resume derive `finished = Boolean(progress.completed)`.
  - Touring state derives `learningPath` context by searching stored paths for the tour id; path steps are completed when the step tour progress has `completed: true`; path overview exposes active/completed state.
  - `submitTeachBack`: only at a finished tour; sets evaluating block, builds `buildTeachBackContext` + `buildTeachBackPrompt`, reuses the matching backend session when possible, timeout `TEACH_BACK_TIMEOUT_MS`, saves record, updates tour session; maps timeout/missing/error inline with response retained for `Retry`; `startOver` keeps stored teach-back but leaves the block out while not finished; reopening restores it.
- `src/agent/context.ts` + `prompts.ts` + `prompts/teachback.md` + `config.ts`: `TEACH_BACK_CONTEXT_BUDGET = 14_000`, `buildTeachBackContext` (tour, stops+why+relations, source excerpts up to 20 lines within budget, explanation capped 4,000), `buildTeachBackPrompt` (rubric + verdict + citations + gap + follow-up question), `TEACH_BACK_TIMEOUT_MS = 120_000`.
- `src/panel/LanternPanel.ts`: routes `create-path`, `open-path`, `start-path-step`, `teach-back`.
- Webview: `ChoosingSurface` (`Start a learning path` + `Learning paths` list with `Open path`), `PathSurface` (steps, statuses, `Start`/`Continue`/`Review`, `Learning path complete`, `Back to flows`), `TeachBackSection` on `TourComplete` (form, evaluating, error `Retry`, sanitized feedback with clickable `path:line` links, `Try again`), `Continue path` + path line when tour belongs to a path; handlers/App wiring; CSS using VS Code variables.
- Tests: pure learning path ordering/builder; teach-back context/prompt; storage round-trips; GuideSession M9 (create/start/complete/review/finish path) and M10 (only finished, evaluation, session reuse, persistence/reopen, timeout/retry); SSR for paths, path overview, Continue path, teach-back states; host smoke creates a real path and runs a real teach-back answer.
- Docs/README/AGENTS/spec index fold-back; cleanup of dropped M7/M8 notes in docs.

## Out of scope

- Agent-generated path ordering (deterministic graph reachability instead) and custom path titles/goals.
- Multiple saved path-specific progress files (derived from tour progress).
- Streaming teach-back feedback, cancel button for teach-back, multi-attempt history (latest record kept; `Try again` overwrites).
- Reintroducing map/timeline/practice features (M7/M8 dropped).

## Contract delta

- `TourProgress.completed?: boolean`.
- `LearningPath/ LearningPathStep` stored under `learningPaths/`; `TeachBackRecord` under `teachBacks/<tourId>.json`.
- `UiState` adds `path`; `ChoosingState.paths`; `TouringState.learningPath`, `TouringState.teachBack`.
- Webview messages `create-path`, `open-path`, `start-path-step`, `teach-back`.
- UI copy: `Start a learning path`, `Walk {n} flows in order, then explain them back.`, `Learning paths`, `Open path`, `Learning path`, `Back to flows`, `Completed`, `Next up`, `Upcoming`, `Review`, `Start`, `Continue`, `Learning path complete`, `Learning path · Step {i} of {n}: {title}`, `Continue path`, `Explain it back`, `In 2–3 sentences: what does this flow do, in what order, and why does each step matter?`, placeholder `Write how this flow works in your own words…`, `Submit explanation`, `The guide is reading your explanation…`, `Retry`, `Try again`, `The guide could not review the explanation.`.

## Approach

- Path ordering is deterministic and graph-driven, no agent cost: outgoing flow edges only (calls/references), reachability BFS bounded, stable Kahn topological sort; cycles keep proposal order. Path steps are flows; tours are generated lazily on step start so opening a path is instant and old caches work.
- Completion is a single boolean on tour progress (`completed`), set when finishing the last stop and cleared by `Start over`; path state reads it per step and allows `Review` (resume finished tour) or `Start`/`Continue` (resume or generate).
- Teach-back is a separate end-of-tour evaluator call, not a modification of the tour: full tour metadata + real excerpts + student text go to the active backend; feedback is stored apart from progress in `teachBacks/` so `Start over` does not erase evidence, and markdown is sanitized/clickable through the same `renderAnswerMarkdown` pipeline as ask.
- Error handling reuses `AgentError` classes (`agent-missing` → `The guide is not installed or not on PATH.`, timeout → `The guide is not responding.`, other → `The guide could not review the explanation.` with detail) and preserves the response for `Retry`.

## Verification

- `npm run typecheck` passes.
- `npm test`: **21 files, 193 tests** green (up from 178). New `tests/learningPaths.test.ts` (4 tests: reachability order, no-graph order, 2–4 cap/injected id/time/shape, null when <2 flows); context test for `buildTeachBackContext` and prompt template; storage round-trip for learning paths/teach-back; GuideSession M9 tests (create from choosing, lazy step generation and `tourId`, finish marks completed, path overview active/completed, review resumes finished tour, next step context, complete when all done); GuideSession M10 tests (ignored before finish, evaluation persistence + session reuse + prompt/content + restore on reopen, timeout mapping and retry); SSR tests for choosing path affordances, `PathSurface`, `Continue path`, teach-back form/evaluating/error/feedback sanitization.
- `npm run build` passes; host bundle 880.1 kB.
- Extension Development Host smoke on Trackly (persisted OpenCode profile, real 9-stop tour, `LANTERN_SMOKE_ASK=0`):
  - At TourComplete, real teach-back submission took **4,098 ms** and returned feedback starting `**Almost there** ...` citing `src/db/sqlite.ts:32-42` and `readAll`; `LANTERN_TEACH_BACK_OK` (state `finished: true`, `evaluating: false`, feedback non-empty).
  - After `Start over`, `choose-another-flow` showed cached choosing flows with `paths`; `create-path` returned `LANTERN_PATH_OK` with path title `Main flows of this repository`, 4 steps (`Boot the app from the saved database` active, then 3 upcoming) from the cached proposals.
  - Existing smoke checks still pass (model/backend refresh, select-stop, question/continue, skip, open-in-file, finish/start over); `LANTERN_SMOKE_OK touring`.
  - Not visually inspected: pixel-level path/teach-back layouts and themes (SSR structure covered; CSS uses VS Code variables). Real path step generation on Trackly remains covered by unit tests with scripted agents; smoke validated path creation and teach-back live.

## Findings

- `startTour` now returns the generated `Tour | undefined`; `startPathStep` uses it to record `tourId` on the stored step and re-posts touring state after saving (the first post happened before the step knew its tour, so `learningPath` context would otherwise be null). Existing callers ignore the return value.
- Restoring a completed tour now enters `finished` immediately (`progress.completed`), so reopening a `Review` step shows TourComplete/teach-back rather than an artificial unfinished last stop. `Start over` clears `completed` and `finished`.
- The smoke profile had a completed tour from an earlier failed run; smoke now resets a finished restored tour with `start-over` before walking, and uses the message `{ type: "start-over" }` (not an action) — caught while verifying M9/M10.
- Feedback rendering reuses `renderAnswerMarkdown` and the same delegated `.lantern-code-ref` click handler as ask, so cited `path:line` references open the native editor; raw HTML in feedback is escaped by markdown-it (`html:false`).
- Store list order is newest-first by ISO `createdAt`; paths are capped to the latest 5 in choosing summaries, with steps capped at 4 by the builder. Path titles/goals are deterministic; no agent calls are added to path creation or normal stop walking.
- `teachBack` in TouringState is only emitted when `finished`; persisted records are loaded on reopen. Runtime errors are kept in memory and not persisted, preserving the last successful feedback record.

### Fold-back

- `docs/01-flow.md`: tab states add `path`; F8 learning path flow; F9 explain-it-back flow; F3 finish includes teach-back/path context.
- `docs/02-model.md`: LearningPath/LearningPathStep/TeachBackRecord entities, TourProgress completed, storage layout and write notes.
- `docs/03-editor.md`: choosing path affordances and learning paths list, `PathSurface`, TourComplete teach-back section and path continue button, UI copy rows, accessibility notes.
- `docs/04-agent.md`: teach-back context builder/prompt/timeout/session behavior and error mapping.
- `docs/05-build.md`: mark dropped M7/M8 notes, update M9/M10 with implemented behavior and exit results; remove stale timeline wording.
- `README.md`: status, features (learning path + explain it back), usage, docs list F0–F9, architecture/testing, limitations, roadmap (M7/M8 dropped, M9/M10 done).
- `AGENTS.md`: current state M0–M6 + M9/M10 verified, M7/M8 dropped, M6b pending; file pointers.
- `specs/README.md`: 0011 verified, pending M8/M9/M10 rows collapsed, coverage map rows.
- No ADR needed; additive schema/storage plus deterministic UI flows.