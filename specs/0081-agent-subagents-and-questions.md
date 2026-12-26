# 0081 — ACP subagent child sessions and interactive form questions

- **Status:** verified
- **Milestone:** Agent dock visibility — subagent child cards (standard ACP v1 + OpenCode _meta) and schema-driven ACP form elicitation cards
- **Date:** 2026-12-26
- **Covers:** `docs/01-flow.md`, `docs/04-agent.md`, `docs/05-build.md`, `docs/06-plugins.md`, `docs/07-ui.md`, `PRODUCT.md`, `README.md`, `site/`, `app/src/model/agent.ts`, `app/src/model/agentElicitation.ts`, `app/src/components/AgentPanel.tsx`, `app/src/components/AgentTranscriptItems.tsx`, `app/src/components/AgentQuestionCard.tsx`, `app/src/App.tsx`, `app/src/api/bridge.ts`, `app/src-tauri/src/acp.rs`, `app/src-tauri/src/lib.rs`, `app/scripts/dev-bridge.ts`
- **Preceded by:** spec 0062 (multi-provider ACP), spec 0080 (Build scopes and permission policy)

## Context

The Agent dock previously showed subagent delegation only as one generic tool row: interactive `initialize` did not advertise `subagents`, and OpenCode child updates were discarded. ACP form questions were never advertised either (`elicitation.form` absent) and every agent→client request except `session/request_permission` received `-32601`; providers therefore fell back to plain-text question lists. Product direction: show subagent sessions like a first-class nested transcript and render agent questions as a dedicated interactive UI.

## Scope

### Subagent child sessions

- **Capabilities:** interactive `initialize` advertises `clientCapabilities.subagents: {}` (and `elicitation: { form: {} }` in spec section below); probe/reading/narration/one-shot runtimes keep the read-only initialize params untouched.
- **Standard ACP v1 contract (Claude `0.119.2`, Codex `2.18.0`):** host reader handles parent `subagent_update` announcements (title, description, state object `running`/`idle`/`requires_action` + `stopReason`, `capabilities.cancel`), child updates with the child as outer `sessionId`, `session_message`/`session_message_chunk` parent/child notes, and child permission/elicitation requests; a child→parent map resolves the root session, depth and inherited grants/mode. Nested `subagent_update` on child sessions nests correctly. Replay suppression on `session/load` suppresses child updates for the loaded root while still recording mappings.
- **OpenCode custom contract (`2.4.3`):** updates and permission requests carrying `_meta["opencode/child-session"]` (`id`, `parentID`, `depth`, `title`) register child sessions and are attributed to the root event stream; prefixed `<childSessionId>:` tool call ids resolve to the child when permission metadata is missing. OpenCode documents this contract for its child-session updates; real handshake with `opencode acp` accepts the new initialize capabilities.
- **Normalized events:** root `sessionId` plus optional `subagentId` on message/tool/permission/elicitation events; `subagent_update`; `subagent_message` with `direction` and append/replace semantics; permission/elicitation events for children inherit root mode/grants and include the child attribution.
- **Model/UI:** `AgentSubagentItem` (kind `subagent`) is persisted inside the root thread with nested `items`; state values `running`, `requires_action`, `idle`, `done`, `failed`, `cancelled`; depth capped at 5; each child keeps at most 140 items with clipped text. `AgentTranscriptItems` renders nested content recursively; `AgentSubagentCard` is a collapsible hairline card with title, description, state pill/spinner, nested tool/permission/assistant rows, parent/child message notes and waiting note for pending questions. Turn finish settles running children; history reload marks previously running children idle. Sibling routing only updates the matching child subtree; early child events create one placeholder filled by the following `subagent_update`.

### ACP form questions (elicitation)

- **Capabilities:** interactive `initialize` advertises only `clientCapabilities.elicitation: { form: {} }`; URL mode is never advertised and unexpected URL/malformed requests receive JSON-RPC `-32602`.
- **Host lifecycle:** `elicitation/create` form requests are validated (object schema, ≤ 40 fields, ≤ 40 options, message/schema caps) and stored as pending requests keyed by opaque request id; the host emits `elicitation` events (`sessionId` root, optional `subagentId`, `toolCallId`, `message`, `schema`) and does not auto-answer. New command `agent_answer_elicitation(repoPath, sessionId, requestId, action, content?, provider?)` accepts `accept`/`decline`/`cancel`, validates content (object, ≤ 32 KB, required keys present, known properties only, primitive/enum/array types) and writes exactly one JSON-RPC result; then emits `elicitation_resolved` with action/content/reason. Unknown/duplicate ids and session mismatches are rejected.
- **Cancellation:** pending questions are answered `cancel` and dismissed on `session/cancel`/Stop, prompt end, a new prompt for the same session, session delete, provider close; `$/cancel_request` from the provider drops the pending request without responding and emits cancellation. Child questions attribute to root + subagent. Dev bridge mirrors every path.
- **Model/UI:** `agentElicitation.ts` parses restricted flat JSON schemas (string/number/integer/boolean, `oneOf`/`anyOf`/enum option lists, array multi-select items, required/defaults/title/description, paired `<key>_custom` Other fields, OpenCode/Claude/Codex question shapes) and builds/validates content and summaries; unsupported schemas disable Submit and allow Decline/Cancel. `AgentQuestionCard` renders a pinned Step dock card above the composer: one question field at a time in a scrollable body (300 px max, `More below ↓` hint, inert hint), clickable segmented progress + `1 / N` counter for multi-field forms, provider/subagent kicker, optional question message context, field title + `Required` badge + description, radio/checkbox option rows and Other input or text/number/boolean controls, live invalid-draft errors, disabled Next until the current required field is valid, Back, Next/Submit answers, quiet Decline and a header × Cancel, busy/spinner and submit error states; a final submit re-validates all fields and jumps to the first invalid one. Answered/declined/cancelled states persist as compact transcript `question` records. Answered questions persist content/summary; pending questions expire on history reload; turn end cancels remaining pending ones.

## Out of scope

- URL-mode elicitation/OAuth flows and a generic MCP marketplace.
- Interactive approve/deny UI for permission requests (still auto-answered by host policy).
- Manual subagent launcher or canceling an individual child from its card (root Stop cancels the turn and children follow the provider contract).
- Persisting subagent transcripts beyond the current thread's nested items or replaying provider child history again on load.

## Contract delta

- New command `agent_answer_elicitation` (Rust + dev bridge + `api/bridge.ts` `agentAnswerElicitation`).
- New normalized events: `subagent_update`, `subagent_message`, `elicitation`, `elicitation_resolved`; optional `subagentId` on message/tool/permission events.
- New persisted item kinds in `AgentThread.items`: `subagent` (nested items) and `question`; thread storage stays `version: 1` with tolerant normalization (pending questions become expired, running children idle on reload).
- Interactive `initialize` capabilities add `elicitation.form` and `subagents`; helper sessions unchanged.

## Tasks

- [x] T1 Rust host: capabilities, subagent maps/events, OpenCode _meta + standard ACP handling, child permission context, elicitation pending registry/validation/answer command/cancellations, history unaffected.
- [x] T2 Dev bridge mirror for all new event/command/permission/cancellation logic.
- [x] T3 Frontend models: agentElicitation parser/validation/summary, AgentSubagentItem/AgentQuestionItem, reducer routing/nesting/settling, history normalization/caps, pending question collection; bridge API.
- [x] T4 UI components: recursive `AgentTranscriptItems`, `AgentSubagentCard`, `AgentQuestionCard` (variant A · Step dock: one question at a time, scrollable body, progress segments, Back/Next, header Cancel), pinned dock/queue in `AgentPanel`, modal question lifecycle, CSS dark/light.
- [x] T5 Tests: Rust schema/content/capability/state tests, Vitest elicitation and reducer tests, fake ACP Playwright smoke.
- [x] T6 Docs/site/spec fold-back and verification.

## Verification

- Vitest **239/239** across 28 files (new `agentElicitation.test.ts` 4 tests; extended `agent.test.ts` 26 tests incl. nested subagents, sibling routing, early placeholder, pending questions, history caps; `bridge.test.ts` covers `agent_answer_elicitation` payload).
- Rust `cargo test --lib` **78 passed, 3 ignored** (interactive capabilities, permission scopes, elicitation schema/content validation, subagent state/_meta parsing).
- `npm run smoke:agent` **9/9** at 1440×900 with `fake-opencode-acp.py`: initialize advertises `elicitation.form` + `subagents`; OpenCode `_meta` child "Explore child" and standard ACP child "Review child" both render as cards with nested messages/tool rows/notes and permission rows; Build allows child shell/repo edit/web and rejects outside-repo edit; Plan rejects all five child permission requests; the Step dock disables Submit until the required choice is checked, submits option + custom Other, persists the Q/A record; a three-question form shows one field at a time with `1 / 3` counter, three progress segments, scroll hint on overflow, locked future segments, Back and visited-segment navigation preserving answers, and submits all fields; child question shows attribution and Decline resolves; Cancel (header ×) resolves and clears; Stop cancels a pending question and the turn. Zero page/console errors. Screenshots from the real Workbench dock verified the Step dock styling (dark).
- `npm run smoke:flow` **18/18** unchanged; `npx tsc --noEmit` and `node --check` clean.
- Real `opencode acp` handshake accepted the new interactive initialize capabilities and returned `agentCapabilities._meta["opencode/child-session-updates"]`; no model call was made. Live Claude/Codex behavior verification remains follow-up (Claude deferred; fake ACP used in automated tests).

## Findings

- The reducer initially routed child events by recursing into every subagent subtree and appending a placeholder at each level, which duplicated nested children and produced stacked "Subagent" cards; routing now first checks whether the target exists in a subtree and updates only that path. The same guard was added for parented `subagent_update` events.
- Provider contracts differ: Claude/Codex expose child sessions with the standard ACP `subagent_update` + child `sessionId` contract, while OpenCode 2.4.3 sends child activity on the parent session with `_meta["opencode/child-session"]` and prefixed tool call ids; supporting both requires attribution in the host, not provider-specific UI.
- Question schemas are adapter-shaped but ACP-compatible: Claude emits `question_<n>` + `question_<n>_custom` with `oneOf` or `array.items.anyOf`, OpenCode emits `<key>` + optional `<key>_custom`, and Codex emits sync/async form questions; one schema-driven renderer covers them plus MCP form elicitations. The UI submits both the base choice field and the custom key and lets the provider's adapter apply its custom-answer semantics.
- Stop/cancel must resolve pending elicitations with `cancel` before/alongside `session/cancel`; otherwise the provider turn can hang waiting for the question and the card would stay stuck if the client later reloads the session.
