# Lantern — Agent and Trail integration

V2 contract. The current build is **read-only**. Legacy extension adapters and prompts (M0–M20) remain in the verified specs and legacy code; they are ported piecemeal only where V2 needs them.

## 1. Trail: the local code map

- The app reads the local Trail graph (`wiring.json`, under `.trail/cache/.graph/`), its `graphStamp`, node spans/body hashes, scopes and edges. The graph is authoritative for structure.
- Adapter commands: `trail status` (code-map state/sync), `trail map` (totals/dirs/hubs/hotspots), `trail ask` (bounded discovery), `trail callers` (references/callers), and direct snapshot reads behind a single adapter boundary. JSON output is the public surface; internal graph layout is hidden behind the adapter.
- **Never invent a node, edge, route or decision.** Missing graph → `unavailable`; behind code → `behind`; both are explicit UI states with recovery (`Open Files`, `Refresh code map`).
- Refresh is local and explicit (`Refresh now` / refresh on open if enabled). `.trail` cache changes do not edit user source.
- If Trail is missing or fails, Lantern says so; no second hidden indexer.

### Implementation (V2.0–V2.1a): Tauri Rust bridge + dev-only Node bridge

- One command boundary in `app/src-tauri/src/lib.rs`, mirrored only for local browser development in `app/scripts/dev-bridge.ts`: `open_repo` (snapshot), `refresh_code_map`, `read_repo_file`, `get_app_state`, `set_app_state`, `detect_local_agents`. The UI calls them through `app/src/api/bridge.ts` (Tauri `invoke` in the desktop app, `/__lantern/*` in `vite dev`).
- **Resolving Trail:** `LANTERN_TRAIL_BIN` override, then `PATH`, `~/.local/bin`, `~/.bun/bin`, `/opt/homebrew/bin`, `/usr/local/bin`, then `~/.nvm/versions/node/*/bin` newest first. The trail binary's directory is prepended to `PATH` for the child so a Node shebang resolves in a GUI-launched app.
- **Snapshot:** `git -C <repo> rev-parse --abbrev-ref HEAD` (branch, optional) and `git status --porcelain` (working-tree entries count) are informational; `trail status --json` supplies `codeMap.inSync`; `.trail/cache/.graph/wiring.json` supplies `nodes`/`edges` and the `graphStamp` = first 16 hex of its SHA-256. If Trail is missing, `trail status` fails, or the wiring file is missing/unparseable/empty, the snapshot is `unavailable` with the real message and `graph: null` (no fallback structure). If `inSync` is false with a readable graph, the snapshot stays `behind` and the graph is shown under the amber banner.
- **Refresh:** `refresh_code_map` runs `trail build` in the repository, then takes a fresh snapshot. This is the only operation that changes the repo's `.trail` cache; it does not edit source.
- **Files:** `read_repo_file` canonicalizes inside the repository root, rejects `..`/absolute/symlink escapes, files >1 MB and NUL-containing binaries, reads UTF-8 text and counts lines; read-only in Monaco. The file tree enumerates text files while skipping hidden dirs, `.trail`, virtualenvs, `node_modules`, build output and binary extensions (cap 5000).
- **V2.1a reading surfaces stay agent-free:** no new backend command was added — Flow, Sequence, Data flow, deterministic Narrative and Stop/Proof run in the renderer over the snapshot from `open_repo`, and Stop reads its file through `read_repo_file`. Flow proposals and Narrative sentences are computed deterministically from graph facts in `app/src/model/flow.ts` and labelled `derived` (never `narrated`); Stop revalidates the span against the loaded file and hides prose when it does not resolve. No local agent is launched; `detect_local_agents` only checks whether `opencode`, `codex` or `claude` exist and reports their names. Settings keeps `No local agent connected`, and inspector Ask inputs stay disabled. Optional LSP/PTY and AI-backed narration/Ask (with claim anchoring) belong to V2.1b.

## 2. Optional local guide (V2.1b contract — not launched in V2.1a)

- **No provider keys, accounts, or hosted LANTERN API in the app.** The guide is optional and uses an agent CLI already installed on the Mac (OpenCode, Codex, Claude Code, similar) through one agent-agnostic adapter interface. With no agent configured the app is fully useful: `Guide · Off`, deterministic map, flows, history, blast radius, coverage.
- **Graph decides, agent narrates.** Agents receive a bounded context for the selected object only (object, type, path/span, immediate neighbors, evidence rows, graph slice), never the whole repo. They return structured prose with anchors, not structure.
- **Claims contract:** `{ text, anchors[] }`; every anchor must resolve to a node/line in the current snapshot. A claim without a valid anchor is dropped. Narrative never introduces components, edges, decisions, rationale or test outcomes.
- **Scoped Ask:** launched from the inspector for the selected component/flow/stop/decision/radius; answer appears in the same inspector with `file:line` evidence rows and a scoped follow-up input. No global chat, no cross-object context, no shell execution.
- **Narration lifecycle:** loading → claim-by-claim anchored reveal → fresh; failures show `Narration unavailable` and keep deterministic facts; `No anchor → no claim`. Caching is keyed by model + `graphStamp` + anchor hashes; code changes mark cached claims stale, never show them as current.
- **Read-only boundary (current build):** the agent/guide cannot edit files, run commands, approve/merge changes, or access external accounts. It only explains within anchors, when a local agent is available.
- **Provenance:** narrated claims display `narrated`; graph facts `graph`; checks and aggregation `derived`; git evidence `diff`; commits/ADRs/PRs `history`.
- **Uncertainty:** dynamic dispatch, missing history and unknown rationale are named (`uncertainty`, `not recorded`); the agent is instructed never to fill those gaps with confident prose.

## 3. Evolution: map-first agentic editing (not current contract)

The next evolution keeps the same map and adds an editing lane for local agents. It will be specified in a later slice before any code writes:

1. The user selects an object on the map and asks for a change/goal.
2. Agent returns a **structured plan**: files, symbols, expected graph edges, tests, risks, verification commands.
3. Lantern derives an **impact preview** from the map/diff: blast radius, affected flows, stale coverage, what is untouched.
4. The user approves; the run uses an explicit local checkout/checkpoint and permissioned file edits (never silent writes).
5. Lantern shows diff + test/run output; refreshes Trail graph and coverage; stores a lightweight **decision record** attached to the code.
6. Local-first, agent-agnostic, no keys/accounts, deterministic rollback; safety gates before any command.

Until that slice is approved, the product stays read-only; no editing surface or shell permission exists in the current spec.
