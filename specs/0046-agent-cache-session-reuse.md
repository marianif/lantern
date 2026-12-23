# 0046 — Agent cache and session reuse: persistent ACP sessions, digest memo, narration store and generation metadata

- **Status:** verified
- **Milestone:** Efficiency — stop paying cold starts, cold prompt prefixes and lost caches on every agent action
- **Covers:** `docs/02-model.md` (agent sessions, reading store, narration store, digest), `docs/04-agent.md` (reading/narration runs, model catalog, digest, usage), `docs/01-flow.md` (§4 reading layer, §4.9 change narration), `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0045 (resilient reading runs).

## Goal

Every agent action in Lantern currently starts a fresh `opencode acp` child and a fresh `session/new`, pays OpenCode's large fixed prompt uncached, rebuilds the same digest from scratch, and forgets the change narration when the repo is reopened. This slice keeps the read-only ACP sessions warm, memoizes deterministic digests, persists narration results and records how a reading was generated so stale prompt versions are detected instead of silently normalized.

## Scope

### Persistent read-only session for reading runs
- `ReadingRunManager` keeps one warm read-only ACP session per repository (`sessions` map, bounded to the 3 most recently used repositories; idle sessions older than 10 minutes are closed on the next start) instead of spawning a child and `session/new` per run. The child, its JSON-RPC reader thread and the negotiated `sessionId`/config options live in a `PersistentSession`; each run (`ReadingRun`) still has its own state/event stream and the same cursor-poll API.
- A run reuses the session when it exists (repair and resume attempts, or a second reading on the same repo): only `session/prompt` (plus `session/set_config_option model` when the requested model differs and `session/set_mode plan` when needed) is sent. The first run on a repo performs the handshake once (`initialize` + `session/new`).
- A normal completion (including a validation failure that triggers repair) keeps the session warm. Cancel, timeout failure, connection close, model-selection failure or a busy session close and drop it so the next run starts clean. `stop_all` on app exit closes every session; starting a new run while another is active for the same repo still cancels the earlier run first.
- Activity tracking (spec 0045 inactivity window + ceiling) moves to the per-run turn: `last_activity` is bumped by any session update or permission routed to the active turn.

### Persistent read-only session for narration (`agent_ask`)
- `agent_ask` (Change narration) reuses one persistent read-only session per repository and binary path: after the first ask, later narrations send only `session/prompt` (plus model switch when needed) on the same child. A 120 s per-ask deadline is unchanged; timeout, error or a busy session close and drop it. `stop_all_ask_sessions` runs on app exit. Dev bridge parity is behavioural only (narration caching/store); session reuse is verified in Rust tests.

### Model catalog and digest memo
- `reading_models` caches the last catalog per `(repoPath, binary)` for 60 s in memory, so reopening the layer or switching back to setup no longer spawns a child + `session/new` for an option list that rarely changes. Model changes made by a warm reading session refresh nothing in the catalog; the cache is a pure TTL cache.
- `reading_digest` memoizes the last built digest per repository + graph stamp in memory (bounded to 8 entries): a second call with the same `wiring.json` stamp (retry, resume, read again without map changes) returns the cached digest without re-reading cache cards, docs, learnings or spawning `trail map`. A new stamp replaces the entry; docs/learning edits that do not change the graph stamp do not invalidate the memo until the graph changes or the app restarts. Dev bridge mirrors the memo.

### Persisted change narration
- New Tauri commands `narration_store_get(repo_path, fingerprint)` → record or null and `narration_store_set(repo_path, fingerprint, record)`: one JSON file per repository under `app_data_dir()/narrations/<hash16>.json` (dev `.lantern-dev-narration/`), object `{ fingerprint: record }`, atomic writes, capped at 12 entries (oldest inserted evicted) and 512 KB. Records never match a different working tree because the fingerprint already covers branch, files, diff hashes and structure.
- `App.tsx`: after a narration validates, it is persisted; when `changeFingerprint` changes and the in-memory cache misses, the stored record for that fingerprint is loaded into `changeNarration` without calling the agent. `openRepository` no longer clears the in-memory narration cache (keys already include the repo path), so reopening the same repository reuses both memory and disk. `Narrate again` still forces a new agent call (existing behaviour) and overwrites the fingerprint entry.

### Generation metadata and usage
- `ReadingRecord` gains `promptVersion: number` (`READING_PROMPT_VERSION = 1`, bumped whenever `buildReadingPrompt` / repair / resume text changes) and `digestHash: string` (FNV-1a hex over the digest text) plus optional `usage: ReadingUsage | null`. `loadReadingRecord` rejects records whose `promptVersion` does not match, so a prompt upgrade invalidates stored readings honestly instead of hiding missing blocks through legacy normalization.
- ACP prompt responses may carry `usage` (input/output/cached tokens, camelCase or snake_case); `ReadingRunResult.usage` carries a normalized `{ inputTokens?, outputTokens?, cachedTokens? }` when present and the reading layer stores it in the record and shows it as a result fact (`N input · M output tokens`). Change narration keeps its existing result shape (no usage persisted).
- `parseReadingResult` context accepts `promptVersion` / `digestHash` / `usage`; reading ready facts show a token tag only when usage exists.

### Out of scope
- Per-area / per-chapter incremental regeneration (diffing the old and new graph to regenerate only changed areas) is deferred: it needs a node-level diff contract and partial-merge validation; 0046 removes the redundant work around sessions, digests, catalogs and narration.
- No runtime performance work on graph IPC, VCS commands, frontend rendering or streaming coalescing (spec 0047).
- No new backend: OpenCode ACP only; no token budget or model effort controls.

## Contract delta

- `ReadingRunResult.usage?: { inputTokens?, outputTokens?, cachedTokens? }`; `ReadingRecord.promptVersion`, `digestHash`, `usage?`.
- New commands `narration_store_get` / `narration_store_set`; new file `app_data_dir()/narrations/<hash16>.json`.
- Warm read-only sessions per repository for reading runs and `agent_ask`; env/timeout semantics unchanged from 0045.
- `reading_models` 60 s TTL cache; `reading_digest` memo by graph stamp.

## Approach

- `app/src-tauri/src/acp.rs`: `PersistentSession` + reader/worker refactor in `ReadingRunManager`; `AskSession` pool for `agent_ask`; `reading_models` cache; usage extraction; tests with fake ACP scripts counting `session/new`.
- `app/src-tauri/src/reading.rs` + `lib.rs`: digest memo, narration store commands/atomic file, register commands and exit cleanup.
- `app/scripts/dev-bridge.ts`, `app/src/api/bridge.ts`, `app/src/types.ts`: digest/ models memo, narration store routes/wrappers, usage + metadata types.
- `app/src/model/reading.ts`, `readingRun.ts`: prompt version/digest hash/usage in record parsing, result facts; Vitest coverage.
- `app/src/components/ReadingFlowLayer.tsx`, `app/src/App.tsx`: pass metadata, usage; narration persist/load; remove cache clear.

## Tasks

- [x] T1 Spec + truth deltas.
- [x] T2 Rust persistent reading session + ask session + models cache + usage; fake ACP tests.
- [x] T3 Rust digest memo + narration store + registration + exit cleanup.
- [x] T4 Dev bridge mirror + bridge/types.
- [x] T5 Model metadata/usage + Vitest.
- [x] T6 Frontend wiring (layer metadata/usage, narration store).
- [x] T7 Verification (tsc, Vitest, cargo, build, Tauri, smoke, Playwright reading + plugins/narration smoke).
- [x] T8 Fold back docs, index, memory, trail note, commit.

## Verification

- `npx tsc --noEmit` — clean.
- `npm test` — **155 passed across 20 files** (new tests: prompt version/digest hash/usage/legacy rejection in `reading.test.ts`; usage result fact in `readingRun.test.ts`; stored narration validation in `changeNarration.test.ts`).
- `cargo test --lib` — **43 passed, 2 ignored**: new `reading_runs_reuse_one_warm_session_switch_models_and_report_usage` (two runs on the same repo call `session/new` once, model switch on the warm session, normalized `usage`; cancel drops the session so the next run opens a fresh one), `agent_ask_reuses_one_warm_session_and_models_are_cached` (one models `session/new` for two `reading_models` calls, two asks share one warm session), `digest_is_memoized_for_the_same_graph_stamp` (second digest returns the same `generated_at`); existing fake-ACP reading/ask tests still pass.
- `npm run build` — pass; JS **724.35 kB** (gzip **203.15 kB**), CSS **217.07 kB** (gzip **33.50 kB**).
- `npm run tauri:build` — debug **40.93 MiB**; `npm run tauri:release` — release **15.64 MiB**; `npm run smoke:shell` — launched, **1,562 ms**, idle RSS **92 MB**, bundle 15.6 MB.
- **Playwright `reading-resilience.mjs` regression: 37/37 passed.**
- **Playwright `cache-smoke.mjs` (Vite dev bridge, fake OpenCode, 1440×1000): 12/12 passed, zero errors** — two `reading_digest` calls return the same `generatedAt` (memo); the reading ready facts show `1,234 input · 567 output · 89 cached tokens`; the stored record carries `promptVersion: 1`, an 8-hex `digestHash` and normalized `usage`; reopening the layer (`Read again`) spawns no new models `session/new` (TTL cache); `Narrate changes` calls the agent once and writes `narrations/<hash16>.json` keyed by fingerprint; after a full page reload the narration is restored from disk with no new agent call. Screenshots: `TMP/c46-01-ready-usage.png`, `c46-02-narrated.png`.

## Findings

- **2026-12-23 — Session vs run split.** A `PersistentSession` owns the child, reader thread, pending map, `sessionId` and config options; a `ReadingTurn` inside the session routes streamed updates/permissions/prompt response to the active `ReadingRunState`. Runs keep the same cursor-poll API. Completed runs leave the session warm; cancel/timeout/runtime failure/model-selection failure close and remove it, so repair/resume/second readings pay only `session/prompt` (plus a model switch when requested) and reuse OpenCode's cached prompt prefix.
- **2026-12-23 — Idle warm sessions are bounded, not leaked.** Up to 3 repositories stay warm, idle sessions expire after 10 minutes on the next start, and `stop_all` closes runs plus idle children on app exit. Ask sessions are separate (`agent_ask` pool keyed by `repoPath|binary`, `stop_all_ask_sessions` on exit) because they have no streaming state.
- **2026-12-23 — Digest memo is stamp-scoped.** `reading_digest` checks the parsed graph stamp after reading `wiring.json` and returns the cached digest for the same stamp without spawning `trail map` or reading cache cards/docs. Tradeoff: editing docs/learnings without changing the graph stamp keeps the memoized digest until the graph changes or the app restarts; the digest is still deterministic for the graph it describes and a reading generated from it is stamped with that same graph stamp.
- **2026-12-23 — Disk narration store keyed by fingerprint.** The existing `changeSetFingerprint` already covers branch, files, diff hashes and structure, so a stored record can never apply to a different working tree. The memory cache is no longer cleared on repository open (keys include the repo path), and `narrationStoreGet` fills misses after reload. Store eviction keeps at most 12 alphabetical keys because the JSON object contract is fingerprint → record (serde_json maps are ordered); correctness never depends on eviction order.
- **2026-12-23 — Prompt version invalidates old stored readings.** Requiring `promptVersion === READING_PROMPT_VERSION` means pre-0046 records without the field are rejected and the entry gate opens instead of silently normalizing a missing syllabus block. `digestHash` is an 8-hex FNV-1a of the digest text, enough for local traceability without changing the record size noticeably.
- **2026-12-23 — Usage is optional and normalized in Rust.** `usage_from_prompt_response` accepts camelCase or snake_case `inputTokens`/`outputTokens`/`cachedTokens` (also `cachedReadTokens`/`cacheRead`) from the ACP prompt result and omits the field when absent; dev bridge mirrors the same normalization so Playwright can verify the ready-screen token fact.
- **2026-12-23 — Per-area regeneration still needs a node-level diff.** Memoizing digests, warming sessions and persisting narration remove redundant work for the same graph stamp and same working tree; regenerating only changed areas after a graph change needs stable area fingerprints plus partial-merge validation and stays the next follow-up (pending row in `specs/README.md`).
