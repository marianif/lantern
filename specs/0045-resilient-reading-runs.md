# 0045 — Resilient reading runs: activity timeout, repair retry, checkpoint and resume

- **Status:** verified
- **Milestone:** Reliability — reading runs that do not lose work when the agent is slow, interrupted or fails validation
- **Covers:** `docs/01-flow.md` (§4 reading layer, §5 reading states), `docs/02-model.md` (storage, reading record, reading checkpoint), `docs/04-agent.md` (reading run lifecycle, timeout, repair, checkpoint/resume), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0044 (standalone Coverage & syllabus section and section-scoped Back).

## Goal

A reading run must not die because the agent is still working, a single poll fails, the window is reloaded or the output needs one fix. Every interruption keeps enough local state to continue instead of starting over from the digest.

## Scope

### Activity-based reading timeout
- Reading runs no longer use a single wall-clock deadline for the whole `session/prompt`. The worker tracks the last agent activity (any streamed thought, message, tool, permission or session update for the active session):
  - inactivity window: `LANTERN_READING_TIMEOUT_SECS` → `LANTERN_AGENT_TIMEOUT_SECS` → **120 s**; any activity resets the clock;
  - hard ceiling per attempt: `LANTERN_READING_MAX_SECS` → **600 s**.
- Timeout message names what happened: `OpenCode ACP timed out after <window> s with no activity.` or `OpenCode ACP timed out after <ceiling> s.` `agent_ask` (change narration) keeps its existing 120 s cap.
- Dev bridge mirrors the same inactivity + ceiling behaviour.

### Automatic single repair retry
- When `parseReadingResult` rejects the answer (invalid JSON, missing fields, zero anchored areas), the layer automatically starts **one** repair attempt instead of failing immediately: `buildReadingRepairPrompt(digest, previousOutput, issue)` keeps the same digest and rules, includes the validation issue and the previous output (clipped to 12,000 chars), and asks for the complete corrected JSON. Repair reuses the in-memory digest (no `reading_digest` call).
- A second validation failure is final and shows the failed output; the UI notes that the automatic repair ran (`Repair attempt` row in the cycle/timeline notice).

### Checkpoint and resume
- New per-repo checkpoint file `readings/checkpoint-<hash16>.json` (same key and 512 KB cap as the reading record) written atomically (temp file + rename) through three commands: `reading_checkpoint_get`, `reading_checkpoint_set`, `reading_checkpoint_clear`. The reading record write is atomic too.
- `ReadingCheckpoint` shape: `{ version: 1, repoPath, graphStamp, model, digest: ReadingDigest, text, elapsedMs, repairAttempted, updatedAt }`. `digest` is the full built digest (so resume skips `reading_digest`), `text` is the streamed answer accumulated so far, `elapsedMs` the wall time before interruption.
- The layer saves the checkpoint once the digest is ready and refreshes it while text/events arrive (throttled, at most about once per second) and on failure/stop. It is cleared when a validated reading is saved, when the user discards it, or when it does not match the current `graphStamp`.
- Resume entry points: the setup stage shows an `Interrupted reading` notice when a matching checkpoint exists (`Resume reading` / `Discard`); stopped and failed screens show `Resume reading` as the primary action when a checkpoint exists (otherwise `Try again`). Resume skips the digest and starts a run with `buildReadingResumePrompt(digest, partialText)` when partial text exists (otherwise the normal reading prompt), continuing elapsed time from `elapsedMs`. The partial text seeds the timeline as characters received so far.
- The normal primary action when there is no checkpoint stays `Start reading`; `Start over` clears the checkpoint and runs from the digest.

### Run safety
- `openRepository` refuses to switch repository while a reading is generating (`readingPhase !== 'idle'`) and shows a toast instead of unmounting and killing the run; `openReadingFlow` ignores a second open while a run is active. The layer cleanup still cancels a run on real unmount, but the checkpoint survives it.
- Poll failures are retried (up to 4 consecutive failures with 400/800/1200/1600 ms backoff) before the run is marked failed; a terminal failure cancels the backend run when it still exists, so no orphan ACP child keeps running.
- A validated reading whose local save fails is kept in memory: `Save again` retries `reading_store_set` without asking the agent again; validation failure and save failure are distinct failure kinds.
- `Stop reading` is hidden and ignored once validation/save has started, so the 220 ms validation paint cannot discard a complete answer.
- The saved record uses the digest's own `graphStamp` (the graph the reading was generated from), never the possibly newer snapshot stamp.

### Out of scope
- No persistent ACP session reuse, digest memoization, persistent change-narration cache, token/cost telemetry or model/effort controls (spec 0046).
- No per-area incremental regeneration (spec 0046); no runtime performance work (spec 0047).
- No new ACP backend: OpenCode ACP only.

## Contract delta

- Reading timeout semantics and env vars: `docs/04-agent.md` (reading run lifecycle).
- New commands and files: `reading_checkpoint_get` / `reading_checkpoint_set` / `reading_checkpoint_clear`, `readings/checkpoint-<hash16>.json` (atomic writes) — `docs/02-model.md` storage, `docs/04-agent.md`.
- Reading layer copy/states: `Interrupted reading`, `Resume reading`, `Start over`, `Discard`, `Save again`, repair notice — `docs/01-flow.md` §4/§5.
- Model helpers: `buildReadingRepairPrompt`, `buildReadingResumePrompt`, `ReadingCheckpoint` — `docs/02-model.md`.

## Approach

- `app/src-tauri/src/acp.rs`: activity tracking in `ReadingRunState`, inactivity + ceiling loop in `reading_worker`, env helpers; tests with the fake ACP script (extended run passes the inactivity window; stalled run times out).
- `app/src-tauri/src/reading.rs` + `lib.rs`: atomic write helper, checkpoint get/set/clear commands and registration.
- `app/scripts/dev-bridge.ts`, `app/src/api/bridge.ts`, `app/src/types.ts`: mirror commands, timeout behaviour and types.
- `app/src/model/reading.ts`, `readingRun.ts`: repair/resume prompts, checkpoint load/validate helpers, phases update; Vitest coverage.
- `app/src/components/ReadingFlowLayer.tsx`, `app/src/App.tsx`: checkpoint lifecycle, repair/resume/start-over, poll retry, save retry, finalizing guard, repository-switch guard.

## Tasks

- [x] T1 Spec + truth deltas for timeout/checkpoint/repair/resume.
- [x] T2 Rust: inactivity timeout + ceiling, atomic writes, checkpoint commands, unit tests.
- [x] T3 Dev bridge + bridge/types mirror.
- [x] T4 Model: repair/resume prompts, checkpoint validation, phase labels + Vitest.
- [x] T5 Layer/App: checkpoint, repair, resume, poll retry, save-again, stop guard, repo guard.
- [x] T6 Verification (tsc, Vitest, cargo test, build, Tauri, smoke, Playwright reading smoke) + screenshots.
- [x] T7 Fold back docs, index, memory, trail note, commit.

## Verification

- `npx tsc --noEmit` — clean.
- `npm test` — **152 passed across 20 files** (new tests: repair/resume prompts, checkpoint validation/freshness in `reading.test.ts`; save-failure phases in `readingRun.test.ts`).
- `cargo test --lib` — **40 passed, 2 ignored** (new `reading_run_extends_on_activity_and_times_out_when_stalled` with a fake ACP script: 1.8 s of steady activity outlives a 1 s inactivity window and finishes; a silent agent fails with `OpenCode ACP timed out after 1 s with no activity.`; steady activity past the 1 s ceiling fails with `OpenCode ACP timed out after 1 s.`; new `write_atomic_replaces_existing_file_without_leftover_tmp`).
- `npm run build` — pass; JS **722.13 kB** (gzip **202.56 kB**), CSS **217.07 kB** (gzip **33.50 kB**).
- `npm run tauri:build` — debug bundle **40.45 MiB**; `npm run tauri:release` — release bundle **15.49 MiB**; `npm run smoke:shell` — launched, **1,723 ms**, idle RSS **97.6 MB**, bundle 15.5 MB.
- **Playwright `reading-resilience.mjs` (Vite dev bridge, fake OpenCode, `LANTERN_READING_TIMEOUT_SECS=2`, 1440×1000): 37/37 checks passed, zero real page/console errors** — repository switch via ⌘K palette while generating shows the guard toast and leaves the run running; stop during a partial answer writes `checkpoint-<hash16>.json` with partial text and full digest; setup shows `Interrupted reading` after `Change model` and after a full page reload; `Resume reading` sends a `RESUME REQUEST` prompt (prompt log: no plain reading prompt), reaches ready, saves the record with the digest's graph stamp and clears the checkpoint; validation failure emits a `reading,repair` prompt pair, shows `Repairing the answer` and reaches ready; a stalled run fails after the 2 s inactivity window with the timeout message and offers `Resume reading` + `Start over`; `Start over` completes fresh and clears the checkpoint; a forced store write failure shows `The reading could not be saved` with phases `done,done,done,done,failed`, and `Save again` reaches ready without another agent prompt. Screenshots: `TMP/r45-01-setup-checkpoint.png`, `r45-02-repairing.png`, `r45-03-timeout.png`, `r45-04-save-failed.png`, `r45-05-ready-after-save-again.png`.
- Legacy `reading-smoke.mjs` re-run: 166/174 with the remaining failures being stale test fixtures (its store helper counts `checkpoint-*.json` as a saved reading; `/READ/` expectation predates the sentence-case labels; agent-off page on 5212 inherited a real OpenCode on PATH), not product regressions.

## Findings

- **2026-12-23 — Inactivity is the right clock for a reading.** The old 120 s deadline charged setup-free prompt time as one block and killed an actively writing agent. Tracking `last_activity` in `ReadingRunState` (updated in `reading_handle_update`, permission requests and every matching `session/update`) lets the worker compute `min(last_activity + inactivity, started + ceiling)` without touching the reader thread. The ceiling stays because an agent that streams thoughts forever still must not run unbounded.
- **2026-12-23 — Checkpoint = digest + streamed answer, not events.** Storing the full digest (~30–50 KB) plus the accumulated `agent_message_chunk` text is small and enough to resume; replaying thoughts/tools would bloat the checkpoint and lost timeline detail is not needed for correctness. Seeding the resumed timeline with one synthetic `message` event keeps the character count honest without duplicating text in the checkpoint writer (answer text from the new run replaces the base partial once new chunks arrive).
- **2026-12-23 — Resume and repair both skip `reading_digest`.** The layer already holds the digest object; passing it into `readingRunStart` with `buildReadingResumePrompt` / `buildReadingRepairPrompt` avoids re-reading the graph and spawning `trail map` again — the first piece of the 0046 caching work falls out of 0045.
- **2026-12-23 — Automatic repair stays in the same layer cycle.** `repairAttemptedRef` guards against loops: exactly one retry, then the validation failure screen. Keeping previous timeline events and appending the repair run's events makes the notice readable without resetting the cycle rail.
- **2026-12-23 — Save failure is its own kind.** `failure.kind = 'save'` plus `pendingRecordRef` lets `Save again` write the validated record without a new run or a new digest; `buildReadingPhases` marks validate done and save failed. `Stop reading` is hidden and ignored while validating/saving so the 220 ms validation paint cannot lose a complete answer.
- **2026-12-23 — Refusing repo switch is the least surprising unmount fix.** The palette sits above the reading layer and can trigger `openRepository`, which unmounts the layer and cancels the run. Guarding both `openRepository` and `handleOpenFolder` while `readingPhase !== 'idle'` stops silent kills; the unmount cleanup still writes a checkpoint then cancels as a last resort.
- **2026-12-23 — Dev bridge must mirror timeout semantics.** Playwright tests exercise the Vite dev bridge, so its per-run watchdog now resets on every event/permission and enforces the same inactivity + ceiling env vars; checkpoint routes share the same `READING_MAX_BYTES` cap and atomic temp+rename write as the Tauri store.
