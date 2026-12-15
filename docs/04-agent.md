# 04 — Trail and OpenCode integration

> **Answers:** how Lantern talks to Trail (graph engine) and to the local OpenCode agent; what goes into context and prompts; how outputs are validated; transport, timeouts, failure handling.
> **Does not answer:** data shapes (`docs/02-model.md`), states and UI (`docs/01-flow.md`, `docs/03-editor.md`), build steps (`docs/05-build.md`).
> **Backed by:** `src/trail/*` (TrailAdapter, graph, shell), `src/agent/*` + `src/agent/prompts/*.md`, `src/tours/generate.ts`. Facts marked **verified in M0** come from `specs/0001-m0-spike.md` and `spikes/m0/`.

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

## OpenCodeAdapter

- **Binary:** setting `lantern.opencodePath` (default `opencode`), same PATH resolution. Tested with **OpenCode 2.4.3** on macOS.
- **Model:** setting `lantern.opencodeModel` (default `""` → OpenCode's configured default), passed as `--model` when set. The student picks it through `Lantern: Select guide model`, the `Guide: {model}` header button or the error action `Change model` (F7 in `docs/01-flow.md`). The picker runs `opencode models` with the same login-shell PATH (stdout lines `provider/model[#variant]`; parsed by `src/agent/models.ts` into provider, name and optional variant; 20 s timeout; cached 60 s), writes `lantern.opencodeModel` at VS Code's Global configuration target (never workspace settings), and falls back to a manual model-id input when listing fails or returns nothing. The UI displays `formatGuideModel(id)`: `default model` when empty, otherwise `provider · model#variant`.
- **Student-facing copy:** agent waits/errors are provider-neutral (`The guide is thinking…`, `The guide did not respond in time.`, `The guide could not complete the request.`, `The guide is not responding.`, `The guide returned an empty answer.`) because the selected model may belong to any provider OpenCode exposes; binary-absence copy remains OpenCode-specific until the backend abstraction (M6). Ask messages carry role `you | guide | error`.
- **Transport (verified in M0):** spawn `opencode run --format json` with `cwd = repo root`, `--title <title>` (`Lantern — <repo>`), optional `--session <id>`, and the prompt written to **stdin**. Positional argument delivery also works (tested at 10,979 chars); stdin is preferred so long prompts never hit ARG_MAX (tested at 20,643 chars). It uses the student's local OpenCode background service, agent and model configuration; the extension holds no API key and does not pass `--auto`.
- **Event stream (verified in M0):** NDJSON, one JSON object per line. Observed event `type` values: `step_start`, `text`, `tool_use`, `step_finish`, `error`. Every event carries top-level `type`, `timestamp`, `sessionID`; content lives under `part`. `part.text` is the **complete** text of one part, not a token delta.
  - Success example: `step_start` → `text` (`part.text`) → `step_finish` (`part.tokens`, `part.cost`).
  - With tools: extra `step_start` / `tool_use` / `step_finish` steps; `tool_use` has `part.tool` (e.g. `execute`) and `part.state.status` (e.g. `completed`).
  - Failure: an `error` event with `error.type`, `error.message`, `error.status` (e.g. `provider.free-limit`, HTTP 429) and a non-zero exit code. Error events map to `agent-error`.
  - Abort: killing the process with SIGTERM ends the run cleanly (observed exit code 143, no orphan `opencode run` process after 1 s).
- **No token streaming in the MVP:** `--format json` delivers each text part complete, at the end of a step (observed: a 740-character answer arrived as one `text` event; only `step_start` came earlier). The guide pane shows a waiting indicator and renders the answer when the `text` event arrives. Token-level streaming would need a different transport (server API/websocket) and is deferred (`docs/05-build.md`).
- **Tools are available and may be used (verified in M0):** the default `build` agent has wildcard allow permission. In the M0 tour probe, a self-contained prompt saying "use only the provided listing" still triggered two `execute` tool calls that ran `trail status` and `trail callers`; they completed without any approval prompt or block. The MVP therefore **accepts tool use**: the prompt slice is the starting context, not a whitelist, and validation checks every stop against the full graph snapshot (V1 in `docs/02-model.md`). No `--auto` is passed. If a tool permission is configured as `ask` and blocks a headless run, the request ends as `agent-timeout`.
- **Rejected for the MVP — no-tools profile (verified in M0):** a custom agent with `permission: {"*": "deny"}` works only with `--standalone` and `OPENCODE_CONFIG` (the background service ignores the env config); standalone needs an explicit `--model` or it falls back to a free model (`provider.free-limit`). With tools denied, the tested model answered a simple prompt correctly but, on the tour prompt, emitted raw tool-call markup (DSML) as text instead of JSON. Not reliable enough for M3; revisit only if tool side effects become a concern.
- **Sessions (verified in M0):** capture `sessionID` from any event (every event repeats it), store it on the tour (`openCodeSessionId`), and pass `--session <id>` on later runs. The follow-up returned the same session id and remembered the previous turn. If the session cannot be resumed, start a new one and update the tour.
- **Adapter interface (host-facing):**
  ```ts
  type AgentEvent =
    | { type: "step_start"; sessionID: string }
    | { type: "text"; sessionID: string; text: string } // complete text part
    | { type: "tool_use"; sessionID: string; tool: string; status: string }
    | { type: "step_finish"; sessionID: string; tokens?: unknown; cost?: number }
    | { type: "error"; sessionID: string; error: { type: string; message: string; status?: number } };

  interface AgentRun {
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
- **Timeouts and cancel:** proposals 60 s, tour 300 s, ask 120 s total (constants in `src/agent/config.ts`). The tour timeout was raised from 120 s in M3: a tool-heavy tour on Trackly took 177.7 s before returning a valid draft (`specs/0004-m3-agent-tour.md`, Findings). `AbortSignal` kills the child process (SIGTERM). Transport errors are not retried automatically (the UI offers `Retry`); JSON/validation failures get exactly **one** repair retry in the same session. Observed latency on the student's warm local OpenCode is recorded in `specs/0001-m0-spike.md` (M0) and `specs/0004-m3-agent-tour.md` (M3): seconds for tiny prompts, tens to hundreds of seconds for proposal/tour-sized prompts, with high run-to-run variance and tool-call loops.
- **JSON extraction:** trim; strip a leading/trailing code fence if present; take the first balanced top-level JSON object; parse; zod-validate. On failure, send the repair prompt with the validation error codes and the previous output; ask for corrected JSON only. Still invalid → `agent-nonjson` or `tour-invalid`.

## Context builders

Compact node line: `id | kind | name | path:span | signature (≤ 120 chars)`.

- **Proposal context (≤ ~24k chars):** repo name; graph `meta` totals and languages; `trail map --json` trimmed (scopes, dirs, hubs); candidate entrypoints (node names/paths suggesting routes, handlers, screens, commands, `main`/`index`/entry, or high in-degree; cap 40); model-ish nodes (`interface`/`type`/`class`/`struct`/`enum` whose name or path suggests model/entity/schema/store/db or lives under `models/`, `entities/`, `types/`, `schema/`; cap 40); top 30 hubs by in-degree. If the student typed a goal, include `trail ask <goal> --json -n 8` hits, mapped to nodes and ranked with isolated hits last.
- **Tour slice (≤ ~32k chars):** start node (proposal `startNodeId` or the best-connected `trail ask` seed); all nodes within 3 edges from it following `calls`/`references` in both directions, cap 200 nodes, prioritized by reachability and degree; plus model-ish nodes reachable in the slice (cap 20). For the top 12 candidate symbols include a source excerpt of the symbol span only (≤ 80 lines each, truncated with `…`). The prompt offers these ids as the starting map; tools (Trail CLI) may be used to confirm or explore further real nodes; stops are validated against the full graph snapshot.
- **Ask context (≤ ~16k chars):** tour title and goal; stop list (`order title nodeId name path`); current stop details; full span excerpt of the current symbol (cap 160 lines); relation + neighbors; the student's question. Historical turns travel in the OpenCode session; the adapter repeats a short anchor line (tour title, current stop) on each ask.

## Prompts

All prompt instructions and all agent-produced student-facing content are **English**. Prompt files: `src/agent/prompts/proposals.md`, `tour.md`, `ask.md`, `repair.md`.

- **proposals** — role: a code-reading guide for a student who knows syntax and is new to this codebase. Given the graph context, propose 3–5 flows that represent the main user-visible or data paths (at most one model/data-model landmark flow); English title (≤ 10 words) and goal one-liner; `startNodeId` must be a real node from the offered candidates; flows must be traversable in the graph; never invent ids, files or paths. Output JSON only: `{"flows":[{"title":"…","goal":"…","startNodeId":"…"}]}`.
- **tour** — given the flow/goal and the seed slice, return a `TourDraft` JSON only: 3–10 stops; start at the proposal's `startNodeId` (or a seed for a student goal); English `title` and `goal`; each stop `title` short and `why` 1–3 English sentences addressed to the student; `relationFromPrevious` one of the enum values, `null` only on the first stop; when the relation is `conceptual`, a `jumpNote` explaining the real link (event, state, model usage); include a `question` on most transitions: prompt `Where do we go next?`, 2–4 plausible option labels (the correct one names the next stop; distractors are plausible nearby symbols), `correctIndex`, `explanation`; no question on the last stop; the agent may consult Trail through tools to verify relationships, but must not modify files; output JSON only, no markdown.
- **ask** — answer the student's question about the current stop in English, grounded in the provided context (and Trail tools if available); ≤ 200 words unless a longer explanation is truly needed; cite code as `path:line`; explain rather than rewrite; if the context is insufficient, say what is missing; never output full patches or refactors or modify files.
- **repair** — given the previous output and the list of validation errors (codes and messages), return only the corrected JSON, in English.

## Validation pipeline

1. Extract JSON → zod parse (shape errors → repair).
2. Node ids exist in the graph snapshot (V1); derive `path`/`span`/`name`/`kind` from the node; check the file and line bounds (V4); uniqueness and length (V2, V3), first stop (V5), text/question rules (V7–V9).
3. Relation normalization (V6): the graph is authoritative for `calls`/`references`; if no direct edge exists, require `conceptual` + a `jumpNote`.
4. Stamp check before saving (V11).
5. Any failure → one repair retry → still failing → typed failure (`tour-invalid` or `agent-nonjson`).

## Failure classes

`trail-missing`, `graph-missing`, `build-failed`, `opencode-missing`, `agent-timeout`, `agent-error`, `agent-nonjson`, `tour-invalid`, `no-proposals`, `stale`, `unsupported-graph-layout`. Copy and actions live in `docs/01-flow.md` (Errors).