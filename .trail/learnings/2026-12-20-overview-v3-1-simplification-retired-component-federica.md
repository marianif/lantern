---
title: "Overview V3.1 simplification: retired Component zoom and what replaced its links"
author: Federica
date: 2026-12-20
branch: main
id: l-cac4dae6
scope: repo
status: active
src: agent
touches:
  - app/src/App.tsx
  - app/src/components/Overview.tsx
  - app/src/components/Inspector.tsx
  - app/src/components/TopBar.tsx
  - app/src/components/FlowView.tsx
---

Overview V3.1 simplification (spec 0029): removed Links between areas strip, Overview Entry candidates/Hotspots panels, area-inspector Links + Evidence files + Open component zoom, and the Component zoom view + its part inspector (ComponentZoom.tsx deleted, OverviewInspector removed, WorkbenchView no longer has 'component'). The System map (cards, connectors, links-out counts) is intentionally unchanged — the user explicitly asked not to touch it.
If a file action still pointed to Component zoom: Files `Show in System map` now calls showAreaForPart (selects the area containing the part on Overview); Flow Map part labels are static span.flow-part-link; TopBar no longer has component/part crumbs; flow/stop sidebar empty copy points to Files -> Open flow. model/component.ts and buildComponentGuideScope stay dormant for Stop connections, legacy syllabus compatibility and tests.
Docs/design note: Open Design overview-v3.html is the pre-0029 study (still shows the removed strip/inspector blocks); docs/03-editor.md and design/lantern-v2/README.md say so.
