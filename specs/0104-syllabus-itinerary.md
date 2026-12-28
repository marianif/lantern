# 0104 — Syllabus Itinerario: reading programme, chapter and tour

- **Status:** verified
- **Milestone:** Coverage & syllabus — Itinerario redesign and map → syllabus bridge
- **Date:** 2026-12-28
- **Covers:** `docs/01-flow.md` (§3 sidebar/rail, §4.1 Overview, §4.5 Coverage → Syllabus → Tour, §4.17–4.19, §6 navigation and shortcuts), `docs/02-model.md` (syllabus model, nav history, area card chapter model, agent focus), `docs/04-agent.md` (Ask about chapter/area context attach), `docs/07-ui.md` (Syllabus, Chapter, Tour, sidebar, area card chapter block), `docs/05-build.md` (status, tests, smoke matrix, verification gates), `README.md` (reading surfaces, development checks), `PRODUCT.md` (Coverage & syllabus)
- **Preceded by:** specs 0037 (Syllabus & guided tour), 0038 (Agent reading entry), 0044 (Coverage & syllabus section), 0055 (plugin skills), 0102 (provider chooser), design study `design/syllabus-itinerary/index.html` (Itinerario)
- **Next step:** None; slice complete (Atlante map slice is spec 0105, Lume D · Quaderno is spec 0106).

## Goal

Remake the Syllabus surface as the reading itinerary of the same system shown by the System map: grouped by role in map order, with readable progress and one next move, an editorial chapter page, a two-column guided tour inside the stage, and real navigation from the map's area card into chapter/tour and back.

## Scope

- **Coverage absorbed into Syllabus.** The rail section `Coverage & syllabus` opens at `syllabus`; legacy `coverage` is canonicalized to `syllabus` in nav keys/sections/locations and defensively redirected, never becoming history. `⌘3`, palette, reading-flow outcome and the persisted `coverageOverlayOnOpen` setting now target/open the Syllabus (setting label becomes **Open Syllabus on open**). `CoverageDashboard` is removed from the stage; section sidebar lists Syllabus + chapters only. History roots are `Syllabus → Chapter → Tour`, with `canonicalView` and `sectionRootSteps` in `model/navHistory.ts`.
- **Syllabus index** (real `SyllabusOverview` data): header + provenance chip + `Open system map`; stale/derived banners with real actions; `Pick up here` for `overview.nextChapter` with contextual primary label (Continue/Review/Start/Open chapter NN); chapters grouped by role in programme order with route spine, status markers/pills, objective, and real meta (`N steps`, `seen of total seen`, `derived`); next chapter highlighted with Next tag; progress panel with chapter ticks + real counts (Read / In progress / Needs another look / Not started), map bridge, provenance note; responsive stacking under the programme on narrow stages instead of disappearing.
- **Chapter page:** back to Syllabus; editorial header (chapter NN of MM · role, title, objective, provenance chip + status pill); notices for stale, derived, derived-in-fresh and `needs_look` (amber, role=status); fresh narration renders `chapter.intro` and `What you'll understand`; Steps registry shows real seen checks, files count, opens the tour at that step; sticky action rail on wide stages and a compact header action row under ~1000px (never loses tour/mark-read actions): step ticks + `x of y steps seen · local`, contextual tour CTA (`Start tour` / `Continue tour` / `Read it again` / `Replay tour` via `tourStartStep`), `Mark chapter read` or `✓ Read`, `Read again`/`Read with the agent` for stale/derived, area-on-map bridge, honest foot note.
- **Guided tour as two-column reading room inside the stage:** left guide (tour eyebrow, chapter title, `Step i of n` + step bars, step title, explanation/fact box, optional `Go deeper`, Point/Concept lens, Files in this concept, Back/Next/Finish chapter, progress note, Chapter page/Exit) and right real Monaco `TourStage` with real `read_repo_file` loading/error states and span tinting; real lens/activeRef/tourDeep state and `markSyllabusStepSeen` effect preserved. The shell sidebar no longer auto-opens for tour, never renders the guide; if opened manually it shows the chapter sidebar. Tours start at the first unseen step via `tourStartStep` where appropriate; stale/derived reduced tours use fact boxes, no invented narration.
- **Map ↔ Syllabus real bridge:** Area card chapter block (and Overview card status line) uses the real chapter from the syllabus model/progress (including derived/seen/stepIndex fields on `AreaCardConcept`, `AreaCardChapter.derived`, no concept cap); `Open chapter`, tour CTA and step rows open real chapter/tour views in Coverage & syllabus, updating rail/breadcrumb/sidebar/history; `View area on map` / chapter-on-map switches to System map with that area selected and focused; `Ask about this area` / `Ask about this chapter` attaches the real context, opens the Agent dock and focuses the composer.
- **Agent panel attach/focus fix:** composer focus request survives first dock activation/session start; explicitly attached context survives first activation/provider readiness for the same target, while repository/scope/provider/workspace-target changes still reset the composer.
- **Accessibility/focus:** deliberate navigation moves focus to syllabus/chapter/tour/selected map node; initial render and plain map clicks don't steal focus; existing `⌘[`, sidebar Back row, breadcrumbs remain; no conflicting global Esc handler added. Reduced motion respected; Lantern tokens only (dark/light parity).
- **Tests/smoke:** new `app/scripts/smoke/syllabus-smoke.cjs` (`npm run smoke:syllabus`) covering index, chapter, tour, stale/derived, map bridge, ask context, responsiveness/dark-light; updated settings smoke label; Vitest model tests for `tourStartStep`, `canonicalView`/`sectionRootSteps`, area card chapter fields.

## Out of scope

- The Atlante visual redesign of the System map canvas, orthogonal connectors, inspector and full area-card dossier (spec 0105); this slice wires the real chapter/tour bridge on the current map/area structure.
- New narration/content, changing syllabus ladder or chapter status rules, or reading generation.
- Rebuilding/installing the Tauri app or version bumps; any new dependency; changing Agent ACP permissions.
- Reintroducing Coverage as a separate stage or an overlay.

## Contract delta

- `WorkbenchView` keeps the legacy `coverage` value type for compatibility, but `canonicalView('coverage') === 'syllabus'`; section roots start at Syllabus (`sectionRootSteps`), chapter trail is `Syllabus`, tour trail is `Syllabus → Chapter`; `coverageOverlayOnOpen` retained as persisted key whose behaviour opens Syllabus; UI label/description updated.
- `SyllabusView`, `ChapterView`, `SyllabusSidebar`, `TourGuide`, `TourStage` replaced/rebuilt in `SyllabusViews.tsx`; `CoverageDashboard` removed. `TourGuide` is rendered inside the stage (not the shell sidebar); tour view removed from contextual auto-open sidebar list.
- `model/syllabus.ts` adds `tourStartStep`; `model/navHistory.ts` adds `canonicalView`, `sectionRootSteps`; `model/journey.ts` extends `AreaCardConcept` with `seen`/`stepIndex`, `AreaCardChapter` with `derived`, and exposes all real chapter steps on the area card.
- `AgentPanel` attach/focus behavior for explicit Ask actions; `SettingsModal`/`SettingsView` label **Open Syllabus on open**; `TopBar` legacy coverage crumb renders Syllabus; palette copy updated.
- New npm script `smoke:syllabus`; docs truth as listed in Covers.

## Approach

- Rebuild `SyllabusViews.tsx` against the existing `SyllabusOverview` / `Chapter` / `TourStage` model, reusing Monaco and existing tour state/handlers; remove Coverage dashboard.
- Update `App.tsx` view alias/canonicalization, history roots, sidebar dispatch, stage rendering, map/chapter/tour navigation and Ask context/focus handlers; fix the AgentPanel activation/session focus race.
- Extend `journey.ts` area-card chapter data for real status/seen/steps and wire `AreaDetailView`/`Overview` chapter CTAs; update settings/palette/topbar copy.
- Append scoped `syl-`/`itin-`/`ch-`/`tg-` styles in `styles.css` using existing tokens and container/width adaptations.
- Update model tests and add `syllabus-smoke.cjs`; fold back docs and verify with typecheck, Vitest, build and browser smokes.

## Tasks

- [x] T1 Absorb Coverage into Syllabus: alias/canonicalization, history roots, sidebar/settings/palette/⌘3 wiring.
- [x] T2 New Syllabus index, Chapter page, Tour reading room with real data/actions/Monaco/responsive states.
- [x] T3 Real map ↔ syllabus bridge in AreaDetailView/Overview/App; Ask about chapter/area context + focus fix in AgentPanel.
- [x] T4 Model updates/tests; new smoke:syllabus; update settings smoke label.
- [x] T5 Independent verification of this slice (tsc, Vitest 315, build, smoke:syllabus 16/16, smoke:settings 9/9, smoke:agent 11/11).
- [x] T6 Coordinator: folded back docs/spec index/README; final combined verification (tsc clean, Vitest 333/333, build clean, full smoke matrix) with specs 0105/0106; marked verified.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app && NODE_PATH=$(npm root -g) npm run smoke:syllabus
cd app && NODE_PATH=$(npm root -g) npm run smoke:settings
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
```

- TypeScript clean; Vitest **315/315** across 32 files at this slice; `npm run build` clean.
- `smoke:syllabus` **16/16**, zero page/scroll errors (dark/light, 1024×768 and narrow checks); `smoke:settings` **9/9** with the new label; `smoke:agent` **11/11**.

## Findings

- **Coverage as alias, not deletion of the type:** keeping `coverage` in `WorkbenchView` and canonicalizing it in history/palette/navigation avoids dead persisted state and makes old entries land on Syllabus; `sectionRootSteps` removes the old `Coverage → Syllabus` trail.
- **Tour guide belongs to the stage:** keeping `TourGuide` in the shell sidebar duplicated the tour reading surface and forced the sidebar open; moving it into the stage (and dropping `tour` from contextual auto-open) preserves the reading room at 1024 and with sidebar/dock open.
- **Agent attach race:** the existing `focusSignal` effect focused a disabled composer during dock activation/session opening; deferring focus until the session is ready and keeping an explicit attachment across first activation fixes `Ask about area/chapter` without stealing focus on ordinary clicks.
- **Real chapter data on area cards:** adding `seen`/`stepIndex` and `derived` to the journey model and removing the concept cap lets the area card reflect real progress and let every step open the real chapter/tour, ready for the Atlante area-card dossier.
- **Responsive chapter actions:** a compact header action row under 1000px stage width is mandatory so tour/mark-read never disappear when the rail is hidden.

## Open questions

None.

## Runs

None.
