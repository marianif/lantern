# 0085 — Design system interview (Flow canvas 0.2.8)

- **Status:** verified
- **Milestone:** Flow canvas 0.2.8 — interview-first empty design system with clickable answers, consent and confirmation
- **Date:** 2026-12-26
- **Covers:** `plugins/flow-canvas/skills/design-system/SKILL.md`, `plugins/flow-canvas/skills/flow-canvas/SKILL.md`, `plugins/flow-canvas/skills/components/SKILL.md`, `plugins/flow-canvas/ui/app.js`, `plugins/flow-canvas/plugin.json`, `app/src/model/flowCanvasPlugin.test.ts`, `app/scripts/smoke/flow-canvas-smoke.cjs`, `docs/08-flow-canvas.md`, `docs/06-plugins.md`, `docs/05-build.md`, `PRODUCT.md`, `README.md`, `specs/README.md`
- **Preceded by:** spec 0084 (patch release v0.1.1)

## Context

Flow canvas 0.2.7 let the Agent create a design system as soon as it was missing: the Design system empty-state CTA sent “create a complete design system… ask a clarifying question only if the brief is missing”, and the `design-system` skill created tokens from the brief or proposed one. The user asked for an interview-first skill: when nothing has been generated yet, the Agent must ask whether the user wants to be interviewed to build the design system together, and every question must already propose clickable answers while still allowing an open-ended reply. ACP form questions (Step dock cards, specs 0081/0082) already support option rows plus a custom Other input, so the interview can use them across OpenCode, Claude, Codex and MCP form elicitations.

## Scope

- **Empty-system gate in `skills/design-system/SKILL.md` (8,175 bytes, under the 8 KB limit):** when `tokens.json` is missing or has no tokens, or `tokens.css` is absent/empty, write nothing yet. First ask consent (for example “Vuoi che ti intervisti brevemente per creare il design system insieme?” with clickable Sì, intervistami / No, proponi tu una direzione / Ho già un brief + Other). Use the interactive question tool so Lantern renders each form as a Step dock card; fall back to numbered plain text. Every question offers 3–5 clickable choices plus the tool’s custom Other free-text field and never asks a text-only question (single-choice, or checkboxes with a stated maximum for multi-select).
- **Structured interview on consent:** 3 rounds, one form per round (3–4 questions), waiting for answers between rounds and never writing files in the same turn as questions: **Product & tone** (product type, personality max 3, references, theme), **Color & type** (palette, accent, font pairing, density), **Shape, depth & motion** (radii, depth, motion) with concrete suggested options per topic. Skip what the brief or existing artifacts already answer. Confirm with a summary and clickable Sì, crea / Modifica qualcosa / Annulla + Other before writing `tokens.json` then `tokens.css`; decline → propose one direction and write it; cancel mid-interview → stop, write nothing, offer to resume.
- **Canvas and Components gates:** `skills/flow-canvas/SKILL.md` (8,157 bytes) and `skills/components/SKILL.md` (6,034 bytes) tell the Agent not to invent values or write artifacts/components when no design system exists; they offer the short Design system interview in the Design system view with clickable options plus Other. Total skill bytes 22,366 (under 40 KB). Leading prose was trimmed in the Canvas and Design system skills to stay under the per-file limit.
- **Plugin UI (`ui/app.js`):** the `designSystemContextText('create')` request now starts with the empty-system state, forbids writing tokens yet, and requires consent → 3-round interview with clickable options plus Other → summary/confirmation → write. The missing and no-token empty states explain the interview and use the CTA **Ask Agent to set up the design system →**. `componentContextText` for an empty lab with no usable tokens forbids creating components yet and points to the interview instead of “use sensible values or ask the user first”; the Components empty copy mentions the offer.
- **Version and package:** `plugins/flow-canvas/plugin.json` bumps patch **0.2.7 → 0.2.8**; `node scripts/package-plugin.mjs flow-canvas` writes `dist/plugins/flow-canvas-0.2.8.zip` (66,414 bytes, 14 files including LICENSE, manifest, UI and skills) and `.sha256` (SHA-256 `e2863516c14d278448d9fa9b56c595ebb8b7d6a44d5416f58b5d9cb521b145bf`). App version stays 0.1.1; no GitHub Release, tag or site deploy is made for this slice.

## Out of scope

- New ACP question UI or schema work; the Step dock already renders clickable options and Other.
- A plugin-side scripted interview widget or saved interview state.
- Bumping the app version, publishing a new GitHub Release, deploying the site, or changing Flow canvas beyond 0.2.8.

## Tasks

- [x] T1 Update the Design system skill with consent, structured rounds, clickable options + Other, confirmation and cancel/decline handling, staying under 8 KB.
- [x] T2 Add the empty-design-system gates to the Canvas and Components skills.
- [x] T3 Update the create context text, empty-state copy and CTA labels; bump Flow canvas to 0.2.8.
- [x] T4 Extend contract tests and the Flow canvas smoke; update docs and package the plugin.

## Verification

- Skill limits: `design-system/SKILL.md` **8,175 bytes**, `flow-canvas/SKILL.md` **8,157 bytes**, `components/SKILL.md` **6,034 bytes**; total **22,366 bytes** (caps 8,192 per file / 40,960 total). All three parse and bundle.
- `tsc --noEmit` clean; Vitest **252/252** across 29 files (two new tests in `flowCanvasPlugin.test.ts`: skill gates and interview-first create request, plus the 0.2.8 version assertion).
- `node --check` OK on `plugins/flow-canvas/ui/app.js` and `app/scripts/smoke/flow-canvas-smoke.cjs`.
- `npm run smoke:flow` **19/19** in the real Workbench layout at 1440×900, zero page errors and zero failed assets. The new step verifies the empty Design system state copy, the CTA label, the attached context’s interview-first Request line (no write before consent, clickable options + Other, 3-round interview, wait for answer) and the success toast; the existing catalog step now waits for the loaded title after the empty state was visited. Expected dev-only console noise: 20 missing optional-file HTTP 500 lines.
- `npm run smoke:agent` **11/11** (unchanged; plugin skills are not exercised by that smoke).
- Rust unchanged (no Rust files modified this slice).
- Plugin package: `dist/plugins/flow-canvas-0.2.8.zip` 66,414 bytes; SHA-256 `e2863516c14d278448d9fa9b56c595ebb8b7d6a44d5416f58b5d9cb521b145bf`; `unzip -l` lists 14 files.
- Limitations: the fake providers used by smokes do not run skill instructions or call a real question tool, so model adherence to the interview protocol and real-provider Step dock rendering remain a manual follow-up. The automated checks cover the skill text/size, the attached create request, and the empty-state UI.
