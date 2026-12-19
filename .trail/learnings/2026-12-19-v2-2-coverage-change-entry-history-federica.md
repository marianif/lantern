---
title: "V2.2 coverage, change entry, history and blast radius verification"
author: Federica
date: 2026-12-19
branch: main
id: l-961a6bca
scope: repo
status: active
src: agent
touches:
  - app/src/App.tsx
---

Lantern V2.2 derived surfaces need real local evidence, not only unit tests. Coverage progress lives in AppState.coverage; staleness compares stored sorted anchorHashes against current node-id/span/body_hash/name/path hashes, and nextChapter must prioritize stale over not_started or the UI buries the stale chapter. In changes.ts, a new/untracked file inside an existing mapped part is a mapped New boundary (graphSpan null), not Safe to skim, and untracked counts as new in unitKindFor; tests/scripts support paths, lockfiles, generated dirs and prefixes with no mapped part stay Safe to skim. In history.ts, extractReferencedPaths must ignore framework tokens such as Next.js or ADR 0001 falsely reports a referenced path and turns unknown into a spurious check. For UI smoke, use the Vite dev bridge with real Story Room for ADRs/commits, mutate .lantern-dev-state.json to simulate a stale anchor, and use a local temp clone (git clone --local + copied .trail) for mapped change units and a docs/adr-removed empty-history check; never edit Story Room source. Leaf blast radius is reachable via the Blast radius sidebar Leaf check (listLeafCandidates) even when proposed flows start from callable roots. Long ADR status tags overflow stage headers at 1024 unless .stage-header > div has min-width: 0 and tags ellipsize.
