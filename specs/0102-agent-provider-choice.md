# 0102 — Startup agent provider choice

- **Status:** verified
- **Milestone:** Agent — provider selection and startup chooser
- **Date:** 2026-12-28
- **Covers:** `docs/04-agent.md` (ACP interactive agent, providers, dedicated Agent panel), `docs/01-flow.md` (Settings → Agent, Agent panel header), `docs/02-model.md` (provider registry), `docs/07-ui.md` (Agent panel provider chip/no-choice state), `PRODUCT.md` (agent provider chooser), `docs/05-build.md` (status, tests, verification gates), `README.md` (Agent dock, development checks)
- **Next step:** None — installed in `app/` and the dev bridge; the fake-provider smokes cover the startup chooser, adapter install on choice and later provider changes. The desktop bundle was not rebuilt for this slice.

## Goal

Lantern must check which agent providers are actually present on the Mac at startup and ask the user which one to use, instead of looking for OpenCode by default on a machine that only has Claude (or Codex). The choice must stay editable afterwards.

## Scope

- **Probe reports presence separately from ACP readiness.** `AgentProviderInfo` adds `present: boolean` and `cli: string | null`. `agent_providers` (Rust and dev-bridge mirror) finds each provider's own CLI (`opencode`, `codex`, `claude`) through PATH/common dirs in addition to the existing adapter binaries; a Codex/Claude CLI found without its adapter yields `present: true`, `available: false`, `acp: false`, `cli` set and a message saying the adapter installs when selected. The fast startup probe never installs or calls the network.
- **No implicit OpenCode default.** `resolveStartupProviderChoice` / `parseAgentProviderId` in `model/agent.ts`; explicit user choices live in the new `localStorage` key `lantern-agent-provider-choice-v1`; the old `lantern-agent-provider-v1` is ignored because earlier builds auto-wrote fallback `opencode` there. A saved choice is reused only while that provider is `present`; no choice (first run) or a missing saved provider opens the chooser and never auto-persists.
- **Startup / manual chooser.** `AgentProviderChooser.tsx` modal (flat surfaces, hairline borders, dark/light, focus trap, Escape/close, `Not now`): lists providers found on this Mac with `ACP ready` or `CLI found · ACP adapter installs when you select it`, version and CLI path, plus a quiet "Not found on this Mac" list; no preselection. Selecting a CLI-only provider runs `agent_probe(provider)` (pinned adapter install on demand) with a probing state and inline real error; the choice is persisted only when the probe returns ACP-ready. Missing saved provider shows a "no longer available" notice. No provider found shows an honest empty state with `Check again` (refreshes the probe list without storing anything) and `Continue without agent`.
- **Editable afterwards.** Settings → Agent offers `Choose provider…` / `Change provider…` (opens the chooser any time) and the Agent panel provider selector still switches providers (persisting immediately and probing/installing); the Agent panel shows `Choose an agent provider` instead of naming OpenCode before a choice, and the Settings Agent pane shows `No agent provider selected` with the local CLI names.
- **Docs, tests and smoke.** Rust unit tests for CLI discovery and the startup probe without adapter install; Vitest tests for strict parsing and startup resolution; updated existing smokes to seed an explicit OpenCode choice; new `smoke:provider` Playwright smoke with a controlled PATH/HOME, fake Claude CLI and fake npm adapter installer.

## Out of scope

- Removing ACP adapter installs: Codex/Claude still install their pinned npm adapters on explicit selection into `app_data_dir()/tools`.
- A new provider beyond OpenCode, Codex and Claude; per-provider authentication UI or key storage.
- Changing the backend commands' omitted-`provider` default to OpenCode for legacy clients, thread normalization to OpenCode, or historical specs (0062 stays frozen).
- Rebuilding/installing `/Applications/Lantern.app`, an app version bump, a release or a site deploy.
- Windows/Linux-specific binary discovery beyond the existing path rules.

## Contract delta

- `AgentProviderInfo` (Rust `acp.rs`, dev bridge, TypeScript `types.ts`) gains `present` and `cli`; the startup probe's error/status copy distinguishes "CLI found on this Mac — select to install its ACP adapter" from "CLI not found on PATH".
- `lantern-agent-provider-choice-v1` replaces `lantern-agent-provider-v1` as the persisted provider key; only explicit user choices are written there.
- `model/agent.ts` exports `parseAgentProviderId` and `resolveStartupProviderChoice`; `resolveAgentProviderId` (automatic ready-order/first-entry fallback) is removed.
- New `app/src/components/AgentProviderChooser.tsx`, `app/scripts/smoke/provider-choice-smoke.cjs` and `npm run smoke:provider`; Settings → Agent adds the `Choose provider…` / `Change provider…` action; Agent panel adds `Choose provider…` in its no-choice state and receives `providersLoaded` / `onChooseProvider`; Settings Stage receives `providerChosen` / `onChooseProvider`.

## Approach

- Extend `app/src-tauri/src/agent_provider.rs` (`cli_binary_name`, `find_cli` / `find_cli_in_dirs`) and `acp.rs` (`AgentProviderInfo.present/cli`, startup probe messages, no-install behavior); mirror in `app/scripts/dev-bridge.ts`.
- Replace the automatic selection in `App.tsx` with explicit-choice state, startup resolution, chooser state (reason, stale provider, probing id, inline error, load error) and `chooseAgentFromChooser`; keep Agent panel/Settings switching explicit.
- Add the chooser component and CSS; update `AgentPanel.tsx`, `SettingsView.tsx`, `types.ts` and the bridge-facing copy.
- Add Rust and Vitest coverage; seed explicit OpenCode choices in the existing smokes; add the isolated-env provider smoke.
- Fold back the truth in `docs/04-agent.md`, `docs/01-flow.md`, `docs/02-model.md`, `docs/07-ui.md`, `PRODUCT.md`, `docs/05-build.md`, `README.md`, plus this spec and its index/coverage rows.

## Tasks

- [x] T1 Backend probe: CLI vs adapter presence (`present`, `cli`), no-install startup messages, Rust tests.
- [x] T2 Dev-bridge mirror and TypeScript provider type.
- [x] T3 Strict provider parsing + startup resolution + explicit choice storage (new key) in `App.tsx`.
- [x] T4 `AgentProviderChooser` modal, CSS, Settings → Agent change action, Agent panel no-choice state and selector editing.
- [x] T5 Vitest coverage, existing smoke seeding, new `smoke:provider` with fake Claude CLI and fake npm adapter install.
- [x] T6 Fold-back docs and spec index/coverage; run typecheck, Vitest, build, Rust tests, all browser smokes and strict spec audit.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app/src-tauri && cargo test --lib
cd app && NODE_PATH=$(npm root -g) npm run smoke:provider
```

- `npx tsc --noEmit` clean; `npm run build` clean.
- Vitest **305/305 across 32 files** (provider parsing/startup-choice tests added in `src/model/agent.test.ts`).
- Rust `cargo test --lib` **98 passed, 3 ignored** (new `startup_probe_reports_cli_presence_without_installing_adapters`, `find_cli_in_dirs_matches_only_the_provider_own_cli`, `cli_binary_names_are_the_provider_clis_not_the_adapters`).
- Browser smokes at 1440×900: `smoke:provider` **8/8**, `smoke:settings` **9/9**, `smoke:flow` **20/20**, `smoke:lume` **11/11**, `smoke:gitdesk` **13/13**, `smoke:agent` **11/11**; zero page errors in the provider smoke.
- `node scripts/spec-audit.mjs --strict` — no issues.

## Findings

- **Why the old default looked like OpenCode:** the frontend initialized `agentProviderId` to `opencode`, `resolveAgentProviderId` fell back to the first provider entry (OpenCode) when nothing was ready, and `loadAgentProviders` persisted that automatic fallback. Meanwhile `agent_providers` only looked for adapter binaries, so a Mac with the Claude CLI but no `claude-agent-acp` adapter reported all providers unavailable.
- **Presence signals are cheap and offline:** `find_cli` searches the same env/PATH/common/nvm dirs as binary lookup, with no network and no install; `agent_probe` keeps installing adapters only on explicit selection. The chooser card for a CLI-only provider says so before the click.
- **Persisting only ACP-ready choices:** in the chooser, a failed install/handshake keeps the modal open with the provider's real error and does not write the preference; an absent/stale preference is not cleared silently either. Agent panel/Settings switches persist immediately and expose the off state/error instead.
- **Old key migration:** ignoring `lantern-agent-provider-v1` means existing installs (including ones hit by the auto-saved OpenCode fallback) are asked once to establish an explicit choice; legacy thread normalization to OpenCode keeps old conversations readable when OpenCode is chosen.
- **Controlled-environment smoke:** the provider smoke sets `HOME` to a temp folder and a narrow `PATH`, uses a fake npm script that copies `fake-opencode-acp.py` as `claude-agent-acp`, and never touches the network or a real provider; existing smokes seed the explicit OpenCode choice so the new startup modal does not block unrelated checks.

## Open questions

None.

## Runs

None.
