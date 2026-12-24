# 0062 — Multi-provider ACP agents (OpenCode, Codex, Claude)

- **Status:** verified
- **Milestone:** Agent dock — one ACP contract, three local providers
- **Date:** 2026-12-24
- **Covers:** `docs/04-agent.md` (provider registry, ACP sessions, permissions, history), `docs/06-plugins.md` (scoped chats and provider scope), `docs/07-ui.md` (provider selector and composer), `PRODUCT.md`, `README.md`, `AGENTS.md`, `THIRD_PARTY_NOTICES.md`
- **Preceded by:** spec 0059 (composer mode/model/effort controls); scoped writes from spec 0056 and history from spec 0058.

## Context

Lantern had one ACP runtime with `PROVIDER_ID = "opencode"` and OpenCode-specific names, mode logic and UI copy hardcoded across `acp.rs`, `dev-bridge.ts`, `AgentPanel.tsx`, `App.tsx`, reading runs and change narration. The provider boundary was already ACP, so adding Codex and Claude did not need a second protocol implementation.

Local facts verified before/while implementing:

- OpenCode 2.4.3 exposes native `opencode acp`.
- Codex CLI 0.163.0 is logged in locally with ChatGPT, but does not expose a native `codex acp` command; the maintained ACP adapter is `@agentclientprotocol/codex-acp` 2.18.0 (executable `codex-acp`, depends on its own `@openai/codex`).
- Claude was not installed on this machine; the maintained adapter is `@agentclientprotocol/claude-agent-acp` 0.119.2 (executable `claude-agent-acp`, depends on `@anthropic-ai/claude-agent-sdk`).
- The older `@zed-industries/codex-acp` / `@zed-industries/claude-code-acp` packages are deprecated and were replaced by the `@agentclientprotocol/*` packages above.

## Scope

### Provider registry and managed adapters (Rust + dev mirror)

- `agent_provider.rs` defines `ProviderId` (`opencode`, `codex`, `claude`), binary names, env overrides (`LANTERN_OPENCODE_BIN`, `LANTERN_CODEX_ACP_BIN`, `LANTERN_CLAUDE_AGENT_ACP_BIN`), ACP arguments (`opencode acp`; adapters run directly), pinned adapter package versions and spawn/environment helpers.
- Tauri setup stores `app_data_dir()/tools` as the managed tools directory; `LANTERN_TOOLS_DIR` overrides it (used by tests/dev). Adapter resolution looks at the env override, `PATH`, common tool dirs, then the managed `tools/node_modules/.bin`. Missing npm adapters are installed on demand with `npm install --prefix <tools> --no-audit --no-fund --loglevel=error <package>@<version>` under a lock; npm/home/nvm dirs are searched without `sudo`.
- `agent_providers()` is the fast startup probe: it checks the three providers without installing; missing adapters return an honest “not installed yet; select <name> to install” error. `agent_probe(provider?)` probes one provider and installs its adapter on demand. `detect_local_agents` is unchanged and informational.
- Adapter probes run a real ACP `initialize` handshake (10 s) and read `agentInfo.version`; OpenCode keeps its `--version` + `acp --help` probe. The dev bridge mirrors resolution, serialized npm install and probes.
- Every session/ask/reading command accepts an optional trailing `provider` id (default `opencode`): `agent_new_session`, `agent_load_session`, `agent_set_config`, `agent_prompt`, `agent_cancel`, `agent_close`, `agent_delete_session`, `agent_set_session_grants`, `agent_ask`, `reading_models`, `reading_run_start`. Unknown ids are rejected.

### Session config normalization and mode mapping

- The host stores each session's raw provider `configOptions` and logical Lantern mode (`plan`/`build`, default `plan`). The frontend receives only normalized options with stable ids: `model`, `effort` (provider `effort`/`reasoning_effort` or `category: thought_level` mapped to `effort`), and `mode` (always Lantern `plan`/`build` options). Unrelated options are not surfaced by the composer.
- Provider mode mapping:
  - OpenCode: `plan` / `build` through `session/set_mode` as before.
  - Codex: the provider session starts and remains in `read-only`; Lantern `Build` never switches Codex to `workspace-write` or an auto-approval mode. Build only lifts the host grant gate, so every write must ask ACP permission and the host decides on the canonical grant.
  - Claude: `plan` starts in `plan`, `build` switches to `default` (“always ask”) — never `acceptEdits`, `auto` or `bypassPermissions`.
- Initial model/effort options are applied from session config; effort uses the provider's raw option id. Mode changes still require a granted workspace for `build` (`Build mode requires a granted plugin workspace.`), and invalid modes are rejected.
- Runtime keying includes the provider: `AgentManager` replaces a live runtime when provider or repo changes; reading sessions, ask sessions and model caches key by `(provider, repo, binary)`.
- Permission policy now requires the host logical mode to be `build` as well as the target edit resolving inside a canonical grant. Plan denies edits even when a grant is stored; repository writes, symlink/dot-dot escapes, shell (`execute`), fetch and other kinds stay denied. OpenCode keeps its child-only permission JSON; Codex/Claude rely on ACP permission requests plus this host policy (read-only/ask provider modes). Lantern still advertises `fs.writeTextFile: false`, `terminal: false` and stores no keys or accounts.

### Frontend

- `AgentProviderId` and `AgentProviderInfo[]` replace the single OpenCode provider state. Initial load calls `agentProviders()`; selecting a provider persists it in `lantern-agent-provider-v1`, probes that provider on demand (`agent_probe(provider)`) and merges the result; “Check again”/probe refreshes the active provider. Last provider selection survives reload; if no stored provider exists the first ready provider in OpenCode → Codex → Claude order wins.
- The header provider chip is a selector button opening a provider popover (status dot, name, version, real error/availability hint; active probing state). The same selector appears in the off state. Switching is locked while a turn runs/initializing/switching.
- All visible ACP labels are dynamic: thinking line, session opening, empty state, provider command palette label/description, message sender, hint, Send/aria labels, off state, reading layer, change narration and settings/footer copy. Command palette uses the selected provider's advertised catalog; Mode/Model/Effort are hidden when the provider does not advertise them.
- Model selection is kept per provider in App state (not carried from OpenCode into Codex/Claude), while each history thread still persists its model/effort/provider.
- History stays separate per provider without breaking OpenCode: thread scope is unchanged for `opencode` and suffixed `::codex` / `::claude` for other providers. Threads store `provider` (legacy/missing normalizes to `opencode`). Agent panel uses the scoped provider history for list/get/save/set-active/delete and passes the active provider on every session/config/grant call.
- `reading_models`, all `reading_run_start` paths (start, repair, resume, save/retry) and change narration's `agent_ask` use the active provider; reading/narration labels and errors name that provider.

## Out of scope

- Native Codex `app-server` or Claude stream-json protocol clients; Codex/Claude support stays behind ACP adapters.
- Storing provider API keys, account switching or auth UI inside Lantern (local CLI/adapter auth stays outside).
- Provider migration of existing OpenCode threads (they remain OpenCode history).
- Live Claude prompt/model verification until Claude is installed/authenticated on the machine; `session/new` and config normalization were verified live against the installed adapter, prompts only against the fake ACP adapter.
- New editor features or plugin-platform changes.

## Contract delta

- New Rust command/dev route `agent_providers`; `agent_probe` accepts optional `provider`. All agent/reading commands listed above accept optional trailing `provider`.
- Normalized `configOptions` for every provider: `model` unchanged; `effort` id normalized from `reasoning_effort`/`thought_level`; `mode` exposes only `plan`/`build` with logical `currentValue`. Mode changes return normalized options.
- History thread JSON adds `provider`; non-OpenCode histories use `scope::codex`/`scope::claude` keys (OpenCode key unchanged). `agent_set_session_grants` and permission policy are provider-aware; edit permission additionally requires logical Build mode.
- Managed tools folder `app_data_dir()/tools` (or `LANTERN_TOOLS_DIR`) can receive pinned npm adapters on demand.

## Verification

- **TypeScript:** `npx tsc --noEmit` clean in `app/`.
- **Vitest:** `npm test -- --run` → **183 passed across 22 files** (new tests for provider ids/labels/version stripping, stored-provider resolution, per-provider history scope, thread provider normalization, provider-aware bridge payloads and readingRun labels).
- **Rust:** `cargo test --lib` → **67 passed, 0 failed, 3 ignored**. New tests: provider id parsing, config normalization (`reasoning_effort` → `effort`, mode Plan/Build), Codex/Claude mode mappings, Plan-vs-Build edit policy, fake Codex ACP probe/models/ask with read-only mode logged, managed npm adapter install with a fake npm binary.
- **Live Codex:** Rust ignored test `live_codex_probe_and_ask_via_acp` passed with local `codex-acp` 2.18.0 (probe + read-only ask returned pong). Dev-bridge live check: `reading_models(provider: codex)` returned `provider: codex` with normalized `model,effort,mode` (mode `plan`); new session returned normalized options; `agent_set_config mode=build` without grant returned `Build mode requires a granted plugin workspace.`; effort High sent raw `reasoning_effort=high`; a prompt returned `pong` with zero permission requests and `stopReason: end_turn` while the session was in `read-only`.
- **Live Claude adapter (no model prompt):** `claude-agent-acp` 0.119.2 initialized and `session/new` returned normalized `model,effort,mode` with mode `plan`; build-without-grant was rejected identically. No prompt was sent (Claude not installed/authenticated on this machine).
- **Playwright `provider-acp-smoke.mjs`:** **13/13 passed** with fake ACP binaries (no network/model calls): all three providers listed; Codex selected with `6 Luna` / `Medium` / `Plan` and label `Codex ACP`; Codex session starts in `read-only`; provider-labeled `/` command palette shows `/review`; Build disabled without grant; effort High maps to raw `reasoning_effort`; model 5.6 Luna selected; Codex prompt replies and saves a provider-tagged thread; Claude selected with own model/effort/Plan and separate empty transcript; Claude prompt/history stays in Claude scope; switching back to OpenCode keeps OpenCode labels and no Codex/Claude messages; `reading_models` returns provider-specific normalized options for Codex and Claude; provider choice survives reload with Claude history restored. Console errors: none.
- **Playwright `provider-off-smoke.mjs`:** **3/3 passed**: a broken Claude adapter is listed with its real env error, selecting it shows `Claude ACP is off` with Check again/Open Settings, and switching from the off state back to Codex restores a working composer.
- **Regressions (after rebasing onto main with specs 0060/0061):** `flow-canvas-smoke.mjs` **40/40** (expected 500 only for the initial missing `flow-canvas/project.json`); `composer-controls-smoke.mjs` **17/17** (includes C-1 Coverage removed from top bar); `history-commands-smoke.mjs` **42/42** (expected 500 from simulated missing session); Vitest **183/183** and Rust **67 passed / 3 ignored**. Existing Rust ACP/reading tests remained green.

## Findings

- **2026-12-24 — Codex must stay read-only at provider level.** `codex-acp` modes are `read-only`, `workspace-write`, `agent`, `agent-full-access`; `workspace-write` can edit the repo cwd without asking, which would bypass Lantern's grant scope. Keeping Codex in `read-only` and letting only the host Build gate allow in-grant edit approvals keeps the boundary intact; shell (`execute`) remains denied even in Build.
- **2026-12-24 — Claude's default mode is Auto.** `claude-agent-acp` starts at `auto` (Claude decides); Lantern always calls `session/set_mode` to `plan` for Plan and `default` (“always ask”) for Build, never `acceptEdits`/`auto`/`bypassPermissions`.
- **2026-12-24 — Effort id differs by provider.** Codex advertises `reasoning_effort` and includes a `collaboration_mode` option; normalizing `thought_level` to `effort` and hiding unrelated options keeps the composer generic without provider branches.
- **2026-12-24 — Install on demand, not at startup.** Fast `agent_providers()` keeps OpenCode usable immediately even offline; selecting Codex/Claude triggers `agent_probe(provider)` and the pinned npm install. A failed install shows the real npm error with retry.
- **2026-12-24 — History keys must preserve OpenCode.** Suffixing only non-OpenCode scopes keeps existing OpenCode history files readable while preventing Codex/Claude sessions from mixing into them.