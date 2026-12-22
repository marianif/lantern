---
title: "Syllabus & guided tour: agent-decided steps, anchor-hash read state, tour reuse of Monaco"
author: Federica
date: 2026-12-22
branch: main
id: l-a85cedc6
scope: repo
status: active
src: agent
touches:
  - app/src/model/reading.ts
  - app/src/components/AreaGuideSidebar.tsx
  - app/src/App.tsx
  - app/src-tauri/src/lib.rs
---

Syllabus & guided tour (spec 0037): Coverage dashboard + Syllabus programme (Orientation + one chapter per non-support area) + dedicated Tour view (guide sidebar + TourStage Monaco). Reading JSON gains an additive `syllabus[]` block (areaId "orientation" or area id, objective/intro/understand/steps: title, ess, optional deep, primary point + up to 4 related also anchors). Step counts are agent-decided guidance, never a quota: prompt gives a suggested range only, parser keeps every valid step up to MAX_SYLLABUS_STEPS = 16 (technical ceiling), UI shows only real counts. Primary point must be a real file inside that area's files (any real file for orientation). Missing/invalid/legacy (no syllabus) chapters fall back per chapter to derived facts (`Files and entry points`, `Key symbols`). Old coverage.ts, CoverageViews.tsx and AppState.coverage/Rust CoverageEntry were removed; legacy state coverage is ignored (progress starts clean). `syllabusProgress` (repo -> chapterId -> { key, seen, readAt?, recordedAnchors? }) is stored in AppState (Rust `syllabus_progress` as opaque serde_json::Value, default {}). Chapter `key` hashes the narrated programme: seen step ids only count when key matches (new narration resets seen); read is sticky only while every recordedAnchors hash exists in `anchorUniverse` (all graph node anchorHashForNode + file fallbacks); a ref hashes non-file nodes overlapping its span, else file node, else file:<stableHash(path)>. All current steps seen auto-records readAt+anchors; markSyllabusChapterRead does it explicitly. Stale reading sets readingFresh=false and shows derived facts only under the banner (never stored prose). journey.ts inputs renamed coverage -> syllabus (SyllabusOverview); area card/compass concept steps read chapter steps (`ess ?? fact`). ReadingFlowLayer ready adds tag + secondary Open syllabus (outcome 'syllabus'). TourStage reuses MonacoCode with new `selectSpan={false}` (decorates + reveals span without setSelection so the span is tinted, not text-selected); Tour guide sidebar gets wider `.sidebar.tour-sidebar` (296 -> 224 px). Fake ACP reading script streams a syllabus block; 412 Playwright checks. Smoke gotcha: Playwright hasText is case-insensitive substring — filtering `.sy-row` by 'Screens' matched the Orientation objective ('...from the screens...'); use `.sy-title` regex or nth.
