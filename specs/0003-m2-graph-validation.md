# 0003 — M2 graph and validation

Status: verified
Milestone: M2
Covers: `docs/02-model.md` (entities, validation V1–V12, Graph facts, Storage), `docs/04-agent.md` (TrailAdapter snapshot, graphStamp, callers), `docs/05-build.md` (M2)
Next step: done; next increment is 0004 (pending until M3 starts).

## Goal

Turn the contracts of `docs/02-model.md` into code: a cached Trail graph snapshot with stamp and neighbor queries, zod schemas, the V1–V12 validator that enriches a valid draft into a `Tour` and rejects invalid ones with codes, and the JSON storage primitives.

## Scope

- `src/shared/schema.ts`: zod schemas and types for `Question`, `Relation`, `Stop`, `Tour`, `FlowProposal`, `ProposalSet`, `TourProgress`, drafts (`FlowProposalDraft`, `TourDraft`), schema version 1.
- `src/trail/graph.ts`: `wiring.json` parsing into a `GraphSnapshot` (nodes map + edges + stamp), span parsing (`Lx-Ly`), graph file discovery (`.trail/cache/.graph/wiring.json`, fallback `graft/.graph/wiring.json`), neighbor helpers over snapshot edges.
- `TrailAdapter`: cached `loadGraph()` / `snapshot()` / `graphStamp()` with invalidation by file `(path, mtimeMs, size)`; `neighbors(nodeId, options)` from the snapshot; `callers(symbol, options)` wrapping `trail callers --json --no-refresh`; added failure class `graph-missing` mapped in `GuideSession`.
- `src/tours/validate.ts`: `validateTourDraft`, `validateProposalDraft`, `validateProgress` — rules V1–V12 with structured errors `{ code: "shape" | "V1"…"V12", message, stopIndex? }`; derived `path`/`span`/`name`/`kind`; relation normalization V6; HTML rejection V9; uuid v4 / timestamps / repoKey / graphStamp; stale detection V11.
- `src/storage/store.ts` + `src/storage/paths.ts`: `LanternStore` over `globalStorageUri` layout (`repos/<repoKey>/proposals.json`, `progress.json`, `current.json`, `tours/<tourId>.json`), atomic JSON writes, `repoKeyFor(root)`, proposal cache check by `graphStamp`.
- `tests/fixtures/tiny-repo/`: 3 small TypeScript files plus a `wiring.json` with file/symbol nodes and `contains` / `calls` / `references` / `imports` edges (plus file nodes ending on the trailing-newline segment).
- Tests: graph parsing/stamp/discovery/neighbors; valid and invalid tours for every V code; proposals; progress; storage; TrailAdapter snapshot + callers; real Trail CLI on a temp repo (snapshot present after build).

## Out of scope

- OpenCode adapter, agent context builders, prompts, repair loop (M3).
- Tour/proposal UI, choosing/generating/touring, webview changes (M3–M4).
- Graph snapshot use in the panel; M2 adds the adapter API only.
- Trail `--deep` summaries and concept nodes.
- Neighbor list UI / guide pane (M4).

## Contract delta

None in behavior. Fold-back corrections are documentation accuracy only: `docs/02-model.md` (Backed by now names the real zod schema/validator/storage files; graph layout resolution wording), `docs/04-agent.md` (graph snapshot implemented, `graft/` fallback order, `trail callers` JSON shape), `docs/05-build.md` (Backed by).

## Approach

- Fixture first: `tests/fixtures/tiny-repo/src/{model,store,ui}.ts` with a matching `.trail/cache/.graph/wiring.json`; tests read it directly and temp copies test the `graft/` layout and cache invalidation.
- `graph.ts` owns the raw `wiring.json` shape and snapshot cache keyed by `(path, mtimeMs, size)`; `TrailAdapter` resolves the graph file and delegates parsing/stamp to `graph.ts`.
- Validator is pure except for reading stop files under `root` (`fs.readFileSync`) and optional injectable `now`/`newId` for deterministic tests; it returns a typed `ValidationResult` with `errors` instead of throwing.
- V6 relation normalization (graph authoritative): direct `calls` prev→cur, `calls` cur→prev, `references` prev→cur, `references` cur→prev; otherwise `conceptual` + non-empty `jumpNote`, else V6 error. `contains`, `imports`, `extends`, `implements` are ignored as transitions.
- V4 line count uses `text.split('\n').length` (Trail trailing-newline rule, M0 finding). V9 rejects raw HTML tags in student-facing fields; output prose is trimmed.
- Storage writes JSON via temp file + rename; loads parse with zod and return `null` for malformed files; `loadProposalSet(expectedStamp)` returns `null` when the stamp differs.

## Tasks

- [x] T1 — Fixture `tiny-repo` and `src/shared/schema.ts`, `src/trail/graph.ts`.
- [x] T2 — TrailAdapter snapshot/graphStamp/neighbors/callers + GuideSession `graph-missing` mapping.
- [x] T3 — `src/tours/validate.ts` V1–V12 + `src/storage/store.ts`.
- [x] T4 — Tests: graph, validator (all codes), proposals, progress, storage, adapter, real CLI; `npm run typecheck`, `npm test`, `npm run build`.
- [x] T5 — Fold back contract clarifications into `docs/02-model.md` / `docs/04-agent.md`; set verified; update index/coverage; commit.

## Verification

- `npm run typecheck`, `npm test`, `npm run build` pass.
- Fixture graph parses; snapshot stamp is sha256 first 16; cache invalidates when the graph file changes; both `.trail/cache/.graph/wiring.json` and `graft/.graph/wiring.json` layouts are found; missing graph raises `graph-missing`.
- A hand-written valid draft enriches to a `Tour`: order 0-based, derived path/span/name/kind from graph nodes, relations normalized against edges, generated uuid/timestamp/repoKey.
- Every rule V1–V12 has at least one failing test with its code; V6 covers calls, called_by, references, referenced_by (or conceptual) and rejects unsupported structural relations; V9 rejects HTML; V11 reports stale.
- Storage round-trips proposals, tours, progress, current tour; malformed JSON returns null; proposal cache rejects a different stamp; repoKey is stable and path-independent via realpath.
- Real Trail CLI on a temp repo: after build, `TrailAdapter.snapshot()` returns nodes/edges and a 16-hex stamp.
- `git status` clean after the fold-back commit; spec `verified`; index updated.

## Findings

Append-only while `doing`.

### Implementation

- `src/shared/schema.ts`: zod 4.6.7 schemas (`relationSchema`, `questionSchema`, `stopSchema`, `tourSchema`, `flowProposalSchema`, `proposalSetSchema`, `questionAnswerSchema`, `tourProgressSchema`, `flowProposalsDraftSchema`, `tourDraftSchema`) and TS types. Draft schemas strip unknown keys, so agent-supplied `id`/`path`/`span` fields never survive into the enriched output.
- `src/trail/graph.ts`: `parseWiring` (zod-checked nodes/edges, duplicate-id rejection), `sha256Stamp` (first 16 hex), `parseSpan` (`^L(\d+)-L?(\d+)$`), `findGraphFile` (checks `.trail/cache/.graph/wiring.json` then `graft/.graph/wiring.json`), `neighbors` (calls/references only, direction/relation filters, deduped by direction+relation+node), `directRelation` (V6 priority).
- `TrailAdapter`: `loadGraph()` returns `{ snapshot, graphFile, graphStamp }`, cached by `(file, mtimeMs, size)` and invalidated on change; `snapshot()`, `graphStamp()`, `neighbors()` are synchronous over the cache; `callers(symbol, { direction, depth, inPath })` runs `trail callers <symbol> <root> --json --no-refresh …` and validates the result with zod. New failure class `graph-missing` (missing graph file) alongside `unsupported-graph-layout` (unparsable graph or status/callers shape); `GuideSession` maps `graph-missing` to the documented surface.
- `trail callers --json` shape confirmed on Trackly: `{ query, matches: [{ symbol: { id, name, kind, path, span }, hits: [{ id, relation, depth, name, kind, path, span }] }], saved: { files, baselineChars } }`; documented in `docs/04-agent.md`.
- Fixture `tests/fixtures/tiny-repo`: `src/model.ts` (Expense L1-L4, createExpense L6-L8), `src/store.ts` (saveExpense L3-L6, updateExpense L8-L10, reportExpense L12-L14), `src/ui.ts` (submitExpense L3-L6, unrelated L8-L8), 10 nodes / 16 edges; file nodes use the trailing-newline line count (L1-L9, L1-L15, L1-L9), covered by a passing V4 test. Note: fixture files must end with a newline for those spans to be in bounds.
- Validator `src/tours/validate.ts`: zod shape failures return code `shape`; `validateTourDraft` checks V11 first (`failure: "stale"`), then V3/V1/V2/V5/V7/V9/V6/V8/V4 and enriches; returns `{ ok: true, value: Tour }` only when there are zero issues. `validateProposalDraft` returns `failure: "proposals-invalid"` (internal failure label; M3 maps it to the `no-proposals` UI surface) and `stale` for V11; `validateProgress` returns V10 issues and normalizes answer keys to numbers.
- Interpretation recorded for proposals (literal reading of V3): the offered list must have 3–5 flows; flows whose `startNodeId` is absent from the graph are dropped before text checks; at least one usable flow is required (raw 3 with one dropped yields 2 usable and succeeds; raw 2 or 6 fails V3). Tests pin this behavior.
- V6 normalization: the graph wins for direct `calls`/`references` edges in either direction (an agent `conceptual` label on an existing edge becomes the structural relation and drops `jumpNote`; a wrong structural label is overwritten without error). With no direct edge, a non-`conceptual` declared relation is a V6 error; `conceptual` needs a non-empty `jumpNote` (V6) within 240 chars (V7). `contains`/`imports`/`extends`/`implements` never count as transitions.
- V8: last-stop question is a V8 error (matches the M0 OpenCode draft failure); empty options therefore also surface V8. V9 rejects `/<\/?[a-zA-Z!/][^>]*>/` in title/goal/why/jumpNote/prompt/options/explanation and flow text.
- V10: `visited` must be strictly ascending and unique; answers keys must be stop orders with a question; `chosenIndex` must be in range (allows `-1` only when `skipped: true`); currentStop in range. Storage `normalizeProgress` also converts string answer keys to numeric keys on load.
- Storage `src/storage/paths.ts` + `store.ts`: `repoKeyFor(root)` = first 16 hex of sha256 of `realpath(root)` (symlink test included); atomic writes via `tmp` + `rename`; `loadProposalSet(expectedStamp)` returns null on stamp mismatch; `listTours()` skips malformed files and sorts newest `createdAt` first; `loadProgress()` skips malformed entries; `current.json` = `{ currentTourId: string | null }`. Layout matches `docs/02-model.md`.
- Tests: 10 vitest files, 76 tests green (`graph.test.ts`, `validate.test.ts`, `storage.test.ts`, `trailAdapterGraph.test.ts`, plus existing M1 suites and `trailReal.test.ts` extended to assert snapshot/graphStamp after a real `trail build` on a temp repo). `npm run typecheck` and `npm run build` pass.

### Fold-back

- `docs/02-model.md`: Backed by now names `src/shared/schema.ts`, `src/tours/validate.ts`, `src/storage/store.ts`; Graph facts says the adapter checks both Trail layouts in order.
- `docs/04-agent.md`: Backed by updated (`src/trail/*`); added the observed `trail callers --json` shape; Graph snapshot marked implemented with the real interface (`loadGraph`, `snapshot`, `graphStamp`, `neighbors`), cache rule and error mapping (`graph-missing` vs `unsupported-graph-layout`).
- `docs/05-build.md`: Backed by updated to the real code.
- `README.md`, `AGENTS.md`, `specs/README.md`: M2 verified, next increment 0004 pending.
- No ADR needed.