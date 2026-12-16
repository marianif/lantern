# 0013 — M12 File tour explanations enriched (prompt-only)

Status: verified
Milestone: M12
Covers: `docs/01-flow.md` (F10 explanation content), `docs/04-agent.md` (`filetour` prompt guidance), `docs/05-build.md` (M12, deferred-backlog wording), `README.md`, `AGENTS.md`
Next step: done; structured role/layer/contract fields remain deferred until the UI redesign; M6b stays pending.

## Goal

Make the file tour more instructive without adding UI, schema or host state while the interface redesign is pending: within each stop's existing `why` text, have the guide explain the part's role/layer when relevant, the data contract at that boundary (what goes in and what comes out), and why the part is separate from its caller/callee when an intermediate step or layer could look redundant. Prompt-only enrichment keeps the redesign free of throwaway code.

## Scope

- `src/agent/prompts/filetour.md`: extend the `why` instruction (still 1–3 sentences, ≤ 400 chars per V7) with role/layer (entry/routing, validation, business rule, data access, infrastructure, types/contracts), data contract (parameters, return shape, payload/record), and why-separate reasoning when relevant, constrained to what listed signatures and source support (no invented types, behavior or invariants).
- `tests/context.test.ts`: assert the prompt carries the role/contract/separate-rationale rules and the 400-char limit.
- `tests/host/smoke.cjs`: include each stop's `why` in `LANTERN_FILE_TOUR_OK` so a live run can be inspected.
- Docs/README/AGENTS/spec index fold-back; deferred-backlog wording in `docs/05-build.md` reflects what moved into prose (`why`) vs what remains deferred (structured fields, UI).

## Out of scope

- No schema fields (`Stop` unchanged), no validator changes (V7 `why` limit unchanged), no new messages, no host state, no webview components/styles or copy.
- No structured role/layer/contract fields; no changes to flow tour (`tour.md`) or module/folder read order; no UI redesign.

## Contract delta

None: schema, validator rules, state shapes, storage and UI copy are unchanged. Only prompt guidance and documentation.

## Approach

- One prompt edit in `filetour.md`; developer-facing `why` remains the existing `Stop.why` field rendered by `Why we are here`, so no display work is needed.
- Test prompt content directly through `buildFileTourPrompt`, then inspect real generated `why` values in the Extension Development Host smoke with `LANTERN_SMOKE_FILE_TOUR=1`.
- Update only documentation that states the prompt contract and backlog status.

## Tasks

- [x] T1 Extend `filetour.md` with role/layer, data-contract and why-separate guidance.
- [x] T2 Update prompt test assertions and smoke `why` logging.
- [x] T3 Fold back docs/README/AGENTS/spec index; write this spec.
- [x] T4 Run live smoke inspection and finalize.

## Verification

- `npm run typecheck` passes.
- `npm test`: 22 files / 205 tests green (context prompt test updated; adapter timeout flake on first run passed on rerun — unrelated to this change).
- `npm run build` passes; host bundle **891.3 kB**.
- Live smoke (Extension Development Host on Trackly, `LANTERN_SMOKE_EXPECT=touring LANTERN_SMOKE_ASK=0 LANTERN_SMOKE_TEACH_BACK=0 LANTERN_SMOKE_FILE_TOUR=1`, persisted profile): existing tour/path checks green (`LANTERN_SMOKE_OK touring`, `EXIT=0`). The real `lantern.tourFile` command on `src/db/sqlite.ts` produced a 9-stop file tour in **27,984 ms** (`SQLite persistence: connection, schema, reads, and repo writes`); every `why` is within V7 (247–302 chars) and shows the new guidance:
  - stop 0 `open`: “open() is the infrastructure entry point later operations await… No input; output is the ready database.” (role + contract);
  - stop 1 `migrate`: “explains open()'s async boundary… It returns void…” (boundary + contract);
  - stop 2 `categoryColumns`: “Separating it keeps dynamic SQL construction out of updateCategory.” (why-separate);
  - stop 3 `readAll`: “Read this as the read boundary… returns HydratedStore” (role + contract);
  - stop 4 `readMeta`: exported scratch reader “outside TracklyRepo” with the deliberate bypass rationale;
  - stop 5 `createSqliteRepo`: “adapter between the app's repo contract and SQLite” (role);
  - stops 6–8 describe inputs/returns (`void`, patch + `id`, whole-store restore in one transaction) and contrast granularity.
  Not visually tested beyond SSR because no UI changed.

## Findings

- Prompt-only enrichment avoids any webview/schema change; the `why` text is already rendered in `Why we are here`, so the enrichment is immediately visible without new UI, and the 400-char V7 limit naturally keeps explanations brief.
- Adding `why` to the smoke log is enough to judge whether the guide uses the new guidance; no new assertions on semantics are needed in the smoke (prompt quality remains a live check).
- Live inspection confirmed the prompt works without any schema/UI change: role/layer, inputs/outputs and why-separate reasoning appear naturally inside the existing 400-char `why`, and the tour remains 9 stops on the same file in ~28 s (fast local OpenCode run).

### Fold-back

- `docs/01-flow.md`: F10.3 notes the prompt asks role/layer, data contract and why-separate within existing `why`, no new fields/controls.
- `docs/04-agent.md`: `filetour` prompt description updated with role/layer, data-contract and why-separate guidance, prompt-only note.
- `docs/05-build.md`: M12 implemented section; deferred backlog reworded (prose guidance shipped inside `why`; structured tags/tracker/surface and UI redesign still deferred).
- `README.md`: status, file tour feature note, limitations, roadmap M12, spec ranges.
- `AGENTS.md`: current state includes M12; deferred backlog cross-reference.
- `specs/README.md`: 0013 verified row + coverage row.
- No ADR; no contract change.
