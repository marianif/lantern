# Specs — the work

**`docs/` is truth. `specs/` is the work to get there.**

`docs/01-flow.md` … `docs/05-build.md` describe what is true about Lantern and never repeat each other. A spec is a **vertical slice of work**: it links the truth it implements, and records only what the truth does not say — this slice's scope, contract deltas, implementation approach, tasks, verification, findings.

## Rules

1. **One spec per increment, written when the increment starts.** Future increments exist here only as `pending` rows in the index. No spec is written for a later milestone before the previous one closes.
2. **Specs never restate truth.** They cite the owning document and section; if a fact belongs to a doc, the spec links to it.
3. **Only the current spec is `approved` or `doing`.** One active spec at a time. Status lifecycle: `draft → approved → doing → verified` (or `dropped` with a reason).
4. **Findings are append-only during work.** What was learned, what the docs must say instead goes under `Findings` while the spec is `doing`.
5. **Fold back before closing.** Any durable fact (behavior, schema, UI copy, flags, versions) is updated in the owning document in the same commit as the work; then the spec is set to `verified` and frozen. A verified spec is history and is not edited again.
6. **Contract delta is explicit.** If nothing changes in the contracts, the spec says `None`. If something changes, the owning doc is updated at fold-back.
7. **ADR only for hard-to-reverse decisions.** A choice that is expensive to undo goes to `docs/adr/NNNN-slug.md`; everything else stays in the spec.

## Index

| Spec | Status | Milestone | Covers |
|---|---|---|---|
| [0001-m0-spike.md](0001-m0-spike.md) | verified | M0 | `04-agent.md` TrailAdapter, OpenCodeAdapter; `05-build.md` M0; `02-model.md` Graph facts |
| [0002-m1-extension-shell.md](0002-m1-extension-shell.md) | verified | M1 | `01-flow.md` F0, tab states; `03-editor.md` shell/state surfaces; `05-build.md` M1 |
| [0003-m2-graph-validation.md](0003-m2-graph-validation.md) | verified | M2 | `02-model.md` V1–V12, storage, Graph facts; `05-build.md` M2 |
| [0004-m3-agent-tour.md](0004-m3-agent-tour.md) | verified | M3 | `01-flow.md` F1–F2, F6 cache; `04-agent.md` context, prompts, validation pipeline; `05-build.md` M3 |
| [0005-m4-walk-ask.md](0005-m4-walk-ask.md) | verified | M4 | `01-flow.md` F3–F6, Errors; `03-editor.md` touring; `05-build.md` M4, acceptance checklist |
| [0006-m5-model-selection.md](0006-m5-model-selection.md) | verified | M5 | `01-flow.md` F7, F4, Errors; `03-editor.md` header/choosing, UI copy; `04-agent.md` model catalog; `05-build.md` M5 |
| 0007-m6-agent-backends | pending | M6 | `04-agent.md` agent backends; `01-flow.md` model/backend selection |
| 0008-m7-flow-map | pending | M7 | `03-editor.md` flow map; `01-flow.md` F3 |
| 0009-m8-editor-practice | pending | M8 | `03-editor.md` practice; `01-flow.md` F3 |
| 0010-m9-learning-paths | pending | M9 | `01-flow.md` F8; `02-model.md` learning path |
| 0011-m10-teach-back | pending | M10 | `01-flow.md` F5/F9; `02-model.md` teach-back |

Pending rows become files when their milestone starts. The index is the thread: status here + `Next step` in the active spec say what happens next.

## Coverage map (truth → specs)

| Truth | Covered by |
|---|---|
| `01-flow.md` F0 | 0002 |
| `01-flow.md` F1–F2 | 0003 (validation), 0004 (generation) |
| `01-flow.md` F3–F5 | 0005 |
| `01-flow.md` F4 ask copy, Errors guide copy/actions | 0005, 0006 |
| `01-flow.md` F6 | 0004, 0005 |
| `01-flow.md` F7 | 0006 |
| `01-flow.md` Errors | 0002, 0004, 0005, 0006 |
| `02-model.md` entities and rules V1–V12 | 0003 |
| `02-model.md` Storage | 0003, 0004, 0005 |
| `02-model.md` Graph facts | 0001, 0003 |
| `03-editor.md` shell, choosing, generating, errors | 0002, 0004, 0006 |
| `03-editor.md` touring panes, question, ask, finish | 0005, 0006 |
| `03-editor.md` guide model indicator, UI copy | 0006 |
| `04-agent.md` TrailAdapter, OpenCodeAdapter | 0001, 0004 |
| `04-agent.md` model catalog, neutral guide copy | 0006 |
| `04-agent.md` Context builders, Prompts, Validation pipeline | 0004 |
| `05-build.md` M0 | 0001 |
| `05-build.md` M1 | 0002 |
| `05-build.md` M2 | 0003 |
| `05-build.md` M3 | 0004 |
| `05-build.md` M4, acceptance checklist | 0005 (closes; all specs contribute) |
| `05-build.md` M5, M6–M10 roadmap | 0006 |
| `PRODUCT.md` provider/model scope, cost metric | 0006 |

A section of truth with no spec in this table is either not yet planned or a gap: add it to the right spec before closing that spec.

## Template

Copy [TEMPLATE.md](TEMPLATE.md) to `NNNN-slug.md`, fill it, add a row to the index.