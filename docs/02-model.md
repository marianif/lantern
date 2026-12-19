# Lantern — Data model

V2 contract. The existing codebase still contains legacy extension types (tour schema V1–V13, learning paths, review, glossary); they remain in verified specs 0001–0022 and are not the V2 contract unless referenced below.

## 1. Sources and provenance

- **Trail graph** (`wiring.json`, local): nodes, edges, symbol spans, file paths, `body_hash`, scopes. `graphStamp` = sha256 first 16 hex of the wiring snapshot. Trail's own status exposes sync state; Lantern never invents a node or edge.
- **Provenance** on any displayed fact or claim:
  - `graph` — direct node/edge/symbol evidence from the code map;
  - `derived` — deterministic rule over graph/source (aggregation, dependency grouping, blast radius, staleness, coverage);
  - `narrated` — optional LLM prose, always with ≥1 anchor that resolves; otherwise dropped;
  - `diff` — direct git/working-tree/branch/PR diff evidence;
  - `history` — commit, PR discussion or ADR/document evidence.
- Anchors are `{ nodeId?, path, startLine, endLine }`; a file anchor must exist in the current tree, and a symbol anchor must resolve to a graph node. Narrated claims never introduce structure (components, edges, decisions, prior rationale).
- **Freshness**: stored facts carry `graphStamp` and, where line-specific, node `body_hash`/span. On a stamp mismatch or missing node/body hash the affected derived/claim data becomes `stale`; nothing is silently trusted. Live graph facts may still render.

## 2. Core entities

### Territory (`TerritoryModel`)
- `version`, `repoKey`, `graphStamp`, `createdAt`.
- `components[]`: `{ id, parentId?, level: system|scope|package|module|file|symbol, name, paths[], derivedBy, provenance, children[], summary? }`. Hierarchy from Trail scopes/directories/contains edges; aggregate layers use deterministic rules and visibly mark `derived`.
- `edges[]`: `{ id, from, to, kind: contains|calls|imports|references|extends|importedBy, confidence?: extracted|inferred, provenance, evidence[] }`.
- `entryPoints[]` (derived from Trail/graph: HTTP routes, main, UI roots; `{ nodeId, path, name, span, reason }`).
- `hotspots[]` (in-degree hubs), `unknowns[]` / `deadZones[]` as candidates with evidence, never verdicts.
- `claims[]`: anchored narration `{ id, text, anchors[], provenance: narrated, status: fresh|stale, model?, graphStamp? }`.

### Flow and stops
- `Flow`: `{ id, title, goal, steps[], startNodeId?, source: proposal|user|change, graphStamp }`.
- `Step`: `{ order, nodeId, path, span, title, relationFromPrevious: calls|called_by|references|referenced_by|conceptual|null, jumpNote?, anchors[] }`; every step resolves in the graph; a non-edge hop must declare `conceptual` with a note.
- `Stop` is the reading unit for a step: its symbol span, explanation claims, code anchors, optional question/answer when a later slice enables assessment (O1).
- **Representations** are derived views of the same Flow: `map`, `sequence`, `data`, `narrative`; they share step ids/anchors and never have independent structures. Sequence/data facts not derivable from graph/anchors are omitted.

### Coverage and syllabus
- `CoverageState`: per chapter/concept `{ id, status: covered|in_progress|stale|not_started, lastVisitedAt?, graphStamp?, anchorHashes[] }`. Staleness is derived: any covered anchor missing or hash/span changed marks the concept/chapter `stale`; progress is not erased.
- `Syllabus`: `{ id, repoKey, chapters[] }`; `Chapter`: `{ order, id, title, goal, concepts[], prerequisites[], unlocks[], estimatedMinutes?, status, staleIf[] }`. Prerequisites are advisory; there is no hard lock state.
- `Concept`: ordered unit inside a chapter `{ order, title, kind, anchors[], state, description }`.

### Change entry
- `ChangeSet`: `{ id, source: working_tree|branch|pr, baseRef, headRef, files[], stats{files,added,removed}, graphStamp }`.
- `ChangedFile`: `{ path, added, removed, unitId?, mapped: boolean, noise: boolean }`; files outside the map/generated/tests are marked `safe to skim`.
- `ChangeUnit`: `{ order, kind: new_boundary|state_shape|consumer|fix, title, description, files[], anchors[], tests?, proofHunk? }`; units come from deterministic grouping + optional narration; line numbers from diff.
- No approve/merge/edit state in the current read-only contract.

### History and decisions
- `DecisionRecord`: `{ id, title, status, date, source: adr|commit|pr|doc, sourceRef, quote, anchors[], scope: component|flow|stop, timeline[] }`.
- `HistoryEvent`: `{ date, kind: adr|commit|pr, ref, title, summary, stats?, anchor? }`.
- `ReasoningCheck`: `{ decisionId, graphStamp, result: agrees|contradicts|unknown, checkedAt, evidence[] }` — derived from current graph/source; never narrated as fact. `history-empty` is the honest state when no decision records exist.

### Blast radius
- `BlastRadius`: `{ anchorNodeId, graphStamp, upstream[] ({ nodeId, path, name, depth, via }), downstream[], tests[] ({ path, name, direct: boolean, line? }), notAffected[], uncertainty[] }`.
- `Scenario`: `{ id, kind: return_shape|request_contract|remove_endpoint, impacts[]: { target, severity: breaks|fails|safe, reason, anchor? } }`. Scenarios are derived from call/reference/test edges and declared contracts; no runtime simulation claim.
- Zero dependents is represented as a valid empty radius plus `reasons[]` (leaf helper, new code, dead candidate) and never a “dead code” verdict.

### Views and local state
- `AppState`: selected object/zoom, active representation, sidebar panel, coverage overlay toggle, settings (theme dark|light|system, reduce motion, support folders, coverage overlay on open, refresh on open).
- `RecentRepo`: `{ path, name, lastOpenedAt }` — local only.
- No user accounts, provider keys or cloud ids exist in the model.

## 3. Validation rules

1. Every graph reference resolves to a node in the same snapshot; file anchors resolve to an existing line range (`start ≤ end ≤ lineCount + 1`).
2. Every narrated claim has ≥1 valid anchor; otherwise the claim is dropped before rendering.
3. Provenance is mandatory on displayed facts/claims; derived values name their rule and inputs.
4. Consecutive flow steps are a real directed Trail edge (`calls`/`references` in either direction) or a `conceptual` jump with a note.
5. Stale is derived, never guessed: graphStamp/body hash/anchor mismatch marks affected coverage and claims stale; only revalidation or a fresh visit clears it.
6. History and blast-radius checks report `unknown` when evidence is insufficient; `history-empty` is not an error.

## 4. Storage

- **V2.0 app-local store:** `app_data_dir()/state.json` holds `AppState` (`theme`, `reduceMotion`, `showSupportFolders`, `coverageOverlayOnOpen`, `refreshOnOpen`, `recentRepos[{path, name, lastOpenedAt}]`). The browser dev preview mirrors the same shape in `.lantern-dev-state.json` (git-ignored) and `localStorage`; neither is part of the desktop contract.
- **SQLite** arrives with coverage/history/narration caches when those records outgrow a small app-state JSON; still local app data with our schema/migrations, never a provider database. No keys/accounts are stored.
- **Read-only repository access:** the app reads `.trail/cache/.graph/wiring.json` and repository text files (≤1 MB, UTF-8, path-confined to the repo root) and lists text files while skipping hidden dirs, `.trail`, `node_modules`, virtualenvs, build output and binary extensions (cap 5000). Explicit `Refresh code map` is the only repo-affecting action: it runs `trail build`, which updates the local `.trail` cache and never edits source.
- **Repo-local option later:** plain Markdown/JSON artifacts for exports (syllabus/decision record) reviewable in Git; not required in the read-only foundation spec.
- Everything stays on the Mac; nothing syncs or leaves the machine except what an optional local CLI agent already does under the user's own configuration.
