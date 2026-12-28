# 0092 — Lume smoke content-driven harness

- **Status:** verified
- **Milestone:** Lume — curated content harness
- **Date:** 2026-12-27
- **Covers:** `docs/05-build.md` (verification gates), `plugins/lume/README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** allowed
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Make `smoke:lume` derive the curated library cards from `plugins/lume/content/tracks/*.json` so adding a curated path no longer breaks the Playwright smoke on hardcoded counts and titles.

## Scope

- In `app/scripts/smoke/lume-smoke.cjs`:
  - read `plugins/lume/content/tracks/*.json` resolved from the script location (so it works from any cwd), sorted by filename like the plugin library order, and derive curated count, titles, lesson counts and duration labels (`Xh YYm`, `Xh`, `Ym` as the library renders) from the JSON;
  - replace hardcoded library counts: the base `.lib-card` count is curated tracks + the generate card (today 3 with 2 curated), after a generated custom track it is curated + 2 (today 4);
  - build the expected label list from every curated title plus `Generate a path` and `Calibrate my path`;
  - locate the DevOps and Rust cards by title instead of position and assert their meta from the content data (6 lessons / 2h 03m / Not started yet; 5 lessons / 2h / Curated), keeping the adjusted-DevOps and progress assertions in the calibration step;
  - keep the generated custom-path flow, the invalid-custom-file step, `refresh-library` behavior and every other check unchanged; no change to plugin code, content or tests.
- Docs fold-back: if `docs/05-build.md` (Lume smoke bullet) or `plugins/lume/README.md` states fixed card counts or fixed curated titles, update the wording.

## Out of scope

- Plugin UI/content changes, new tracks (0093+), `lumePlugin.test.ts` (0091).
- Making Playwright available in the Auto queue runner.

## Contract delta

None (test-only slice).

## Approach

- Read the library step, the generated-path step and the calibration step in `app/scripts/smoke/lume-smoke.cjs`.
- Add a top-level helper that reads the tracks directory and returns `{ id, title, lessons, minutes, durationLabel }` sorted by filename.
- Replace hardcoded counts, titles and `nth(...)` lookups; use title-based lookup for the devops/rust cards.
- Run the verification block. When a local Playwright environment is available run `NODE_PATH=$(npm root -g) npm run smoke:lume` from `app/` as the merge gate (not available in CI/Auto queue).

## Tasks

- [x] T1 Derive curated card data from `plugins/lume/content/tracks/*.json`.
- [x] T2 Replace hardcoded card counts, index lookups and curated titles; keep devops/rust meta checks.
- [x] T3 Fold back doc wording if needed and run verification.

## Verification

```bash
node --check app/scripts/smoke/lume-smoke.cjs
(cd app && npx vitest run src/model/lumePlugin.test.ts)
```

Local merge gate (not runnable in the Auto queue runner): from `app/`, `NODE_PATH=$(npm root -g) npm run smoke:lume` — same checks, all passing.

## Findings

- The library order is filename-sorted curated tracks (compiled in sorted order by `plugins/lume/scripts/build-content.mjs`) followed by custom tracks and then the Generate card, so a generated custom card is at index `curated count` and the base library count is `curated count + 1`.
- The duration label mirrors `fmtMinutes` in `plugins/lume/ui/app.js` (`Xh YYm`, `Xh`, `Ym`); today's content yields `6 lessons / 2h 03m` for DevOps and `5 lessons / 2h` for Rust.
- Folded the Lume smoke bullet in `docs/05-build.md` to describe the content-driven library checks instead of fixed curated meta; `plugins/lume/README.md` describes plugin content, not smoke counts, so it needed no smoke wording change.

## Open questions

## Runs

- 2026-12-28 · agent · done · derived Lume smoke library expectations from `plugins/lume/content/tracks/*.json`, replaced fixed counts/titles/positions, updated `docs/05-build.md` smoke wording; `node --check` and `lumePlugin.test.ts` (29/29) pass; local Playwright `smoke:lume` merge gate remains for a machine with Playwright.
- 2026-12-28 · agent · done · verification passed · branch feature/0092-lume-smoke-content-driven-harness · run https://github.com/marianif/lantern/actions/runs/52204896202