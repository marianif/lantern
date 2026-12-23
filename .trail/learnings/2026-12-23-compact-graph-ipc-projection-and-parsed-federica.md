---
title: Compact graph IPC projection and parsed-graph cache keyed by wiring signature (spec 0050)
author: Federica
date: 2026-12-23
branch: main
id: l-b405184e
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/lib.rs
  - app/scripts/dev-bridge.ts
  - docs/02-model.md
---

Compact graph IPC + parsed-graph cache (spec 0050). lib.rs: GraphCacheEntry {signature:(mtime_ns,len,ctime),graph_stamp,node_count,edge_count,graph}, graph_cache OnceLock<Mutex<HashMap<repoKey,entry>>> cap 8; compact_graph_value keeps nodes id/name/kind/path/span + non-null signature/body_hash (drops chars,summary_state,summary,crux,origin,owner,exported,nulls), edges source/target/relation (drops confidence), meta version/nodeCount/edgeCount/languages (drops scopes); open_repo_blocking checks wiring fs::metadata signature before reading; hit skips read/parse/hash/project (reuses stamp/counts/compact graph); miss builds/hashes/projects/inserts. Dev bridge: compactGraphDev + devGraphCache Map root->{sig:mtimeMs:size,graphStamp,graph} in openRepoDev. Tests: compact_graph_keeps_only_used_fields_and_drops_nulls; storyroom_snapshot_and_read_are_real asserts compact node lacks chars/summary_state and second open_repo returns same stamp/counts. graph-smoke.mjs verifies payload 1632044->1031368 bytes (0.632) on git-v2-fixture, keys, cache same stamp. Worker side derivations deferred to pending row "Worker-side full-graph derivations". Gotchas: body_hash must stay for syllabus anchorHashForNode; signature used Flow/Blast. reading_digest still reads raw wiring (own memo). Verify: cargo 47 passed 2 ignored; Vitest 155/155; graph-smoke 7/7; reading-resilience 38/38; cache-smoke 12/12; perf-smoke 6/6; build JS 725.47/CSS 217.07; Tauri debug 42.96MiB release 16.75MiB; smoke 1700ms RSS 92.1MB.
