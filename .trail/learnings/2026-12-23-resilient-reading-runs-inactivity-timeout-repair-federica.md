---
title: "Resilient reading runs: inactivity timeout, repair retry, checkpoint and resume (spec 0045)"
author: Federica
date: 2026-12-23
branch: main
id: l-ebdaa22c
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/acp.rs
  - app/src-tauri/src/reading.rs
  - app/src/components/ReadingFlowLayer.tsx
  - app/src/model/reading.ts
  - app/src/model/readingRun.ts
  - app/src/App.tsx
  - docs/01-flow.md
  - docs/02-model.md
  - docs/04-agent.md
---

Resilient reading runs (spec 0045). Inactivity timeout: ReadingRunState.last_activity updated in reading_handle_update/permission/session update; reading_worker loops on min(last_activity+inactivity, start+ceiling); reading_inactivity_timeout(): LANTERN_READING_TIMEOUT_SECS -> LANTERN_AGENT_TIMEOUT_SECS -> 120s; reading_max_timeout(): LANTERN_READING_MAX_SECS -> 600s; messages "OpenCode ACP timed out after N s with no activity."/"after N s."; agent_ask unchanged 120s. Dev bridge devReadingInactivityMs/devReadingMaxMs + interval watchdog reset on events/permission. Checkpoint: reading.rs write_atomic (tmp+rename), reading_checkpoint_get/set/clear in app_data_dir/readings/checkpoint-<hash16>.json (dev .lantern-dev-reading/checkpoint-<key>.json); READING_MAX_BYTES 512KB; ReadingCheckpoint {version:1,repoPath,graphStamp,model,digest:ReadingDigest,text,elapsedMs,repairAttempted,updatedAt}; loadReadingCheckpoint/isCheckpointFresh in reading.ts. Layer (ReadingFlowLayer.tsx): checkpoint written after digest launch + throttled ~1s per poll + on stop/fail/unmount; cleared on save/discard/start over; setup shows rf-checkpoint-notice with Resume/Discard; stopped/failed primary #rf-retry label "Resume reading" when checkpoint else "Try again", #rf-start-over, #rf-save-again on kind 'save'; Resume reuses cp.digest + buildReadingResumePrompt (empty partial -> normal prompt) and skips reading_digest; repair: first validation failure calls startRepair -> buildReadingRepairPrompt(digest, prev clipped 12000, issue), repairAttemptedRef guard, #rf-repair-notice; handleDone uses d.graphStamp; persistValidated with pendingRecordRef; validatingRef/savingRef block stop and hide #rf-stop. Poll retry 4 failures backoff 400/800/1200/1600 then cancel+fail. App.tsx guard in openRepository + handleOpenFolder while phase workbench && readingFlow && readingPhase !== idle -> toast. CSS .rf-checkpoint-notice/.rf-checkpoint-actions. Tests: Vitest 152/152; cargo 40 passed 2 ignored (fake ACP activity/stall/ceiling test); reading-resilience.mjs 37/37 (port 5216, LANTERN_READING_TIMEOUT_SECS=2, fake mode partial/repair/stall/ok; force save failure via chmod 555 dir); old reading-smoke 166/174 with fixture/env-only failures (checkpoint files counted as record, /READ/ vs sentence-case, 5212 inherited real opencode). Gotchas: fake-reading-mode values ok|slow|invalid|fail|repair|stall|partial; fake logs prompt kinds to TMP/fake-reading-prompts.txt; checkpoint text uses answerText || basePartial.
