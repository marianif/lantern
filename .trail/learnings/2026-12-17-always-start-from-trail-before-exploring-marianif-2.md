---
title: Always start from Trail before exploring (even quick lookups)
author: marianif
date: 2026-12-17
branch: main
id: l-10a971da
scope: repo
status: active
kind: guardrail
replaces: l-a83867a9
src: agent
touches:
  - src/panel/guideSession.ts
  - webview/src/components/StateSurfaces.tsx
  - webview/src/components/TouringSurface.tsx
---

The user said every task in this repo must start from Trail, no exceptions, even for a single read or a quick check ("devi partire sempre da trail a prescindere"). Applies to all source files, e.g. `src/panel/guideSession.ts` (`GuideSession.check`), `webview/src/components/StateSurfaces.tsx` (`ChoosingSurface`) and `webview/src/components/TouringSurface.tsx` (`TouringSurface`).

Do this first, before grep/sed/read/python on source files:
1. `trail map` for orientation and `trail ask "<task>"` for the relevant code.
2. If the command reports `no graph: run trail build first`, run `trail build` once (graph lives in git-ignored `graft/`), then repeat map/ask.
3. Use `trail grep "<literal>"` for exhaustive matches, `trail skeleton <file>` for a file's API and `trail callers <symbol>` for blast radius before opening files.

Why: the repo graph indexes 91 files / 751 nodes / 1902 edges; skipping it costs whole-file reads. Running `trail build` may tweak `.gitignore` and create `.ignore`; revert those if the task does not intend to commit Trail tooling changes.
