# 04 — Trail and OpenCode integration

> **Answers:** how Lantern talks to Trail (graph engine) and to the local OpenCode agent; what goes into context and prompts; how outputs are validated; transport, timeouts, failure handling.
> **Does not answer:** data shapes (`docs/02-model.md`), states and UI (`docs/01-flow.md`, `docs/03-editor.md`), build steps (`docs/05-build.md`).
> **Backed by:** `src/agent/prompts/*.md` and the adapters once code exists.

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
- **Graph snapshot:** nodes and edges are read by the adapter from `<root>/.trail/cache/.graph/wiring.json` (verified on Trail 0.30.5 on Trackly). Interface: `snapshot(): { nodes: Map<NodeId, GraphNode>, edges: GraphEdge[] }`. If the file is missing or does not parse on a recognized Trail version → `unsupported-graph-layout`. No other module reads this file.
- **graphStamp:** first 16 hex chars of sha256 of the `wiring.json` bytes; cached in memory by `(absolutePath, mtimeMs, size)`.
- **Sources for the code pane and prompts:** node `path` + `span` resolved against root, read with `fs.readFile`; span regex `^L(\d+)-L?(\d+)$` (observed forms `"L19-L91"`, `"L13-L13"`).
- **No network, no telemetry.** All Trail calls run with the repo root as `cwd`.

## OpenCodeAdapter

- **Binary:** setting `lantern.opencodePath` (default `opencode`), same PATH resolution. Tested with **OpenCode 2.4.3** on macOS.
- **Model:** setting `lantern.opencodeModel` (default `""` → OpenCode's configured default), passed as `--model` when set.
- **Transport (MVP):** spawn `opencode run --format json` with `cwd = repo root`, the prompt as the message, and `--title <title>` (`Lantern — <repo>`); `--session <id>` to continue a session. It uses the student's local OpenCode service and configuration; the extension holds no API key.
- **M0 must confirm:** exact NDJSON event schema, how the session id is surfaced, prompt delivery by argument vs stdin, and that a self-contained prompt does not block on tool permissions. If OpenCode still attempts tools and asks for approval, the adapter uses a bundled non-interactive/read-only profile (e.g. a dedicated agent passed with `--agent`) rather than interactive approval and never passes `--auto` blindly. Any finding updates this section.
- **Adapter interface:**
  ```ts
  interface AgentRun {
    run(req: {
      prompt: string;
      sessionId?: string;
      title?: string;
      signal: AbortSignal;
    }): AsyncIterable<
      | { type: "text"; delta: string }
      | { type: "session"; id: string }
      | { type: "done" }
      | { type: "error"; message: string }
    >;
  }
  ```
- **Sessions:** capture the OpenCode session id from the event stream, store it on the tour (`openCodeSessionId`), and reuse it for later asks so the agent remembers the route. If the session cannot be resumed, start a new one and update the tour.
- **No tools by default:** prompts are self-contained (graph slice + source excerpts). The agent is instructed to answer from the provided context.
- **Streaming:** text deltas go to the webview as they arrive; for JSON responses the adapter buffers the full text and extracts JSON.
- **Timeouts and cancel:** proposals 60 s, tour 120 s, ask first token 30 s and total 120 s (constants in `src/agent/config.ts`, tunable after M0). `AbortSignal` kills the child process. Transport errors are not retried automatically (the UI offers `Retry`); JSON/validation failures get exactly **one** repair retry in the same session.
- **JSON extraction:** trim; strip a leading/trailing code fence if present; take the first balanced top-level JSON object; parse; zod-validate. On failure, send the repair prompt with the validation error codes and the previous output; ask for corrected JSON only. Still invalid → `agent-nonjson` or `tour-invalid`.

## Context builders

Compact node line: `id | kind | name | path:span | signature (≤ 120 chars)`.

- **Proposal context (≤ ~24k chars):** repo name; graph `meta` totals and languages; `trail map --json` trimmed (scopes, dirs, hubs); candidate entrypoints (node names/paths suggesting routes, handlers, screens, commands, `main`/`index`/entry, or high in-degree; cap 40); model-ish nodes (`interface`/`type`/`class`/`struct`/`enum` whose name or path suggests model/entity/schema/store/db or lives under `models/`, `entities/`, `types/`, `schema/`; cap 40); top 30 hubs by in-degree. If the student typed a goal, include `trail ask <goal> --json -n 8` hits.
- **Tour slice (≤ ~32k chars):** start node (proposal `startNodeId` or top `trail ask` seed); all nodes within 3 edges from it following `calls`/`references` in both directions, cap 200 nodes, prioritized by reachability and degree; plus model-ish nodes reachable in the slice (cap 20). For the top 12 candidate symbols include a source excerpt of the symbol span only (≤ 80 lines each, truncated with `…`). The prompt lists the exact allowed node ids and says: choose stops only from these ids. The agent receives no other nodes.
- **Ask context (≤ ~16k chars):** tour title and goal; stop list (`order title nodeId name path`); current stop details; full span excerpt of the current symbol (cap 160 lines); relation + neighbors; the student's question. Historical turns travel in the OpenCode session; the adapter repeats a short anchor line (tour title, current stop) on each ask.

## Prompts

All prompt instructions and all agent-produced student-facing content are **English**. Prompt files: `src/agent/prompts/proposals.md`, `tour.md`, `ask.md`, `repair.md`.

- **proposals** — role: a code-reading guide for a student who knows syntax and is new to this codebase. Given the graph context, propose 3–5 flows that represent the main user-visible or data paths (at most one model/data-model landmark flow); English title (≤ 10 words) and goal one-liner; `startNodeId` must be one of the offered candidate ids; flows must be traversable in the supplied graph; no files or ids outside the context. Output JSON only: `{"flows":[{"title":"…","goal":"…","startNodeId":"…"}]}`.
- **tour** — given the flow/goal and the allowed node slice, return a `TourDraft` JSON only: 3–10 stops; start at the proposal's `startNodeId` (or a seed for a student goal); English `title` and `goal`; each stop `title` short and `why` 1–3 English sentences addressed to the student; `relationFromPrevious` one of the enum values, `null` only on the first stop; when the relation is `conceptual`, a `jumpNote` explaining the real link (event, state, model usage); include a `question` on most transitions: prompt `Where do we go next?`, 2–4 plausible option labels (the correct one names the next stop; distractors are plausible nearby symbols from the slice), `correctIndex`, `explanation`; no question on the last stop. Output JSON only, no markdown.
- **ask** — answer the student's question about the current stop in English, grounded only in the provided context; ≤ 200 words unless a longer explanation is truly needed; cite code as `path:line`; explain rather than rewrite; if the context is insufficient, say what is missing; never output full patches or refactors.
- **repair** — given the previous output and the list of validation errors (codes and messages), return only the corrected JSON, in English.

## Validation pipeline

1. Extract JSON → zod parse (shape errors → repair).
2. Node ids exist in the offered set and in the graph snapshot (V1); derive `path`/`span`/`name`/`kind` from the node; check the file and line bounds (V4); uniqueness and length (V2, V3), first stop (V5), text/question rules (V7–V9).
3. Relation normalization (V6): the graph is authoritative for `calls`/`references`; if no direct edge exists, require `conceptual` + a `jumpNote`.
4. Stamp check before saving (V11).
5. Any failure → one repair retry → still failing → typed failure (`tour-invalid` or `agent-nonjson`).

## Failure classes

`trail-missing`, `graph-missing`, `build-failed`, `opencode-missing`, `agent-timeout`, `agent-nonjson`, `tour-invalid`, `no-proposals`, `stale`, `unsupported-graph-layout`. Copy and actions live in `docs/01-flow.md` (Errors).