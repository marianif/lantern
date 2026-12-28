# 0094 — Lume curated path: Infrastructure as Code with Terraform

- **Status:** verified
- **Milestone:** Lume — curated path: Terraform
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (reference plugin), `docs/05-build.md` (status and verification gates), `plugins/lume/README.md`, `README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Add a curated 2-hour Lume path, `terraform-for-developers` (domain `devops`), that teaches developers to read Terraform plans, respect state, use modules safely and know when infrastructure as code with Terraform is the wrong tool.

## Scope

- New `plugins/lume/content/tracks/terraform-for-developers.json`:
  - `schemaVersion: 1`, `id: "terraform-for-developers"`, `title: "Infrastructure as Code with Terraform"`, `source: "curated"`, `domain: "devops"`, `locale: "en"`, `level: "practitioner"`, `minutes: 120` equal to the sum of lesson minutes, 3–5 `outcomes`, `why` with `summary`, 3 `useCases`, 2 `whenNot`.
  - Exactly 5 lessons of 24 minutes each, ids and titles fixed:
    1. `declared-not-clicked` — Declared, not clicked: desired state vs imperative clicks, providers, init/plan/apply; labs must include `scenario`, `predict` and `explain`.
    2. `state-is-the-map` — State is the map: how state binds configuration to real resources, remote backend and locking, imports, sensitive values; labs must include `diagnose`, `predict` and `fill`.
    3. `read-the-plan` — Read the plan before apply: plan symbols, replace vs update in place, destroy risk, why `-target` is not a workflow; labs must include `order`, `predict` and `diagnose`.
    4. `modules-and-variables` — Modules and variables: inputs and outputs, version pinning, workspaces vs one directory per environment, avoiding copy-paste; labs must include `fill`, `order` and one `build` lab with deterministic static checks on a small HCL module call (solution passes all checks, starter fails at least one).
    5. `drift-secrets-and-not-now` — Drift, secrets, and when not to: detecting drift, secrets in state, when Terraform is overkill against a managed platform; labs must include `scenario`, `diagnose` and `explain`.
  - Every lesson keeps `objective`, `why` (`summary`, 3 `useCases`, 2 `whenNot`), 2–3 `pitfalls`, `concepts`, `blocks` (theory + labs, 4 blocks on average), 1–2 unique `reviewCards`, and `done { title, body, takeaways }`.
  - Across the track every lab kind `predict`, `diagnose`, `scenario`, `order`, `fill`, `build` and `explain` appears at least once; no `pushback` and no `guided` labs. Content is markdown-lite only (no HTML, links, headings, tables or escaped quotes/backticks), in English, conservative and version-independent (HCL/Terraform concepts, no provider-specific resource names that date quickly).
  - Regenerate `plugins/lume/ui/content.js` with `node plugins/lume/scripts/build-content.mjs`.
- Docs and manifest fold-back: `plugins/lume/README.md` curated paths list, `docs/06-plugins.md` reference-plugin line (include the new JSON path), `docs/05-build.md` Lume bullet, root `README.md` Lume bullet (title, 5 lessons, 2h), and `plugins/lume/plugin.json` description/adds text so the catalogue mentions the new path without changing version 0.1.0, skills, permissions or the three adds cards.
- Do not edit the verified specs `0087` or `0088`; fold facts into the docs above and this spec only.

## Out of scope

- Schema, UI, skills, calibration/profile content or other tracks; smoke script changes (the harness in 0092 reads the content directory).
- Plugin version bump, packaging, release or site deploy.
- Modifying `app/` code or tests (`Test changes: denied`).

## Contract delta

Curated track catalogue gains `terraform-for-developers` (5 lessons, 120 min, domain `devops`); docs list it. No schema, UI or plugin-contract change.

## Approach

- Read `plugins/lume/ui/schema.js` validation limits, one existing curated track (lesson/block/review-card shape) and `plugins/lume/skills/track-author/SKILL.md` for authoring rules.
- Write the five lessons with accurate, conservative explanations and self-contained labs; keep checks tolerant of whitespace and validate every lab answer key.
- Build `ui/content.js`; update the listed docs and manifest description.
- Run the verification block.

## Tasks

- [x] T1 Author `plugins/lume/content/tracks/terraform-for-developers.json` and regenerate `plugins/lume/ui/content.js`.
- [x] T2 Fold back the new path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md` and the plugin manifest description.
- [x] T3 Run the verification block and confirm no out-of-scope files changed.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
node --check plugins/lume/ui/content.js
(cd app && npx vitest run src/model/lumePlugin.test.ts)
grep -qF "terraform-for-developers" docs/06-plugins.md && grep -qF "Infrastructure as Code with Terraform" plugins/lume/README.md && grep -qF "Infrastructure as Code with Terraform" README.md && grep -qF "Infrastructure as Code with Terraform" docs/05-build.md
```

## Findings

Append-only while `doing`.

- The new curated track has 5 lessons of 24 minutes (20 blocks total: one theory plus three labs per lesson), covering all seven non-interactive lab kinds with no pushback or guided labs; the module-call build lab's starter fails four of five static checks while the solution passes all five.
- `plugins/lume/plugin.json` keeps version 0.1.0, its five skills, permissions and three adds cards; only the description and the Curated paths card text mention the new path.
- Verification passed: content check with 4 curated tracks, `node --check`, and `lumePlugin.test.ts` 29/29. Only the track JSON, generated content, listed docs, plugin manifest and this spec changed; no `app/`, schema, skill, packaging, smoke or verified-spec files changed.

## Open questions

## Runs

- 2026-12-28 · agent · done · Added `terraform-for-developers` (5 lessons, 120 min, domain `devops`), regenerated `ui/content.js`, folded the path into the Lume README, manifest, `docs/06-plugins.md`, `docs/05-build.md` and root `README.md`; verification block passed.
- 2026-12-28 · agent · done · verification passed · branch feature/0094-lume-path-terraform · run https://github.com/marianif/lantern/actions/runs/52204896202