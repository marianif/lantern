# 0050 — Compact graph IPC and parsed-graph cache

- **Status:** verified
- **Milestone:** Efficiency — smaller repo snapshot payload and no re-parse of an unchanged code map
- **Covers:** `docs/02-model.md` (graph facts / read-only repository access), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0049 (non-blocking LSP and state-backed Agent commands).

## Goal

`open_repo` / `refresh_code_map` sent the full raw `wiring.json` graph over IPC and re-parsed it on every call. This slice sends a compact projection with only the fields the workbench reads and caches the parsed/projected graph in Rust (and in the dev bridge) keyed by the wiring file signature.

## Scope

### Compact graph projection
- Rust `compact_graph_value` (lib.rs) builds the snapshot `graph` as:
  - `nodes`: `id`, `name`, `kind`, `path`, `span`, plus optional non-null `signature` and `body_hash` (the only optional fields the UI reads: signatures in Flow/Blast, `body_hash` in syllabus anchor hashes). Dropped: `chars`, `summary_state`, `summary`, `crux`, `origin`, `owner`, `exported`, null fields.
  - `edges`: `source`, `target`, `relation` (confidence dropped; not read by the app).
  - `meta`: `version`, `nodeCount`, `edgeCount`, `languages` (scopes/markers dropped).
- Dev bridge mirrors the same projection (`compactGraphDev`), so browser previews exercise the same payload shape.

### Parsed-graph cache
- Rust `graph_cache()` stores up to 8 repositories: `GraphCacheEntry { signature: (mtime_ns, len, ctime), graph_stamp, node_count, edge_count, graph }`. `open_repo_blocking` checks the wiring file metadata before reading; on a signature hit it skips reading, parsing, hashing and projecting and returns a clone of the cached compact graph and stamp. A new/changed file misses, rebuilds and replaces the entry. `refresh_code_map` benefits automatically because it calls `open_repo_blocking` after `trail build`.
- Dev bridge keeps a small `Map<repoRoot, { sig, graphStamp, graph }>` with the same `mtimeMs:size` behaviour.

### Deferred (still pending)
- Worker-side / off-render full-graph derivations (territory, areas, flows, syllabus, change entry) remain on the render thread; the pending row in `specs/README.md` now names that work separately.

## Verification

- `cargo test --lib` — **47 passed, 2 ignored**: new `compact_graph_keeps_only_used_fields_and_drops_nulls`; extended `storyroom_snapshot_and_read_are_real` asserts the compact node drops `chars`/`summary_state` and a second `open_repo_blocking` returns the same stamp and counts (cache hit path).
- `npx tsc --noEmit` clean; `npm test` **155 passed across 20 files**.
- `npm run build` — JS **725.47 kB** (gzip **203.42 kB**), CSS **217.07 kB** (gzip **33.50 kB**); `npm run tauri:build` debug **42.96 MiB**; `npm run tauri:release` release **16.75 MiB**; `npm run smoke:shell` **1,700 ms**, RSS **92.1 MB**, bundle 16.8 MB.
- **Playwright `graph-smoke.mjs`: 7/7** — fixture `open_repo` graph payload **1,632,044 → 1,031,368 bytes (0.632×)**; nodes keep id/name/kind/path/span and drop unused fields; edges keep source/target/relation and drop confidence; meta keeps languages and drops scopes; a second `open_repo` returns the same stamp and graph counts through the cache.
- **Regressions:** `reading-resilience.mjs` **38/38**, `cache-smoke.mjs` **12/12**, `perf-smoke.mjs` **6/6**.

## Findings

- **2026-12-23 — The app reads far fewer node fields than wiring.json carries.** Grep over `app/src` showed only `id/name/kind/path/span/signature/body_hash` are used; `chars`, `summary_state`, `summary`, `crux`, `origin`, `owner`, `exported`, edge `confidence` and `meta.scopes` are legacy/summary fields. Dropping null optionals and those fields cut the fixture payload to 63.2%.
- **2026-12-23 — Cache key needs ctime as well as mtime/len.** Same reasoning as the VCS cache: mtime+len alone can miss edits within a timestamp tick or preserved-mtime writes; the Rust signature includes ctime on Unix (dev bridge uses mtimeMs+size for parity in preview).
- **2026-12-23 — Reading digest still reads wiring.json directly.** `reading_digest` keeps its own stamp-checked digest memo (spec 0046) and uses raw graph fields for mapping; only the snapshot payload is projected.
- **2026-12-23 — Worker derivations stay a separate slice.** Moving `deriveTerritory` / `buildSystemAreas` / `deriveFlowProposals` / `buildSyllabusProgram` off the render thread touches every consumer and loading state; it is tracked as the next pending performance slice rather than half-done here.
