# 0088 — Lume: Calibration & At the table

- **Status:** verified
- **Milestone:** Lume 0.1 — calibration profile, bridge card, pushback lab and live sparring (shipped with spec 0087 in the same plugin)
- **Date:** 2026-12-27
- **Covers:** `docs/06-plugins.md` (Reference plugin: Lume), `design/lume/README.md`, `specs/0087-lume-learning-plugin.md`
- **Next step:** none — Lume 0.1.0 is complete; provider-backed interviewer/sparring turns stay a manual follow-up
- **Preceded by:** spec 0087 (Lume — learning paths plugin)

## Goal

After the first pass was critiqued as crowded and flat, the extension was rebuilt as v2: **one job per screen**. This slice turns `design/lume/A-calibration.html` v2 into plugin code — the learner declares a profile, rates five words on a five-state scale, answers one deterministic check on a claimed word, and lands on a profile page with a single next step: an 8-minute bridge card that ends in **At the table**, a pressure conversation where facts are citable and the vendor call is only one scenario in the library.

The service-account “your defect” call is a scenario, not Lume's identity: levels, targets, probes, bridge cards and tables stay domain-agnostic.

## Scope

### Calibration content (`plugins/lume/content/calibration.json`)

- **Words (5):** `service-account`, `iam-role`, `ingress`, `ci-runner`, `image-layer`; each has a term, a context line and a target `Explain` (2). Levels: `0 Never`, `1 Recognize`, `2 Explain`, `3 Use`, `4 Decide`.
- **Probe:** one deterministic single-choice claim check on `iam-role`: *“which sentence is closest to what an IAM role is?”* — `assumed-permissions` is correct; `human-login` and `shared-script-account` each carry a per-option reason; one explanation states the distinction (a role is permissions a person, service or workload assumes — no password).
- **Bridge lesson:** `service-account` (`Service accounts, conversation-ready`, 8 min): Why → theory `A name for the machine` (YAML `pod.yaml` + service-account visual) → `pushback` lab `pushback-defect` → Done. Review card `service-account-owner` (“What is a service account, and who owns it?”).
- **Tables library:** `The “your defect” call` (Vendor call, current) plus three listed counterparts: *Works on my machine* (another team's dev), *Just whitelist \** (security review), *It's a P1, drop everything* (priorities). Only the current one is runnable in v0.1.

### Schema (`plugins/lume/ui/schema.js`)

- `validateCalibration(raw)` normalizes words/probe/bridge lesson/tables and rejects duplicate word ids, unknown probe words, unknown correct options and malformed bridge blocks.
- `pushback` joins the lab kinds as **curated only**: `normalizeTrack(..., { source: 'generated' })` rejects it. Fields: `scenario { chip, title, role }`, `evidence[1–5] { id, label, source, text }`, `turns[1–5] { vendor, options[2–5] { id, text, kind: strong|ok|weak, note } }`, `debrief { didWell[1–4], saySooner, groundTruth, keepFacts[1–4] }`, optional `live { label, opening }`; plus the shared lab `prompt` and `explanation`. `ALL_LAB_KINDS = LAB_KINDS + ['pushback']`; the eight learner-facing kinds stay generated-allowed.
- `computeProfile(cal, calibration)`: per word `state` is `solid` when `level >= target`, else `gap`; for the probe word, when it is claimed at target and `probeChecked`, `probeChoice === 'misconception'` becomes `check-first` and an unknown outcome falls back to `gap`; without a completed probe the self-rating stands. `bridge` is the `service-account` word while it is a `gap`; `solid`, `gaps` and `checkFirst` keep content order.
- `scheduleReview(now)` / `gradeReview(item, grade, now)` — the 1 / 3 / 7 / 21-day ladder: cards start at step 0 due tomorrow; `got` advances one step (step 3 stays at 21 days); `missed` resets to step 0 due tomorrow.

### Calibration wizard and Profile

- **Entry:** Library card `Calibrate your path` or the sidebar **Profile** row; a recalibration starts from step 1 prefilled with the stored answers. `surface.setTitle` reads `Lume — Calibration` in the wizard and `Lume — Profile` on the profile; the sidebar highlights Profile for both.
- **Step 1 — Start from what you already do:** role chips (7), stack chips (13), work-domain chips (7), one goal field. Nothing is required to continue.
- **Step 2 — Words you've heard:** five hairline rows, each with term, context, `goal: Explain` and a five-stop picker (`Never … Decide`). Changing the probe word's level clears the probe result.
- **Step 3 — One claim to check:** when `iam-role` is marked `Explain` or higher, the probe renders as a radio group; `Check my answer` marks the pick correct or wrong (`Not quite — this goes on the check-first list`, the option's reason and the explanation). `Talk it through with the interviewer` selects `interviewer` and attaches the probe (question, pick, outcome) for the chat. A text link `Skip the check and see your profile` is available. When the word is below target the step says so and creates no claim.
- **Finish:** `See your profile` writes `cal.done` and lands on the Profile.
- **Profile · Where you stand:** identity line (role · stack · domains), goal quote, and **one primary CTA block** — with a bridge: `Your next step` → `Service accounts, conversation-ready`, `8 min · bridge card · target Explain`, one paragraph and `Start the 8-min card` + `Skip to the call →`. Without a bridge the block lists remaining gaps, the check-first word, or “you're at target”, with `Browse Library` / `Re-calibrate`. Below a hairline: **Where you are solid** (solid words and levels, or a quiet “none yet” line) and **Also worth knowing** (a `Shaky · misconception` row for the IAM-role probe failure when it applies, then non-bridge gaps with current vs target level). Re-calibrate sits in the top row.
- Progress is calendar-based, never a score: the wizard says “no score, no labels”.

### Bridge card and At the table

- **Bridge card** runs in the normal lesson split (`Why` → theory → At the table → Done). It is reachable from the Profile hero, the DevOps path banner (`Adjusted for you. The 8-minute … card sits before the later lessons.`) and the sidebar item `Service accounts · bridge` (inserted after lesson 4 while the bridge is needed). The Library DevOps card says `Adjusted for you` / `bridge card ready`; the path page banner appears only while a bridge is active.
- **At the table** takes the **whole stage** (`.tbl-page`, no split): header `Profile · Bridge card · Step n of m` and `Turn k of 3`/`Debrief`; title block (eyebrow, title, role, prompt); left transcript + reply block; right **Evidence** panel that is always visible and never a toggle (three facts, each with label, source line and text). In the real 766 px stage the grid stays two-column beside the transcript; it stacks only at ≤ 600 px.
- Each turn shows four short reply options (`weak` / `ok` / `strong` in the data); `Send reply` appends the vendor line, the chosen reply and a compact coach note (`✓` / `◎` / `⚠`), then clears the choice. After the last turn the reply block is replaced by the **Debrief**: what you did well, say it sooner, ground truth, three `Facts to keep · added to Review tomorrow`, `Continue`, `Play it live with the sparring partner` and the other tables in the library. The page scrolls to the new turn/debrief while Evidence stays visible.
- Completion marks the bridge lesson done and schedules its review card (`service-account-owner`) for tomorrow; `Back to profile` returns to the Profile.
- **Live sparring:** `Play it live with the sparring partner` selects `sparring` and attaches the scenario title, counterparty role, opening line, Evidence, ground truth (do not reveal until “debrief”), voice and content language. The sparring partner stays in the Lume chat; the plugin never fabricates vendor replies.
- **Bridge from the table link:** `Skip to the call →` on the Profile opens the bridge card directly at the pushback step.

### Storage, sidebar and title

- `lume` storage value gains `cal: { done, role, stack[], domains[], goal, words{wordId: 0–4}, probeChoice: 'correct'|'misconception'|null, probeChecked }`; hydration clamps word levels to 0–4 and ignores unknown values. Existing storage from v0.1 without `cal` hydrates to a fresh profile.
- Sidebar panel sections: `DevOps for developers` (lessons with minutes, the bridge item while active, active highlights) and `Lume` (Library with track count, Review with due count, Profile). The top-bar title updates per screen: `Lume`, `Lume — <track>`, `Lume — <lesson>`, `Lume — Review`, `Lume — Profile`, `Lume — Calibration` (≤ 60 chars).

## Out of scope

- Running the three non-current At the table scenarios (they stay library copy in v0.1) or user-authored scenarios; per-table grading or scoring.
- Multiple calibration sets, more words or probes, localized calibration content, or profiles stored per repository history.
- Real provider grading of the probe or pressure conversation: the interviewer and sparring partner are advisory chat skills attached with context; the deterministic probe is what flags a misconception.
- Code execution in the bridge card or any table; the bridge card is theory + curated conversation.
- LLM-graded reviews, certificates, streaks, points, badges or urgency mechanics; the gamification out-of-scope list of spec 0087 applies unchanged.
- A `Fix in 4 min` remediation lab (the v2 design stub): the misconception row explains the distinction and points to re-calibrating or talking with the interviewer.

## Contract delta

- **Plugin-local only; no host contract change** (the theme push is spec 0087 T1).
- **Track schema:** `pushback` lab kind (curated only) and calibration document (`words`, `probe`, `bridgeLesson`, `reviewCard`, `tables`) in `plugins/lume/content/calibration.json`; `ui/content.js` now bundles `{ tracks, calibration }`.
- **Storage:** `cal` sub-object inside the existing `lume` key (no new keys; still under the plugin-storage quota).
- **Truth at fold-back:** Lume 0.1.0 including Calibration & At the table is recorded under Reference plugins in `docs/06-plugins.md`; `README.md` lists the local Lume plugin; `design/lume/README.md` points at the shipped plugin; `docs/05-build.md` records the verification baseline.

## Approach

- `ui/schema.js` — extend validation/normalization and add the pure helpers (`computeProfile`, review ladder) so browser, build script and tests share one source.
- `content/calibration.json` — authored and validated with the schema; read by the bridge lesson runner and the wizard through `ui/content.js`.
- `ui/app.js` — one more screen state (`calibrate`, `profile`), the full-stage renderer (`renderTableScene`) and pushback state, plus the attach helpers (`attachProbeToInterviewer`, `startTableLive`); the split renderer is reused for the bridge lesson.
- Skills `interviewer` and `sparring` in `plugins/lume/skills/` (five skills total, 8,387 bytes).
- Verification: unit tests in `app/src/model/lumePlugin.test.ts`, a development-harness QA pass with a mock host, and the real `npm run smoke:lume` (same script as spec 0087).

## Tasks

- [x] T0 Approve Calibration v2 and choose the deterministic IAM-role probe as the verified claim check (instead of sample free-text interviewer replies).
- [x] T1 Schema: calibration validation, `pushback` kind, `computeProfile`, review ladder, per-option reasons; negative tests.
- [x] T2 Content: `calibration.json` with five words, probe, bridge lesson with visual and 3-turn pushback, review card and tables library; `build-content.mjs` bundles calibration.
- [x] T3 Wizard (3 steps), Profile page with one primary CTA, solid/check-first rows, re-calibrate, sidebar Profile row, titles.
- [x] T4 At the table full-stage scene: evidence panel, turn flow, coach notes, debrief, scroll to new turn, more tables, bridge completion → review card.
- [x] T5 `interviewer` and `sparring` skills and context attachments (probe outcome; evidence + ground truth + opening line).
- [x] T6 Library and path adjusted states, sidebar bridge item, skip-to-call and Start the 8-min card entry points.
- [x] T7 Verification: schema/content tests, mock-host UI QA, real dev-bridge smoke, package `lume-0.1.0.zip`, truth-doc fold-back.

## Verification

- `cd app && npx vitest run` — **286/286 across 31 files** (includes `src/model/lumePlugin.test.ts`: calibration validation, negative content cases, profile computations, review ladder, pushback content).
- `npx tsc --noEmit` clean; `npm run build` clean.
- `node plugins/lume/scripts/build-content.mjs --check` — `content OK: 2 curated tracks + calibration` (run by the test suite too).
- Development-harness QA (mock host on static plugin files, 800×820): **52/52 checks**, zero errors — library, every lab kind, guided file writes, explain/examiner attach, custom track polling and invalid file, wizard steps, wrong probe feedback, interviewer attach, Profile content, sidebar bridge card, At the table geometry (Evidence beside, 3 facts, 4 options), three turns, debrief in view, sparring attach, review empty state, adjusted library.
- `npm run smoke:lume` (real dev bridge + real host, throwaway repo, viewport 1440×900, plugin stage 766×820): **11/11 checks** — profile/calibration wizard (wrong IAM probe → misconception → interviewer attach with `Outcome in the quick check: misconception`), Profile (`Where you stand`, bridge next step, three solid words, IAM-role misconception row, sidebar `Service accounts · bridge`), the bridge card (theory visual → At the table two-column at 766 px → three turns → debrief → `Play it live` attaches `sparring` with `lume-vendor-bot`, ground truth and opening line), completion schedules `service-account-owner`; library shows `3 solid · 1 conversation gap · 1 to check first` and the adjusted DevOps card. Zero page errors; only three known dev-bridge HTTP 500s from probing the missing `tracks/custom` folder are filtered.
- `npm run smoke:flow` still **19/19** after the host theme-push change; `npm run smoke:agent` was not touched by this slice.
- Manual provider follow-up remains: real `interviewer` and `sparring` chat replies (the smokes use fake providers, as with Flow canvas).
- Packaging: `dist/plugins/lume-0.1.0.zip` 140,197 bytes, SHA-256 `82c913eb…97e169` (full in `dist/plugins/lume-0.1.0.zip.sha256`).

## Findings

- **The verified claim check is deterministic by default.** The v2 design showed a sample interviewer reply calling out the misconception; a real chat is optional and advisory, so v0.1 keeps the reliable core offline: the IAM-role probe is a single-choice question with per-option reasons, scored locally. The interviewer is still one click away and receives the pick and outcome.
- **A probe only exists when a claim exists.** The step renders the question only while `iam-role` is rated `Explain` or higher; otherwise it says so and creates no claim. Changing that level clears any probe result, so a checked claim never tracks a rating it no longer matches.
- **The bridge is a gap, not a script.** `computeProfile` derives the bridge from the `service-account` word being below its target; rating it `Explain` removes the bridge, the banner and the sidebar item. Any other gap stays in the Profile rows. The `before Lesson 5` label from the design became neutral copy (`8 min · bridge card · target Explain`) because the path never hard-gates lesson 5 — the card sits in the sidebar after lesson 4 and is linked from the banner.
- **At the table stays two-column in Lantern's default stage.** With sidebar and dock open the plugin stage is 766 px; the table grid was kept two-column down to 600 px (stacking only below that), so Evidence remains beside the transcript at the default host width.
- **Keep facts are one review card.** The debrief lists three citable facts, while Review schedules the single card `service-account-owner`; the design's “3 cards” became “1 card” for the bridge and lesson cards stay at 1–2 per lesson. The done screen reports the real count.
- **Evidence never scrolls away.** The Evidence panel is part of the At-the-table grid, visible on first render and after the automatic scroll to the debrief; there is no toggle and no study pill.
- **Design novelty was in composition, not new platform surface.** Everything is built on the same public bridge as spec 0087 (panel, title, storage, workspace, agent context, skills); no new host permissions or protocol fields were needed.