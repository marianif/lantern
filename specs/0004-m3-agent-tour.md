# 0004 — M3 agent and tour

Status: verified
Milestone: M3
Covers: `docs/01-flow.md` (F1–F2, F6 cache), `docs/03-editor.md` (proposing, choosing, generating, timeline shell), `docs/04-agent.md` (OpenCodeAdapter, context builders, prompts, validation pipeline), `docs/05-build.md` (M3)
Next step: done; next increment is 0005 (pending until M4 starts).

## Goal

Make Lantern generate real content: the local OpenCode agent proposes flows from the Trail graph, the student chooses one (or types a goal), the agent plans a validated tour with one repair retry, and the tour is persisted and shown in the editor tab as a working timeline.

## Scope

- `src/agent/config.ts`: proposal 60 s, tour 300 s (raised from 120 s in this slice, see Findings), ask 120 s timeouts.
- `src/agent/OpenCodeAdapter.ts`: spawn `opencode run --format json` with stdin prompt, `--title`, optional `--session`, optional `--model`; NDJSON parsing into `AgentEvent`; session id capture; timeouts; AbortSignal cancel; typed `AgentError` (`opencode-missing`, `agent-timeout`, `agent-error`) and `AgentCancelledError`; `collectRun` helper concatenating text parts.
- `TrailAdapter`: `map()` wrapper (`trail map --json --no-refresh`) and `ask(query, limit)` wrapper (`trail ask <query> <root> --json --no-refresh -n 8`) with validated shapes.
- `src/agent/json.ts`: code-fence stripping and first-balanced-object extraction.
- `src/agent/context.ts`: `buildProposalContext` (≤ ~24k chars), `buildTourSlice` (≤ ~32k chars, 3-hop calls/references slice, model-ish nodes, source excerpts ≤ 80 lines for top 12), `buildAskContext` (≤ ~16k chars, implemented for M4).
- `src/agent/prompts/{proposals,tour,ask,repair}.md` + `src/agent/prompts.ts` builders (English instructions and output; esbuild `.md` loader; vitest `.md` loader).
- `src/tours/generate.ts`: `generateProposals`, `generateTour` with one repair retry in the same OpenCode session, validation via `validateProposalDraft` / `validateTourDraft`, persistence of proposals/tour through `LanternStore`, typed `GenerationError`.
- `GuideSession` + `LanternPanel` + webview: F0 continues into `proposing` → `choosing` (flow cards, `Regenerate`, free-text goal, `Resume` recents); `generating` (`Building the route…`, `Cancel`); `touring` shell with header + clickable timeline (stop selection persisted); `Choose another flow`; retry/describe-goal/choose-another-flow actions; storage under `context.globalStorageUri`; debug hook extended with `choosing` and `generating` fake states.
- Tests: JSON extraction, OpenCodeAdapter fake binary (events, error/timeout/abort/flags), map/ask wrappers, context builders, generate repair loops and stale, GuideSession proposal/tour paths with fake agent + real store, SSR surfaces choosing/generating/timeline; host smoke on Trackly generating a real tour through local OpenCode.

## Out of scope

- Code pane (Shiki, excerpt, highlight, `Open in file`), full guide pane (`Why we are here`, relation, neighbor lists), prediction questions, ask composer/answer UI, stale banner, finish state (M4).
- Token streaming (not available through `--format json`, see 0001).
- OpenCode server API/websocket, no-tools profile.
- Edits to the graph slice algorithm beyond the documented budget.

## Contract delta

- **Tour timeout raised from 120 s to 300 s.** A real tool-heavy generation on Trackly took 177.7 s with the 120 s limit and was killed; the same prompt with a longer limit returned a valid draft. `src/agent/config.ts` sets `TOUR_TIMEOUT_MS = 300_000`; `docs/04-agent.md` (Timeouts) and `PRODUCT.md` (threshold) updated.
- **Adapter request carries an optional `timeoutMs`.** Generation passes the proposal/tour timeout explicitly; the default remains `ASK_TIMEOUT_MS`. `docs/04-agent.md` interface snippet updated.
- `touring` in M3 is a shell: header, clickable timeline, selected stop summary (`Why we are here` + title/why/location). M4 adds code/guide panes, question block, ask box and footer without changing the tour data contract.
- `docs/04-agent.md` Backed by now names the implemented files (`src/agent/*`, `src/agent/prompts/*.md`, `src/tours/generate.ts`).

## Approach

- OpenCodeAdapter owns process lifecycle and NDJSON parsing behind an `AgentRunner` interface (`run(req): AsyncIterable<AgentEvent>`); generation code consumes it through `collectRun`, so tests use a scripted fake runner.
- Every prompt is self-contained (context + instructions from `.md` templates); tools remain available to the agent per `docs/04-agent.md`; outputs are extracted with `extractJson`, validated, and repaired once in the same session on JSON/shape/validation failure (never on stale or cancellation).
- `generateProposals`: cached ProposalSet is checked by `GuideSession` via `store.loadProposalSet(stamp)`; on miss, context = `trail.map()` + optional `trail.ask(goal)` + snapshot; valid set saved to store.
- `generateTour`: seed = proposal `startNodeId` or best-connected resolved `trail.ask` hit for a student goal; slice built from snapshot; `graphStamp` captured before the agent call and re-read after it; validation failure triggers one repair; success saves the tour. `GuideSession` sets progress `{currentStop: 0, visited: [], answers: {}}`, sets the current tour id, and posts `touring`.
- `GuideSession` keeps a `lastRequest` for `Retry` and an `AbortController` for `Cancel`; cancel restores the previous choosing/touring state without showing an error; `select-stop` updates currentStop/visited and persists progress.
- Panel gets `LanternStore.forRepo(context.globalStorageUri.fsPath, root)` and `OpenCodeAdapter` (settings `lantern.opencodePath`, `lantern.opencodeModel`, output channel log).
- Debug env states add `choosing` (two sample flows) and `generating` (sample flow title) for visual checks; host tests can call `LanternApi.dispatchMessage` (internal, not a product contract).

## Tasks

- [x] T1 — Agent layer: `config.ts`, `OpenCodeAdapter.ts`, `json.ts`; tests for events, flags, errors, timeout, abort, extraction.
- [x] T2 — Trail map/ask wrappers + context builders + prompt templates/builders; tests for budgets, seed ranking, excerpts, ask context, prompt content.
- [x] T3 — `generate.ts` orchestration with proposal/tour validation, repair retry, stale, cancellation, persistence; tests with fixture + fake runner.
- [x] T4 — GuideSession/Panel/webview: choosing, generating, timeline shell, cancel/retry/regenerate/resume/select-stop; storage wiring; SSR tests; existing M1/M2 tests updated.
- [x] T5 — Validate: `npm run typecheck`, `npm test`, `npm run build`; Extension Development Host smoke on Trackly: real proposals, choose a flow, real tour appears in the timeline.
- [x] T6 — Fold back contract clarifications/findings into docs; set verified; update index/coverage; commit.

## Verification

- `npm run typecheck`, `npm test`, `npm run build` pass.
- OpenCodeAdapter: fake binary NDJSON `step_start`/`text`/`tool_use`/`step_finish` parsed; session id captured; prompt arrives on stdin; `--session` and `--model` forwarded; error event → `agent-error`; non-zero exit → `agent-error`; timeout → `agent-timeout`; abort → `AgentCancelledError`; missing binary → `opencode-missing`.
- Context: proposal context ≤ 24k chars includes map, entrypoints, model-ish nodes, hubs and goal hits (isolated hits last); tour slice ≤ 32k chars includes 3-hop nodes, model-ish nodes, excerpts ≤ 80 lines; ask context ≤ 16k includes tour/stops/current excerpt/neighbors/question; prompt builders include the instruction text from the `.md` files and the context.
- Generate: valid proposal JSON (fenced or plain) yields ProposalSet persisted in store; invalid first response triggers exactly one repair in the same session; second failure maps to `no-proposals` / `agent-nonjson`; valid tour draft yields enriched Tour with `openCodeSessionId` and persisted; V8 last-stop question repaired on retry; still invalid → `tour-invalid`; graph stamp change → `stale` with no repair; cancelled run → `AgentCancelledError`.
- GuideSession: F0 → proposing → choosing (cache hit avoids agent call; regenerate bypasses cache); choose-flow → generating → touring, progress/current saved; cancel returns to choosing without error; retry re-runs last request; choose-another-flow returns to choosing; resume recent tour restores current stop; select-stop updates state and progress.
- Webview SSR: choosing renders heading, flow cards with `Starts at`, `Regenerate`, free-text input/placeholder/button, `Resume` rows when present; generating renders flow title, `Building the route…`, progress bar, `Cancel`; timeline renders stop buttons with `aria-current` on the current stop and the selected stop summary.
- Extension Development Host on Trackly: real `opencode` proposals appear (3–5 flows), selecting one yields a validated tour shown in the timeline; record the chosen flow and stop count in Findings. No writes to Trackly by Lantern (only OpenCode reads/Trail queries; proposals/tours in globalStorageUri).
- `git status` clean after fold-back commit; spec verified; index updated.

## Findings

Append-only while `doing`.

### Implementation

- `src/agent/OpenCodeAdapter.ts`: spawns the resolved `opencode` binary with `run --format json --title <title> [--session <id>] [--model <model>]` and writes the prompt to stdin; parses NDJSON lines into the documented `AgentEvent` union; yields events as they arrive; an `error` event is yielded and then throws `AgentError("agent-error", message, error.type)`; non-zero exit → `agent-error` with stderr summary; timeout kills with SIGTERM (SIGKILL fallback at 1.5 s) and throws `agent-timeout`; `AbortSignal` aborts with `AgentCancelledError`; missing/unresolvable binary → `opencode-missing`; non-JSON stdout lines are logged and ignored. `collectRun` concatenates all `text` parts and captures the session id.
- `src/agent/config.ts`: `PROPOSAL_TIMEOUT_MS = 60_000`, `TOUR_TIMEOUT_MS = 300_000`, `ASK_TIMEOUT_MS = 120_000`.
- `src/agent/json.ts`: strips a leading/trailing code fence, scans for the first balanced top-level `{}` respecting strings/escapes/nesting, returns `null` if absent or invalid.
- `TrailAdapter` additions: `map()` → `trail map <root> --json --no-refresh`, `ask(query, limit = 8)` → `trail ask <query> <root> --json --no-refresh -n <limit>`, both with zod-checked shapes (`TrailMap`, `TrailAskResult`, `TrailAskHit`); failure → `unsupported-graph-layout`.
- `src/agent/context.ts`: `compactNodeLine`, `isModelish`, `mapAskHits` (pointer → node by `(path, span)`, connected nodes by degree descending, isolated degree-0 hits last), `trimTrailMap` (≤ 4000 chars), `buildProposalContext` (repo header, map, up to 40 entrypoints, 40 model-ish nodes, 30 hubs, goal seed hits; clamp 24,000), `buildTourSlice` (3-hop BFS over calls/references both directions, cap 200 nodes; model-ish nodes; top 12 non-file excerpts ≤ 80 lines with `…`; header reserves 13k for excerpts; clamp 32,000), `readExcerptBySpan`/`readNodeExcerpt`, `buildAskContext` (tour, goal, stops, current stop, neighbors, source excerpt capped 160 lines, question; fixed budget 16,000 keeping the question at the end).
- Prompts live in `src/agent/prompts/{proposals,tour,ask,repair}.md` (English instructions, placeholders) and `src/agent/prompts.ts` (`buildProposalsPrompt`, `buildTourPrompt`, `buildAskPrompt`, `buildRepairPrompt`). esbuild bundles `.md` as text (`loader: { ".md": "text" }`) and Vitest has a pre-load plugin that returns the file content as a string; `src/agent/md.d.ts` declares `*.md`.
- `src/tours/generate.ts`: `generateProposals` builds context (map + optional ask when a goal is given), calls the agent with `PROPOSAL_TIMEOUT_MS`, validates, repairs once in the same session on non-JSON/shape/validation failure (repair prompt lists errors and previous output), throws `GenerationError("agent-nonjson")` or `"no-proposals"` after the retry, `"stale"` immediately on V11; saves valid set via `store.saveProposalSet`. `generateTour` picks the seed (flow `startNodeId`, or highest-connected mapped ask hit for a goal; no mapped hit → `GenerationError("no-proposals")`), builds the slice/prompt, calls the agent with `TOUR_TIMEOUT_MS`, validates with `openCodeSessionId` from the run, repairs once in the same session, throws `"stale"` on V11, `"agent-nonjson"` / `"tour-invalid"` after the retry; saves valid tour via `store.saveTour`. Agent errors and cancellations propagate unchanged (`AgentError`, `AgentCancelledError`).
- `GuideSession`: `proposing` → automatic `loadProposals` when an agent is present: cache hit by `store.loadProposalSet(stamp)` avoids the agent; otherwise `generateProposals` and `choosing` with flow cards + `Resume` recents from `store.listTours()`/progress. `chooseFlow`/`generateFromGoal` → `generating` → `generateTour` → save progress `{currentStop:0, visited:[], answers:{}}`, `setCurrentTourId`, `touring`; `selectStop` adds the stop to visited (sorted unique), updates currentStop and persists; `resumeTour` restores saved currentStop; `regenerate` bypasses cache (`proposing` → agent); `cancel` aborts the controller, increments the op sequence and restores the previous choosing/touring state without an error; `retry` re-runs the last failed request (tour request with a fresh controller/session, or proposals ignoring cache); `choose-another-flow` returns to cached proposals or reloads; `describe-goal` shows choosing with the last flows (possibly empty, free-text still present). Existing M1 tests without an agent keep the M1 placeholder behaviour (`proposing` stops there).
- Errors map as: `AgentError` → `opencode-missing` / `agent-timeout` / `agent-error` (detail from error type or message); `GenerationError` → `no-proposals` / `agent-nonjson` / `tour-invalid` / `stale`; `TrailError("graph-missing")` → `graph-missing`.
- `LanternPanel`: constructs `LanternStore.forRepo(context.globalStorageUri.fsPath, root)` when a root exists, `OpenCodeAdapter` from settings `lantern.opencodePath` / `lantern.opencodeModel`, routes new webview messages `choose-flow`, `generate-goal`, `regenerate`, `resume-tour`, `select-stop` and `action` to `GuideSession`; exposes static `dispatchMessage(root, message)` and `dispatchAction` for host tests (extension `activate()` returns `LanternApi` with `getStates`, `dispatchAction`, `dispatchMessage` — internal, not a product contract).
- Webview: `StateSurfaces.tsx` adds `ChoosingSurface` (heading `Choose a path`, `Regenerate`, flow cards with `Starts at`, free-text input with placeholder + `Generate tour`, `Resume` rows with `Continue`), `GeneratingSurface` (flow title, `Building the route…`, progress bar, `Cancel`), `TouringSurface` (header title + `Stop i of n` + `Choose another flow`, timeline `<nav aria-label="Tour stops">` with stop buttons and `aria-current="step"`, selected stop summary with `Why we are here`, title, why, `path:span · name`). `App.tsx` posts `choose-flow`, `generate-goal`, `regenerate`, `resume-tour`, `select-stop` and action messages. Debug hook adds `choosing` (2 sample flows) and `generating`.
- Tests: 14 vitest files, **123 tests green**: new `json.test.ts`, `opencodeAdapter.test.ts` (8 tests: events/flags, defaults, error event, non-zero exit, timeout, abort, missing binary, pre-aborted signal), `context.test.ts` (heuristics, ask mapping, map trim, proposal context, slice budget, excerpt cap, ask context, prompts), `generate.test.ts` (proposal success/goal/fenced/repair/agent-nonjson/no-proposals/stale; tour success/V8 repair/tour-invalid/nonjson/stale/goal seed/no seed hit/cancellation/timeout propagation), extended `guideSession.test.ts` (7 M3 tests), `trailAdapterGraph.test.ts` (map/ask wrappers), `states.test.ts`, `webviewStates.test.tsx` (choosing, no Resume, generating, touring timeline/aria-current/summary), plus updated M1/M2 suites. `npm run typecheck` and `npm run build` pass.

### Extension Development Host on Trackly (real OpenCode)

Two smoke runs with `LANTERN_SMOKE_EXPECT=touring` via `/Applications/Visual Studio Code.app/Contents/MacOS/Code` with temp user-data/extensions dirs:

1. **First run:** real proposals returned **5 flows** (`Log an expense from smart capture`, `Classify expense text through the AI proxy`, `Open and hydrate the expenses database`, `Show the paywall and check subscription status`, `Manage shared app state and wallet changes`). Choosing the first flow (`src/components/organisms/use-add-expense.ts#useAddExpense`) hit **`agent-timeout` at the old 120 s tour limit**. Re-running that exact tour prompt from a standalone probe took **177.7 s** and produced a valid 7,177-char draft (`From capture bar to saved expense`) after about a dozen tool calls (trail/read/shell); an earlier probe of the same prompt hit an OpenCode `error` event `Transport: ECONNRESET` at 25.5 s (mapped to `agent-error`). This is why `TOUR_TIMEOUT_MS` was raised to 300 s (see Contract delta).
2. **Second run (after the timeout change):** proposals returned **5 flows** (`Boot the app from the saved database`, `Speak an expense and get it classified`, `Save a new expense through the store`, `Publish the month to the home-screen widget`, `Understand what Pro unlocks on the paywall`). Choosing the first flow (`src/db/sqlite.ts#open`) produced a validated tour in the timeline:
   - Title: `Boot from saved database into typed store`; 9 stops; `openCodeSessionId` captured; `graphStamp` `7c6e1052fff45890`.
   - Stops: 0 `src/db/sqlite.ts#open` (null) → 1 `src/db/sqlite.ts#migrate` (`calls`) → 2 `src/db/sqlite.ts#createSqliteRepo.hydrateAll` (`conceptual`) → 3 `src/db/sqlite.ts#readAll` (`calls`) → 4 `src/db/mappers.ts#toSettings` (`calls`) → 5 `src/db/mappers.ts#toExpense` (`conceptual`) → 6 `src/db/mappers.ts#toCategory` (`conceptual`) → 7 `src/db/mappers.ts#toWallet` (`conceptual`) → 8 `src/store/tracklySlice.ts#stateHydrated` (`conceptual`). 3 structural edges + 5 declared conceptual jumps with notes; all questions valid on transitions, none on the last stop.
   - Smoke assertions passed: `LANTERN_SMOKE_TOUR_OK`, `LANTERN_SELECT_STOP_OK` (dispatch `select-stop` index 1 → `currentStop` 1, persisted through the same `LanternStore` path), `LANTERN_SMOKE_OK touring`; the `Lantern` tab was present.
- Note: the `touring` surface rendered in M3 is the shell (header + clickable timeline + selected stop summary; no code/guide panes yet, M4). The host smoke reaches it through the real `GuideSession` path.

### Fold-back

- `docs/04-agent.md`: timeout line now 300 s with the 177.7 s observation and the 120→300 raise; latency note updated; adapter interface includes `timeoutMs?: number`; Backed by names `src/agent/*`, `src/agent/prompts/*.md`, `src/tours/generate.ts`.
- `PRODUCT.md`: "Tour generated" threshold `≤ 120 s` → `≤ 300 s`.
- `README.md`, `AGENTS.md`, `specs/README.md`: M3 verified; next increment 0005 pending; spec 0004 linked.
- No ADR needed: the timeout raise is a small reversible constant; recorded in docs + spec.
END
