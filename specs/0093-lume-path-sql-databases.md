# 0093 — Lume curated path: SQL and databases for backend developers

- **Status:** verified
- **Milestone:** Lume — curated path: SQL & databases
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (reference plugin), `docs/05-build.md` (status and verification gates), `plugins/lume/README.md`, `README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Add a third curated 2-hour Lume path, `sql-for-backend-developers` (domain `data`), that teaches backend developers to reason about indexes, query plans, transactions, migrations and when PostgreSQL is enough.

## Scope

- New `plugins/lume/content/tracks/sql-for-backend-developers.json`:
  - `schemaVersion: 1`, `id: "sql-for-backend-developers"`, `title: "SQL & databases for backend developers"`, `source: "curated"`, `domain: "data"`, `locale: "en"`, `level: "practitioner"`, `minutes: 120` equal to the sum of lesson minutes, 3–5 `outcomes`, `why` with `summary`, 3 `useCases`, 2 `whenNot`.
  - Exactly 5 lessons of 24 minutes each, ids and titles fixed:
    1. `indexes-are-a-trade` — Indexes are a trade: what a B-tree index speeds up, selectivity, composite column order, write and storage cost; labs must include `predict` and `fill`, and show a `diagnose` case where an index does not help.
    2. `read-the-query-plan` — Read the query plan: `EXPLAIN` vs `EXPLAIN ANALYZE`, seq vs index scan, estimated vs actual rows, join strategies; labs must include `diagnose`, `order` and `explain`.
    3. `transactions-and-isolation` — Transactions and isolation: read committed vs repeatable read, lost updates, row locks, deadlocks and retry; labs must include `scenario`, `diagnose` and `order`.
    4. `migrations-without-fear` — Migrations without fear: expand/contract, locking DDL, batched backfills, nullable-first `NOT NULL`, rollback plan; labs must include `order`, `fill` and one `build` lab with deterministic static checks on a safe SQL migration (solution passes all checks, starter fails at least one).
    5. `when-postgres-is-enough` — When Postgres is enough: JSONB, full-text search, queues with `SKIP LOCKED`, and when a dedicated store or search engine is justified; labs must include two `scenario` labs and one `explain`.
  - Every lesson keeps `objective`, `why` (`summary`, 3 `useCases`, 2 `whenNot`), 2–3 `pitfalls`, `concepts`, `blocks` (theory + labs, 4 blocks on average), 1–2 unique `reviewCards`, and `done { title, body, takeaways }`.
  - Across the track every lab kind `predict`, `diagnose`, `scenario`, `order`, `fill`, `build` and `explain` appears at least once; no `pushback` and no `guided` labs. Content is markdown-lite only (no HTML, links, headings, tables or escaped quotes/backticks), in English, conservative and version-independent (SQL/PostgreSQL terminology only).
  - Regenerate `plugins/lume/ui/content.js` with `node plugins/lume/scripts/build-content.mjs`.
- Docs and manifest fold-back: `plugins/lume/README.md` curated paths list, `docs/06-plugins.md` reference-plugin line (include the new JSON path), `docs/05-build.md` Lume bullet, root `README.md` Lume bullet (title, 5 lessons, 2h), and `plugins/lume/plugin.json` description/adds text so the catalogue mentions the new path without changing version 0.1.0, skills, permissions or the three adds cards.
- Do not edit the verified specs `0087` or `0088`; fold facts into the docs above and this spec only.

## Out of scope

- Schema, UI, skills, calibration/profile content or other tracks; smoke script changes (the harness in 0092 reads the content directory).
- Plugin version bump, packaging, release or site deploy.
- Modifying `app/` code or tests (`Test changes: denied`).

## Contract delta

Curated track catalogue gains `sql-for-backend-developers` (5 lessons, 120 min, domain `data`); docs list it. No schema, UI or plugin-contract change.

## Approach

- Read `plugins/lume/ui/schema.js` validation limits, one existing curated track (lesson/block/review-card shape) and `plugins/lume/skills/track-author/SKILL.md` for authoring rules.
- Write the five lessons with accurate, conservative explanations and self-contained labs; keep checks tolerant of whitespace and validate every lab answer key.
- Build `ui/content.js`; update the listed docs and manifest description.
- Run the verification block.

## Tasks

- [x] T1 Author `plugins/lume/content/tracks/sql-for-backend-developers.json` and regenerate `plugins/lume/ui/content.js`.
- [x] T2 Fold back the new path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md` and the plugin manifest description.
- [x] T3 Run the verification block and confirm no out-of-scope files changed.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
node --check plugins/lume/ui/content.js
(cd app && npx vitest run src/model/lumePlugin.test.ts)
grep -qF "sql-for-backend-developers" docs/06-plugins.md && grep -qF "SQL & databases for backend developers" plugins/lume/README.md && grep -qF "SQL & databases for backend developers" README.md && grep -qF "SQL & databases for backend developers" docs/05-build.md
```

## Findings

Append-only while `doing`.

- The new curated track has 5 lessons of 24 minutes (20 blocks total: one theory plus three labs per lesson), covering all seven non-interactive lab kinds; the migration build lab's starter fails all four static checks while the solution passes all four.
- `plugins/lume/plugin.json` keeps version 0.1.0, its five skills, permissions and three adds cards; only the description and the Curated paths card text mention the new path.
- Verification passed: content check with 3 curated tracks, `node --check`, and `lumePlugin.test.ts` 29/29. No `app/`, schema, skill, packaging or verified-spec files changed.

## Open questions

## Runs

- 2026-12-28 · agent · done · Added `sql-for-backend-developers` (5 lessons, 120 min, domain `data`), regenerated `ui/content.js`, folded the path into the Lume README, manifest, `docs/06-plugins.md`, `docs/05-build.md` and root `README.md`; verification block passed.
- 2026-12-28 · agent · done · verification passed · branch feature/0093-lume-path-sql-databases · run https://github.com/marianif/lantern/actions/runs/52204896202