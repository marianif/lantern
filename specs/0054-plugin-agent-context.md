# 0054 — Agent context bridge for plugins

- **Status:** verified
- **Milestone:** Platform evolution — plugin selections become native Agent context
- **Date:** 2026-12-23
- **Covers:** `docs/06-plugins.md` (agent capability, bridge methods, host behaviour, limits), `PRODUCT.md`, `README.md`, `AGENTS.md`, `docs/05-build.md`, `specs/README.md`
- **Preceded by:** spec 0053 (plugin capabilities: storage, workspace grants, preview assets).

## Context

UI plugins can now render artifacts and read/write a granted workspace, but the native Agent dock still only offers repo-derived attachments. For the artifact studio the selected artifact/element has to become context for the agent, visibly and reversibly. This slice adds a plugin capability for agent context and a host bridge that attaches plugin-provided context to the native composer; the agent stays read-only (scoped agent write remains a separate pending slice).

## Scope

### Manifest and model
- `PluginCapabilities.agent: boolean` (default false; strict boolean in `normalizeCapabilities`; invalid type returns `capabilities.agent must be true or false.`). All local manifests normalize `agent` alongside `storage` and `workspace`.
- `permissionSummary` adds `Agent context` when declared. The detail Permissions list shows a row “Shares context with the Agent” (“Can attach a selected artifact or element as context in the native Agent composer; you still write and send the message yourself.”); the **Plugin access** card shows an informational **Agent context** row for agent-only capabilities.

### Bridge and capability gate
- `RichPluginSurface` adds `agent.attachContext { key?, label, text }` and `agent.clearContext {}`, both gated by `capabilities.agent`; undeclared calls return `ok: false` with “This plugin did not declare agent context access.”
- `agent.attachContext`: `label` and `text` must be strings; label whitespace-collapsed and 1–80 characters; text non-empty and clipped to 6,000 characters by `makeAgentAttachment`; optional key/label slug sanitized (lowercase alphanumerics/hyphens, ≤ 48) and prefixed `plugin:<pluginId>:` so plugin attachments cannot collide with repository context keys. The host callback `onAgentAttach(attachment)` (via `PluginsView` → `PluginSurfaceStage` props) is required; otherwise `ok: false`.
- `agent.clearContext` calls `onAgentClear(pluginId)`; the surface also calls it on unmount. Callbacks are held in refs so the message listener/handlers stay current.

### App and AgentPanel wiring
- App state: `pluginAgentAttachment: AgentAttachment | null`, `agentClearSignal: { pluginId; seq } | null`, and `agentFocusSignal` now has a setter (`useState(0)`). `attachPluginAgentContext(attachment)` stores the attachment, opens the Agent dock (`setAgentDockOpen(true)`) and increments `agentFocusSignal`. `clearPluginAgentContext(pluginId)` clears the attachment and increments the clear-signal sequence. Changing `activePluginId` resets the plugin title and plugin attachment.
- `agentAttachment` memo returns `pluginAgentAttachment` when `view === 'plugin'` (otherwise existing repo-derived logic). `AgentPanel` already attaches the `attachment` prop and focuses the composer when `focusSignal` changes; the existing composer chip (`⌖ Context · <label>`), user turn chip, and `buildAgentPrompt` context block (`[Lantern context attached · <label>] … [End attached context]`) are reused unchanged.
- New `AgentPanel` prop `pluginContextClear`: when the signal changes, `setAttached` removes the attached chip only when its key starts with `plugin:<pluginId>:`; repository attachments remain untouched.
- Another `agent.attachContext` replaces the plugin attachment and re-focuses the composer. Sending a prompt clears the composer chip through the existing submit path; the plugin context stays available as the current attachable object while the plugin surface remains open.

### Read-only boundary and pending write
- No changes to ACP permissions, modes or tools: OpenCode still runs read-only (edit/shell/web/subagent denied); the agent cannot edit files, call plugin methods or send messages by itself. Scoped agent write (letting the agent edit only inside a granted plugin workspace through the ACP permission layer) is explicitly pending in `specs/README.md`.

## Verification

- `npx tsc --noEmit` clean; `npm test` **163 passed across 21 files** (capabilities test extended with agent boolean, invalid type, summary).
- `cargo test` **lib 54 passed, 2 ignored**, integration **1 passed** (Rust unchanged by this slice, rerun green).
- `npm run build` — JS **747.10 kB** (gzip **209.33 kB**), CSS **218.34 kB** (gzip **33.73 kB**); `npm run tauri:build` debug **43.44 MiB**; `npm run tauri:release` **16.92 MiB**; `npm run smoke:shell` **999 ms**, idle RSS **97.9 MB**, bundle 16.9 MB.
- **New Playwright `ui-plugin-agent-bridge.mjs`** (Vite dev bridge 5216, **fake ACP binary only — no real model calls**, fresh repo fixture, fixtures `plugins-local-agent-demo` and `plugins-local-no-agent`, 1440×1000): **15/15 passed, zero console/page errors**. Checks: composer available; agent-demo installs; detail lists “Shares context with the Agent” and Plugin access shows only Agent context (no storage/workspace); clicking Select hero card shows `Context · Planner · Design › Hero card` in the native composer; dock opens and composer gets focus; attach button reflects attached context; sending “Make this header more compact” produces a prompt log with the leading question plus `[Lantern context attached · Planner · Design › Hero card]`, the selected text and `[End attached context]`; the user turn in the transcript shows the context label; the fake ACP turn completes with assistant output; selecting the CTA button replaces the chip with `Planner · Design › Button "Save trip"`; Clear agent context removes the chip; leaving the plugin clears the chip; a plugin without the agent capability has no Plugin access card and its attach call is refused with “This plugin did not declare agent context access.” Screenshot `TMP/ui-plugins-shots/agent-01-context-sent.png`.
- **Regressions:** `ui-plugin-capabilities.mjs` **25/25**, `ui-plugins-smoke.mjs` **17/17**, legacy `plugins-smoke.mjs` **80/80** (all with the fake ACP binary).
- Desktop note: the packaged desktop click-through of the plugin → composer focus flow was not automated; the same React path is exercised in the browser smoke and the desktop build compiles/launches.

## Findings

- **2026-12-23 — Reuse the existing attachment machinery.** Plugin context becomes a normal `AgentAttachment` with a prefixed key; the prompt block, chip UI, transcript label and truncation all come from `makeAgentAttachment` / `buildAgentPrompt`. The only new wiring is the capability gate, the App callback that opens/focuses the dock and the clear signal that removes only the plugin's chip.
- **2026-12-23 — Focus signal is now real.** `agentFocusSignal` had no setter (always 0). Giving it a setter lets the plugin request the same attach-and-focus behaviour the dock already implemented, without stealing focus on ordinary attachment-prop changes.
- **2026-12-23 — Unmount must clear plugin context.** A plugin selection is only meaningful while its surface is open; the unmount cleanup calls the clear callback so a plugin chip cannot linger in the composer after leaving the plugin. A clear signal carrying the plugin id prevents removing unrelated repository context.
- **2026-12-23 — Context only, not write.** The ACP session is still started with read-only permissions and `permission_policy` rejects edit/shell/web/subagent; no plugin can escalate through context. Actually letting the agent edit a granted workspace needs its own permission-layer design (path-scoped edit requests, UI confirmation, tests) and is tracked as pending.
- **2026-12-23 — Model rule for tests.** Automated smoke runs use the fake ACP binary (no paid model usage). Any future real-agent test must use OpenCode Go / DeepSeek V4.1 Flash 1214 or a free model, never Kimi.
