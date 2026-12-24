# 0068 — Surface-scoped plugin skill injection (single plugin chat)

- **Status:** verified
- **Milestone:** Platform — plugin skill guidance lifecycle
- **Date:** 2026-12-24
- **Covers:** `docs/06-plugins.md` (Agent context bridge, Plugin skills and scoped Agent chats), `docs/05-build.md`

## Context

The 0055/0056 plugin skill implementation combined every declared skill file into one preamble and prepended it to every user prompt forwarded to the provider, because injection was plugin-macro and provider-agnostic. That matches a single-surface plugin, not the planned Flow canvas studio (Canvas / Components / Design system) with a dedicated skill per surface: three detailed skills would exceed the 12 KB combined cap and repeat on every turn. The author asked for guidance once per session and again after compaction, selected at surface level, inside one shared plugin chat.

## Scope

### Skill files and bundle

- Skill files: each ≤ 8 KB and at most 8 files, as before; combined cap raised **12 KB → 40 KB** (Rust `plugin_ui::read_local_plugin_skills`, dev-bridge mirror, `model/pluginSkills.ts`), because only one surface skill is injected at a time.
- `PluginSkillBundle.preamble` is now the default (first declared) skill's preamble. New helpers: `findPluginSkill(bundle, name?)` (unknown/missing name falls back to the first skill), `pluginSkillPreamble(bundle, name?)` (single-skill preamble with the existing `[Lantern plugin guidance · <plugin> v<version>]` marker), `pluginSkillSignature(bundle, name?)` → `<pluginId>:<skillName>:<pluginVersion>`, and `isCompactCommandName(name)`.

### Active surface skill selection

- Bridge method `agent.useSkill { name }` (requires `capabilities.agent`; `name` is a lowercase skill name or null). `RichPluginSurface` validates and forwards to App; App stores `pluginSkillName = { pluginId, name }` (reset when switching plugins) and passes it to `AgentPanel` as `pluginSkillName`. Unknown names fall back to the first declared skill. The chat stays **one conversation per plugin** (`threadScope = plugin:<id>`).

### Injection lifecycle (AgentPanel)

- `guidanceRef = { sessionId, signature }` tracks which skill signature is already inside the live ACP session's context. A normal prompt includes the active skill preamble only when the current signature differs (`session start / new session / recreated after failed resume / active skill or plugin version change`). Ordinary turns omit it.
- The signature is persisted on the thread as `AgentThread.skillSignature` (normalized backward-safely, dropped when not a non-empty string) and restored when a stored session is resumed: a matching signature skips re-injection; a changed skill/version re-injects. New chat / Clear / failed resume reset it.
- Compaction: Rust `emit_update` and the dev bridge translate ACP `compaction_update` (completed/complete/succeeded/finished) into a `compacted` AgentEvent; `AgentPanel` clears the session signature on that event, so the next normal prompt re-injects the guidance. Sending `/compact` also clears the signature before the command turn even if the adapter emits no compaction event. Provider-internal compaction without such a signal is not observable yet.
- Slash commands still bypass the preamble and attached context; `compacted` events are accepted by `applyAgentEvent` without adding transcript items.

### Dock UI

- Skill bar: `<plugin> skill · <active skill> · sent at session start, on view change and after /compact`, meta `v<version>`, tooltip with the active skill path and timing. Composer chip: `<plugin> skill · <active skill>` with the timing in its tooltip. Brand mark and scope chip unchanged.

## Out of scope

- Separate conversations per surface (author chose one shared chat per plugin).
- Per-provider system-prompt injection; automatic detection of provider-internal compaction beyond ACP `compaction_update`.
- Changing manifest capabilities or permission semantics.

## Verification

- `npx tsc --noEmit` clean; Vitest **184/184** (pluginSkills: single-skill preamble/signature/fallback/compact helper, 40 KB cap; agent: `skillSignature` round-trip, non-string dropped, `compacted` event accepted).
- `cargo test --lib` **68 passed, 3 ignored** (includes updated `plugin_ui` skill limits test: two 7 KB files allowed, six 7 KB files rejected with 40 KB).
- Playwright `flow-canvas-html-smoke.mjs` (Vite 5216, fake ACP only, fresh fixture + temp workspace, Flow canvas from repo): **36/36 passed**, zero page errors — H19 still proves the first prompt carries the skill preamble; **S1** a later turn in the same session omits the preamble; **S2** `/compact` via the command palette logs a command turn and the next normal prompt carries the preamble again (fake adapter emits `compaction_update`; the UI command fallback clears the signature as well).
- The `agent.useSkill` bridge path is exercised end-to-end when Flow canvas selects between its declared surface skills (`specs/0070-flow-canvas-design-system.md`, `specs/0071-flow-canvas-components.md`).

## Findings

- The old model genuinely prepended the preamble on every prompt (`buildAgentPrompt(trimmed, attachment, skillPreamble, workspaceRoot)` in `AgentPanel.submit`); the visible chip even said “included in every prompt”. Session-start injection was not what happened.
- Keeping one chat per plugin makes the store`sessionId` the right unit for the injection signature: view switching only changes the desired signature, so the next prompt resends guidance without restarting the session.
- Persisting the signature with the thread is required because resumed sessions from History keep their provider-side context across app restarts; without it, every resumed conversation would resend or skip guidance incorrectly.
- `/compact` is an advertised provider command, so the UI cannot rely on adapters emitting a compact event; clearing the signature on the command itself plus on `compaction_update` covers both the fake adapter and silent providers.
