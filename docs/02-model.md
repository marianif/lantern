# 02 — Model

> **Answers:** entities, fields, relations, invariants, validation rules, storage.
> **Does not answer:** screens (`docs/03-editor.md`), prompts and transport (`docs/04-agent.md`), product scope (`PRODUCT.md`).
> **Backed by:** once code exists, the zod schema in `src/shared/schema.ts` is the machine contract; until then this document is the contract.

Schema keys, types and enum values are English. Student-facing content (`title`, `goal`, `why`, `jumpNote`, `Question` fields, option labels) is Italian in the MVP.

## Entities

```ts
type NodeId = string; // exact Trail node id, e.g. "src/foo.ts#bar"

type Relation =
  | "calls"          // prev calls current
  | "called_by"      // current calls prev
  | "references"     // prev references current
  | "referenced_by"  // current references prev
  | "conceptual";    // no Trail edge; a declared jump with a jumpNote

interface Question {
  prompt: string;        // e.g. "Dove andiamo adesso?"
  options: string[];     // 2–4 distinct, human labels (symbol name + short gloss)
  correctIndex: number;  // 0-based, < options.length
  explanation: string;   // 1–3 sentences shown after answering
}

interface Stop {
  order: number;               // 0-based, equals array index
  nodeId: NodeId;              // from the Trail graph
  // derived by the extension from the graph, never accepted from the agent:
  path: string;                // repo-relative path
  span: string;                // "Lstart-Lend"
  name: string;                // symbol name
  kind: string;                // Trail kind: function, method, class, interface, type, ...
  // authored by the agent:
  title: string;               // short heading, Italian
  why: string;                 // 1–3 sentences: why this stop, what to notice
  relationFromPrevious: Relation | null; // null on the first stop
  jumpNote?: string;           // required when relationFromPrevious === "conceptual"
  question?: Question;         // asks what comes next; absent on the last stop
}

interface Tour {
  schemaVersion: 1;
  id: string;                  // uuid v4
  repoKey: string;             // see Storage
  graphStamp: string;          // graph fingerprint at generation time
  title: string;               // Italian
  goal: string;                // Italian, from the proposal or the student
  goalSource: "proposal" | "student";
  createdAt: string;           // ISO 8601
  openCodeSessionId?: string;
  stops: Stop[];               // 3–10 in the MVP
}

interface FlowProposal {
  id: string;                  // uuid v4, generated when the set is accepted
  title: string;               // Italian
  goal: string;                // Italian one-liner
  startNodeId: NodeId;
  startPath: string;           // derived from the graph
}

interface ProposalSet {
  graphStamp: string;
  generatedAt: string;         // ISO 8601
  flows: FlowProposal[];       // 3–5
}

interface TourProgress {
  currentStop: number;         // 0-based
  visited: number[];           // stop orders, ascending, unique
  answers: Record<number, { chosenIndex: number; correct: boolean; skipped?: boolean }>;
  // key = stop order of the question (the stop before the transition)
}
```

## Agent drafts (untrusted input)

The agent never sends `path`, `span`, `name` or `kind`: the extension fills them from the Trail node, so a wrong line reference cannot be displayed.

```ts
interface FlowProposalDraft {
  flows: Array<{
    title: string;
    goal: string;
    startNodeId: NodeId;
  }>;
}

interface TourDraft {
  title: string;
  goal: string;
  stops: Array<{
    nodeId: NodeId;
    title: string;
    why: string;
    relationFromPrevious: Relation | null;
    jumpNote?: string;
    question?: Question;
  }>;
}
```

Both drafts are validated as if they came from a stranger: JSON extraction, zod shape, then the rules below. Failure triggers one repair retry (`docs/04-agent.md`).

## Validation rules

Applied by the host before anything is shown or saved.

**V1 — Node membership.** Every `nodeId` exists in the graph snapshot and, for a tour, in the node set offered to the agent for that generation. For proposals, `startNodeId` exists in the offered candidates.

**V2 — Uniqueness.** No duplicate `nodeId` inside a tour; no duplicate flow `id`.

**V3 — Length.** A tour has 3–10 stops; `order` equals the array index (0-based). A proposal set has 3–5 flows; flows failing V1 are dropped; at least 1 usable flow is required.

**V4 — Real file and span.** The derived `path` exists on disk. `span` parses as `L(\d+)-L?(\d+)` with `1 ≤ start ≤ end ≤ file line count`; the derived line range is non-empty.

**V5 — First stop.** Stop 0 has `relationFromPrevious: null`. Every later stop has a non-null relation.

**V6 — Relation honesty.** The graph is authoritative for structural transitions (`calls`, `references`), tested against direct edges between consecutive stops:
- if a direct `calls` edge prev→current exists → `relationFromPrevious = "calls"`;
- if a direct `calls` edge current→prev exists → `"called_by"`;
- if a direct `references` edge prev→current exists → `"references"`;
- if a direct `references` edge current→prev exists → `"referenced_by"`;
- otherwise the relation must be `"conceptual"` with a non-empty `jumpNote` (1–240 chars); if the agent declared a structural relation with no supporting edge, that is a validation error.

The extension overwrites the agent's structural relation with the true graph relation when the edge exists; a `conceptual` label is only allowed when no direct edge exists. `contains`, `imports`, `extends`, `implements` are not flow transitions.

**V7 — Text limits.** Trimmed, non-empty: `title` 1–80 chars, `why` 1–400, `jumpNote` 1–240, tour `title` 1–80, `goal` 1–200. Flow `title` 1–60, `goal` 1–140.

**V8 — Question.** If present: `prompt` 1–120 chars; 2–4 options, each 1–120 chars, all distinct after trim; integer `correctIndex` in `[0, options.length)`; `explanation` 1–300 chars. Not allowed on the last stop.

**V9 — Safe student-facing text.** `title`, `why`, `jumpNote`, `prompt`, `options`, `explanation` are plain text or inline markdown; raw HTML is rejected or escaped. Rendered output is sanitized (HTML disabled, links restricted to `path:line` handling).

**V10 — Session and progress sanity.** `TourProgress.currentStop` is an integer in `[0, stops.length)`; `visited` contains valid orders; answers only reference stops that have a question.

**V11 — Stamp stability.** `graphStamp` is computed when generation starts and checked again before saving a tour or proposal set. If the graph changed in between, generation fails with the `stale` error and nothing is saved.

**V12 — Stable identifiers.** Tour id and flow ids are uuid v4 generated by the extension, never chosen by the agent. The OpenCode session id is whatever the adapter observed on the event stream.

## Graph facts (Trail 0.30.5)

- Graph file: `<root>/.trail/cache/.graph/wiring.json`, JSON `{ meta, nodes[], edges[] }`.
- `meta`: `version`, `nodeCount`, `edgeCount`, `languages[]`, `scopes[]`.
- `nodes[]`: `id` (e.g. `app.config.ts#AppVariant` or `server/foo.ts#handleAdmin`), `name`, `kind` (`function`, `method`, `class`, `interface`, `type`, `struct`, `enum`, `file`, `module` observed), `path`, `span` (`"L19-L91"`), `signature`, `exported`, `origin`, `summary`, `crux`.
- `edges[]`: `source`, `target`, `relation` (`contains`, `calls`, `imports`, `extends`, `references`, `implements` observed), `confidence` (`extracted`, `inferred`).
- Trail `--deep` summaries may be absent (`summary_state: "pending"`); the MVP works without them.
- `graphStamp` = first 16 hex chars of the sha256 of the `wiring.json` bytes; cached in memory by `(absolutePath, mtimeMs, size)`.
- The file layout is internal to Trail and read only through `TrailAdapter` (`docs/04-agent.md`).

## Storage

Everything lives in VS Code's `context.globalStorageUri` for the extension. **Waymark writes nothing into the repository** (Trail's own `.trail/` cache/build is Trail's business).

```
waymark/
  repos/<repoKey>/
    proposals.json          # ProposalSet, invalidated when graphStamp differs
    progress.json           # Record<tourId, TourProgress>
    current.json            # { "currentTourId": string | null }
    tours/<tourId>.json     # Tour
```

- `repoKey` = first 16 hex chars of sha256 of the realpath of the repo root.
- A tour is saved once, right after validation, then updated only for `openCodeSessionId` (if it arrives later) — stops and prose never change after save.
- `progress.json` is written after every stop/question/answer change.
- Deleting `repos/<repoKey>/` resets the repo's Waymark state; no UI for it in the MVP.
- `ProposalSet` cache is reused only when its `graphStamp` equals the current one; `Rigenera` bypasses the cache.
- Current tour per repo lives in `current.json`; cleared or replaced when a new tour is generated, set to null only if the tour no longer exists.