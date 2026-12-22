---
title: "System journey compass & area card: context-only steps, fresh reading gating, area card provenance"
author: Federica
date: 2026-12-22
branch: main
id: l-eef9f70f
scope: repo
status: active
src: agent
touches:
  - app/src/App.tsx
---

System journey compass & area card (spec 0035): Overview no longer auto-selects the first area (selectedAreaId starts null; the visible-areas effect only clears an invalid selection). With the sidebar open on Overview/area, JourneySidebar shows Where you are + What next (max 3 steps); Overview without selection = system journey, with selection = area journey + Open area -> primary CTA; inside the area card no CTA. model/journey.ts is pure: buildSystemJourney maps fresh reading orientation area/flow targets (coverage/syllabus targets skipped) else first non-support area -> top flow -> orientation chapter concept; buildAreaJourney maps fresh startHere chapter/flow steps (dedupe, file steps skipped because they fold into the card) else derived: one slot per non-empty kind first (flow -> concept -> area), then fill in priority order, max 3, flows through area by partId/path, chapter concepts, graph-verified linked areas only (support hidden unless showSupport). Area-card provenance has three states: agent (fresh reading: brief + Good to know), stale (area from reading but readingFresh false: facts only + stale note), derived (facts only + derived note); readingFresh is activeReadingRecord && areasModel.source === 'agent' && status === 'fresh'. areaConnectsSentence keeps validated links but drops an unverified claim when a graph-verified link goes the opposite way; same helper reused by the Coverage Area guide. 'area' is a new WorkbenchView; guideScope includes (overview || area) && selectedArea so Inspector/AskBox and Agent attachment keep the area scope; Explorer for areas is only AreaAskInspector (placeholder until selection; area view falls back to overview if the area disappears). Overview orientation prop/cards removed; AreaGuideSidebar stays only for the coverage view. Build limit: stage container queries at 580px/470px. Pitfalls: fake-ACP Story Room fixture often has startHere with only file steps, so the compass falls back to code-map facts while the card still shows those files; derived/agent area ids differ (app-api vs journey-api) so a reading regeneration clears selection.
