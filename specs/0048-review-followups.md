# 0048 — Review follow-ups: checkpoint lifecycle, session cleanup and race guards

- **Status:** verified
- **Milestone:** Reliability — close the edge cases found by the 0045–0047 review
- **Covers:** `docs/02-model.md` (reading checkpoint, agent sessions, change-set cache), `docs/01-flow.md` (reading layer, Agent panel, narration), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0047 (runtime performance quick wins).

## Goal

A successful reading must never resurrect its checkpoint, warm ask sessions must be closed when evicted, a racing Stop must not discard a finished answer, overlapping reading starts must not kill each other's session, the VCS cache must notice same-size edits, and UI guards must hold under quick clicks or session resets.

## Scope

### Reading layer
- `persistValidated` clears `digestRef`, `answerTextRef` and `basePartialRef` on success and the unmount cleanup skips checkpoint writing when `stageRef === 'ready'`, so closing the layer after a saved reading never rewrites `checkpoint-<hash16>.json`.
- Checkpoint `text` is clipped to 120,000 characters before writing, keeping the payload under the 512 KB store cap.
- `Resume reading` uses the model currently selected in setup (`selectedModel ?? checkpoint.model`) instead of snapping back to the checkpoint's model.
- On a save failure with the validated record in memory (`canSaveAgain`), `Change model` is hidden so the only copy of the record cannot be discarded by switching model.

### Rust sessions, races and cache
- `agent_ask` session pruning closes expired or dead ask sessions before dropping them (no orphan child/thread).
- `reading_worker` claims a completed reading under the state lock via `complete_reading_run` before returning `Completed`; `finish_reading_run` only acts on `Running` runs, so a cancel arriving in the final scheduling window sees `Done`, returns without killing the warm session, and the answered reading is kept.
- `ReadingRunManager::start` is serialized by a `start_gate` mutex, removing the overlapping-start race that could close another start's session; `prune_sessions` closes evicted dead sessions too.
- `read_change_set` cache keys add `ctime` + `ctime_nsec` on Unix so same-size edits, chmod-only changes or tools preserving mtime still invalidate the cache.

### Frontend guards
- `AgentPanel` batched flush drops queued events whose session no longer matches the active session; `startNewSession`, `clearSession` and the init effect clear the pending queue/timer so stale chunks cannot repopulate a reset transcript.
- `narrateChanges` uses an in-flight ref (reset on fingerprint/repo change, success and error) so a double click cannot fire two busy-ask requests; dock preferences flush immediately on `pagehide` in addition to the 150 ms debounce.

## Verification

- `npx tsc --noEmit` clean; `npm test` **155 passed across 20 files**; `cargo test --lib` **44 passed, 2 ignored**.
- `npm run build` — JS **725.47 kB** (gzip **203.42 kB**), CSS **217.07 kB** (gzip **33.50 kB**); `npm run tauri:build` debug **42.05 MiB**; `npm run tauri:release` release **16.19 MiB**; `npm run smoke:shell` **1,094 ms**, RSS **92.6 MB**, bundle 16.2 MB.
- **Playwright:** `reading-resilience.mjs` **38/38** (new check: after `Open overview` from ready, no checkpoint file is resurrected on unmount); `cache-smoke.mjs` **12/12**; `perf-smoke.mjs` **6/6**; legacy `reading-smoke.mjs` **174/174** after only fixing its stale expectations (checkpoint files excluded from saved-reading detection, `Read` sentence case, agent-off server env) — run by a subagent in parallel with the review.

## Findings

- **2026-12-23 — The unmount cleanup wrote checkpoints after success.** Clearing the digest/answer refs on save plus skipping cleanup in the ready stage makes checkpoint resurrection impossible even if a future code path forgets to clear the file.
- **2026-12-23 — Complete before returning, not in the thread wrapper.** Claiming the result inside `reading_worker` under the state lock removes the window where a cancel could flip `Running` to `Cancelled` after the answer arrived; `finish_reading_run` now only transitions `Running` runs.
- **2026-12-23 — Serialize `start`.** A single `start_gate` mutex around the cancel-existing → pick session → insert run sequence removes the overlapping-start session kill without changing the public API.
- **2026-12-23 — Cache invalidation needs ctime.** mtime + size alone misses same-size edits within a timestamp tick and chmod-only changes; ctime cannot be set by tools that preserve mtime.
- **2026-12-23 — Batch flush must re-check the session.** Filtering queued events against `sessionIdRef.current` at flush time (not only at receipt) and clearing the queue on New/Clear prevents a late chunk from resurrecting a cleared transcript.
- **2026-12-23 — Known residual tradeoffs.** Resumed partial text still collapses to the new run's chunks after the first resumed chunk (deliberate, bounded by validation); a validated record still lives only in memory if the user closes the layer from a save-failure screen without `Save again`.
