# 0051 — Incremental reading refresh: regenerate only changed areas

- **Status:** verified
- **Milestone:** Efficiency — stop rewriting the whole reading when only part of the code map changed
- **Covers:** `docs/02-model.md` (reading record, reading checkpoint, incremental models), `docs/04-agent.md` (reading prompt/refresh), `docs/01-flow.md` (Read again), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0050 (compact graph IPC and parsed-graph cache).

## Goal

When a repository with a stored reading changes, `Read again` used to send the whole system back to the model. This slice stores per-area graph fingerprints in the reading record, detects which areas actually changed, asks the model for an incremental update (only rewritten areas + orientation/changed chapters), and merges the answer with the unchanged areas and syllabus chapters through the same validation pipeline.

## Scope

### Area fingerprints and planning
- `readingAreaFingerprint(area, graph)` (`model/reading.ts`): stable hash over every area file (plus any current graph node under the area's directories, so new files in a directory count) and the sorted `anchorHashForNode` hashes of its nodes.
- `parseReadingResult` stores `areaFingerprints: Record<areaId, string>` in `ReadingRecord` when a graph is available; `loadReadingRecord` validates the optional map. Old records without fingerprints still load and simply fall back to a full refresh next time.
- `planIncrementalReading(previous, graph)` returns `{ unchangedIds, changedIds }` only when the record has fingerprints, the graph exists, and there is at least one unchanged and one changed area; otherwise `null` (full `buildReadingPrompt`).

### Incremental prompt, merge, repair and resume
- `buildIncrementalReadingPrompt(digest, previous, plan)` = full reading prompt + `--- INCREMENTAL UPDATE ---` block listing unchanged area ids/names/roles/summaries, the ids to rewrite, and requiring title/summary, ONLY rewritten areas, complete links, orientation and syllabus only for orientation + rewritten areas.
- `mergeIncrementalReading(previous, raw, plan, context)` parses the loose JSON delta, ignores any attempt to rewrite unchanged ids, requires every changed id to be covered (otherwise a validation error that feeds the normal repair path), combines previous unchanged areas/syllabus chapters with the delta, and runs the result through `parseReadingResult` on current files/graph, so anchor/link/syllabus validation stays single-source; the new record gets fresh `areaFingerprints`, `graphStamp`, `digestHash` and usage.
- `buildIncrementalRepairPrompt` / `buildIncrementalResumePrompt` keep the incremental rules and append the standard repair/resume block; the reading layer uses them when an incremental attempt fails validation or is resumed.
- `ReadingCheckpoint` gains optional `incremental: { previous, unchangedIds, changedIds } | null`; `loadReadingCheckpoint` validates it, so an interrupted/stopped incremental run resumes as an incremental update.

### Layer wiring
- `ReadingFlowLayer` receives `previousReading` (App passes `activeReadingRecord`), keeps `incrementalRef`, chooses the incremental prompt/merge/repair/resume when a plan exists, includes the incremental context in checkpoints and clears it on success/Change model. No UI copy or result layout changed.

## Verification

- `npx tsc --noEmit` clean; `npm test` **158 passed across 20 files** (new tests: area fingerprints + planning, incremental prompt/merge + missing-area rejection, checkpoint incremental validation).
- `cargo test --lib` **47 passed, 2 ignored** (Rust unchanged by this slice, rerun green).
- `npm run build` — JS **731.15 kB** (gzip **204.96 kB**), CSS **217.07 kB** (gzip **33.50 kB**); `npm run tauri:build` debug **42.96 MiB**; `npm run tauri:release` release **16.75 MiB**; `npm run smoke:shell` **1,871 ms**, RSS **98.4 MB**, bundle 16.8 MB.
- **Playwright `incremental-smoke.mjs` (copy of the fixture, fake OpenCode mode `incremental`, 1440×1000): 10/10 passed, zero errors** — first reading stores 6 area fingerprints; mutating one `body_hash` under `apps/web/src/screens/` and reopening the repo (stale snapshot) makes `Read again` send exactly one prompt classified `incremental`; the saved record has the changed `screens` summary updated, `journey-api` unchanged verbatim, all 6 areas and all syllabus chapters preserved with unchanged chapter objectives, refreshed `screens` fingerprint, unchanged other fingerprint and the new graph stamp. Screenshot `TMP/inc51-ready.png`.
- **Regressions:** `reading-resilience.mjs` **38/38**, `cache-smoke.mjs` **12/12**, `perf-smoke.mjs` **6/6**, `graph-smoke.mjs` **7/7**.

## Findings

- **2026-12-23 — Merge raw JSON, validate once.** Reusing `parseReadingResult` on a merged raw object (previous normalized areas/chapters are shape-compatible with the raw parser; extra normalized fields are ignored) keeps every anchor, link and syllabus rule in one place instead of a parallel incremental validator.
- **2026-12-23 — Reopening/refreshing is still the trigger.** The layer plans against `snapshot.graph`; an external `wiring.json` edit only enters the app snapshot through repo open or `Refresh code map` (the existing stale-reading flow). Planning against the previous record with the current snapshot is therefore consistent with how staleness is displayed.
- **2026-12-23 — Directory growth invalidates an area.** Fingerprints include current graph paths under the area's `directories`, so a new file in an area folder marks that area changed even though the old `files` list did not contain it.
- **2026-12-23 — Unchanged chapter objectives survive.** The delta only carries orientation + rewritten area chapters; previous chapters for unchanged areas are copied verbatim, so their chapter keys and syllabus progress survive the refresh.
- **2026-12-23 — First refresh after upgrade is full.** Records saved before 0051 have no `areaFingerprints`; their next `Read again` is a normal full reading, which then stores fingerprints for later refreshes.
- **2026-12-23 — Still pending:** worker-side full-graph derivations (separate pending row).
