# 0091 — Lume curated content harness

- **Status:** verified
- **Milestone:** Lume — curated content harness
- **Date:** 2026-12-27
- **Covers:** `docs/05-build.md` (verification gates), `docs/06-plugins.md` (reference plugin), `plugins/lume/README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** allowed
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Make the curated-content tests iterate every track under `plugins/lume/content/tracks/` so adding a curated path needs only content, docs and a regenerated bundle — no shared-test edits.

## Scope

- In `app/src/model/lumePlugin.test.ts`, load curated tracks from `plugins/lume/content/tracks/*.json` (sorted filenames) instead of relying on a fixed two-track list, and apply the existing invariants to every curated track:
  - `normalizeTrack(raw, { source: 'curated' })` returns no errors; track ids are unique across files;
  - total `minutes` equals the sum of lesson minutes;
  - lesson ids are unique per track, block ids unique per lesson and review-card ids unique per track (the existing loops over devops and rust become loops over all curated tracks);
  - every lesson keeps `pitfalls`, `concepts`, `reviewCards` and `done.body`; every `order` lab has `correct`/`initial` permutations of its lines with `initial` different from `correct`; every `fill` lab placeholder set matches its blank ids (a blank may repeat in the template); every `guided` lab keeps safe relative paths and non-empty steps/check labels;
  - the markdown-lite scan runs over all curated tracks (plus `calibration.json`): no HTML, markdown links, headings, escaped quotes/backticks or odd backticks in prose fields;
  - every `build` lab in any curated track: `evaluateChecks(block.checks, block.solution)` is all true and at least one check fails on `block.starter`;
  - keep the existing devops/rust shape assertions and the Dockerfile build-lab expectations as explicit regressions.
- Make the bundle sync test derive its expectations: `build-content.mjs --check` must report `content OK: <N> curated tracks + calibration` with `N` read from the directory, and `ui/content.js` must carry the same track ids and minutes in the same order as the JSON files (plus the existing calibration assertions).
- Keep the test file type-checking and the rest of the suite untouched; no change to `plugins/lume/ui/schema.js`, content or `build-content.mjs`.

## Out of scope

- Adding a new curated track or editing existing track content/calibration.
- Changing `app/scripts/smoke/lume-smoke.cjs` (spec 0092).
- Schema, UI, skills, version bumps or release artifacts.

## Contract delta

None (test-only slice). Durable fact for fold-back: `lumePlugin.test.ts` validates every curated track discovered in `plugins/lume/content/tracks/`; update the Lume verification wording in `docs/06-plugins.md` or `plugins/lume/README.md` only if that sentence changes there.

## Approach

- Read `app/src/model/lumePlugin.test.ts` around the curated-content fixtures (`devopsRaw`, `rustRaw`, `devops`, `rust`) and helpers (`allLessons`, `allBlocks`, `errorList`, `walkStrings`).
- Add a small helper that reads `plugins/lume/content/tracks`, parses and normalizes each file once, and use it in the curated-track, markdown-lite, order/fill/guided and sync tests.
- Convert hardcoded loops and expectations to the derived list while keeping devops/rust-specific assertions intact.
- Run the verification block.

## Tasks

- [x] T1 Derive curated tracks from `content/tracks/*.json` and apply the existing invariants to every track.
- [x] T2 Add the per-track build-lab invariant (solution passes all checks, starter fails at least one).
- [x] T3 Make the content sync test derive count, ids and minutes from the directory; keep devops/rust regressions.
- [x] T4 Fold back the harness fact if docs/README wording needs it and run verification.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
(cd app && npx vitest run src/model/lumePlugin.test.ts)
(cd app && npx tsc --noEmit)
```

## Findings

- `lumePlugin.test.ts` now loads and normalizes `content/tracks/*.json` in sorted filename order once; all track, markdown-lite, order/fill/guided, build-lab and bundle-sync assertions iterate that list. The devops/rust shape checks and the Dockerfile build-lab expectations stay as explicit regressions.
- Added the per-track build-lab invariant (worked solution passes all normalized checks, starter fails at least one) and confirmed it runs on the existing Dockerfile lab.
- Documented the discovery-based harness in `docs/06-plugins.md` (reference-plugin line).

## Open questions

## Runs
- 2026-12-28 · agent · done · Curated-track tests and bundle sync now derive from `content/tracks/*.json`; build-lab invariant added; all verification commands passed (build-content --check OK, 29/29 vitest in `lumePlugin.test.ts`, `tsc --noEmit` clean).
- 2026-12-28 · agent · done · verification passed · branch feature/0091-lume-curated-content-harness · run https://github.com/marianif/lantern/actions/runs/52204896202