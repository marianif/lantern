# 0011 — M8 practice in the real editor

Status: verified
Milestone: M8
Covers: `docs/01-flow.md` (F8 practice), `docs/02-model.md` (TourProgress practice), `docs/03-editor.md` (practice block, copy, accessibility), `docs/05-build.md` (M8), `README.md`
Next step: done; M9 learning paths across flows is next (M6b Claude Code + Gemini CLI remain pending).

## Goal

Send the student into the real VS Code editor for a small task per stop — find a caller, a callee or a reference of the current symbol, or place the cursor on its definition — and verify the active editor selection against the real graph span. Recording completion motivates active navigation; when automatic verification is not reliable the student can self-confirm with `I found it`.

## Scope

- `src/shared/messages.ts`: `PracticeTarget`, `PracticeTask`, `PracticeBlock`; `TouringState.practice`; webview message `confirm-practice`.
- `src/shared/schema.ts`: `practiceProgressSchema` (`completed`, `verifiedBy: editor | self`); `tourProgressSchema.practice` optional; `TourProgress` type.
- `src/storage/store.ts`: `normalizeProgress` preserves valid numeric practice keys; malformed entries are skipped.
- `src/panel/practice.ts`: pure `buildPracticeTask(tour, stopIndex, snapshot)` — priority: incoming calls → `find-caller`; incoming references → `find-reference`; outgoing calls → `find-callee`; outgoing references → `find-reference` (prompt says references); otherwise fallback `place-cursor` on the current stop definition. Accepted targets deduped by node id, capped (20), real graph nodes with path/span; prompt English.
- `src/panel/guideSession.ts`: `buildPractice` in `makeTouringState`; `confirmPractice()` marks self-confirm; `checkPracticeInEditor(absPath, startLine, endLine)` checks active editor path/selection overlap against accepted spans; progress persists; `normalizeProgress` preserves practice; start over clears it.
- `src/panel/LanternPanel.ts`: route `confirm-practice`; subscribe to `window.onDidChangeTextEditorSelection` and `onDidChangeActiveTextEditor` and forward the active editor selection to `session.checkPracticeInEditor`; dispose listeners.
- Webview: `PracticeBlockView` in the guide pane (`Practice in the editor`, prompt, waiting hint, `I found it`, statuses `Verified in the editor` / `Marked as done`); handlers `onConfirmPractice`; CSS.
- Tests: pure task builder priorities/fallback/cap; GuideSession practice task per stop, editor verification accepts inside span / rejects wrong file/lines, self-confirm, persistence/reopen, start over clearing; storage practice round-trip; SSR pending/completed/self-confirm/no-practice; host smoke verifies a real editor selection against a practice target (`open-in-file` on accepted target → `verifiedBy: "editor"`), plus existing walk.
- Docs/README/AGENTS/specs fold-back; also clean the roadmap references to removed M7/M7b map work while folding back.

## Out of scope

- Agent-generated practice tasks or new prompt/schema fields on Tours (tasks derive deterministically from graph + tour, so old tours work).
- Free editor task grading beyond path + line-span overlap (no AST/semantic check inside the span).
- Additional task kinds beyond the four; hints/reveal UI.
- M6b (Claude Code/Gemini CLI) and M9–M10.

## Contract delta

- `TourProgress.practice?: Record<stopOrder, { completed: boolean; verifiedBy: "editor" | "self" }>`.
- `TouringState.practice: PracticeBlock | null`.
- Webview → host message `confirm-practice`.
- UI copy adds `Practice in the editor`, `Select the symbol in the editor to check it.`, `I found it`, `Verified in the editor`, `Marked as done`.

## Approach

- Task generation is deterministic and synchronous from the cached graph snapshot; a stop always gets a task (fallback: current symbol definition), so every tour has at least 3 practice tasks.
- Verification is pure host logic: compare the active document's resolved path with each accepted target path and require the selection line range (zero-based from VS Code) to overlap the target span (`Lstart-Lend`, one-based) after clamping. Multiple accepted targets support open-ended prompts like `Find a caller of X`.
- Panel forwards editor selection/active-editor events; no UI polling. Selecting a target through Lantern's existing `Open in file` (or any native navigation) verifies; selecting elsewhere leaves the task pending.
- Self-confirm stores `verifiedBy: "self"`; editor verification stores `verifiedBy: "editor"`. Re-answering a completed task is a no-op; `Start over` clears practice progress with the rest of the progress.
- No changes to ask/generation; the code pane and practice block share the same native editor.

## Tasks

- [x] T1 — Shared types, progress schema/storage, pure task builder.
- [x] T2 — GuideSession practice state/verify/confirm, panel listener/routing.
- [x] T3 — Webview practice block, handlers, CSS.
- [x] T4 — Unit/SSR tests, host smoke, validate.
- [x] T5 — Fold back docs/README/AGENTS/index, set verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: 20 files, **182 tests** green (up from 178). New tests:
  - GuideSession M8: fallback task with no graph (`place-cursor` on `submitExpense`), fixture tasks per stop (`find-callee` for `submitExpense` accepting `saveExpense`/`reportExpense`; `find-caller` for `saveExpense` accepting `submitExpense`), editor verification accepts a selection overlapping an accepted span, rejects another file, line 0 and line 1, records `verifiedBy: "editor"`, is idempotent after confirm, persists and restores in a fresh session; self-confirm records `verifiedBy: "self"`, repeated confirm is a no-op, Start over clears practice progress.
  - SSR: practice block pending (prompt, hint, `I found it`), editor-verified (`Verified in the editor`, no button), self-confirmed (`Marked as done`), absent when `practice: null`.
  - Existing storage/progress tests stay green; `practice` round-trips through `saveTourProgress`/`loadTourProgress` (verified in the M8 test).
- `npm run build` passes; host bundle 871.3 kB.
- Extension Development Host smoke on Trackly (persisted OpenCode profile, real 9-stop tour, `LANTERN_SMOKE_ASK=0`):
  - At stop 2 (`createSqliteRepo.hydrateAll`): `LANTERN_PRACTICE_TASK` → `find-callee`, prompt `Find a symbol that hydrateAll calls and place your cursor on it in the editor.`, 2 accepted targets.
  - `open-in-file` on the first accepted target (real native editor selection over its span) triggered the selection listener and produced `LANTERN_PRACTICE_EDITOR_OK {"verifiedBy":"editor","kind":"find-callee"}`; the state updated automatically to completed with `verifiedBy: "editor"` without calling `confirm-practice`.
  - Rest of the walk still passes (model/backend refresh, select-stop, question answer/continue, skip, open-in-file, finish, start over); `LANTERN_SMOKE_OK touring`.
  - Not visually inspected: pixel-level practice block appearance/themes (SSR structure covered; CSS uses VS Code theme variables).

## Findings

Append-only while `doing`.

- Task derivation is deterministic and agent-free (no Tour schema/prompt changes), so existing saved tours get practice tasks immediately. Priority is incoming calls → incoming references → outgoing calls → outgoing references → fallback `place-cursor` on the stop's own span; accepted targets are deduped by node id and capped at 20. `buildPracticeTask` is a pure helper (`src/panel/practice.ts`) tested both directly (no-snapshot fallback) and through `GuideSession`.
- Editor verification is line-span overlap on the resolved file, not cursor syntax: zero-based VS Code selection lines are compared with the one-based `Lstart-Lend` target span (`first <= spanEnd && last >= spanStart` after `-1` conversion). This makes selecting a whole function or clicking anywhere inside it count, while a different file or line range does not. `I found it` covers navigation the extension cannot observe reliably.
- The panel subscribes to `window.onDidChangeTextEditorSelection` and `onDidChangeActiveTextEditor` and forwards `editor.document.uri.fsPath` + selection lines to `GuideSession.checkPracticeInEditor`; listeners are disposed with the panel. Opening a practice target through Lantern's own `open-in-file` (smoke) or navigating natively in VS Code both trigger verification.
- Progress: `TourProgress.practice` is optional and omitted until first completion; storage `normalizeProgress` keeps valid numeric keys and drops malformed practice entries; `GuideSession.normalizeProgress` clamps invalid stop orders; `Start over` resets progress without practice. Reopening the panel restores completion from stored progress.
- Existing tests that compare progress objects without practice still pass because the field is omitted when empty.
- While folding back, removed leftover roadmap/docs mentions of the dropped M7 map/timeline experiments (README roadmap, docs/05-build M7 note and timeline acceptance item, AGENTS current state) so the docs match the actual product.

### Fold-back

- `docs/01-flow.md`: F3 guide pane practice bullet; new F8 practice flow (task priority, editor verification, self-confirm fallback, persistence/reset).
- `docs/02-model.md`: TourProgress `practice` field and progress-write note.
- `docs/03-editor.md`: anatomy diagram practice line, guide pane section 4 (renumbered question/ask), UI copy row, accessibility note.
- `docs/05-build.md`: M3 timeline wording, M7 marked dropped (map+timeline removed), M8 implementation/exit, acceptance checklist navigation item, layout comment.
- `README.md`: status, practice feature + usage bullet, docs/specs/testing/limitations/roadmap updates (M7 dropped, M8 done).
- `AGENTS.md`: current state M0–M6 + M8 verified, M7 dropped, next M9, practice helper pointer.
- `specs/README.md`: 0011 verified, coverage map rows for F8 / practice progress / practice UI / M8.
- No ADR needed; additive progress schema + deterministic host task builder.
