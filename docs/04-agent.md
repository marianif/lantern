# 04 — Trail and OpenCode integration

> **Answers:** how Lantern talks to Trail (graph engine) and to the local OpenCode agent; what goes into context and prompts; how outputs are validated; transport, timeouts, failure handling.
> **Does not answer:** data shapes (`docs/02-model.md`), states and UI (`docs/01-flow.md`, `docs/03-editor.md`), build steps (`docs/05-build.md`).
> **Backed by:** `src/trail/*` (TrailAdapter, graph, shell), `src/agent/*` (agent types, backends, Codex/OpenCode adapters, model catalog) + `src/agent/prompts/*.md`, `src/tours/generate.ts`, `src/shared/backend.ts`. Facts marked **verified in M0** come from `specs/0001-m0-spike.md` and `spikes/m0/`.

## TrailAdapter

- **Binary:** setting `lantern.trailPath` (default `trail`), else resolved through a login shell (`zsh -ilc 'command -v <name>'`) and cached. Tested with Trail **0.30.5**.
- **Root:** the workspace folder. The graph must live at this root (the adapter passes `<root>` explicitly to every Trail command). Multi-root: one root chosen in F0.
- **Commands** (all JSON via `--json`, all with `--no-refresh` where supported so a query never triggers a hidden rebuild):
  - `trail status <root> --json` — graph presence, node/edge counts, sync state.
  - `trail build <root>` — only when the student presses `Build with Trail`. Never `--deep`.
  - `trail map <root> --json --no-refresh` — clusters, hubs and hotspots for the proposal context.
  - `trail ask <goal> <root> --json --no-refresh -n 8` — seed hits for a student-typed goal.
  - `trail callers <symbol> <root> --json --no-refresh [--direction out] [--depth 1]` — guide-pane neighbor lists.
  - `trail skeleton <file> <root> --json --no-refresh` — optional compact signatures.
  - `trail callers --json` (observed in M2): `{ query, matches: [{ symbol: { id, name, kind, path, span }, hits: [{ id, relation, depth, name, kind, path, span }] }], saved: { files, baselineChars } }`; the adapter adds `--no-refresh` and validates this shape.
- **Verified JSON shapes (Trail 0.30.5, M0):**
  - `trail status --json`: `{ codeMap: { nodes, inSync }, learnings: { repo, branches, personal }, workspace, week: { savedTokens } }`.
  - `trail map --json`: `{ totals: { files, symbols, edges, languages[] }, dirs, scopes: [{ scope, dirs: [{ path, files, symbols, languages, hubs: [{ name, kind, path, span, inDegree }], isFile }], dropped }], hotspots, dropped, saved }`.
  - `trail ask --json -n 8`: `{ query, mode: "lexical", hits: [{ kind, title, pointer: "path:Lstart-Lend", snippet, score, scope }], scopes, coverage, coverageStrong, notesChecked }`. A hit `pointer` is not a node id: resolve it to a node by matching `path` and `span` in the graph snapshot. Lexical queries can rank marketing/blog pages first; the seed list must be down-ranked by graph degree (isolated hits are poor starts).
- **Graph snapshot (implemented in M2, `src/trail/graph.ts` + `TrailAdapter`):** nodes and edges are read from `.trail/cache/.graph/wiring.json` in a Trail-wired repo (Trackly: 2,949,640 bytes, `graphStamp` `7c6e1052fff45890`), else `<root>/graft/.graph/wiring.json` after a plain `trail build` on an unwired repo (M1 finding). The adapter checks both layouts in that order and never hardcodes `.trail/cache`; snapshot and `graphStamp` (sha256 first 16) are cached by `(file, mtimeMs, size)`. Interface: `loadGraph(): { snapshot, graphFile, graphStamp }`, `snapshot()`, `graphStamp()`, `neighbors(nodeId, { direction, relations })` (calls + references only, contains/imports excluded). Missing file → `graph-missing`; unparsable file → `unsupported-graph-layout`. No other module reads this file.
- **graphStamp:** first 16 hex chars of sha256 of the `wiring.json` bytes; cached in memory by `(absolutePath, mtimeMs, size)`.
- **Sources for the code pane and prompts:** node `path` + `span` resolved against root, read with `fs.readFile`; span regex `^L(\d+)-L?(\d+)$` (observed forms `"L19-L91"`, `"L13-L13"`). Line bounds use `text.split('\n').length` — see `docs/02-model.md` (Graph facts) for the trailing-newline rule.
- **No network, no telemetry.** All Trail calls run with the repo root as `cwd`.

## Agent backends

- **Core contract (`src/agent/agent.ts`):** `AgentRunner.run({ prompt, sessionId?, title?, signal, timeoutMs? }) → AsyncIterable<AgentEvent>`; `AgentError` has failure class `agent-missing | agent-timeout | agent-error`, optional `detail` and optional `backend` id; `collectRun` concatenates `text` events, tracks `sessionID` and returns all events.
- **Registry (`src/agent/backends.ts`):** each `AgentBackend` descriptor has `id`, `label`, `binarySetting`, `modelSetting`, `defaultBinary`, `modelPlaceholder`, `capabilities: { sessions, tools, modelCatalog }`, `createRunner(options)` and optional `listModels(options)`. `ConfiguredAgentRunner` reads `lantern.backend` on every call, caches one adapter per backend id, and passes binary/model settings through callbacks so setting changes apply to later runs.
- **Backends:**

| Id | Label | Binary setting | Model setting | Capabilities | Status |
|---|---|---|---|---|---|
| `opencode` (default) | `OpenCode` | `lantern.opencodePath` (default `opencode`) | `lantern.opencodeModel` (empty = OpenCode default) | sessions, tools, model catalog (`opencode models`) | verified end to end |
| `codex` | `Codex` | `lantern.codexPath` (default `codex`) | `lantern.codexModel` (empty = Codex default; manual input, no catalog) | sessions, tools (read-only sandbox) | verified end to end (fresh tour + ask with session resume on Trackly, codex-cli 0.163.0) |

- **Selection:** `lantern.backend` is a setting (`opencode` default, `codex`); the student changes it through `Lantern: Select guide backend` (native Quick Pick, writes the Global setting) or the `Change backend` action on `agent-missing` (F7 in `docs/01-flow.md`). The header shows `Guide: {Backend} · {model}` via `formatGuideEngine` (`src/shared/backend.ts`). Unknown backend ids fall back to `opencode`.
- **Sessions on the tour:** `Tour.agentSession?: { backend, sessionId }` replaces the old `openCodeSessionId`; legacy tours migrate on load (`docs/02-model.md`). Ask resumes the stored session only when the active backend matches `agentSession.backend` and the backend supports sessions; otherwise it starts a new session and appends the previous exchange on the current stop to the ask context. `generateTour` records `agentSession` with the active backend id.
- **Failure copy:** `agent-missing` is dynamic (`{Backend} is not installed or not on PATH.`) with actions `Open settings` (`lantern.opencodePath` or `lantern.codexPath`) and `Change backend`. Agent wait/error copy is provider-neutral (`The guide is thinking…`, `The guide did not respond in time.`, `The guide could not complete the request.`, `The guide is not responding.`, `The guide is not installed or not on PATH.`, `The guide returned an empty answer.`). Ask messages carry role `you | guide | error`.
- **M6b pending:** Claude Code CLI and Gemini CLI adapters are not implemented yet because those CLIs were not available on the development machine for the spike-first verification; their provider models remain reachable through OpenCode when configured there.

## OpenCodeAdapter

- **Binary:** setting `lantern.opencodePath` (default `opencode`), same PATH resolution. Tested with **OpenCode 2.4.3** on macOS.
- **Model:** setting `lantern.opencodeModel` (default `""` → OpenCode's configured default), passed as `--model` when set. The student picks it through `Lantern: Select guide model`, the `Guide: {Backend} · {model}` header button or the error action `Change model` (F7 in `docs/01-flow.md`). The picker runs `opencode models` with the same login-shell PATH (stdout lines `provider/model[#variant]`; parsed by `src/agent/models.ts` into provider, name and optional variant; 20 s timeout; cached 60 s), writes `lantern.opencodeModel` at VS Code's Global configuration target (never workspace settings), and falls back to a manual model-id input when listing fails or returns nothing. The UI displays `formatGuideEngine("opencode", id)` → `OpenCode · default model` or `OpenCode · provider · model#variant`.
- **Transport (verified in M0):** spawn `opencode run --format json` with `cwd = repo root`, `--title <title>` (`Lantern — <repo>`), optional `--session <id>`, and the prompt written to **stdin**. Positional argument delivery also works (tested at 10,979 chars); stdin is preferred so long prompts never hit ARG_MAX (tested at 20,643 chars). It uses the student's local OpenCode background service, agent and model configuration; the extension holds no API key and does not pass `--auto`.
- **Event stream (verified in M0):** NDJSON, one JSON object per line. Observed event `type` values: `step_start`, `text`, `tool_use`, `step_finish`, `error`. Every event carries top-level `type`, `timestamp`, `sessionID`; content lives under `part`. `part.text` is the **complete** text of one part, not a token delta.
  - Success example: `step_start` → `text` (`part.text`) → `step_finish` (`part.tokens`, `part.cost`).
  - With tools: extra `step_start` / `tool_use` / `step_finish` steps; `tool_use` has `part.tool` (e.g. `execute`) and `part.state.status` (e.g. `completed`).
  - Failure: an `error` event with `error.type`, `error.message`, `error.status` (e.g. `provider.free-limit`, HTTP 429) and a non-zero exit code. Error events map to `agent-error`.
  - Abort: killing the process with SIGTERM ends the run cleanly (observed exit code 143, no orphan `opencode run` process after 1 s).
- **No token streaming in the MVP:** `--format json` delivers each text part complete, at the end of a step (observed: a 740-character answer arrived as one `text` event; only `step_start` came earlier). The guide pane shows a waiting indicator and renders the answer when the `text` event arrives. Token-level streaming would need a different transport (server API/websocket) and is deferred (`docs/05-build.md`).
- **Tools are available and may be used (verified in M0):** the default `build` agent has wildcard allow permission. In the M0 tour probe, a self-contained prompt saying "use only the provided listing" still triggered two `execute` tool calls that ran `trail status` and `trail callers`; they completed without any approval prompt or block. The MVP therefore **accepts tool use**: the prompt slice is the starting context, not a whitelist, and validation checks every stop against the full graph snapshot (V1 in `docs/02-model.md`). No `--auto` is passed. If a tool permission is configured as `ask` and blocks a headless run, the request ends as `agent-timeout`.
- **Rejected for the MVP — no-tools profile (verified in M0):** a custom agent with `permission: {"*": "deny"}` works only with `--standalone` and `OPENCODE_CONFIG` (the background service ignores the env config); standalone needs an explicit `--model` or it falls back to a free model (`provider.free-limit`). With tools denied, the tested model answered a simple prompt correctly but, on the tour prompt, emitted raw tool-call markup (DSML) as text instead of JSON. Not reliable enough for M3; revisit only if tool side effects become a concern.
- **Sessions (verified in M0):** capture `sessionID` from any event (every event repeats it), store it on the tour (`agentSession: { backend: "opencode", sessionId }`), and pass `--session <id>` on later runs. The follow-up returned the same session id and remembered the previous turn. If the session cannot be resumed, start a new one and update the tour.
- **Adapter interface (host-facing, `src/agent/agent.ts`):**
  ```ts
  type AgentEvent =
    | { type: "step_start"; sessionID: string }
    | { type: "text"; sessionID: string; text: string } // complete text part
    | { type: "tool_use"; sessionID: string; tool: string; status: string }
    | { type: "step_finish"; sessionID: string; tokens?: unknown; cost?: number }
    | { type: "error"; sessionID: string; error: { type: string; message: string; status?: number } };

  interface AgentRunner {
    run(req: {
      prompt: string;
      sessionId?: string;
      title?: string;
      signal: AbortSignal;
      timeoutMs?: number; // defaults to ASK_TIMEOUT_MS; generation passes the proposal/tour timeout
    }): AsyncIterable<AgentEvent>;
  }
  ```
  The raw CLI event shape is parsed inside the adapter; the webview never sees raw CLI objects.
- **Text assembly:** concatenate all `text` events in order, then extract JSON for generation calls or render the whole string for ask calls. JSON extraction ignores `tool_use` / `step_*` events.
- **Timeouts and cancel:** proposals 60 s, tour 300 s (flows, goals and file tours), ask 120 s, teach back 120 s total (constants in `src/agent/config.ts`). The tour timeout was raised from 120 s in M3: a tool-heavy tour on Trackly took 177.7 s before returning a valid draft (`specs/0004-m3-agent-tour.md`, Findings). `AbortSignal` kills the child process (SIGTERM). Transport errors are not retried automatically (the UI offers `Retry`); JSON/validation failures get exactly **one** repair retry in the same session. Observed latency on the student's warm local OpenCode is recorded in `specs/0001-m0-spike.md` (M0) and `specs/0004-m3-agent-tour.md` (M3): seconds for tiny prompts, tens to hundreds of seconds for proposal/tour-sized prompts, with high run-to-run variance and tool-call loops.
- **JSON extraction:** trim; strip a leading/trailing code fence if present; take the first balanced top-level JSON object; parse; zod-validate. On failure, send the repair prompt with the validation error codes and the previous output; ask for corrected JSON only. Still invalid → `agent-nonjson` or `tour-invalid`.

## CodexAdapter

- **Binary:** setting `lantern.codexPath` (default `codex`), same login-shell PATH resolution. Tested CLI: **codex-cli 0.163.0** on macOS, logged in with `codex login`.
- **Model:** setting `lantern.codexModel` (default `""` → Codex's configured default), passed as `--model` when set. Codex CLI has no local model catalog command, so `Lantern: Select guide model` asks for a model id in an input box (empty = default) and writes `lantern.codexModel` at the Global configuration target.
- **Transport (fresh run):** `codex exec --json --skip-git-repo-check --sandbox read-only [--model <id>] -` with `cwd = repo root` and the prompt written to **stdin** (`-`). The explicit `--sandbox read-only` keeps the agent able to inspect the repo and run read-only commands but never write to the student's files. No `--dangerously-bypass-approvals-and-sandbox` is ever passed.
- **Resume:** `codex exec resume --json --skip-git-repo-check [--model <id>] <sessionId> -` with the prompt on stdin. `sessionId` is the `thread_id` captured from the `thread.started` event; follow-up runs return the same thread id.
- **Event stream (JSONL):** observed on 0.163.0: `thread.started` (`thread_id`), `turn.started`, `error` (`message`; transient reconnect/transport errors while the CLI retries), `item.completed` (`item.type`: `error`, `agent_message`, `reasoning`, tool items such as `command_execution`), `turn.failed` (`error.message`). Mapping: `thread.started` → `step_start`; completed `agent_message` (`item.text`) → `text`; completed tool items (`command_execution`, `file_change`, `mcp_tool_call`, `web_search`, `todo_list`) → `tool_use`; `turn.completed` (with `usage` when present) → `step_finish`; `turn.failed` → `error` event and `AgentError("agent-error", message, "turn.failed", "codex")`. Transient `error` events and `item.completed` of type `error` are logged and kept as diagnostic detail, not thrown; a non-zero exit without `turn.failed` maps to `AgentError("agent-error", "Codex exited with code N", detail)` with the stderr summary or last error message.
- **Sessions:** captured from `thread.started` and stored as `agentSession: { backend: "codex", sessionId }`. Verified live on Trackly (`specs/0008-m6-codex-live.md`): a fresh tour of 7 stops was generated and asked a follow-up on the same session (8.2 s). Successful event shape (`thread.started` → `item.completed` `agent_message` → `turn.completed`) matches the fake-stream tests; the unauthenticated 401 failure shape is recorded in `specs/0007-m6-agent-backends.md`. A live Codex run requires `codex login` on the student's machine.
- **Timeouts and cancel:** same constants as OpenCode (`docs/04-agent.md` Timeouts above; `src/agent/config.ts`): proposals 60 s, tour 300 s, ask 120 s; `AbortSignal` sends SIGTERM then SIGKILL after 1.5 s, same cleanup path.

## Context builders

Compact node line: `id | kind | name | path:span | signature (≤ 120 chars)`.

- **Proposal context (≤ ~24k chars):** repo name; graph `meta` totals and languages; `trail map --json` trimmed (scopes, dirs, hubs); candidate entrypoints (node names/paths suggesting routes, handlers, screens, commands, `main`/`index`/entry, or high in-degree; cap 40); model-ish nodes (`interface`/`type`/`class`/`struct`/`enum` whose name or path suggests model/entity/schema/store/db or lives under `models/`, `entities/`, `types/`, `schema/`; cap 40); top 30 hubs by in-degree. If the student typed a goal, include `trail ask <goal> --json -n 8` hits, mapped to nodes and ranked with isolated hits last.
- **Tour slice (≤ ~32k chars):** start node (proposal `startNodeId` or the best-connected `trail ask` seed); all nodes within 3 edges from it following `calls`/`references` in both directions, cap 200 nodes, prioritized by reachability and degree; plus model-ish nodes reachable in the slice (cap 20). For the top 12 candidate symbols include a source excerpt of the symbol span only (≤ 80 lines each, truncated with `…`). The prompt offers these ids as the starting map; tools (Trail CLI) may be used to confirm or explore further real nodes; stops are validated against the full graph snapshot.
- **File tour context (≤ ~32k chars):** `buildFileTourContext({ root, snapshot, filePath })`: repo name; file header with the number of symbol nodes (`kind !== "file"`); compact node lines sorted by span start for the symbol nodes of that file (cap 120); flow-relation edges (`calls`/`references`) whose source and target are both in the file (cap 120); and the file's source with 1-based line numbers clipped to the remaining budget (`…(truncated)`). Files with fewer than 3 symbol nodes are rejected before any agent call (`file-not-tourable`, no repair). The prompt offers the listed ids as the starting map; tools may verify, stops are validated against the full graph snapshot plus V13.
- **Ask context (≤ ~16k chars):** tour title and goal; stop list (`order title nodeId name path`); current stop details; full span excerpt of the current symbol (cap 160 lines); relation + neighbors; the student's question. Historical turns travel in the backend session when it can be resumed; otherwise the last exchanges on the current stop (up to 6, each clipped, total ≤ 4k chars) are added as `Previous exchange on this stop:` before the question. The adapter repeats a short anchor line (tour title, current stop) on each ask.
- **Teach-back context (≤ 14k chars):** tour title and goal; every stop line (`order | title | symbol (kind) | path:span | relation | why`, plus jump note); real source excerpts per stop (up to 20 lines each, stopping when the remaining budget is exhausted); then `Student explanation:` with the student's text capped at 4,000 characters. Prompt `src/agent/prompts/teachback.md`: rubric (start/end, stop roles and connections, data/model creation or change, accuracy), response under 200 words in English Markdown with verdict line (`Strong` / `Almost there` / `Needs work`), 1–2 correct points and one gap/correction citing real `path:line`, one follow-up question; never invent references or output patches. Runs with `TEACH_BACK_TIMEOUT_MS = 120_000` using the same backend/session rules as ask (resume when the stored `agentSession` matches the active backend; update the tour session if the run returns a new id). Feedback is stored in `teachBacks/<tourId>.json` (`docs/02-model.md`).

## Prompts

All prompt instructions and all agent-produced student-facing content are **English**. Prompt files: `src/agent/prompts/proposals.md`, `tour.md`, `filetour.md`, `ask.md`, `teachback.md`, `repair.md`.

- **proposals** — role: a code-reading guide for a student who knows syntax and is new to this codebase. Given the graph context, propose 3–5 flows that represent the main user-visible or data paths (at most one model/data-model landmark flow); English title (≤ 10 words) and goal one-liner; `startNodeId` must be a real node from the offered candidates; flows must be traversable in the graph; never invent ids, files or paths. Output JSON only: `{"flows":[{"title":"…","goal":"…","startNodeId":"…"}]}`.
- **tour** — given the flow/goal and the seed slice, return a `TourDraft` JSON only: 3–10 stops; start at the proposal's `startNodeId` (or a seed for a student goal); English `title` and `goal`; each stop `title` short and `why` 1–3 English sentences addressed to the student; `relationFromPrevious` one of the enum values, `null` only on the first stop; when the relation is `conceptual`, a `jumpNote` explaining the real link (event, state, model usage); include a `question` on most transitions: prompt `Where do we go next?`, 2–4 plausible option labels (the correct one names the next stop; distractors are plausible nearby symbols), `correctIndex`, `explanation`; no question on the last stop; the agent may consult Trail through tools to verify relationships, but must not modify files; output JSON only, no markdown.
- **filetour** — given the file path and file context, plan a reading tour of that single file: 3–10 distinct real graph nodes of the file, starting with the part to read first and then covering the other important parts (exports, main behavior, helpers, types); same stop/title/why/relation/concept-note/question rules as tour; `title` ≤ 80 and `goal` ≤ 200 describing the file's role; never invent ids, files or paths and never modify files. Each stop's existing `why` (1–3 sentences, ≤ 400 chars per V7) also explains, when relevant and supported by the listed signatures and source: the part's role or layer (entry/routing, validation, business rule, data access, infrastructure, types/contracts), the data contract at that boundary (what goes in and what comes out: parameters, return shape, payload or record), and why the part is separate from its caller or callee when an intermediate step or layer could look redundant; only state what the code supports, never invent types/behavior/invariants. Prompt-only: no new fields and no UI.
- **ask** — answer the student's question about the current stop in English, grounded in the provided context (and Trail tools if available); ≤ 200 words unless a longer explanation is truly needed; cite code as `path:line`; explain rather than rewrite; if the context is insufficient, say what is missing; never output full patches or refactors or modify files.
- **teachback** — review the student's explanation at TourComplete with the rubric above, citing real `path:line` locations from the excerpts and ending with one follow-up question; never invent references or rewrite code.
- **repair** — given the previous output and the list of validation errors (codes and messages), return only the corrected JSON, in English.

## Validation pipeline

1. Extract JSON → zod parse (shape errors → repair).
2. Node ids exist in the graph snapshot (V1); derive `path`/`span`/`name`/`kind` from the node; check the file and line bounds (V4); uniqueness and length (V2, V3), first stop (V5), text/question rules (V7–V9); for file tours every stop must belong to the scoped file (V13).
3. Relation normalization (V6): the graph is authoritative for `calls`/`references`; if no direct edge exists, require `conceptual` + a `jumpNote`.
4. Stamp check before saving (V11).
5. Any failure → one repair retry → still failing → typed failure (`tour-invalid` or `agent-nonjson`).

## Failure classes

`trail-missing`, `graph-missing`, `build-failed`, `agent-missing` (with the backend id for copy/settings), `agent-timeout`, `agent-error`, `agent-nonjson`, `tour-invalid`, `no-proposals`, `file-not-tourable`, `stale`, `unsupported-graph-layout`. Copy and actions live in `docs/01-flow.md` (Errors).