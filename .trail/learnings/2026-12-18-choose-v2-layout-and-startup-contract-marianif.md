---
title: Choose V2 layout and startup contract live in ChoosingSurface and guideSession check
author: marianif
date: 2026-12-18
branch: main
id: l-256d61e1
scope: repo
status: active
src: agent
touches:
  - webview/src/components/StateSurfaces.tsx
  - src/panel/guideSession.ts
  - src/shared/messages.ts
  - webview/src/styles.css
---

## Decided
- Choose V2 (CSS scope .choose-v2 in webview/src/styles.css, ChoosingSurface in webview/src/components/StateSurfaces.tsx) has three doors: Resume (in-progress tour card + active file row + up to two other recent tours), Flows (with Regenerate), Describe a goal. Design source is the Open Design project lantern-choose-a-path.html + lantern-flow-map-v2.html, not the older design/simplification brief.
- Startup always lands on choosing: GuideSession.check() in src/panel/guideSession.ts no longer posts touring from a saved current tour; it loads proposals (cache or agent) and exposes the unfinished tour as ChoosingState.currentTour (CurrentTourSummary in src/shared/messages.ts). resumeTour is the only way back into it.
- Entry points, learning paths, review due and guide model/backend stay in ChoosingState and session handlers but are not rendered on Choose (kept for the later V2 pass).

## Watch out
- Do not copy the prototype fixed oklch palette: colors map to the shipped --l-* tokens derived from --vscode-*. In Trackly the button fill is workspace green while accent text stays blue because the accent unification is still parked.
- Old choose CSS still sits unused in webview/src/styles.css; new rules are scoped under .choose-v2. Reopen tests (fileTour, glossarySession, guideM4) expect choosing + explicit resumeTour.
