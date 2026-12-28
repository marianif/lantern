# 0097 — Lume curated path: Networking for developers

- **Status:** verified
- **Milestone:** Lume — curated path: networking
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (reference plugin), `docs/05-build.md` (status and verification gates), `plugins/lume/README.md`, `README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Add a curated 2-hour Lume path, `networking-for-developers` (domain `networking`), that teaches developers to trace a request from DNS to HTTP, understand TLS and proxies, configure timeouts and retries, and recognize when a service mesh is overkill.

## Scope

- New `plugins/lume/content/tracks/networking-for-developers.json`:
  - `schemaVersion: 1`, `id: "networking-for-developers"`, `title: "Networking for developers"`, `source: "curated"`, `domain: "networking"`, `locale: "en"`, `level: "practitioner"`, `minutes: 120` equal to the sum of lesson minutes, 3–5 `outcomes`, `why` with `summary`, 3 `useCases`, 2 `whenNot`.
  - Exactly 5 lessons of 24 minutes each, ids and titles fixed:
    1. `what-happens-when-you-curl` — What happens when you curl: DNS, TCP, TLS and HTTP in order, and where a failed request actually stopped; labs must include `order`, `predict` and `diagnose`.
    2. `tls-and-certificates` — TLS and certificates: handshake, chain of trust, SNI, expiry and hostname verification errors; labs must include `diagnose`, `predict` and `fill`.
    3. `proxies-and-load-balancers` — Proxies and load balancers: reverse proxy, L4 vs L7, health checks, forwarding headers, timeouts; labs must include `scenario`, `fill` and `diagnose`.
    4. `timeouts-retries-and-backoff` — Timeouts, retries and backoff: client timeouts, retry storms, exponential backoff with jitter, idempotency keys; labs must include `order`, `diagnose` and one `build` lab with deterministic static checks on a small fetch call with an abort timeout and bounded retries (solution passes all checks, starter fails at least one).
    5. `when-a-mesh-is-overkill` — When a service mesh is overkill: what a mesh adds (mTLS, traffic policy, observability) and when a proxy or load balancer is enough; labs must include `scenario`, `explain` and `predict`.
  - Every lesson keeps `objective`, `why` (`summary`, 3 `useCases`, 2 `whenNot`), 2–3 `pitfalls`, `concepts`, `blocks` (theory + labs, 4 blocks on average), 1–2 unique `reviewCards`, and `done { title, body, takeaways }`.
  - Across the track every lab kind `predict`, `diagnose`, `scenario`, `order`, `fill`, `build` and `explain` appears at least once; no `pushback` and no `guided` labs. Content is markdown-lite only (no HTML, links, headings, tables or escaped quotes/backticks), in English, conservative and version-independent.
  - Regenerate `plugins/lume/ui/content.js` with `node plugins/lume/scripts/build-content.mjs`.
- Docs and manifest fold-back: `plugins/lume/README.md` curated paths list, `docs/06-plugins.md` reference-plugin line (include the new JSON path), `docs/05-build.md` Lume bullet, root `README.md` Lume bullet (title, 5 lessons, 2h), and `plugins/lume/plugin.json` description/adds text so the catalogue mentions the new path without changing version 0.1.0, skills, permissions or the three adds cards.
- Do not edit the verified specs `0087` or `0088`; fold facts into the docs above and this spec only.

## Out of scope

- Schema, UI, skills, calibration/profile content or other tracks; smoke script changes (the harness in 0092 reads the content directory).
- Plugin version bump, packaging, release or site deploy.
- Modifying `app/` code or tests (`Test changes: denied`).

## Contract delta

Curated track catalogue gains `networking-for-developers` (5 lessons, 120 min, domain `networking`); docs list it. No schema, UI or plugin-contract change.

## Approach

- Read `plugins/lume/ui/schema.js` validation limits, one existing curated track (lesson/block/review-card shape) and `plugins/lume/skills/track-author/SKILL.md` for authoring rules.
- Write the five lessons with accurate, conservative explanations and self-contained labs; keep checks tolerant of whitespace and validate every lab answer key.
- Build `ui/content.js`; update the listed docs and manifest description.
- Run the verification block.

## Tasks

- [x] T1 Author `plugins/lume/content/tracks/networking-for-developers.json` and regenerate `plugins/lume/ui/content.js`.
- [x] T2 Fold back the new path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md` and the plugin manifest description.
- [x] T3 Run the verification block and confirm no out-of-scope files changed.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
node --check plugins/lume/ui/content.js
(cd app && npx vitest run src/model/lumePlugin.test.ts)
grep -qF "networking-for-developers" docs/06-plugins.md && grep -qF "Networking for developers" plugins/lume/README.md && grep -qF "Networking for developers" README.md && grep -qF "Networking for developers" docs/05-build.md
```

## Findings

Append-only while `doing`.

- Added `networking-for-developers` as the seventh curated track: 5 lessons of 24 minutes (20 blocks: one theory plus three labs per lesson), covering all seven non-interactive lab kinds (`scenario`, `predict`, `diagnose`, `order`, `fill`, `build`, `explain`) with no `pushback` or `guided` labs and 10 unique review cards.
- The lesson 4 build lab (`fetch-json.ts`) requires an `AbortController` timeout, `controller.signal` on `fetch`, `clearTimeout`, a bounded `for` loop and no unbounded `while (true)` loop; the solution passes all checks and the starter fails five of six.
- Folded the path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, root `README.md` and the Lume manifest description plus first adds card; version 0.1.0, skills, permissions and the three adds cards are unchanged. Verification block passed (7 curated tracks, 29/29 scoped Vitest) and only the expected content, generated output, docs, manifest and spec files changed.

## Open questions

## Runs

- 2026-12-28 · agent · done · Added `networking-for-developers` (5 lessons, 120 min, domain `networking`), regenerated `ui/content.js`, folded the path into the Lume README, manifest, `docs/06-plugins.md`, `docs/05-build.md` and root `README.md`; verification block passed.
- 2026-12-28 · agent · done · verification passed · branch feature/0097-lume-path-networking · run https://github.com/marianif/lantern/actions/runs/52204896202