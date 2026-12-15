# 0007 — M6 agent backends

Status: verified
Milestone: M6
Covers: `docs/01-flow.md` (F4, F7, Errors), `docs/02-model.md` (Tour.agentSession), `docs/03-editor.md` (guide indicator/backend picker copy), `docs/04-agent.md` (agent backends, CodexAdapter, ask session fallback), `docs/05-build.md` (M6), `PRODUCT.md` (backend scope)
Next step: done; M6b (Claude Code + Gemini CLI adapters) is pending local CLIs; M7 flow map is next if M6b stays blocked.

## Goal

Make the agent runtime pluggable behind `AgentRunner`, add Codex CLI as the first native backend alongside OpenCode, store a generic `agentSession` on tours with migration from `openCodeSessionId`, and make backend/model selection and missing-binary errors backend-aware.

## Scope

- `src/agent/agent.ts`: move `AgentEvent`, `AgentRunRequest`, `AgentRunner`, `AgentFailureClass`, `AgentError`, `AgentCancelledError`, `collectRun`; `agent-missing` replaces `opencode-missing` and `AgentError` carries an optional backend id.
- `src/shared/backend.ts`: `AgentBackendId` (`opencode | codex`), labels, setting ids, normalization, `formatGuideEngine(backend, model)`.
- `src/agent/backends.ts`: `AgentBackend` descriptor (`id`, `label`, `binarySetting`, `modelSetting`, `capabilities: { sessions, tools, modelCatalog }`, `createRunner`, optional `listModels`), registry (OpenCode, Codex), `ConfiguredAgentRunner` that picks the runner from the current setting at run time.
- `src/agent/CodexAdapter.ts`: `codex exec --json --skip-git-repo-check --sandbox read-only [-m model] -` with stdin prompt; resume via `codex exec resume <id> --json --skip-git-repo-check [-m model] -`; NDJSON mapping; session id from `thread.started`; transient `error` events logged, `turn.failed`/non-zero exit → `agent-error`; timeout/abort like OpenCode.
- `src/shared/schema.ts` + `src/tours/validate.ts` + `src/tours/generate.ts`: `Tour.agentSession?: { backend, sessionId }`; zod transform migrates legacy `openCodeSessionId` on load; validation context takes `agentSession`; generation carries the active backend.
- `src/panel/guideSession.ts`: `getBackend` option, `guideBackend` on states, `refreshModel()` refreshes both backend and model, backend-aware session resume (same backend only; otherwise new session + previous exchange in ask context via `buildAskContext`), inline missing-binary copy.
- `src/panel/modelPicker.ts`: `selectGuideBackend` (`Lantern: Select guide backend`) and backend-aware `selectGuideModel` (catalog picker for OpenCode, input box for Codex, global settings writes, workspace override warning).
- `src/panel/LanternPanel.ts` + `src/extension.ts` + `package.json`: `lantern.backend`, `lantern.codexPath`, `lantern.codexModel` settings; commands `lantern.selectBackend`; config listener on `lantern.backend`/model settings; `select-backend` action; `ConfiguredAgentRunner`.
- `src/panel/states.ts` + `src/shared/messages.ts`: `agent-missing` error class with dynamic `{Backend} is not installed or not on PATH.` and actions `Open settings` (backend binary setting) + `Change backend`; `SettingId` adds `lantern.codexPath`; `ActionId` adds `select-backend`; `guideBackend` on choosing/touring states.
- Webview: `GuideModelButton` shows `Guide: {Backend} · {model}`; fixtures/tests update.
- Tests: Codex adapter fake streams (fresh/resume/args/model/session/tool events/failure/exit/timeout/abort/missing), backend registry and configured runner, schema/storage migration, states, GuideSession backend/session fallback, SSR labels, host smoke command + backend refresh.
- Deferred to M6b (pending): Claude Code and Gemini CLI adapters — those CLIs are not installed on the development machine, so their spikes/real verification cannot run yet. Their provider models remain available through OpenCode.

## Out of scope

- Claude Code and Gemini CLI adapters (M6b; no local binaries to spike).
- Live Codex tour generation/ask verification in this environment: `codex` 0.163.0 is installed but not logged in (`codex login status` → not logged in; API calls return 401). Real CLI handshake/failure shape is captured; successful runs are covered with fake-stream tests.
- Token streaming, new prompts, UI beyond the backend/model label and picker copy.
- E-learning features M7–M10.

## Contract delta

- `Tour.openCodeSessionId` → `Tour.agentSession?: { backend: AgentBackendId; sessionId: string }`; legacy tours migrate on load.
- `Tour.agentSession` is replaced when the active backend differs from the stored session (new session) and saved by ask/generation.
- `ErrorClass` `opencode-missing` → `agent-missing`; error copy and action setting are backend-dependent.
- `ChoosingState.guideBackend`, `TouringState.guideBackend`; header label format `Guide: {Backend} · {model}`.
- New settings `lantern.backend`, `lantern.codexPath`, `lantern.codexModel`; command `Lantern: Select guide backend`; action `select-backend`.
- Ask context may include `Previous exchange on this stop:` when the session is not resumed.

## Approach

- Keep `OpenCodeAdapter` intact behaviorally (only failure class/backend id change) and wrap it in a descriptor; `CodexAdapter` mirrors the spawn/queue/timeout/abort mechanics because its JSONL dialect differs.
- `ConfiguredAgentRunner` caches one runner per backend id but reads binary/model settings through callbacks, so settings changes apply to subsequent runs without rebuilding the panel.
- The picker is backend-aware: OpenCode uses the `opencode models` catalog; Codex has no local model catalog command, so its model setting is entered manually (empty = Codex default).
- Ask resumes a session only when the tour's stored `agentSession.backend` equals the current backend and the backend supports sessions; otherwise a new session starts and the last exchanges on the current stop are appended to the ask context.
- Codex always runs with `--sandbox read-only` and `--skip-git-repo-check`; it never gets write access to the student's repository.

## Tasks

- [x] T1 — Core agent types, shared backend metadata, backend registry/configured runner, schema migration + validate/generate.
- [x] T2 — CodexAdapter with NDJSON mapping, resume, errors, timeout/abort, read-only sandbox.
- [x] T3 — GuideSession backend-aware state/ask/session fallback; states/messages/errors; panel/extension settings/commands/listener.
- [x] T4 — Backend-aware picker, webview button label, tests.
- [x] T5 — Validate (typecheck, tests, build, host smoke), fold back docs, set verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: 20 files, **178 tests** green (up from 18/163). New `tests/codexAdapter.test.ts` (fresh/resume args, NDJSON/events/session id, transient error tolerance, `turn.failed`, non-zero exit, `agent-missing`, timeout, abort), `tests/backends.test.ts` (metadata/normalization/engine label, ConfiguredAgentRunner backend switching and live settings), storage migration test (`openCodeSessionId` → `agentSession`, codex round-trip), GuideSession M6 tests (backend refresh, session resume/fallback history, `agent-missing` surfaces/inline copy), ask history context test, plus updated states/validate/generate/webview tests.
- `npm run build` passes; host bundle 863.8 kB.
- Extension Development Host smoke on Trackly (persisted temp profile, restored 9-stop tour):
  - `lantern.open`, `lantern.selectModel`, `lantern.selectBackend` registered (`LANTERN_MODEL_COMMAND_OK`); state showed `guideBackend: "opencode"`, `guideModel: ""`.
  - Changing `lantern.opencodeModel` refreshed the panel (`LANTERN_MODEL_REFRESH_OK`); changing `lantern.backend` to `codex` refreshed the panel to `guideBackend: "codex"` with `codexModel` driving `guideModel` (`LANTERN_BACKEND_REFRESH_OK`), then both were restored.
  - Existing walk still passes: select-stop, question/answer correct/Continue, skip, open-in-file (297–299 in `src/db/sqlite.ts`), real ask in 5,120 ms (role `guide`, anchored to `Repo's read entry point`), finish, start over; `LANTERN_SMOKE_OK touring`.
  - Not covered by the automated run: interactive Quick Picks, and a live Codex tour/ask (`codex` 0.163.0 is installed but `codex login status` reports not logged in; API returned 401). Real Codex CLI handshake/failure events are recorded below; success/resume paths are verified with fake-stream tests.

## Findings

Append-only during work.

### Implementation

- `src/agent/agent.ts`: moved the runner contract (`AgentEvent`, `AgentRunRequest`, `AgentRunner`, `AgentError`, `AgentCancelledError`, `collectRun`); failure `agent-missing` and optional `AgentError.backend`.
- `src/shared/backend.ts`: `AGENT_BACKENDS = ["opencode", "codex"]`, labels, binary/model setting map, `normalizeAgentBackend` (unknown → opencode), `formatGuideEngine(backend, model)` → `OpenCode · ...` / `Codex · ...`.
- `src/agent/backends.ts`: descriptor registry (`binarySetting`, `modelSetting`, `defaultBinary`, `modelPlaceholder`, capabilities, `createRunner`, optional `listModels`); `ConfiguredAgentRunner` resolves backend on every `run`, caches one adapter per backend id, passes settings through callbacks.
- `src/agent/CodexAdapter.ts`: `buildArgs` for fresh (`exec --json --skip-git-repo-check --sandbox read-only [--model] -`) and resume (`exec resume --json --skip-git-repo-check [--model] <id> -`); prompt on stdin; JSONL mapping as documented; transient `error`/item-error events logged with last message retained for detail; `turn.failed` throws `agent-error` (`detail: "turn.failed"`, backend `codex`); missing binary `agent-missing` backend `codex`; timeout/abort cleanup with SIGTERM + SIGKILL after 1.5 s.
- `src/shared/schema.ts`: `agentSessionSchema { backend, sessionId }`; `tourSchema` is a zod transform that drops legacy `openCodeSessionId` and derives `agentSession { backend: "opencode", sessionId }` when absent; `Tour` type is the transform output. `validate.ts` `TourContext.agentSession`; `generate.ts` `GenerationDeps.agentBackend` (default opencode) records the backend on the tour session.
- `src/panel/guideSession.ts`: `getBackend` option, `guideBackend` on choosing/touring, `refreshModel()` refreshes both; `toErrorState` maps `agent-missing` with backend from `AgentError.backend ?? currentBackend`; ask computes `resumeSessionId` only when backend capabilities.sessions and stored backend matches; otherwise passes previous current-stop exchanges as `history`; updates/saves `tour.agentSession` when backend/session changes; inline copy `The guide is not installed or not on PATH.` for `agent-missing`.
- `src/agent/context.ts`: optional `history` (`AskHistoryTurn[]`, last 6 non-empty, each ≤ 1,200 chars, total ≤ 4,000) rendered as `Previous exchange on this stop:` before the question inside the ask context budget.
- `src/panel/states.ts` / `messages.ts`: `agent-missing` dynamic copy and actions (`Open settings` with backend binary setting + `Change backend`), `SettingId` adds `lantern.codexPath`, `ActionId` adds `select-backend`, states add `guideBackend`; debug states `error-opencode-missing`/`error-codex-missing`.
- `src/panel/modelPicker.ts`: `selectGuideBackend` Quick Pick; `selectGuideModel` uses the active backend descriptor: catalog picker (`opencode models`, progress `Loading OpenCode models…`) for OpenCode, input box for Codex; manual fallback; global setting writes with section-relative keys; workspace override warning with full setting name.
- `src/panel/LanternPanel.ts` / `extension.ts` / `package.json`: settings `lantern.backend`, `lantern.codexPath`, `lantern.codexModel`; commands `lantern.selectBackend` (`Lantern: Select guide backend`); config listener on `lantern.backend`/`lantern.opencodeModel`/`lantern.codexModel`; actions `select-model`/`select-backend`; `ConfiguredAgentRunner`; panel setting lookup strips the `lantern.` prefix because `WorkspaceConfiguration.get/update` keys are relative to the configuration section.
- Webview: `GuideModelButton` takes `backend` + `model` and renders `Guide: {formatGuideEngine(...)}`; choosing/touring states pass `guideBackend`.
- Tests added/updated as listed in Verification; `tests/host/smoke.cjs` asserts commands, `guideBackend`, backend refresh, and restores settings.

### Bug caught by host smoke

- First M6 smoke failed `LANTERN_MODEL_REFRESH_OK`: the refactored panel/picker passed full `lantern.opencodeModel` keys to `vscode.workspace.getConfiguration("lantern").get/update`, which expects keys relative to the `lantern` section, so effective model/path values fell back to defaults. Fixed by stripping the `lantern.` prefix in `getSetting` (panel) and `configKey` (picker). This is a good reason the host smoke exercises real configuration updates.

### Real Codex CLI observation (0.163.0, unauthenticated)

`codex login status` reports `Not logged in`; a minimal `codex exec --json --skip-git-repo-check --sandbox read-only -C <tmp>` printed `thread.started` (`thread_id`), `turn.started`, several transient `error` reconnect events (401), an `item.completed` of type `error`, and a terminal `turn.failed` with `error.message` (401 Unauthorized). This matches the adapter mapping: transient errors are logged/ignored, `turn.failed` → `agent-error`; successful `agent_message`/`turn.completed` shapes are covered by fake-stream tests pending a logged-in run.

### Fold-back

- `docs/01-flow.md`: actors (agent backend), F4 session-resume/fallback and missing-binary inline copy, F7 backend+model selection, Errors `agent-missing` + `Change backend`.
- `docs/02-model.md`: `Tour.agentSession`, legacy `openCodeSessionId` migration on load.
- `docs/03-editor.md`: header `Guide: {Backend} · {model}`, guide backend/model picker copy, ask missing-binary copy.
- `docs/04-agent.md`: Agent backends section (contract, registry, capability table, selection, session migration, copy, M6b note), CodexAdapter section (transport, resume, JSONL mapping, sessions, timeouts), updated OpenCodeAdapter model/session notes, ask history fallback, failure classes.
- `docs/05-build.md`: manifest commands/settings, Codex external command, M6 description, M6b pending milestone, parked note.
- `PRODUCT.md`: for whom (OpenCode default or Codex), provider non-goal, cost metric.
- `README.md`: status, story agent wording, backend/model feature, architecture diagram, requirements (optional Codex CLI), usage, settings, architecture tree, docs list, testing, limitations, roadmap, license note.
- `AGENTS.md`: current state M0–M6 verified, next M6b or M7.
- `specs/README.md`: M6 verified, M6b pending row `0008-m6b-claude-gemini-backends`, coverage map updates.
- No ADR needed; backend registry is additive and each adapter is isolated behind `AgentRunner`.
