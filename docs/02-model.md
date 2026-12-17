# 02 — Model

> **Answers:** entities, fields, relations, invariants, validation rules, storage.
> **Does not answer:** screens (`docs/03-editor.md`), prompts and transport (`docs/04-agent.md`), product scope (`PRODUCT.md`).
> **Backed by:** `src/shared/schema.ts` (zod schemas and types) is the machine contract; `src/tours/validate.ts` implements V1–V13 and `src/storage/store.ts` implements Storage. This document states the invariants and rules.

All schema keys, types, enum values and content are English.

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
  prompt: string;        // e.g. "Where do we go next?"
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
  title: string;               // short heading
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
  title: string;
  goal: string;                // from the proposal, the student or the file tour
  goalSource: "proposal" | "student" | "file" | "review";
  scope?: { kind: "file"; path: string }; // present on tours of one file
  createdAt: string;           // ISO 8601
  agentSession?: {             // backend session for ask follow-ups (migrated from legacy openCodeSessionId)
    backend: "opencode" | "codex";
    sessionId: string;
  };
  stops: Stop[];               // 3–10 in the MVP
}

interface FlowProposal {
  id: string;                  // uuid v4, generated when the set is accepted
  title: string;
  goal: string;                // one-liner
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
  completed?: boolean;         // true after Finish tour; cleared by Start over
}

interface LearningPathStep {
  id: string;                  // flow id
  title: string;
  goal: string;
  startNodeId: NodeId;
  startPath: string;           // derived from the graph
  tourId?: string;             // set lazily when the step is started
}

interface LearningPath {
  id: string;                  // uuid
  repoKey: string;
  createdAt: string;
  title: string;               // "Main flows of this repository"
  goal: string;                // "Walk {n} real flows in dependency order, then explain the system back in your own words."
  steps: LearningPathStep[];   // 2–4, ordered by graph reachability
}

interface TeachBackRecord {
  response: string;            // the student's explanation
  feedback: string;            // guide Markdown (sanitized on render)
  submittedAt: string;
}

interface GlossaryTerm {
  term: string;                // short name (≤ 60 chars)
  definition: string;          // 1–2 sentences for this codebase (≤ 300 chars)
  path: string;                // repo-relative path of a tour stop
  line: number;                // 1-based line inside that stop's span and real file
}

interface GlossaryRecord {
  terms: GlossaryTerm[];       // 1–12 terms (prompt asks 5–10)
  generatedAt: string;         // ISO 8601
}

interface ReviewItem {
  id: string;                  // `${tourId}:${stopIndex}`
  tourId: string;
  stopIndex: number;
  nodeId: NodeId;
  box: number;                 // 0-based index into 1/3/7/16/35-day intervals (cap 4)
  dueAt: string;               // ISO 8601; due when dueAt <= now
  lapses: number;              // times the question was missed or skipped
  createdAt: string;           // ISO 8601, preserved across misses
  lastReviewedAt?: string;     // ISO 8601 of the last review answer
  lastResult?: "correct" | "incorrect" | "skipped";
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

**V1 — Node membership.** Every `nodeId` exists in the graph snapshot at validation time. For proposals, `startNodeId` exists in the graph snapshot. The slice offered to the agent is starting context, not a whitelist: the agent may use Trail tools to discover real nodes beyond it.

**V2 — Uniqueness.** No duplicate `nodeId` inside a tour; no duplicate flow `id`.

**V3 — Length.** A tour has 3–10 stops; `order` equals the array index (0-based). A proposal set has 3–5 flows; flows failing V1 are dropped; at least 1 usable flow is required.

**V4 — Real file and span.** The derived `path` exists on disk. `span` parses as `L(\d+)-L?(\d+)` with `1 ≤ start ≤ end ≤ line count`, where `line count = text.split('\n').length`. Trail counts the empty segment after a trailing newline as a line (file nodes in Trackly end on it), so this formula accepts every span Trail emits; the derived line range is non-empty.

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

**V9 — Safe text.** Student-facing text fields are plain text or inline Markdown; raw HTML is rejected or escaped. Rendered output is sanitized (HTML disabled, links restricted to `path:line` handling).

**V10 — Session and progress sanity.** `TourProgress.currentStop` is an integer in `[0, stops.length)`; `visited` contains valid orders; answers only reference stops that have a question.

**V11 — Stamp stability.** `graphStamp` is computed when generation starts and checked again before saving a tour or proposal set. If the graph changed in between, generation fails with the `stale` error and nothing is saved.

**V12 — Stable identifiers.** Tour id and flow ids are uuid v4 generated by the extension, never chosen by the agent. The OpenCode session id is whatever the adapter observed on the event stream.

**V13 — File scope.** On a file tour (`filePath` in the generator context), every stop's node must belong to that file (`node.path === filePath`); otherwise validation fails with V13 (repairable). A valid file-scoped tour is saved with `scope: { kind: "file", path: filePath }` and `goalSource: "file"`.

## Graph facts (Trail 0.30.5)

- Graph file: in a Trail-wired repo `<root>/.trail/cache/.graph/wiring.json`; a plain `trail build` on an unwired repo writes `<root>/graft/.graph/wiring.json` (and adds `.ignore` / `.gitignore` to the repo). JSON is `{ meta, nodes[], edges[] }`. The adapter checks both Trail layouts in that order; never assume one fixed path (M1 finding, see `specs/0002-m1-extension-shell.md`).
- `meta`: `version`, `nodeCount`, `edgeCount`, `languages[]`, `scopes[]`.
- `nodes[]`: `id` (e.g. `app.config.ts#AppVariant` or `server/foo.ts#handleAdmin`), `name`, `kind` (`function`, `method`, `class`, `interface`, `type`, `struct`, `enum`, `file`, `module` observed), `path`, `span` (`"L19-L91"`), `signature`, `exported`, `origin`, `summary`, `crux`.
- `edges[]`: `source`, `target`, `relation` (`contains`, `calls`, `imports`, `extends`, `references`, `implements` observed), `confidence` (`extracted`, `inferred`).
- Trail `--deep` summaries may be absent (`summary_state: "pending"`); the MVP works without them.
- Observed on Trackly (M0): all 3,369 nodes match `^L(\d+)-L?(\d+)$`, 0 missing files, 0 bad ranges; 329 file nodes end exactly on the trailing empty segment (`text.split('\n').length`, one line more than the editor's visible lines). Kind counts: `function` 1,068, `interface` 621, `type` 592, `method` 508, `file` 329, `class` 174, `struct` 59, `enum` 11, `module` 7. Relations: `contains` 3,036, `calls` 1,425, `imports` 1,405, `extends` 165, `references` 10, `implements` 6; confidence `extracted` 5,759, `inferred` 288. All 3,369 summaries are `pending`.
- CLI JSON shapes and `trail ask` pointer resolution are described in `docs/04-agent.md` (TrailAdapter).
- `graphStamp` = first 16 hex chars of the sha256 of the `wiring.json` bytes; cached in memory by `(absolutePath, mtimeMs, size)`.
- The file layout is internal to Trail and read only through `TrailAdapter` (`docs/04-agent.md`).

## Storage

Everything lives in VS Code's `context.globalStorageUri` for the extension. **Lantern writes nothing into the repository** (Trail's own `.trail/` cache/build is Trail's business).

```
lantern/
  repos/<repoKey>/
    proposals.json          # ProposalSet, invalidated when graphStamp differs
    progress.json           # Record<tourId, TourProgress>
    current.json            # { "currentTourId": string | null }
    tours/<tourId>.json     # Tour
    reviews.json            # ReviewItem[] (spaced review queue)
    glossaries/<tourId>.json # GlossaryRecord (latest successful on-demand tour glossary)
    learningPaths/<id>.json # LearningPath (2–4 steps, createdAt newest first in lists)
    teachBacks/<tourId>.json # TeachBackRecord (latest successful explanation)
```

- `repoKey` = first 16 hex chars of sha256 of the realpath of the repo root.
- A tour is saved once, right after validation, then updated only for `agentSession` (generation or ask) — stops and prose never change after save. Loading a legacy tour with `openCodeSessionId` migrates it in memory to `agentSession: { backend: "opencode", sessionId }`; the next save writes only the generic field.
- `progress.json` is written after every stop/question/answer change and on `Finish tour` (`completed: true`); malformed entries are skipped on load.
- `tours/<tourId>.json` is also updated when the agent session id is first learned or changes (ask, teach back); `learningPaths/<id>.json` is written when created and when a step's `tourId` is set; `teachBacks/<tourId>.json` is written only after a successful evaluation; `glossaries/<tourId>.json` is written only after a successful on-demand glossary build (malformed or missing records load as null); `reviews.json` is upserted by item `id` whenever a question is missed/skipped in a flow or file tour or answered in a review (malformed entries are skipped on load). Review due mini-tours (`goalSource: "review"`) are synthesized in memory from stored stops; they are never saved to `tours/` and have no stored progress. `Start over` clears `TourProgress.completed` as before; leaving a review returns to `choosing` with the recomputed due count.
- Deleting `repos/<repoKey>/` resets the repo's Lantern state; no UI for it in the MVP.
- `ProposalSet` cache is reused only when its `graphStamp` equals the current one; `Regenerate` bypasses the cache.
- Current tour per repo lives in `current.json`; cleared or replaced when a new tour is generated, set to null only if the tour no longer exists.