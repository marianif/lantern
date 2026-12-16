# 0014 — M13 Spaced review (Review due)

Status: verified
Milestone: M13
Covers: `docs/01-flow.md` (F11 Review due), `docs/02-model.md` (ReviewItem, reviews.json, Tour.goalSource `review`), `docs/03-editor.md` (choosing review row, review finish), `docs/04-agent.md` (none: no agent call), `docs/05-build.md` (M13), `README.md`, `AGENTS.md`
Next step: done; deferred backlog (idiom translator, syntax side-notes, entry-point discovery, structured role tags, blast radius, glossary, module read order, Socratic mode, notes/summary) and UI redesign/sidebar remain; M6b stays pending.

## Goal

Turn missed questions into spaced retrieval practice: questions answered incorrectly or skipped in a flow/file tour are scheduled for a later mini-tour (`Review due`), where correct answers widen the interval (1, 3, 7, 16, 35 days) and mistakes/skips reset it. Host-first: pure schedule + storage + GuideSession; UI only a small row in `choosing` and hiding inapplicable finish actions in review.

## Scope

- `src/shared/schema.ts`: `ReviewItem`/`reviewItemSchema` (`id`, `tourId`, `stopIndex`, `nodeId`, `box`, `dueAt`, `lapses`, `createdAt`, `lastReviewedAt?`, `lastResult?: "correct" | "incorrect" | "skipped"`); `Tour.goalSource` adds `"review"`.
- `src/review/schedule.ts`: pure spaced-repetition math — `REVIEW_INTERVALS_DAYS = [1, 3, 7, 16, 35]`, `REVIEW_MAX_ITEMS = 3`, `reviewItemId(tourId, stopIndex)`, `reviewDueAt(now, box)`, `recordReviewMiss`, `recordReviewAnswer`, `isReviewDue`, `dueReviewItems` (sorted oldest due first, stable tie-break).
- `src/storage/store.ts`: `loadReviewItems()` (per-entry safe parse; malformed entries skipped), `saveReviewItem(item)` (upsert by id into `reviews.json`).
- `src/shared/messages.ts`: `ChoosingState.reviewDue?: number`; `TouringState.review?: boolean`; webview message `start-review`.
- `src/panel/guideSession.ts`: `now?` option (tests inject clock); `showChoosing` attaches `reviewDue` from due valid candidates and clears active review when leaving it; `answerQuestion`/`skipQuestion` enqueue non-review misses/skips (correct answers do not) and update review outcomes during review; `startReview()` builds an in-memory synthetic Tour (`id: review-…`, title `Review due`, `goalSource: "review"`, up to 3 due stops from stored tours, distinct `nodeId`, reusing each stop's title/why/path/span/question/name/kind, conceptual transitions with `jumpNote: Review from "{source tour title}"`, first relation null); review tours are never saved to `tours/`, never change `currentTourId`, never write progress; teach-back/start-over/regenerate are disabled in review; leaving via `Choose another flow` returns to choosing and recomputes `reviewDue`.
- `src/panel/LanternPanel.ts`: route `start-review` to `session.startReview()`.
- Webview (minimal): `ChoosingSurface` row when `reviewDue > 0` — button `Review due` + muted `{n} missed question(s) from past tours`; `TouringSurface`/`TourComplete`: review finish hides `Start over` and `Explain it back`, makes `Choose another flow` primary; pluralized `{n} stop(s)`; `App.tsx`/`StateHandlers` wiring; small `.review-row` style.
- Tests: schedule/storage unit tests; GuideSession review tests (enqueue wrong/skip not correct; 1-day due; choosing count; 3-item cap and ordering; ephemeral tour shape and no persistence; review correct widens to +3 days, skip resets and increments lapses, finish, no teach-back/start-over, choose another flow updates due count); SSR tests for review row and review finish.
- Docs/README/AGENTS/spec index fold-back.

## Out of scope

- Scheduling correct first-time answers, or leaning back on teach-back prose gaps (only prediction questions missed/skipped are queued).
- Agent calls or LLM-generated review tours; review tours are deterministic composites of stored stops.
- Persisting/resuming a review session across reloads (schedules persist per answer; due items remain/advance accordingly), new commands, or a dedicated review screen.
- UI redesign; structured role/contract fields; other backlog items.

## Contract delta

- `ReviewItem` persisted in `repos/<repoKey>/reviews.json` (array).
- `Tour.goalSource` adds `"review"` (ephemeral review tours only; never stored).
- `ChoosingState.reviewDue?: number`; `TouringState.review?: boolean`; message `start-review`.
- Copy: `Review due`, `{n} missed question(s) from past tours`; review finish hides `Start over` and `Explain it back`; `{n} stop` for 1 stop (otherwise `{n} stops`).
- Schedule: miss/skip → due +1 day, box 0, lapses+1; correct review → box+1 (cap 4), due +interval (3/7/16/35/35 days), lapses unchanged; incorrect/skip review → box 0, due +1 day, lapses+1. Up to 3 due items per review (distinct nodes, earliest due first).

## Approach

- Pure schedule module keeps repetition math isolated and testable; storage upserts by `${tourId}:${stopIndex}` so repeated misses update the same item and preserve `createdAt`/`lapses`.
- The review session reuses the existing `touring` state by synthesizing an in-memory `Tour` from stored stops and current schedule; no new state or surface. Guards on persistence/teach-back/start-over keep review ephemeral and the stored current tour intact.
- Minimal UI: one row in `choosing` to launch when due and two finish tweaks; everything else is existing tour UI (question feedback, code pane, ask, neighbors).
- Tests cover pure math, storage resilience and session transitions with injected clock; SSR covers the two UI deltas; no agent prompt changed, so no live LLM smoke is required (existing Extension Development Host smoke run optionally for regression only).

## Tasks

- [x] T1 Schema, messages, schedule module and tests.
- [x] T2 Storage methods + tests.
- [x] T3 GuideSession integration (enqueue, start review, outcomes, finish/leave guards) + tests.
- [x] T4 Minimal webview row/finish changes + SSR tests.
- [x] T5 Run typecheck/tests/build (+ optional smoke), fold back docs/README/AGENTS/spec index, mark verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: **24 files, 216 tests** green (up from 22 files / 205 tests). New `tests/review.test.ts` (5): intervals/cap, miss/skip queue math with `createdAt`/`lapses`, correct/miss review transitions, due sorting and malformed due dates, storage upsert + malformed-entry skipping. New `tests/reviewSession.test.ts` (4): wrong/skipped enqueue but correct does not; 1-day due shown as `reviewDue`; ephemeral review tour shape/ordering/3-cap, schedule updates (+3 days correct, +1 day skip, lapses increment), finish with teach-back/start-over ignored, no stored review tour/progress/currentTourId change, leaving recomputes due count. `tests/webviewStates.test.tsx` adds 2 SSR tests: `Review due` row copy/pluralization and review finish hides `Start over`/`Explain it back` while pluralizing `1 stop`.
- `npm run build` passes; host bundle **898.9 kB** (up from 891.3 kB).
- Extension Development Host live smoke not rerun for this increment: it changes no agent prompt, no LLM call, no VS Code API/command/menu contribution and no extension activation wiring; host state, storage and SSR surfaces are covered by the suites above, following the host-first/selective-smoke rule. Visual theme/narrow-width checks of the new choosing row and review finish were not done (SSR + VS Code theme variables only; UI redesign pending).

## Findings

- Reusing the existing `touring` surface via an in-memory synthetic `Tour` (id `review-…`, `goalSource: "review"`) avoided a new state/surface; `TouringState.review` plus host guards keep review ephemeral: `saveProgress` is skipped, the tour is never saved, `currentTourId` is untouched, `teachBack` is forced null, and `startOver`/`submitTeachBack`/`regenerateCurrentTour` return early. `showChoosing` clears the review tour/progress when leaving via `Choose another flow` and recomputes the due count.
- Review `box` indexes the *next* interval (cap 4): a miss enters at box 0 due +1 day; the first correct review raises to box 1 and schedules +3 days; second +7, third +16, fourth and later +35. Wrong/skipped review answers reset box to 0 and add a lapse; normal-tour correct answers leave existing schedules alone, while normal-tour misses/skips update/reset them (keeping `createdAt`).
- `loadReviewItems` parses each array entry independently so one corrupt item does not drop the whole queue; `saveReviewItem` upserts by `${tourId}:${stopIndex}`.
- Review sessions only select valid items whose stored source tour/stop still exists with a question; duplicate `nodeId`s and the 3-stop cap are skipped deterministically after oldest-due-first sorting, and unselected due items stay queued.
- The review `touring` finish hides `Start over` and `Explain it back` and promotes `Choose another flow`; the count copy now pluralizes `1 stop` (also used by normal tours). A review tour retains the source stop's `why`, code span, neighbors and ask; only the transition note changes (`Review from "{source tour title}"`).
- `ChoosingState.reviewDue` is computed when choosing is shown/refreshed; there is no background timer, so a due date crossing while the choosing screen is idle appears on the next choosing render. Closing the app mid-review loses only the ephemeral mini-tour; answered items keep their updated schedules and unanswered due items remain due.
- No new error class or prompt was needed; all review scheduling is local deterministic math with an injectable clock (`GuideSessionOptions.now` for tests).

### Fold-back

- `docs/01-flow.md`: tab states (`choosing` review row, `touring` hosts Review due), F1 row, new F11 Review due (queueing, interval schedule, entry, start, walk/finish, reopen/limits).
- `docs/02-model.md`: `Tour.goalSource` adds `"review"`, `ReviewItem` entity, `reviews.json` storage layout, write/skip notes and ephemeral review tour rule.
- `docs/03-editor.md`: choosing review row, finish singular copy and review finish behavior, UI copy rows for Finish/Spaced review.
- `docs/05-build.md`: repo layout (`review/schedule.ts`, storage reviews), M13 implemented section, parked list updated for M5–M13.
- `README.md`: status, spaced review feature, usage step 7, architecture `review/`, spec ranges, docs list F0–F11 + ReviewItem, testing scope, limitations, roadmap M13 and backlog cleanup.
- `AGENTS.md`: current state M0–M6 + M9–M13, file pointers (`review/schedule.ts`, review flows), deferred backlog wording.
- `specs/README.md`: 0014 verified row + coverage map rows.
- No ADR needed: additive local schedule/storage with no external dependency or hard-to-reverse contract.
