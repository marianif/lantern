# 0008 — M6 Codex live verification

Status: verified
Milestone: M6 (follow-up)
Covers: `docs/04-agent.md` (CodexAdapter status), `docs/05-build.md` (M6 exit), `README.md` (Codex status/limitations), `docs/01-flow.md` + `docs/03-editor.md` (header `Change backend`), `specs/0007-m6-agent-backends.md` (frozen; this slice records the live proof that could not run on the first pass)
Next step: done; M7 flow map is next (M6b Claude Code + Gemini CLI remain pending until those CLIs are available).

## Goal

Close the one pending M6 verification item now that `codex login` succeeded: prove the real Codex backend generates a tour and answers an ask on Trackly through Lantern, and update the docs that still say "live run pending login". Claude Code and Gemini CLI remain M6b (not installed).

## Scope

- `tests/host/smoke.cjs`: make the model/backend refresh check backend-aware so the runner works with `lantern.backend=codex` on a fresh profile.
- Live Extension Development Host run on Trackly with a fresh temp profile whose user settings select `lantern.backend: "codex"`: real Codex proposals, tour generation, walk and ask with session resume.
- UI follow-up from manual feedback during this slice: the `Change backend` button in the `choosing` and `touring` headers so backend selection is visible even when an existing tour reopens directly in `touring`.
- Fold back the verified status into `docs/04-agent.md`, `docs/05-build.md`, `README.md`, `AGENTS.md`, `docs/01-flow.md`, `docs/03-editor.md` and `specs/README.md`.

## Out of scope

- Claude Code / Gemini CLI adapters (M6b, pending).
- UI/workflow changes: only test harness and docs.
- M7 flow map (starts after this).

## Contract delta

None.

## Approach

- The existing host smoke already drives the whole walk and prints state/session evidence; only its settings-refresh snippet assumed OpenCode (it updated `opencodeModel` and expected it to drive `guideModel`). Make that snippet read the active backend's model setting and alternate the two backends.
- Fresh temp profile with `ud/User/settings.json` containing `{"lantern.backend": "codex"}` avoids touching the persisted OpenCode test profile; the fresh store forces real proposal and tour generation through Codex.

## Tasks

- [x] T1 — Backend-aware refresh snippet in `tests/host/smoke.cjs`.
- [x] T2 — Real Codex run on Trackly (fresh profile, codex backend): live tour + ask proof via the extension API in Extension Development Host.
- [x] T3 — Fold back docs, set verified, commit/push.

## Verification

- `codex login status` → `Logged in using ChatGPT`. A minimal `codex exec --json --skip-git-repo-check --sandbox read-only -` returned the expected success stream: `thread.started` (`thread_id`), `turn.started`, `item.completed` `agent_message` with text, `turn.completed` with `usage`. `codex exec resume --json --skip-git-repo-check <thread_id> -` resumed the thread and remembered the prior turn.
- Fresh Extension Development Host profile (`lantern.backend: "codex"`) on Trackly through Lantern's API:
  - Proposals were generated live by Codex: 5 flows (e.g. `Add and review an expense`, `Capture an expense on Apple Watch`, `Understand the stored expense shape`), state `choosing` with `guideBackend: "codex"`.
  - First flow `Add and review an expense` failed validation twice after the repair retry (probe run: `V8: stops[2] is the last stop and must not have a question`; earlier smoke run: `V1: stops[4]: node "src/db/memory.ts#insertExpense" is not in the graph`; another attempt: `V3: A tour must have 3–10 stops (got 2) · V8: stops[1] is the last stop and must not have a question`). Lantern surfaced `tour-invalid` with `Retry`/`Choose another flow` as designed — no invalid stop was ever displayed.
  - `Choose another flow` → `Capture an expense on Apple Watch` succeeded in ~86 s: tour `From Watch recording to phone save`, **7 stops**, `guideBackend: "codex"`, `tour.agentSession = { backend: "codex", sessionId: "01a27bc9-0fca-71d0-8ffc-1fd48b5ad18b" }`.
  - Real Codex ask on that tour: 8,198 ms, no error, `asking: null`, session id unchanged (resume), messages `[you, guide]` anchored to stop `Watch flow controller`; the guide answer cites `targets/w...` (Watch target path) and explains coordination through `Step` state.
- `npm run typecheck` passes; `npm test`: 20 files, 178 tests green (new SSR assertions for `Change backend` in choosing/touring); `npm run build` passes.
- Existing persisted OpenCode profile host smoke was already green in spec 0007; the backend-aware refresh assertion covers both backends.

## Findings

Append-only while `doing`.

- Live Codex works through Lantern end to end (tour + ask + session resume). Codex is more likely than OpenCode to emit a draft that still violates V3/V8/V1 after the one repair retry on a complex flow; the validation pipeline and the `Retry` / `Choose another flow` actions handle it cleanly, and a second flow succeeded without retrying. Documented as a known limitation in `README.md` rather than special-cased.
- The `Change backend` control was added to both `choosing` and `touring` headers after manual feedback that an existing tour reopens directly in `touring` (header controls are visible there; the backend picker is otherwise reachable via command palette and the `agent-missing` action).
- Host smoke script `waitForTouring` awaits `dispatchMessage("choose-flow")`, which waits for generation; for live observation the probe used the same extension API without blocking polling (polling states while the dispatch promise was pending). No product code change needed.

### Fold-back

- `docs/04-agent.md`: Codex backend table row and CodexAdapter sections now say verified end to end; live tour/ask numbers and session record.
- `docs/05-build.md`: M6 exit updated to record the live Codex verification.
- `README.md`: status, Codex requirement row, known limitations (live Codex verified, occasional invalid drafts), roadmap M6 live note, usage mention of header `Change backend`.
- `docs/01-flow.md` F7 backend entry points + `docs/03-editor.md` header/choosing/UI copy: `Change backend` button.
- `AGENTS.md`, `specs/README.md`: M6 live verified; next M7; index and coverage map updated.
- No ADR needed.
