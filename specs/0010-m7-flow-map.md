# 0010 — M7 flow map

Status: verified
Milestone: M7
Covers: `docs/01-flow.md` (F3 walk + question), `docs/02-model.md` (TourProgress answers chosenNodeId), `docs/03-editor.md` (flow map, map question, UI copy, accessibility), `docs/05-build.md` (M7)
Next step: done; M8 practice in the real editor is next (M6b Claude Code + Gemini CLI remain pending).

## Goal

Make the tour route a real flow map: nodes for the stops connected by labelled Trail edges (including declared conceptual jumps), with visited/current/upcoming states, keyboard-accessible navigation, theme-only styling. Offer the prediction question as "pick the next stop on the map": candidate nodes are real graph neighbors, and the correct answer is deterministically the next tour stop.

## Scope

- `src/shared/schema.ts`: `questionAnswerSchema` gains optional `chosenNodeId`.
- `src/shared/messages.ts`: `NextStopCandidate`, `NextStopMap`; `QuestionBlock` gains optional `map` and `chosenNodeId`; webview message `answer-question-node`.
- `src/panel/guideSession.ts`: `buildNextStopMap(tour, stopIndex)` (correct next stop + up to 3 distinct graph neighbors, sorted by name, null when fewer than 2 candidates); `buildQuestion` attaches the map and `chosenNodeId`; `answerQuestionNode(nodeId)` records correct with `chosenIndex = correctIndex` or wrong with `chosenIndex = -1, chosenNodeId`.
- `src/panel/LanternPanel.ts`: route `answer-question-node`.
- Webview: `FlowMap` component replacing the flat timeline nav (nodes with index + title, visited/current/upcoming, arrow edges with relation labels, dashed conceptual edges, jump note in tooltip + sr-only, click jumps); `QuestionBlockView` renders the candidate map buttons instead of the radio list when `question.map` exists, marks correct/wrong nodes after answering; handlers `onAnswerNode`.
- CSS for flow map, edges, states, candidate map.
- Tests: GuideSession map building and node answers (correct/wrong/out-of-range/answered), SSR flow map states/edges/conceptual, map question before/after answer, storage round-trip `chosenNodeId`, host smoke update for new DOM state labels if needed.
- Docs/README updates at fold-back.

## Out of scope

- New schema questions from the agent (candidate nodes are derived deterministically from existing tour + graph snapshot; existing tours get the map question automatically).
- Changing question prompts/validation rules.
- A free-form draggable/wrapped graph layout or showing non-tour neighbor nodes on the main flow map.
- E-learning M8–M10.

## Contract delta

- `TourProgress.answers[stop]` may include `chosenNodeId` for a wrong map answer.
- `QuestionBlock` may include `map: { fromLabel, candidates: [{nodeId,name,path,span}], correctNodeId }` and `chosenNodeId`.
- Webview → host message `answer-question-node`.
- Touring header strip is now `Flow map` (`nav aria-label="Flow map"`, buttons `flow-node`), replacing the flat timeline classes.

## Approach

- Main flow map: each stop is a button with the stop's order and title; between consecutive stops an edge shows the relation label from the next stop's `relationFromPrevious` (`conceptual jump` gets a dashed edge and its `jumpNote` as tooltip/sr-only). State classes mirror the timeline (current accent, visited filled, upcoming dimmed) and `aria-current="step"`.
- Map question: candidates are the next tour stop plus up to three deduplicated graph neighbors (calls/references) of the current stop, excluding current/previous/visited nodes and same-name duplicates; sorted by symbol name so the correct node is not always first. Correctness is node id equality with the next tour stop, not a guess from labels.
- Existing text-option questions keep working; when a map is available the map is the question input. Answers record the original `correctIndex` when right so existing progress consumers keep working.

## Tasks

- [x] T1 — Schema/messages + GuideSession map building, node answer, panel routing.
- [x] T2 — Webview FlowMap, map question, handlers, CSS.
- [x] T3 — Tests (GuideSession, storage, SSR) and smoke update.
- [x] T4 — Validate, fold back docs, set verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: 20 files, **182 tests** green (up from 178). New GuideSession M7 tests cover candidate map building (correct next stop + sorted graph neighbors, 2–4 candidates), ignored unknown node ids, wrong map answer (`chosenIndex: -1`, `chosenNodeId`, persisted in progress), correct map answer (`chosenIndex: correctIndex`), no double answer after answering, Continue after answer. New SSR tests cover flow-map node states/edges/labels/conceptual jump and the map question pending/wrong/correct states, plus `aria-label="Flow map"` and `Change backend`.
- `npm run build` passes; host bundle 866.2 kB.
- Extension Development Host smoke on Trackly (persisted OpenCode profile, real tour, `LANTERN_SMOKE_ASK=0` for this run):
  - Tour restored at stop 0, model/backend refresh checks still pass.
  - Next opened the prediction question; `LANTERN_MAP_QUESTION` logged `from: "open"`, candidates `adjustWalletBalance`, `clearDatabase`, `clearSubscription`, `migrate`, `correctNodeId: "src/db/sqlite.ts#migrate"`.
  - `answer-question-node` with the correct node produced `answered: true, correct: true` (`LANTERN_MAP_ANSWER_OK`); Continue advanced to stop 1; skip/logout flow, open-in-file, finish/start over all still pass; `LANTERN_SMOKE_OK touring`.
  - Not visually inspected in a screenshot: pixel layout of the flow map at narrow widths / Light-Dark-High Contrast themes (structure and classes covered by SSR tests; CSS uses only VS Code theme variables).

## Findings

Append-only while `doing`.

- Flow map replaces the flat timeline in the touring header strip; `FlowMap.tsx` reuses relation labels (exported from the same module) for edges. Upcoming stops get a dashed border and outlined index, visited get filled index, current gets accent border/ring + filled index + `aria-current="step"`, so state is never color-only.
- Map candidates are derived host-side from the existing tour + graph snapshot, so old tours get map questions without migration or new agent output: correct node = `tour.stops[i+1].nodeId`; distractors = distinct-name neighbors (`calls`/`references`, both directions) of the current stop excluding current/visited/next, capped at 3; sorted by name; map omitted when fewer than 2 candidates (UI falls back to text options).
- Correct map answers store the original `correctIndex` so existing answered-state rendering and progress consumers stay compatible; wrong map answers store `chosenIndex: -1` + `chosenNodeId`. The schema change is additive (`chosenNodeId` optional on `questionAnswerSchema`).
- The question's original `options` remain untouched in the QuestionBlock for fallback rendering; when `question.map` is present the webview renders candidate map buttons instead of the text option list.

### Fold-back

- `docs/01-flow.md`: F3 step 2 flow map; question block map candidates, grading, `chosenNodeId`.
- `docs/02-model.md`: TourProgress answers `chosenNodeId` and `chosenIndex: -1` semantics.
- `docs/03-editor.md`: flow map section, question block map/fallback, accessibility, UI copy rows (`Flow map`, `Pick the next stop on the map from {name}`), anatomy diagram.
- `docs/05-build.md`: M7 remains the planned milestone text (implementation matches exit).
- `README.md`: status, features (flow map + map question), usage walk, specs count, testing, roadmap M7 done.
- `AGENTS.md`: current state M0–M7 verified, next M8.
- `specs/README.md`: 0010 verified and coverage map rows.
- No ADR needed; additive contract change.
