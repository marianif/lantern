---
title: "Incremental reading refresh: per-area fingerprints and validated delta merge (spec 0051)"
author: Federica
date: 2026-12-23
branch: main
id: l-d8751198
scope: repo
status: active
src: agent
touches:
  - app/src/model/reading.ts
  - app/src/components/ReadingFlowLayer.tsx
  - app/src/App.tsx
  - app/src/types.ts
  - docs/02-model.md
  - docs/04-agent.md
  - docs/01-flow.md
---

Incremental reading refresh (spec 0051). types.ts: ReadingRecord.areaFingerprints?: Record<string,string>; ReadingIncrementalCheckpoint {previous:SystemReading,unchangedIds,changedIds}; ReadingCheckpoint.incremental?. reading.ts: import anchorHashForNode, stableHash from syllabus; readingAreaFingerprint(area, graph) hashes area.files + current graph paths under area.directories with node hashes; parseReadingResult stores areaFingerprints when graph present; loadReadingRecord validates optional map. IncrementalReadingPlan; planIncrementalReading(previous, graph) returns plan only if fingerprints exist, graph exists, >=1 unchanged and >=1 changed; INCREMENTAL_UPDATE_MARKER '--- INCREMENTAL UPDATE ---'; buildIncrementalReadingPrompt = buildReadingPrompt + block listing unchanged areas (do not return), rewrite ids, require title/summary, ONLY rewritten areas, complete links, orientation, syllabus orientation+changed; buildIncrementalRepairPrompt/buildIncrementalResumePrompt append repair/resume blocks; mergeIncrementalReading parses loose delta, drops attempts to rewrite unchanged ids, requires changed ids covered else error 'Agent update did not cover the rewritten areas: ...', combines previous unchanged areas/syllabus chapters + delta, validates merged JSON via parseReadingResult (single validator; new fingerprints/stamp/digestHash/usage). loadReadingCheckpoint validates incremental optional. ReadingFlowLayer: prop previousReading: ReadingRecord|null (App passes activeReadingRecord); incrementalRef; buildCheckpointRecord includes incremental context; persistValidated clears incrementalRef; startRepair uses incremental repair prompt when inc; handleDone uses mergeIncrementalReading when inc else parseReadingResult, shared parseContext; beginRun resume from cp.incremental uses incremental resume prompt, fresh computes plan against snapshot.graph only if previousReading.repoPath===snapshot.repoPath, sets incrementalRef and launches incremental prompt else full; changeModel clears incrementalRef. IMPORTANT flow: app snapshot must reload changed wiring first (reopen repo or Refresh code map, stale state), because plan uses snapshot.graph; editing wiring on disk while snapshot old => plan null full run and record fingerprints computed from old snapshot (test now reopens repo after mutating wiring). Fake opencode: kind detection prioritizes INCREMENTAL UPDATE -> incremental/incremental-repair/incremental-resume; mode incremental returns delta JSON with only screens area summary 'Updated: ...' + orientation & screens syllabus chapters + links/orientation. New incremental-smoke.mjs copies git-v2-fixture to TMP/incremental-fixture, runs full reading, mutates one screens node body_hash, reopens repo, Read again -> prompt log 'incremental', checks 10/10 (changed screens summary updated, journey-api unchanged, 6 areas, chapters kept, fresh fingerprints, new stamp). Tests: Vitest 158/158 (3 new tests in reading.test.ts), tsc clean, cargo 47 passed 2 ignored; graph 7/7, reading-resilience 38/38, cache 12/12, perf 6/6; build JS 731.15kB gzip 204.96 CSS 217.07 gzip 33.50; Tauri debug 42.96MiB release 16.75MiB; smoke 1871ms RSS 98.4MB. Pending still worker derivations.
