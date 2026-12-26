# 0082 — Agent activity trace: folded thinking and tool steps

- **Status:** verified
- **Milestone:** Agent dock transcript readability — fold consecutive reasoning and tool calls into collapsed activity groups with compact metadata
- **Date:** 2026-12-26
- **Covers:** `docs/01-flow.md`, `docs/04-agent.md`, `docs/05-build.md`, `docs/07-ui.md`, `PRODUCT.md`, `README.md`, `site/index.html`, `app/src/model/agent.ts`, `app/src/model/agentActivity.ts`, `app/src/components/AgentActivityTrace.tsx`, `app/src/components/AgentTranscriptItems.tsx`, `app/src/components/AgentPanel.tsx`, `app/src/styles.css`, `app/src-tauri/src/acp.rs`, `app/scripts/dev-bridge.ts`, `app/scripts/smoke/agent-build-smoke.cjs`, `app/scripts/smoke/fake-opencode-acp.py`, `design/agent-activity/`
- **Preceded by:** spec 0081 (subagent child sessions and ACP form questions)

## Context

Long Agent turns produced a wall of individual tool rows, while provider reasoning was dropped entirely by the interactive host (`agent_thought_chunk` was only handled by the reading runtime) and shell tool calls carried neither the command nor any output size. OpenCode's own UI folds this work into compact collapsible traces (e.g. “Executed 8 commands” with reasoning, command and output-line rows). Product direction: adopt the same idea in Lantern without hiding messages, permissions, questions or subagent cards, and without storing full tool outputs in history.

The design was reviewed first as a standalone HTML proposal (`design/agent-activity/agent-activity-design.html`): collapsed-by-default groups between messages, derived summary header, neutral hairline rail, quiet thinking rows and tool rows with mono command/path details, output line count and failed badge, plus a live header while a turn runs.

## Scope

### Host metadata

- **Thought forwarding:** interactive `emit_update` (Rust) and `acpNormalizeUpdate` (dev bridge) forward ACP `agent_thought_chunk` updates as normalized `thought_chunk` events carrying `sessionId`, `text`, optional `messageId` and the same `subagentId` attribution as message chunks. Reading/narration helpers keep their own thought handling.
- **Tool command summary:** `tool_call` / `tool_call_update` events carry optional `command` extracted from `rawInput`/`raw_input` (`command`/`cmd`/`script`/`shell` string or string array; plain string/array only for command-like kinds `execute`/`shell`/`terminal`/`bash`), whitespace-normalized to one line and capped at 200 characters (ellipsis).
- **Tool output line count:** events carry optional `outputLines` counted from `rawOutput`/`raw_output` (preferred) or `content` text blocks (ACP `content` or `text` blocks; diffs ignored). Only the integer count is sent and stored; the output body never enters the event stream, model or history. Empty present `rawOutput` reports 0 lines.
- **No synthetic reasoning:** only provider-emitted thought text is shown. Providers that never send `agent_thought_chunk` produce tool-only groups.

### Model

- New `AgentThoughtItem` (`kind: 'thought'`, `text`, `streaming?`, `messageId?`); `AgentToolItem` gains optional `command` and `outputLines`.
- `applyItemEvent`: `thought_chunk` accumulates consecutive chunks into the trailing streaming thought (capped at 16,000 characters); a new thought freezes prior streaming items; tool/chunk boundaries follow the existing freeze discipline; tool updates merge `command` and `outputLines` (non-negative finite integers only). `freezeStreaming` now also freezes thoughts, including inside subagent cards and at turn end; child routing handles thought chunks and early child thought events through the existing placeholder path.
- History normalization accepts `thought` items (caps text, resets `streaming`) and `command` (200-char cap, trimmed) / `outputLines` fields; older threads without them normalize unchanged.
- `agentActivity.ts` derives transcript entries: consecutive `thought` + `tool` items become one activity group keyed `activity:<first item id>` with a summary (`Executed N commands`, `Ran N commands`, compact mixed counts such as `2 commands · 1 read · 1 edit · thinking`, `failed` count, step count) and a live-action label (`Running shell [command=…]`, `Reading path`, `Editing path`, `Searching`, `Fetching`, `Thinking`, `Working`). Every other item kind breaks the group.

### UI

- `AgentTranscriptItems` renders derived activity groups through `AgentActivityTrace`; the current group uses the `running` prop (from `AgentPanel` `conv.running` or subagent state `running`/`requires_action` when it is the last entry) as live.
- Header: full-width quiet button with chevron (rotates when collapsed), derived summary (replaced by spinner + current action while live), optional red `N failed` pill and live step count; `aria-expanded` and `aria-controls` via `useId`.
- Groups start collapsed; toggling is local component state keyed by group id. An open group stays open while live steps arrive and after settling; closed live groups stay a one-line header.
- Expanded body: neutral `--line` rail; `Thinking` rows show muted text with inline code spans and a cursor while streaming; tool rows show the verb label (`Execute`, `Read`, `Edit`, `Search`, `Fetch`, `Tool`), status tag (`failed` red, `running` blue, `pending`), mono detail (`shell [command=…]`, repo-relative path, or title) and meta line (`Output N lines` for commands, `N lines` for other tools, red when failed).
- Permissions, notices, questions (pinned Step dock), subagent cards and user/assistant messages remain top-level transcript items. Subagent cards keep their own expand state and fold their nested transcript with the same grouping.
- CSS follows Lantern tokens for dark/light, respects reduced-motion for the chevron transition/spinner and keeps the flat hairline surface style (no nested cards or colored accent borders).
- The standalone design proposal lives in `design/agent-activity/agent-activity-design.html` (theme/width preview, open/close, live replay).

## Out of scope

- Full tool-output bodies, diff rendering inside the trace, or an output viewer/popover.
- Synthesizing reasoning summaries or parsing thoughts from plain message text.
- Changing subagent card default expansion or adding per-group persistence across reloads.
- Live verification against real OpenCode/Codex/Claude models (automated tests use the fake ACP fixture).

## Contract delta

- New normalized event `thought_chunk`.
- `tool_call` / `tool_call_update` events gain optional `command` and `outputLines`.
- Thread items gain `kind: 'thought'`; `kind: 'tool'` gains optional `command` and `outputLines`. Thread storage stays `version: 1`; older histories normalize unchanged.
- Activity groups are derived at render time, not persisted.

## Tasks

- [x] T1 Host: forward `agent_thought_chunk`; extract/cap `command` and `outputLines`; Rust helper tests.
- [x] T2 Dev bridge mirror of thought forwarding and tool metadata extraction.
- [x] T3 Model: thought item + tool fields, reducer accumulate/freeze/merge, normalization caps, `agentActivity.ts` grouping/summary/live label, Vitest tests.
- [x] T4 UI: `AgentActivityTrace`, `AgentTranscriptItems` grouping and local open state, `AgentPanel` running prop, CSS dark/light/reduced-motion.
- [x] T5 Browser smoke: fake ACP thought chunks + command/output metadata, collapsed/expanded trace, live header/settle, nested subagent trace.
- [x] T6 Docs, site copy, spec fold-back, release build and install.

## Verification

- Vitest **248/248** across 29 files (new `agentActivity.test.ts` 6 tests; `agent.test.ts` extended with thought/metadata reduction, history caps and child routing).
- Rust `cargo test --lib` **79 passed, 3 ignored** (new `acp::tests::tool_activity_metadata_extracts_command_and_output_lines`).
- `npm run smoke:agent` **11/11** at 1440×900 with `fake-opencode-acp.py`: new `TRACE_DEMO` group starts collapsed with summary `1 command · 1 read · thinking` and uppercase `1 FAILED` pill, hides command detail while closed, expands to show merged thinking chunks, `shell [command=npm test -- --run]`, `Output 3 lines`, `README.md`, failed tag + `2 lines` and the second thought; `TRACE_LIVE` shows `Running shell [command=npm run build]` with spinner and `2 steps` while collapsed, keeps a manually opened group open through settling to `Executed 1 command · thinking` and reveals the final reply; nested subagent traces expand to show `Read file`, `README.md`, `Reviewing the README carefully.`, `1 read · thinking` and `3 lines`. Zero page/console errors.
- `npm run smoke:flow` **18/18**; `tsc --noEmit` clean; `node --check` on smoke scripts clean; release build **19.37 MiB** installed to `/Applications/Lantern.app`.
- Real Workbench dock screenshots checked against the design proposal (collapsed trace, expanded trace, live header, settled trace). Design proposal QA passed interaction, theme, width and narrow-viewport checks.

## Findings

- ACP `content` on tool updates can carry ACP content blocks, plain text or diffs; output line counting accepts text blocks only and ignores diff blocks. `rawOutput` wins when present so duplicate content is not double-counted.
- Shell commands arrive in adapter-specific shapes (`command` string, `command` array, plain string rawInput). Normalizing to one line and capping on the host keeps history small and avoids leaking huge scripts into tests/UI.
- CSS `text-transform: uppercase` changes `innerText` casing in Playwright assertions (`1 FAILED`); smoke checks match case-insensitively.
- Live grouping depends on chronological adjacency: a notice or permission between a thought and a tool splits the group, which is intentional so safety and system notes never hide inside folded work.
