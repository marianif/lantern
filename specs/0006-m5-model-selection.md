# 0006 — M5 guide model selection

Status: verified
Milestone: M5
Covers: `docs/01-flow.md` (F7 model selection, F4 ask, Errors), `docs/03-editor.md` (header model indicator, choosing, UI copy), `docs/04-agent.md` (OpenCodeAdapter model catalog), `docs/05-build.md` (M5), `PRODUCT.md` (provider/model scope, cost metric)
Next step: done; start M6 (agent backends) with spec `0007-m6-agent-backends.md`.

## Goal

Let the student see which model guides the tour and pick another model exposed by their local OpenCode configuration, without editing settings by hand and without tying student-facing copy to one provider name.

## Scope

- `src/shared/model.ts`: model display formatting shared by host and webview (`formatGuideModel("")` → `default model`; `provider/model#variant` → `provider · model#variant`).
- `src/agent/models.ts`: `parseOpenCodeModels(stdout)` (provider/name/variant, deduped, sorted), `listOpenCodeModels` (spawns `opencode models` with the resolved login-shell PATH, timeout, cached 60 s), `modelPickItems(models, current)` (default item, provider separators, `Current` marker, unknown current model kept).
- `src/panel/modelPicker.ts`: `selectGuideModel` — QuickPick from the catalog, default item, manual input fallback when `opencode models` fails, writes `lantern.opencodeModel` at Global target, warns when a workspace setting overrides it, logs the selection.
- Extension command `lantern.selectModel` (`Lantern: Select guide model`).
- `GuideSession`: `getModel` option, `guideModel` on `ChoosingState` and `TouringState`, `refreshModel()` for configuration changes; ask messages use role `guide` and neutral copy.
- `LanternPanel`: routes the `select-model` action, passes `getModel`, listens for `lantern.opencodeModel` configuration changes.
- Webview: `GuideModelButton` in the choosing and touring headers (posts the `select-model` action); neutral ask copy and role label `Guide`; `Change model` action on the agent timeout/error/non-JSON error surfaces.
- Tests: model parsing, catalog runner, pick items, formatting, state/error copy, GuideSession `guideModel`/`refreshModel`/ask copy, SSR surfaces, host smoke update.

## Out of scope

- Native agent backends beyond OpenCode (M6): `AgentRunner` stays implemented only by `OpenCodeAdapter`; `openCodeSessionId`, `opencode-missing` and `lantern.opencodePath` are unchanged.
- Resolving the actual default model when `lantern.opencodeModel` is empty (shown as `default model`).
- Recalling models the local OpenCode configuration does not expose.
- E-learning features (M7–M10).

## Contract delta

- `ChoosingState` and `TouringState` gain `guideModel: string` (effective `lantern.opencodeModel`, `""` = default); `AskMessage.role` becomes `"you" | "guide" | "error"`; `ActionId` gains `"select-model"`.
- UI and error copy becomes provider-neutral for agent waits/errors (`The guide is thinking…`, `The guide did not respond in time.`, `The guide could not complete the request.`, `The guide is not responding.`, `The guide returned an empty answer.`), while binary errors stay OpenCode-specific until M6.
- `docs/03-editor.md` and `docs/01-flow.md` updated with the model indicator, the model selection flow and the new error actions (`Change model`).

## Approach

- Keep `lantern.opencodeModel` as the single source of truth; the picker writes it globally (no workspace writes, so Lantern still never writes into the repository). The header shows the effective value; configuration changes refresh open panels.
- `opencode models` is the catalog surface (`provider/model#variant` per line), run through the same login-shell PATH resolution as the adapter. A stale or failed catalog never blocks: the student can type a model id or keep the default.
- Provider grouping is presentation only; the id passed to `opencode run --model` stays the raw catalog line.
- Neutral copy is implemented now so M6 can add backends and error classes without a second copy pass; binary-specific copy waits for the backend abstraction.

## Tasks

- [x] T1 — Shared model formatting, catalog parser/runner/cache, pick items.
- [x] T2 — Picker + command + panel action/config listener + GuideSession `guideModel`/`refreshModel`.
- [x] T3 — Webview model button, neutral ask copy/role, error actions, CSS.
- [x] T4 — Tests (models, states, GuideSession, SSR) and host smoke update.
- [x] T5 — Validate (typecheck, tests, build, host smoke), fold back docs, set verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: 18 files, **163 tests** green (up from 17/152). New `tests/models.test.ts` covers `formatGuideModel`, `parseOpenCodeModels` (variants, duplicates, invalid lines), `modelPickItems` (default/current/provider groups/unknown current), `listOpenCodeModels` (fake binary, parse, 60 s cache, `opencode-missing`, non-zero exit, timeout). Updated state/GuideSession/SSR tests cover the new copy, `guideModel`, `refreshModel`, `Change model` action and `Guide` role.
- `npm run build` passes; host bundle 848.4 kB (was 840.1 kB).
- Extension Development Host smoke on Trackly (persisted M3/M4 temp profile, restored 9-stop tour):
  - `guideModel` present on the touring state (`""` = default label); changing `lantern.opencodeModel` to `opencode-go/deepseek-v4.1-flash` refreshed the open panel (`LANTERN_MODEL_REFRESH_OK`), then restored the original value and state.
  - `lantern.open` and `lantern.selectModel` are registered commands (`LANTERN_MODEL_COMMAND_OK`).
  - Existing M4 walk still passes: select-stop, Next/question/answer correct/Continue, Next/Skip, `Open in file` (lines 297–299 in `src/db/sqlite.ts`), real ask in 8,922 ms (message role `guide`, anchored to `Repo's read entry point`, answer cites `src/db/sqlite.ts:298-300`), Finish and Start over; `LANTERN_SMOKE_OK touring`.
  - Not covered automatically: the interactive Quick Pick itself (catalog/selection logic is unit-tested; the Quick Pick is visual/manual).

## Findings

Append-only while `doing`.

### Implementation

- `src/shared/model.ts`: `formatGuideModel` maps empty/null to `default model` and `provider/model#variant` to `provider · model#variant`; used by the webview button (host never needs to format).
- `src/agent/models.ts`: `parseOpenCodeModels` keeps only whitespace-free `provider/model[#variant]` lines, dedupes and sorts by provider then id; `listOpenCodeModels` spawns `opencode models` with the resolved login-shell PATH, 20 s timeout, trims stderr for errors, caches successful results for 60 s keyed by binary setting + root (`clearModelCatalogCache` for tests); missing binary → `AgentError("opencode-missing")`, non-zero exit → `agent-error`, timeout → `agent-timeout`. `modelPickItems` is pure and vscode-free so it can be unit-tested.
- `src/panel/modelPicker.ts`: separate host module because it imports `vscode`; Quick Pick uses separators for providers, first item `Use the default model`, marks current, and falls back to an input box when listing fails or returns no models. Selection writes `lantern.opencodeModel` at `ConfigurationTarget.Global` (never workspace settings, so the no-repo-writes invariant holds) and warns when the effective value differs.
- `src/extension.ts` + `package.json`: command `lantern.selectModel` (`Lantern: Select guide model`), activation event, updated `lantern.opencodeModel` description.
- `src/panel/LanternPanel.ts`: passes `getModel` to `GuideSession` and `OpenCodeAdapter`; handles the `select-model` action before the debug branch; subscribes to `workspace.onDidChangeConfiguration` for `lantern.opencodeModel` and calls `session.refreshModel()`; disposes the listener with the panel.
- `src/panel/guideSession.ts`: `GuideSessionOptions.getModel`, `guideModel()` trimmed, `refreshModel()` updates `guideModel` on `choosing`/`touring` without rebuilding state; `makeTouringState` and `showChoosing` include it; ask answer role is `guide`, neutral empty/error/timeout copy.
- `src/shared/messages.ts`: `ActionId` adds `select-model`; `ChoosingState.guideModel`, `TouringState.guideModel`; `AskMessage.role` is `you | guide | error`.
- `src/panel/states.ts`: `agent-timeout`, `agent-error`, `agent-nonjson` get secondary `Change model` (`select-model`); agent timeout/error messages neutral ("The guide …"); `opencode-missing` and settings path remain OpenCode-specific until M6.
- Webview: `GuideModelButton` shows `Guide: {label}` as a ghost button with `title="Change guide model"` and an aria-label including the current label; placed in the choosing header (next to `Regenerate`) and the touring header (next to `Choose another flow`). Ask heading/label `Ask the guide…`, role label `Guide`, waiting indicator/announcement `The guide is thinking…`. CSS gives the model button muted color, ellipsis at 280 px and link color on hover; header action groups use flex gap.
- Tests updated: `tests/webviewStates.test.tsx` (guideModel fixtures, model button assertions, neutral ask copy, `Change model`), `tests/states.test.ts` (new copy/actions), `tests/guideM4.test.ts` (`guide` role, neutral messages, empty answer, guideModel/refreshModel), `tests/host/smoke.cjs` (command registration, guideModel state, config-change refresh, `guide` role).

### Notes

- Real `opencode models` on this machine lists 42 models: 31 under `opencode-go/` and 11 under `opencode/` (all `provider/model` single-token ids). The picker groups whatever the command prints, so additional configured providers appear without code changes.
- An in-flight request keeps its model because the adapter reads `lantern.opencodeModel` when spawning; a selection change applies to later runs and refreshes the indicator.
- Removing the Trail-generated `graft/` cache directory from the repo and adding `graft/` to `.gitignore` keeps the working tree clean (it was created by running Trail commands in this repo).

### Fold-back

- `docs/01-flow.md`: F4 neutral copy/role/empty answer, new F7 model selection flow, Errors table with `Change model` actions and neutral agent messages.
- `docs/03-editor.md`: header model indicator, choosing header, ask copy/role, new model-picker UI copy row and updated command palette/ask rows.
- `docs/04-agent.md`: model catalog (`opencode models`, parsing, cache, timeout, global setting, fallback) and provider-neutral student-facing copy.
- `docs/05-build.md`: manifest commands/config, `opencode models` external command, milestones M5–M10 and parked e-learning list.
- `PRODUCT.md`: status, selected-model wording, provider non-goal revised, cost metric and model-risk mitigation.
- `README.md`: status, guide model selection feature, requirements, usage, setting, architecture tree, testing, known limitations, roadmap.
- `AGENTS.md`: current state now M0–M5 verified, next M6.
- No ADR needed (settings target and picker design are easily reversible).
