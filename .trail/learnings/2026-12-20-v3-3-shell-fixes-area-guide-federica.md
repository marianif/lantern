---
title: "V3.3 shell fixes + Area guide: reading schema, sidebar state, Agent default tab"
author: Federica
date: 2026-12-20
branch: main
id: l-7cd3eef1
scope: repo
status: active
src: agent
touches:
  - app/src/model/reading.ts
  - app/src/components/TopBar.tsx
  - app/src/components/Inspector.tsx
  - app/src/App.tsx
---

V3.3 Area guide implementation (spec 0031): right dock default is 'agent' and AgentPanel mounts from workbench start (agentOpened initial true); Inspector for areas is slim (provenance + Ask) and the Ask focus comes from an App rAF effect targeting #inspector-ask, not from passing a signal through AskBox (avoids stale focus on remount).
Sidebar open state: localStorage key lantern-sidebar-open-v1, default closed; selecting an area updates selectedAreaId always but the guide only updates when sidebar is open; contextual views (files/flow/stop/changes/syllabus/chapter/history/blast) auto-open sidebar via effect on view. AreaGuideSidebar renders system path when selectedAreaId is null; its rows select area/open flow/open chapter.
Reading JSON extension: area description prompt now asks 3–5 sentences; optional goodToKnow; optional startHere[] validated (target file requires path in repoFiles, chapter/flow allowed, max 8 kept, invalid counted in droppedSteps, normalized to [] when absent, legacy records still load). Fake ACP reading script updated with startHere/goodToKnow for smoke; real OpenCode free model produced 8/8 areas with steps/goodToKnow (76.9s).
TopBar repo pill is now a button with .repo-wrap relative popover; the absolute .repo-switcher is inside .repo-wrap so an automated scrollWidth check on .repo-wrap flags a false positive while open — check documentElement overflow/oob instead. Playwright area cards use data-area-id (not data-area as in the static design artifact).
