# 0016 — M15 Concept glossary + syntax side-note

Status: verified
Milestone: M15
Covers: `docs/01-flow.md` (F3 guide pane, F4 ask preset), `docs/02-model.md` (GlossaryRecord storage), `docs/03-editor.md` (guide pane glossary + ask preset copy), `docs/04-agent.md` (glossary context/prompt/timeout, ask syntax rule), `docs/05-build.md` (M15, backlog), `README.md`, `AGENTS.md`
Next step: done; deferred backlog (cross-language/framework idiom translator, structured role/layer tags, dependency/blast-radius preview, data-contract tracker, boundary explainer, module/folder read order, Socratic mode, per-stop notes/exportable summary) and UI redesign/sidebar remain; M6b stays pending.

## Goal

Add two host-first reading aids to V1 without a broad UI pass:
1. **Concept glossary** — on demand in the guide pane during a tour, the local guide builds a short glossary of domain/framework concepts for that tour, each term defined for this codebase and anchored to a real validated `path:line` inside a tour stop; persisted per tour.
2. **Syntax side-note** — a quick ask preset `Explain this syntax` in the ask composer that sends a built-in question for the current stop; `ask.md` answers syntax/language questions as a focused side-note on the smallest fragment, separate from architectural explanation.

## Scope

- `src/shared/schema.ts`: `glossaryTermSchema` (`term`, `definition`, `path`, `line`), `glossaryRecordSchema` (`terms`, `generatedAt`), `glossaryDraftSchema`, types `GlossaryTerm`, `GlossaryRecord`.
- `src/agent/config.ts`: `GLOSSARY_TIMEOUT_MS = 120_000`.
- `src/agent/context.ts`: `GLOSSARY_CONTEXT_BUDGET = 16_000`; `buildGlossaryContext` with tour title/goal, stop lines (order, title, symbol/kind, path:span, relation/jump, why), and numbered source excerpts per stop (1-based line numbers, capped per stop/budget).
- `src/agent/prompts/glossary.md` + `prompts.ts` `buildGlossaryPrompt`: 5–10 English terms, definitions specific to this codebase (1–2 sentences, ≤ 300 chars), anchored to exact `path`+`line` in supplied excerpts, no basic syntax unless project-specific; JSON only. `ask.md`: syntax questions get a focused side-note on the smallest fragment, separate from architecture, tiny example if useful, don't drift into the whole flow.
- `src/glossary/validate.ts`: `validateGlossaryDraft` trims and limits term (≤ 60 chars) / definition (≤ 300 chars), rejects raw HTML, duplicate terms, 1–12 terms, anchor `path` must match a tour stop path and `line` must be inside that stop's span and within the real file; returns `GlossaryRecord`.
- `src/glossary/generate.ts`: `generateGlossary` runs the guide with `buildGlossaryContext`/`buildGlossaryPrompt`, JSON extraction, one repair retry in the same session, `GLOSSARY_TIMEOUT_MS`, optional session resume; propagates `AgentError`/`AgentCancelledError`, throws `GlossaryGenerationError` after two invalid drafts.
- `src/storage/store.ts`: `saveGlossary(tourId, record)` / `loadGlossary(tourId)` under `glossaries/<tourId>.json`.
- `src/shared/messages.ts`: `GlossaryBlock` (`terms?`, `loading`, `error?`, `errorDetail?`); `TouringState.glossary?: GlossaryBlock | null`; message `build-glossary`.
- `src/panel/guideSession.ts`: `buildGlossary()` (only in touring, not finished/review; guards concurrent calls; resumes matching backend session and updates `Tour.agentSession` when it changes; stores record; maps missing/timeout/generic errors inline for `Retry`; rebuilds on `build-glossary`), `glossary` memory + store restore on reopen, cleared on tour switch, disabled for review tours; no changes to progress or teach-back.
- `src/panel/LanternPanel.ts`: route `build-glossary`.
- Webview (minimal): `GlossarySection` in the guide pane (`Glossary`, `Build glossary` when empty, `Building the glossary…`, list of term + definition + clickable `path:line` opening the native editor, inline error + `Retry`); `AskComposer` quick button `Explain this syntax` (disabled while an ask is pending) sending `Explain the syntax used in this stop, separately from the architecture.`; wiring in `App.tsx`/`StateHandlers`; small CSS for `.glossary-list` etc.
- Tests: context/prompt/validation/generation/storage for glossary; GuideSession glossary build/persist/restore/session/error/retry/review guard; SSR tests for glossary states and syntax preset; smoke live optional `LANTERN_SMOKE_GLOSSARY=1`.
- Docs/README/AGENTS/spec index fold-back; backlog note (concept glossary and syntax side-note move from deferred to shipped).

## Out of scope

- Automatic glossary generation without a click; glossary editing, multiple versions, custom terms, cross-tour global glossary.
- Separate side-note UI/panel for syntax; cross-language mental-model translation (V2); framework idiom translator (V2); blast radius (V2); module/folder read order; UI redesign.
- Streaming responses; cancelling a glossary build; persisting ask conversations.

## Contract delta

- `GlossaryRecord` stored in `repos/<repoKey>/glossaries/<tourId>.json`; `GlossaryTerm` fields `term`, `definition`, `path`, `line`.
- `TouringState.glossary?: GlossaryBlock | null`; webview message `build-glossary`.
- Guide-pane copy: `Glossary`, `Build glossary`, `Building the glossary…`, `The guide could not build the glossary.`, `Retry` (existing missing/timeout copy reused), `Explain this syntax`, sent question `Explain the syntax used in this stop, separately from the architecture.`.
- `ask.md` adds syntax side-note rule; glossary prompt/context/timeout `GLOSSARY_TIMEOUT_MS = 120_000`.

## Approach

- Glossary reuses the teach-back pattern in reverse: one on-demand agent call per tour, validated anchors against the same tour stop spans and real files, stored per tour; the guide pane section renders existing simple elements with minimal CSS and reuses `Open in file` for references.
- Validation keeps all anchors real without asking the agent to output line spans; source excerpts in context are numbered so the guide can cite exact lines.
- Syntax side-note is UI copy + one quick-send button; no new host state or message, it rides the existing ask pipeline and context, with one explicit rule in `ask.md`.
- Test internals heavily; live-check glossary with the smoke runner on a restored Trackly tour (`LANTERN_SMOKE_GLOSSARY=1`), since glossary generation is a new prompt/agent call.

## Tasks

- [x] T1 Schema, config, context builder, prompt, validator and generator for glossary.
- [x] T2 Storage, messages, GuideSession glossary flow and panel route.
- [x] T3 Webview glossary section + ask syntax preset + CSS/wiring.
- [x] T4 Tests (context/validate/generate/storage/session/SSR) and build.
- [x] T5 Live glossary smoke, fold back docs/README/AGENTS/spec index, mark verified.

## Verification

- `npm run typecheck` passes.
- `npm test`: **28 files, 236 tests** green (up from 26 files / 223 tests): new `tests/glossary.test.ts` (7: validation trim/accept; rejection of outside-span/wrong-path anchors, duplicates, lengths, raw HTML, empty and malformed shapes; generation prompt/JSON/session, one repair retry, double-invalid and non-JSON failure; storage round-trip/missing/malformed) and `tests/glossarySession.test.ts` (3: build on demand + persist + session reuse + restore on reopen; timeout inline + Retry; finished guard); context test for `buildGlossaryContext`/prompt and ask syntax rule; 2 SSR tests for glossary idle/loading/error/ready and `Explain this syntax` preset enabled/disabled; review session asserts no glossary in review.
- `npm run build` passes; host bundle **921.7 kB** (up from 908.4 kB).
- Live smoke on the persisted fresh Trackly profile (`lantern-host-m14`, `LANTERN_SMOKE_EXPECT=touring LANTERN_SMOKE_ASK=0 LANTERN_SMOKE_TEACH_BACK=0 LANTERN_SMOKE_GLOSSARY=1`): the existing 7-stop tour `Capture and save an expense` was restored and `build-glossary` produced **8 terms in 8,486 ms** with `loading: false` and no error. Examples: `SmartDraft` at `src/app/capture.tsx:55` (“classified expense shape passed between screens…”), `Serialized draft route param` at `src/app/confirm.tsx:33` (“Expo Router carries the SmartDraft as a JSON string in params.draft…”), `AppThunk` at `src/store/tracklyThunks.ts:94`, `Repository insertion` at `src/store/tracklyThunks.ts:97`, `Slice reducer` at `src/store/tracklySlice.ts:80`; all anchors were asserted to be inside a stop span and inside the real file, then `LANTERN_GLOSSARY_OK`, `LANTERN_SMOKE_OK touring`, `EXIT=0`.
- Not live-checked: the `Explain this syntax` ask preset round trip (covered by SSR button/disabled tests and prompt rule tests; the live smoke ran with `LANTERN_SMOKE_ASK=0`); glossary layout in Light/Dark/High Contrast and narrow widths (SSR + theme CSS variables only; UI redesign pending).

## Findings

- Glossary validation anchors terms against the same tour stop spans used to build numbered excerpts and checks the real file line count; because the context shows numbered lines, a real 8-term Trackly glossary produced valid, specific anchors with zero repair needed.
- `generateGlossary` must seed its loop `sessionId` from `request.sessionId` so the first call resumes the tour session; the session test caught the initial omission (it was passing no session id on the first glossary call) and it was fixed before verification.
- Glossary rebuilds are one agent call per tour on demand: the record persists in `glossaries/<tourId>.json`, `TouringState.glossary` restores on reopen, in-flight results are ignored after switching tours/choosing (`glossarySeq`), and the host ignores calls after finish or in review tours (review state sets `glossary: null`). Memory is cleared on new tours; `Start over` keeps the stored record visible.
- The guide pane section reuses existing styles/buttons and renders terms as a `<dl>` with clickable `path:line` buttons that call the same `Open in file` handler as ask/teach-back references; no new window or editor is introduced.
- The syntax side-note preset is purely a webview quick button wrapping the normal ask flow with the built-in question `Explain the syntax used in this stop, separately from the architecture.`; it is disabled while an ask is pending. The prompt rule keeps syntax answers focused on the smallest fragment and separate from architecture; no host state/message was added.
- No cancel button, streaming or glossary editing was added; an invalid glossary attempt gets one repair retry in the same session.

### Fold-back

- `docs/01-flow.md`: F3 guide pane adds Glossary section, F4 ask adds `Explain this syntax` preset, new F13 concept glossary (entry, request, validation, success, scope/limits).
- `docs/02-model.md`: `GlossaryTerm`/`GlossaryRecord` entities, `glossaries/<tourId>.json` storage layout and write/load notes.
- `docs/03-editor.md`: guide pane glossary section and ask preset, accessibility notes, UI copy rows for Syntax side-note and Glossary.
- `docs/04-agent.md`: glossary context builder/prompt/validation/timeout/session behavior, prompts list `glossary.md`, updated ask rule with syntax side-note, glossary prompt bullet, timeout line.
- `docs/05-build.md`: repo layout (`agent/context`, prompts, `glossary/`, storage), M15 implemented section, parked/deferred lists updated (glossary and syntax side-note shipped).
- `README.md`: status, glossary and syntax preset features/usage, architecture `glossary/`, spec ranges, docs F0–F13 + GlossaryRecord, testing coverage and smoke env, limitations, roadmap M15 and deferred backlog cleanup.
- `AGENTS.md`: current state M0–M6 + M9–M15, glossary/context/prompt pointers, deferred backlog wording.
- `specs/README.md`: 0016 verified row + coverage map rows.
- No ADR needed: additive local storage/message/state field and existing ask flow; no external dependency or hard-to-reverse choice.
