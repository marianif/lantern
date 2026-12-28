# 0098 — Lume curated path: Kubernetes debug a workload

- **Status:** verified
- **Milestone:** Lume — curated path: Kubernetes
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (reference plugin), `docs/05-build.md` (status and verification gates), `plugins/lume/README.md`, `README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Add a curated 2-hour Lume path, `kubernetes-debug-a-workload` (domain `devops`), that teaches developers to read and debug a Kubernetes workload — deployments, services, resources, probes, logs and events — and know when Kubernetes is the wrong default.

## Scope

- New `plugins/lume/content/tracks/kubernetes-debug-a-workload.json`:
  - `schemaVersion: 1`, `id: "kubernetes-debug-a-workload"`, `title: "Kubernetes: debug a workload"`, `source: "curated"`, `domain: "devops"`, `locale: "en"`, `level: "practitioner"`, `minutes: 120` equal to the sum of lesson minutes, 3–5 `outcomes`, `why` with `summary`, 3 `useCases`, 2 `whenNot`.
  - Exactly 5 lessons of 24 minutes each, ids and titles fixed:
    1. `pods-deployments-services` — Pods, deployments, services: replica sets, labels and selectors, service endpoints and port mapping; labs must include `fill`, `predict` and one `build` lab with deterministic static checks on a Deployment + Service YAML pair (solution passes all checks, starter fails at least one).
    2. `requests-limits-and-scheduling` — Requests, limits and scheduling: requests vs limits, CPU throttling, OOMKilled, pods stuck Pending; labs must include `diagnose`, `scenario` and `fill`.
    3. `probes-and-rollouts` — Probes and rollouts: liveness, readiness and startup probes, rolling updates, a readiness gate that never passes; labs must include `order`, `diagnose` and `predict`.
    4. `logs-events-and-crashloops` — Logs, events and CrashLoops: `describe`, `logs`, events, exit codes, CrashLoopBackOff and failing probes; labs must include `order`, `scenario` and `explain`.
    5. `when-kubernetes-is-wrong` — When Kubernetes is the wrong default: small teams, managed containers or a platform service, what to fix before orchestration; labs must include two `scenario` labs and one `explain`.
  - Every lesson keeps `objective`, `why` (`summary`, 3 `useCases`, 2 `whenNot`), 2–3 `pitfalls`, `concepts`, `blocks` (theory + labs, 4 blocks on average), 1–2 unique `reviewCards`, and `done { title, body, takeaways }`.
  - Across the track every lab kind `predict`, `diagnose`, `scenario`, `order`, `fill`, `build` and `explain` appears at least once; no `pushback` and no `guided` labs. Content is markdown-lite only (no HTML, links, headings, tables or escaped quotes/backticks), in English, conservative and version-independent (standard manifest fields only, no cluster-specific hacks).
  - Regenerate `plugins/lume/ui/content.js` with `node plugins/lume/scripts/build-content.mjs`.
- Docs and manifest fold-back: `plugins/lume/README.md` curated paths list, `docs/06-plugins.md` reference-plugin line (include the new JSON path), `docs/05-build.md` Lume bullet, root `README.md` Lume bullet (title, 5 lessons, 2h), and `plugins/lume/plugin.json` description/adds text so the catalogue mentions the new path without changing version 0.1.0, skills, permissions or the three adds cards.
- Do not edit the verified specs `0087` or `0088`; fold facts into the docs above and this spec only.

## Out of scope

- Schema, UI, skills, calibration/profile content or other tracks; smoke script changes (the harness in 0092 reads the content directory).
- Plugin version bump, packaging, release or site deploy.
- Modifying `app/` code or tests (`Test changes: denied`).

## Contract delta

Curated track catalogue gains `kubernetes-debug-a-workload` (5 lessons, 120 min, domain `devops`); docs list it. No schema, UI or plugin-contract change.

## Approach

- Read `plugins/lume/ui/schema.js` validation limits, one existing curated track (lesson/block/review-card shape) and `plugins/lume/skills/track-author/SKILL.md` for authoring rules.
- Write the five lessons with accurate, conservative explanations and self-contained labs; keep checks tolerant of whitespace and validate every lab answer key.
- Build `ui/content.js`; update the listed docs and manifest description.
- Run the verification block.

## Tasks

- [x] T1 Author `plugins/lume/content/tracks/kubernetes-debug-a-workload.json` and regenerate `plugins/lume/ui/content.js`.
- [x] T2 Fold back the new path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md` and the plugin manifest description.
- [x] T3 Run the verification block and confirm no out-of-scope files changed.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
node --check plugins/lume/ui/content.js
(cd app && npx vitest run src/model/lumePlugin.test.ts)
grep -qF "kubernetes-debug-a-workload" docs/06-plugins.md && grep -qF "Kubernetes: debug a workload" plugins/lume/README.md && grep -qF "Kubernetes: debug a workload" README.md && grep -qF "Kubernetes: debug a workload" docs/05-build.md
```

## Findings

Append-only while `doing`.

- Added `kubernetes-debug-a-workload` as the eighth curated track: 5 lessons of 24 minutes (20 blocks: one theory plus three labs per lesson), covering all seven non-interactive lab kinds (`scenario`, `predict`, `diagnose`, `order`, `fill`, `build`, `explain`) with no `pushback` or `guided` labs and 10 unique review cards.
- The lesson 1 build lab (`web.yaml`) requires an apps/v1 Deployment named `web` with 2 replicas, consistent `app: web` labels in the selector, Pod template and Service, the `registry.example.com/web:1.0` image, containerPort 8080, and a v1 Service named `web` mapping port 80 to targetPort 8080; the solution passes all eight checks, the starter fails the replica count and label-count checks, and quoted/extra-whitespace variants still pass.
- Folded the path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, root `README.md` and the Lume manifest description plus first adds card; version 0.1.0, skills, permissions and the three adds cards are unchanged.
- Verification block passed (8 curated tracks, 29/29 scoped Vitest) and only the expected content, generated output, docs, manifest and spec files changed.

## Open questions

## Runs

- 2026-12-28 · agent · done · Added `kubernetes-debug-a-workload` (5 lessons, 120 min, domain `devops`), regenerated `ui/content.js`, folded the path into the Lume README, manifest, `docs/06-plugins.md`, `docs/05-build.md` and root `README.md`; verification block passed.
- 2026-12-28 · agent · done · verification passed · branch feature/0098-lume-path-kubernetes · run https://github.com/marianif/lantern/actions/runs/52204896202