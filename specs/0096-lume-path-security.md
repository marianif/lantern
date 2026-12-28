# 0096 — Lume curated path: Security for developers

- **Status:** verified
- **Milestone:** Lume — curated path: security
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (reference plugin), `docs/05-build.md` (status and verification gates), `plugins/lume/README.md`, `README.md`
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52204896202)

## Goal

Add a curated 2-hour Lume path, `security-for-developers` (domain `security`), that teaches application developers to handle secrets, separate authentication from authorization, treat input as untrusted, and avoid rolling their own crypto.

## Scope

- New `plugins/lume/content/tracks/security-for-developers.json`:
  - `schemaVersion: 1`, `id: "security-for-developers"`, `title: "Security for developers"`, `source: "curated"`, `domain: "security"`, `locale: "en"`, `level: "practitioner"`, `minutes: 120` equal to the sum of lesson minutes, 3–5 `outcomes`, `why` with `summary`, 3 `useCases`, 2 `whenNot`.
  - Exactly 5 lessons of 24 minutes each, ids and titles fixed:
    1. `secrets-are-not-config` — Secrets are not config: committed env files, env vars are not a vault, secret managers, rotation, leaks in logs; labs must include `scenario`, `diagnose` and `fill`.
    2. `authentication-is-not-authorization` — Authentication is not authorization: identity vs permission, server-side checks, IDOR, default deny; labs must include `scenario`, `diagnose` and `order`.
    3. `sessions-tokens-and-expiry` — Sessions, tokens and expiry: cookie flags (HttpOnly, Secure, SameSite), token lifetime, revocation, where not to store tokens; labs must include `predict`, `fill` and `diagnose`.
    4. `untrusted-input` — Untrusted input: injection and SSRF: parameterized queries, output encoding, allow-lists, SSRF egress limits; labs must include `diagnose`, `order` and one `build` lab with deterministic static checks on a small snippet with a parameterized query and encoded output (solution passes all checks, starter fails at least one).
    5. `supply-chain-and-crypto` — Supply chain and DIY crypto: lockfiles and pinned dependencies, least-privilege tokens, never invent crypto, when a managed identity provider is the right boundary; labs must include two `scenario` labs and one `explain`.
  - Every lesson keeps `objective`, `why` (`summary`, 3 `useCases`, 2 `whenNot`), 2–3 `pitfalls`, `concepts`, `blocks` (theory + labs, 4 blocks on average), 1–2 unique `reviewCards`, and `done { title, body, takeaways }`.
  - Across the track every lab kind `predict`, `diagnose`, `scenario`, `order`, `fill`, `build` and `explain` appears at least once; no `pushback` and no `guided` labs. Content is markdown-lite only (no HTML, links, headings, tables or escaped quotes/backticks), in English, conservative and defensive (no exploit payloads or offensive instructions).
  - Regenerate `plugins/lume/ui/content.js` with `node plugins/lume/scripts/build-content.mjs`.
- Docs and manifest fold-back: `plugins/lume/README.md` curated paths list, `docs/06-plugins.md` reference-plugin line (include the new JSON path), `docs/05-build.md` Lume bullet, root `README.md` Lume bullet (title, 5 lessons, 2h), and `plugins/lume/plugin.json` description/adds text so the catalogue mentions the new path without changing version 0.1.0, skills, permissions or the three adds cards.
- Do not edit the verified specs `0087` or `0088`; fold facts into the docs above and this spec only.

## Out of scope

- Schema, UI, skills, calibration/profile content or other tracks; smoke script changes (the harness in 0092 reads the content directory).
- Plugin version bump, packaging, release or site deploy.
- Modifying `app/` code or tests (`Test changes: denied`).

## Contract delta

Curated track catalogue gains `security-for-developers` (5 lessons, 120 min, domain `security`); docs list it. No schema, UI or plugin-contract change.

## Approach

- Read `plugins/lume/ui/schema.js` validation limits, one existing curated track (lesson/block/review-card shape) and `plugins/lume/skills/track-author/SKILL.md` for authoring rules.
- Write the five lessons with accurate, conservative explanations and self-contained labs; keep checks tolerant of whitespace and validate every lab answer key.
- Build `ui/content.js`; update the listed docs and manifest description.
- Run the verification block.

## Tasks

- [x] T1 Author `plugins/lume/content/tracks/security-for-developers.json` and regenerate `plugins/lume/ui/content.js`.
- [x] T2 Fold back the new path into `plugins/lume/README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `README.md` and the plugin manifest description.
- [x] T3 Run the verification block and confirm no out-of-scope files changed.

## Verification

```bash
node plugins/lume/scripts/build-content.mjs --check
node --check plugins/lume/ui/content.js
(cd app && npx vitest run src/model/lumePlugin.test.ts)
grep -qF "security-for-developers" docs/06-plugins.md && grep -qF "Security for developers" plugins/lume/README.md && grep -qF "Security for developers" README.md && grep -qF "Security for developers" docs/05-build.md
```

## Findings

Append-only while `doing`.

- Added `security-for-developers` as the sixth curated track: 5 lessons of 24 minutes (20 blocks: one theory plus three labs per lesson), covering all seven non-interactive lab kinds (`scenario`, `predict`, `diagnose`, `order`, `fill`, `build`, `explain`) with no `pushback` or `guided` labs and 10 unique review cards.
- The untrusted-input build lab (`build-parameterized-and-encoded`) checks a `$1` placeholder with email passed in a parameter array, absence of email string concatenation, `escapeHtml(user.name)` output encoding and absence of raw name concatenation or template interpolation; the starter fails four of five checks while the solution passes all five.
- `plugins/lume/plugin.json` keeps version 0.1.0, its five skills, permissions and the three adds cards; only the description and Curated paths card text mention the new path.
- Verification passed: `build-content.mjs --check` reports 6 curated tracks + calibration, `node --check` passes, and `lumePlugin.test.ts` is 29/29. Only the new track JSON, generated `ui/content.js`, the four listed docs, `plugin.json` and this spec changed.

## Open questions

## Runs

- 2026-12-28 · agent · done · Added `security-for-developers` (5 lessons, 120 min, domain `security`), regenerated `ui/content.js`, folded the path into the Lume README, manifest, `docs/06-plugins.md`, `docs/05-build.md` and root `README.md`; verification block passed.
- 2026-12-28 · agent · done · verification passed · branch feature/0096-lume-path-security · run https://github.com/marianif/lantern/actions/runs/52204896202