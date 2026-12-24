# 0059 — Agent composer controls (mode, model, effort)

- **Status:** verified
- **Milestone:** Agent dock — prototype composer with real OpenCode mode, model and effort controls
- **Date:** 2026-12-24
- **Covers:** `docs/04-agent.md` (ACP session config, Agent panel, permission boundary, history thread), `docs/06-plugins.md` (scoped agent writes and composer Mode), `docs/07-ui.md` (Agent panel composer), `docs/05-build.md`, `PRODUCT.md`, `README.md`, `AGENTS.md`, `specs/README.md`
- **Preceded by:** spec 0058 (Agent history and OpenCode commands/skills); scoped writes from spec 0056.

## Context

After spec 0058 the app had the real History popover and the OpenCode `/` palette, but its Agent panel still used the previous header model `<select>`, row of tags and `+ Attach current object` text button. The approved Agent-chat prototype placed the session controls inside the composer: attach icon, Mode (Plan/Build), Model (searchable grouped picker), Effort, with skill and context chips inside the input box.

A read-only ACP probe of the local `opencode acp` (no model call) confirmed the real `configOptions` exposed by OpenCode 2.4.4: `model` (grouped list), `effort` (category `thought_level`: `low`, `high`, `max`, `default`) and `mode` (`build`/`plan`). There is no `variant` option, so the prototype's Variant/overflow menu must not be faked.

## Scope

### ACP config (Rust + dev mirror)

- `agent_new_session(repo_path, model?, effort?)` and `agent_load_session(repo_path, session_id, model?, effort?)` accept `effort`; `apply_session_config` applies `model`, then `effort` when that option is advertised and supports the value (via `session/set_config_option`), and starts the session in `plan` mode via `session/set_mode` when advertised.
- `agent_set_config` keeps handling `model`/`effort` through `session/set_config_option`, and `mode` through `session/set_mode` only for `plan`/`build`; `build` is rejected with “Build mode requires a granted plugin workspace.” unless the ACP runtime holds at least one canonical grant for that session. Unknown mode values are rejected. The host permission policy (grant-guarded edit, read-only read/search/think, everything else rejected) remains the real boundary.
- Dev bridge mirrors the same `effort` apply/persist and mode guard; reading/narration/ask helper sessions stay read-only and unchanged.

### Model helpers and thread

- `model/agent.ts`: `sessionConfigOption(session, id)`, `configOptionsFor(session, id)`, `currentConfigValue(session, id, fallback)`, `withConfigValue(options, id, value)`; `AgentThread` gains optional `effort` (legacy threads normalize to `null`); `buildAgentThread` takes an optional trailing `effort`.
- The history thread stores the selected model and effort; reopening/new session applies the stored effort when available, otherwise the session's advertised effort, and reports fallback in the existing inline amber note.

### Composer UI (prototype layout)

- Header row2 (model `<select>` and read-only/workspace tag) removed; header keeps History, New, Clear.
- Composer box: chips row inside the box (plugin skill chip with book icon; attached context chip with remove button), single-row auto-growing textarea (max 132 px), footer with tools group and send/stop button.
- Tools: attach icon button (`+ Attach current object` semantics unchanged), Mode button (label `Plan`/`Build`; only when the session advertises `mode`), Model button (group prefix / model name + `Go`/`Free` badge + chevron), Effort button (current advertised label + chevron; hidden when no `effort` option).
- Popovers (one at a time, above the composer, Escape/outside click close; Escape returns focus to the input):
  - Mode: Plan (read-only description) and Build (workspace description, granted folder name). Build is disabled without a granted writable workspace, with a note to grant a folder for the plugin. Selecting a mode updates the button, hint and sends `session/set_mode`; while a turn runs or config is busy the tools are disabled.
  - Model: focused search field filtering group/label/value, grouped list with check on current, empty state; selecting calls `agent_set_config('model', value)` and reconciles effort from returned config options.
  - Effort: lists the advertised `effort` options with descriptions when present and check on current; selecting calls `agent_set_config('effort', value)`.
- Mode sync: when session id or workspace changes, the panel sets session grants then switches mode to Build only when a writable workspace is granted and Build is selected (Plan otherwise); when a grant appears it defaults to Build, when revoked/absent it returns to Plan. Switching to Plan keeps the grant. Config errors/fallbacks stay in the inline amber note.
- Composer placeholder shortens to “Ask about this repository…” (or the scope label) plus “· / for commands”; the OpenCode commands & skills palette and raw command path are unchanged.
- No Variant control and no overflow (`…`) menu: OpenCode ACP exposes neither, and header actions already cover chat management.

## Out of scope

- Fake Variant or prototype-local slash commands; `@` mention palette.
- Persisting Plan/Build per conversation beyond the workspace grant lifecycle; provider `session/list`/`fork`; new permissions or shell/web access.

## Contract delta

- `agent_new_session` / `agent_load_session` args add optional `effort`; `agent_set_config` `mode` restricted to `plan`/`build` with `build` requiring a session grant.
- `AgentThread` JSON adds optional `effort: string | null` (legacy files normalize to null; no version bump).
- Agent composer: header model select and read-only/workspace tag are removed; tools live inside the composer (attach, Mode, Model, Effort) with popovers; hint reflects Plan/Build.

## Verification

- **Vitest:** `npx tsc --noEmit` clean; `npm test` → **177 passed across 22 files** (new test for effort/mode config helpers and thread effort persistence).
- **Rust:** `cargo test --lib` → **61 passed, 2 ignored** (new tests for effort option support and mode guard; one unrelated reading memo test was flaky once and passed on rerun).
- **Playwright `composer-controls-smoke.mjs`** (Vite 5216, fake ACP only, fresh repo, 1440×1000): **16/16 passed**. Covers: toolbar has attach/mode/model/effort inside the box and old header select/row gone; repo chat starts in Plan; model trigger shows prefix/name/Go badge; effort trigger shows Default; Mode popover disables Build and shows grant note; Escape closes and refocuses input; direct HTTP `agent_set_config mode=build` without grant is rejected; Effort popover lists advertised options and High sends `effort=high`; Model popover focus/search/empty state/group list; picking free model sends `model=opencode/deepseek-v4.1-flash-free` and drops the Go badge; effort survives model switch; saved thread stores model + effort=high; New keeps effort and applies it to the new session. Only console error is the intentional 500 from the bypass check.
- **Regressions:** `flow-canvas-smoke.mjs` **23/23** (granted workspace plugin chat starts in Build, skill/context chips are inside the composer, Plan/Build switches send `session/set_mode`, Build restores hint; existing plugin context/workspace tests pass); `history-commands-smoke.mjs` **42/42** (only expected 500 from simulated missing session).
- **Build & install:** `npm run build` → JS **784.94 kB** (gzip 219.68), CSS **231.89 kB** (gzip 35.89); release `npm run tauri:release` → **17.12 MiB** bundle installed at `/Applications/Lantern.app` (embedded `index-MyL1nDHz.js` + `index-BOWqPp3s.css`, backend strings present), old bundle replaced and duplicate debug/release bundles removed so only one `Lantern.app` copy remains.
- **Real OpenCode:** read-only ACP probe verified `model`/`effort`/`mode` options only; automated UI tests use the fake ACP (no model calls). A live manual check with OpenCode Go / DeepSeek V4.1 Flash 1214 or a free model (never Kimi) remains the manual follow-up for real `set_mode`/`set_config_option` behaviour.

## Findings

- **2026-12-24 — OpenCode ACP exposes effort and mode, not variant.** The probe returned `configOptions` for `model`, `effort` (`default`/`low`/`high`/`max`) and `mode` (`build`/`plan`); the prototype's Variant and overflow menu had no provider backing and were omitted rather than faked.
- **2026-12-24 — Build must be grant-gated in the host.** The composer makes Build visible only with a granted writable plugin workspace, and `agent_set_config` rejects `mode: build` without a session grant, so bypassing the UI cannot open writes. The permission policy still checks every edit target against canonical grants; Plan keeps the grant but the session stays read-only in OpenCode.
- **2026-12-24 — Grants first, then Build.** New/loaded sessions always start in Plan in the host; the panel applies session grants and then switches to Build when a writable workspace is active, so no build session exists without its grant. Revoking or switching scope clears grants and returns to Plan.
- **2026-12-24 — Effort belongs to the conversation.** Storing optional `effort` on the thread lets reopen restore it via `session/set_config_option`; old history files stay valid and normalize to `null`.
