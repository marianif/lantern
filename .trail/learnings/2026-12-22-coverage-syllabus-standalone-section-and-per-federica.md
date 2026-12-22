---
title: "Coverage & syllabus standalone section and per-section navigation history (spec 0044)"
author: Federica
date: 2026-12-22
branch: main
id: l-59bbc435
scope: repo
status: active
src: agent
touches:
  - app/src/App.tsx
  - app/src/components/Rail.tsx
  - app/src/components/SyllabusViews.tsx
  - app/src/components/TopBar.tsx
  - app/src/model/navHistory.ts
  - docs/01-flow.md
  - docs/07-ui.md
---

Coverage & syllabus standalone section + section-scoped Back (spec 0044). Rail: coverage button moved into top group after Git (one built-in/section for coverage+syllabus+chapter+tour); System map, Files, Git, Coverage & syllabus, then separator/plugin surfaces, spacer, Plugins & Marketplace, Settings. Coverage no longer falls back to AreaGuideSidebar: SyllabusSidebar now owns section sidebar (header "Coverage & syllabus", two sy-side-link buttons Coverage/Syllabus, chapter list, progress foot); coverage added to CONTEXTUAL_SIDEBAR_VIEWS. AreaGuideSidebar.tsx + .rg-* CSS removed (dead after change; saved ~3.4kB JS); System no longer embeds chapters/reading blocks; CoverageDashboard area cards now open their chapter (onOpenChapter) and copy changed. Navigation: navHistory adds navSection(view/pluginId) -> 'system'|'files'|'git'|'coverage'|'plugins'|'plugin:<id>', NavStacks, topSectionNav, pushSectionNav (same section only), seedSectionNav (only when empty). App uses navStacks map; cross-section link seeds destination root trail (chapter: [coverage,syllabus], tour: [coverage,syllabus,chapter], file: [files], etc); Back row uses navTarget of active section only. Rail click railJump: same section -> root + clear its stack; other section -> keep conserved stack, trim trailing self-targets; suppress next push via restoringNavRef. openPluginsPage now resets pluginTab discover so rail Plugins lands on Discover root. TopBar breadcrumbs rewritten with section root (System map / Files / Git / Coverage & syllabus / Plugins & Marketplace / plugin name), no more "Coverage overlay" or fixed System prefix. Gotchas: Playwright old smoke expectations for Back across sections intentionally updated (80/80); plugin surfaces own sections; Files has no main.stage element (use .files-layout). Two history edge cases solved: conserved stack returning via rail root left a self-target Back -> trim trailing entries matching target key; cross-section links seeded dest roots so Back stays local. Verification: tsc clean; Vitest 148/148; build JS 714.66kB gzip 200.43, CSS 216.89kB gzip 33.47; Tauri debug 40.41MiB release 15.50MiB; shell smoke 1567ms RSS 94MB; plugins-smoke 80/80; new nav-sections.mjs 44/44; nav-qa no overflow 1440/1280, dark+light, area card opens chapter Back Coverage. Truth docs 01-flow/06/07 + spec 0044.
