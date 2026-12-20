---
title: "Overview V3 system reading: digest budget, anchored areas and dev-bridge pitfalls"
author: Federica
date: 2026-12-20
branch: main
id: l-d2846be7
scope: repo
status: active
src: agent
touches:
  - app/src/model/coverage.ts
  - app/scripts/dev-bridge.ts
  - app/src/components/Overview.tsx
---

Overview V3 (spec 0028) — system reading, Trail digest, human areas:
- Digest budget: Story Room hits the 28,000-char cap. Section order matters: Header, Trail map, Derived path groups, Repository docs, Learnings, Entry candidates, Hotspots, Cache outlines, File index. Putting cache outlines before docs cut README/PRODUCT from the digest. Digest manifest reports truncated=true and chars; dev bridge and Rust reading.rs mirror the same shape/limits (24 outlines x 14 lines, 900 chars each, 4 docs x 700 chars, 12 hotspots, 300 file index).
- Reading JSON validation is an evidence filter: anchors must exist in repoFiles; spans outside the graph file-node span clamp to it; directories expand to real files; unknown anchors / unanchored areas / unanchored links / invalid orientation targets are dropped and counted; zero anchored areas fails. Links are graphVerified ONLY when a resolved graph edge (calls/references/extends/imports) exists in the same direction between files of the two areas — on the real Story Room reading 2/8 links were graph-verified, 6 were evidence-only. Always keep `✓ graph` vs `evidence` distinct.
- Agent areas can legitimately contain tests/scripts (e.g. an Automation & QA role). Do NOT infer kind 'support' for agent areas or showSupport hiding/counts will drop them; only the deterministic derived fallback's Tests & scripts group is kind 'support'. Derived fallback names: apps/web -> Web app, apps/api -> API app, packages/x -> X, packages container -> Packages container, tests/scripts -> Tests & scripts.
- Dev bridge ACP requests: in acpRequest the pending.resolve wrapper must try/catch acpParseResult and reject the promise. A throw inside the stdout socket handler is uncaught and kills Vite (ERR_CONNECTION_REFUSED) when real OpenCode returns "session not found" for a stale fake sessionId. Clear .lantern-dev-agent when switching between fake and real ACP binaries. The one-shot agentAsk path already did this correctly.
- Coverage/syllabus: area chapters use concept ids `area:<id>:files` and `area:<id>:symbols`, chapter id `chapter:area:<id>`, kind 'area', areaId/areaPartIds. deriveCoverage returns byAreaId and fills byPartId from areaPartIds. Old V2.2 part-keyed coverage entries remain harmless in state but do not match area chapters; buildSyllabus keeps the legacy part path when areas is omitted.
- UI gotchas: the Overview stats area count must exclude only derived support, not agent areas; stage grid auto-fit minmax(190px,1fr) gives 3 columns at 1440/1280 and 2 at 1024; the inspector on Overview now uses AreaInspector, while Component view still uses OverviewInspector. Playwright smoke selectors: `.area-card[data-area-id=...]`, `.reading-bar-panel.agent`, `.reading-stale`, `.digest-manifest`, `.syl-row` for syllabus rows, and use `.first()` for duplicated "Open territory syllabus" buttons.
