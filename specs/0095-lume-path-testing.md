# 0095 — Lume curated path: Testing that earns its keep

- **Status:** verified
- **Milestone:** Lume — curated path: testing
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (reference plugin), `docs/05-build.md` (status and verification gates), `plugins/lume/README.md`, `README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Add a curated 2-hour Lume path, `testing-that-earns-its-keep` (domain `testing`), that teaches developers to choose test boundaries, write deterministic fixtures, diagnose flaky tests and stop treating coverage as confidence.

## Scope

- New `plugins/lume/content/tracks/testing-that-earns-its-keep.json`:
  - `schemaVersion: 1`, `id: "testing-that-earns-its-keep"`, `title: "Testing that earns its keep"`, `source: "curated"`, `domain: "testing"`, `locale: "en"`, `level: "practitioner"`, `minutes: 120` equal to the sum of lesson minutes, 3–5 `outcomes`, `why` with `summary`, 3 `useCases`, 2 `whenNot`.
  - Exactly 5 lessons of 24 minutes each, ids and titles fixed:
    1. `what-a-test-is-for` — What a test is for: regression safety, bug reproduction, design pressure, tests coupled to implementation details; labs must include `scenario`, `predict` and `explain`.
    2. `choose-the-boundary` — Choose the boundary: unit vs integration vs end-to-end, confidence per cost, contracts at seams; labs must include `diagnose`, `scenario` and `order`.
    3. `fixtures-that-do-not-lie` — Fixtures that do not lie: deterministic factories, fixed time and randomness, isolated state between tests; labs must include `diagnose`, `fill` and one `build` lab with deterministic static checks on a small JS/TS test snippet that uses a fake clock and no real sleep (solution passes all checks, starter fails at least one).
    4. `flaky-tests-are-broken-tests` — Flaky tests are broken tests: timing races, order dependence, shared state, live network; quarantine and fix the cause; labs must include `order`, `diagnose` and `scenario`.
    5. `coverage-is-not-confidence` — Coverage is not confidence: line coverage vs assertions, mutation thinking, when not to write a test; labs must include `predict`, `explain` and `scenario`.
  - Every lesson keeps `objective`, `why` (`summary`, 3 `useCases`, 2 `whenNot`), 2–3 `pitfalls`, `concepts`, `blocks` (theory + labs, 4 blocks on average), 1–2 unique `reviewCards`, and `done { title, body, takeaways }`.
  - Across the track every lab kind `predict`, `diagnose`, `scenario`, `order`, `fill`, `build` and `explain` appears at least once; no `pushback` and no `guided` labs. Content is markdown-lite only (no HTML, links, headings, tables or escaped quotes/backticks), in English, conservative and language-agnostic where possible (snippets in JS/TS).
  - Regenerate `plugins/lume/ui/content.js` with `node plugins/lume/scripts/build-content.mjs`.
- Docs and manifest fold-back: `plugins/lume/README.md` curated paths list, `docs/06-plugins.md` reference-plugin line (include the new JSON path), `docs/05-build.md` Lume bullet, root `README.md` Lume bullet (title, 5 lessons, 2h), and `plugins/lume/plugin.json` description/adds text so the catalogue mentions the new path without changing version 0.1.0, skills, permissions or the three adds cards.
- Do not edit the verified specs `0087` or `0088`; fold facts into the docs above and this spec only.

## Out of scope

- Schema, UI, skills, calibration/profile content or other tracks; smoke script changes (the harness in 0092 reads the content directory).
- Plugin version bump, packaging, release or site deploy.
- Modifying `app/` code or tests (`Test changes: denied`).

## Contract delta

Curated track catalogue gains `testing-that-earns-its-keep` (5 lessons, 120 min, domain `testing`); docs list it. No schema, UI or plugin-contract change.

## Approach

- Read `plugins/lume/ui/schema.js` validation limits, one existing curated track (lesson/block/review-card shape) and `plugins/lume/skills/track-author/SKILL.md` for authoring rules.
- Write the five lessons with accurate, conservative explanations and self-contained labs; keep checks tolerant of whitespace and validate every lab answer key.
- Build `ui/content.js`; update the listed docs and manifest description.
- Run the verification block.

## Tasks

- [x] T1 Author `plugins/lume/content/tracks/testing-that-earns-its-keep.json` and regenerate `plugins/lume/ui/content.js`.
- [x] T2 Fold back the new path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md` and the plugin manifest description.
- [x] T3 Run the verification block and confirm no out-of-scope files changed.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
node --check plugins/lume/ui/content.js
(cd app && npx vitest run src/model/lumePlugin.test.ts)
grep -qF "testing-that-earns-its-keep" docs/06-plugins.md && grep -qF "Testing that earns its keep" plugins/lume/README.md && grep -qF "Testing that earns its keep" README.md && grep -qF "Testing that earns its keep" docs/05-build.md
```

## Findings

Append-only while `doing`.

- Added `testing-that-earns-its-keep` as the fifth curated track: 5 lessons of 24 minutes (20 blocks: one theory plus three labs per lesson), covering all seven non-interactive lab kinds (`scenario`, `predict`, `diagnose`, `order`, `fill`, `build`, `explain`) with no `pushback` or `guided` labs and 10 unique review cards.
- The fixtures build lab (`build-fake-clock-test`) requires a `manualClock` with `advance`, injection of `clock.now` into `createSession`, assertions before and after expiry, and absence of sleeps, timers, `Date.now` and `new Date`; the starter fails four of six checks while the solution passes all six.
- `plugins/lume/plugin.json` keeps version 0.1.0, its five skills, permissions and the three adds cards; only the description and Curated paths card text mention the new path.
- Verification passed: `build-content.mjs --check` reports 5 curated tracks + calibration, `node --check` passes, and `lumePlugin.test.ts` is 29/29. Only the new track JSON, generated `ui/content.js`, the four listed docs, `plugin.json` and this spec changed.

## Open questions

## Runs

- 2026-12-28 · agent · done · Added `testing-that-earns-its-keep` (5 lessons, 120 min, domain `testing`), regenerated `ui/content.js`, folded the path into the Lume README, manifest, `docs/06-plugins.md`, `docs/05-build.md` and root `README.md`; verification block passed.
- 2026-12-28 · agent · done · verification passed · branch feature/0095-lume-path-testing · run https://github.com/marianif/lantern/actions/runs/52204896202