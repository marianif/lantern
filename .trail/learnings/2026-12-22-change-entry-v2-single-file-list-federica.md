---
title: "Change entry v2: single file list, narrated units, fingerprint and StrictMode focus"
author: Federica
date: 2026-12-22
branch: main
id: l-c8affb00
scope: repo
status: active
src: agent
touches:
  - app/src/components/GitViews.tsx
  - app/src/App.tsx
---

Change entry v2 (spec 0034): the Changes diff proof no longer has a stage file list; GitSidebar is the single file list with A/M/D/R `.git-st` badges, and ChangeEntryView follows the human `What of <repo> changed` layout (4 honest stats — no coverage impact; unit rows; Safe to skim summary with `show N files`). `show N files` uses a `safeSkimFocusSignal` nonce from App; GitSidebar scrolls/flashes `[data-git-group="safe"]`. Under React StrictMode, mark the focus signal completed only when the flash timer fires (not before scheduling), otherwise the effect double-invoke clears the first timer and leaves the flash stuck. Agent narration lives in `model/changeNarration.ts`: deterministic structure/ids/files/order/kinds/counts from deriveChangeEntry; agent supplies only title/description for existing unit ids via explicit `Narrate changes` reusing `agentAsk` (no backend changes). Digest is deterministic and bounded (24k, 4 excerpted files/unit, 900 chars each, noise diffs excluded, diff text untrusted), validation is anchored on existing ids with per-unit fallback and dropped counts, fingerprint covers diff content + graphSpan/reason shape (ignores fetchedAt), records are cached in memory per repoPath|fingerprint (max 12), stale records are never displayed (derived titles + stale notice), errors fail closed with derived fallback. `ChangeInspector` shows Units/Parts touched/Safe to skim/Diff size + Narration note. Decision record checks are path-existence only; limitation documented in docs/01-flow §4.7 + docs/02-model; Spec visualizer and right-side `Guide · Change` claims panel recorded as future evolutions (no coverage impact).
