# 0106 — Lume D · Quaderno redesign

- **Status:** verified
- **Milestone:** Lume — plugin interface redesign
- **Date:** 2026-12-28
- **Covers:** `docs/06-plugins.md` (Reference plugin Lume, sandboxed UI and theme contracts), `docs/07-ui.md` (plugin theme tokens and surfaces), `docs/05-build.md` (status, tests, verification gates), `README.md` (Lume plugin bullet, development checks), `plugins/lume/README.md`
- **Preceded by:** specs 0087 and 0088 (Lume 0.1.0), spec 0093–0098 (curated paths), design study `design/lume-redesign/index.html` (D · Quaderno)
- **Next step:** None; slice complete (0.1.0 snapshots hydrate without migration).

## Goal

Replace Lume's Aula split-slide interface with D · Quaderno: a quiet workbench with a Desk that names one next move, a single continuous Sitting with the bench inline, a live Calibration/Profile, a keyboard-and-drag Review deck, a full-stage At the table scene and no duplicate native sidebar. The plugin stays on the public sandboxed UI contract and keeps every existing track, lab kind, storage key and skill.

## Scope

- **No native sidebar panel:** remove every `surface.setPanel` call and panel navigation state; the header carries `Desk · Review (due count) · Profile` and a settings popover (content language, tutor voice). `surface.setTitle` keeps naming the current screen in the host breadcrumb. The host shows only the plugin identity/tagline/foot note when its sidebar is opened (existing contract for UI plugins that never call setPanel; no host change).
- **Desk / Path:** `Pick up here` card with the real next step (bridge card when calibration requires it, otherwise the current lesson), the 8 curated track rows plus generated rows (status, notches, minutes/lessons, derived marker, `Generated` and `Adjusted for you` where real), Review/Profile/Generate side notes, custom-track error and pending states, Refresh library, content-language/voice popover. Path overview shows the real why/whenNot/outcomes/syllabus/lessons with bridge insertion and working lesson/bridge entry.
- **Sitting:** contextual step spine (lesson steps with done/current state), single sheet per step, footer with Back, `Ask the tutor` (real lab attempt + voice/language context) and one primary action. All existing step and lab kinds work: intro/theory (code cards, layers/service-account visuals), scenario/predict/diagnose choices, fill, order, build with real static checks and worked example, guided (real workspace file writes, copy commands, self-checks), explain (examiner attach), done (pitfalls, review scheduling); results and progress persist exactly as before. `At the table` is a full-stage scene with an always-visible Evidence rail, conversation turns, short reply options + Send, inline coach notes, debrief facts and non-clickable other-table notes; `Play it live` keeps the real `sparring` Agent attachment.
- **Review & Calibration/Profile:** Review is a deck over the real due items with fanned stack, reveal then Got it / Missed it, real 1/3/7/21-day grading, `Space` / `1` / `2` shortcuts, buttons always present and optional pointer drag (96 px threshold, snap-back, reduced motion); empty/cleared states are honest. Calibration is one page with role/stack/domains chips, goal, five words on five-level segment controls, conditional inline probe with real reasons and a live `Your profile, so far` computed by `schema.js computeProfile`; Save & open profile persists. Profile shows the real next step, check-first/shaky rows, gaps and solid words; `Fix in 4 min` returns to the probe; re-calibrate keeps prior answers.
- **Persistence/helpers:** same `lume` storage key and schema-1 maps; snapshot carries explicit `version: 1`; `cal.probeOption` is additive/optional so 0.1.0 snapshots hydrate. `schema.js` adds the pure `profileWordStatus` export (pending-probe aware). Content, track schema, lab validators, workspace paths, custom-track polling and five skills are unchanged; plugin version is patch `0.1.1`.
- **Styling/a11y:** host theme tokens only (dark/light fallbacks), flat surfaces, hairlines, small radii; no gradients/glass/colored left accent borders; responsive media queries at 980/820/700/640 px stage widths (table keeps its evidence rail beside the call at the 766 px default stage; lesson spine stays until 700 px); focus trap/return for the modal and popover, Escape closes modal/popover, Review shortcuts work after navigation blur, reduced motion respected; no network and no new dependencies.

## Out of scope

- Changing track content, calibration probe/words, storage schema shape, review ladder, lab kinds, workspace paths, skills or agent bridge protocol.
- Host changes to hide the plugin sidebar identity/tag line when no panel is published; real model turns for the five skills remain manual follow-up.
- A framework/build step for the plugin UI (stays static HTML/CSS/JS inside the sandboxed iframe).
- Rebuilding/installing the Tauri app or a version minor bump (`0.2.0` needs confirmation).

## Contract delta

- `plugins/lume/plugin.json` version `0.1.0` → `0.1.1` (patch).
- Lume no longer calls `surface.setPanel`; only `surface.setTitle` remains from the surface bridge.
- `ui/schema.js` exports `profileWordStatus()`; saved snapshot includes explicit `version: 1` and optional `cal.probeOption` (additive, backward-compatible).
- New UI structure in `ui/app.js` / `ui/lume.css` (Desk, Path, Sitting, At the table, Review deck, Calibration live + Profile, settings popover, Generate modal); `ui/index.html` and `ui/content.js` unchanged.
- Truth docs: `docs/06-plugins.md`, `docs/07-ui.md`, `docs/05-build.md`, `README.md`, `plugins/lume/README.md`.

## Approach

- Rewrite `plugins/lume/ui/app.js` rendering/actions around the real `window.LUME_CONTENT` + hydrated storage snapshot; extract/reuse pure logic in `schema.js` where it helps tests; remove panel publishing.
- Rebuild `ui/lume.css` on the 43 host theme tokens with flat Lantern surfaces and stage-width media queries; keep `ui/index.html` minimal.
- Update `app/src/model/lumePlugin.test.ts` (version, no-panel contract, `profileWordStatus`, README/static checks) and rewrite `app/scripts/smoke/lume-smoke.cjs` to drive all redesigned real flows with the existing fake provider and throwaway repo.
- Update plugin README and truth docs; run content drift check, syntax checks, typecheck, Vitest, build and the browser smoke.
- Fold back docs and mark this spec verified after independent verification.

## Tasks

- [x] T1 Remove panel publishing; add header tabs + settings popover; Desk and Path redesign on real data.
- [x] T2 Sitting sheet + inline bench for every lab kind, footer/feedback semantics, `Ask the tutor` context, persistence.
- [x] T3 At the table full-stage scene and debrief + live sparring attach; Review deck (keyboard, drag, grading, empty states).
- [x] T4 Calibration live page + Profile; `profileWordStatus`; additive snapshot fields; hydrated legacy snapshots.
- [x] T5 Responsive/token CSS, reduced motion, focus/modal/popover behavior; plugin README + version 0.1.1.
- [x] T6 Unit tests + `smoke:lume` rewrite; content check, typecheck, build, smoke verification.
- [x] T7 Coordinator: folded back truth docs/spec index; final independent verification (tsc clean, Vitest 333/333 across 33 files, build clean, `smoke:lume` 15/15, `smoke:flow` 20/20, `smoke:settings` 9/9, `smoke:agent` 11/11, content check and `node --check` OK); marked verified.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app && NODE_PATH=$(npm root -g) npm run smoke:lume
cd plugins/lume && node scripts/build-content.mjs --check
node --check plugins/lume/ui/app.js && node --check plugins/lume/ui/schema.js && node --check app/scripts/smoke/lume-smoke.cjs
```

- `build-content.mjs --check` OK; `node --check` OK on `ui/app.js`, `ui/schema.js` and the smoke; `npx tsc --noEmit` clean; Vitest **333/333** across 33 files (Lume plugin/schema/README contract tests included); `npm run build` clean; `smoke:lume` **15/15**; regression smokes `smoke:flow` **20/20**, `smoke:settings` **9/9**, `smoke:agent` **11/11**.

## Findings

- Default Workbench plugin stage is 766 px wide; that is why the real plugin keeps the At the table Evidence rail and lesson spine visible down to narrower breakpoints than the static 1440 px study.
- The no-panel promise is already part of the host contract: UI plugins that never call `surface.setPanel` get the plugin identity/tagline/foot note in the native sidebar, so dropping the Lume panel needs no host change.
- Existing 0.1.0 snapshots omit `cal.probeOption`; treating it as optional and adding `version: 1` explicitly preserves old data without a migration.

## Open questions

None.

## Runs

None.
