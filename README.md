# Lantern

A VS Code extension that teaches a student to read a real codebase by walking it: Trail maps the code, a local OpenCode agent plans a guided route, and a dedicated editor tab shows the route stop by stop next to the real code.

**Status:** MVP implementation complete — M0 through M4 verified (2026-12-15). The manual MVP test on Trackly is next.

## Map

- [PRODUCT.md](PRODUCT.md) — what it is, why, for whom, MVP scope, principles, metrics, risks.
- [docs/01-flow.md](docs/01-flow.md) — flows F0–F6, tab states, errors.
- [docs/02-model.md](docs/02-model.md) — Tour/Stop contract, validation rules, storage.
- [docs/03-editor.md](docs/03-editor.md) — the dedicated editor tab: layout, behavior, UI copy.
- [docs/04-agent.md](docs/04-agent.md) — Trail and OpenCode adapters, context budgets, prompts, validation pipeline.
- [docs/05-build.md](docs/05-build.md) — stack, repo layout, manifest, milestones, acceptance checklist, deferred work.
- [specs/README.md](specs/README.md) — the lean spec-driven workflow: index, rules, coverage map (specs are work, not truth).
- [specs/0001-m0-spike.md](specs/0001-m0-spike.md) — verified M0 spike: findings, evidence, doc corrections.
- [specs/0002-m1-extension-shell.md](specs/0002-m1-extension-shell.md) — verified M1 shell: scaffold, F0 through Trail, state surfaces, host smoke.
- [specs/0003-m2-graph-validation.md](specs/0003-m2-graph-validation.md) — verified M2: graph snapshot/stamp/neighbors, schemas, validator V1–V12, storage.
- [specs/0004-m3-agent-tour.md](specs/0004-m3-agent-tour.md) — verified M3: OpenCode adapter, contexts/prompts, generation with repair, choosing/generating/timeline, real Trackly run.
- [specs/0005-m4-walk-ask.md](specs/0005-m4-walk-ask.md) — verified M4: code pane, guide pane, questions, ask, finish, stale banner, host smoke.
- [AGENTS.md](AGENTS.md) — notes for agents working in this repo.

## Rules

- **One fact, one file.** If a fact changes, it changes in its owning document; the others link to it.
- **Everything is in English.** Code, docs, UI copy, prompts, schema content and agent output are English. The only place Italian appears is the live conversation between the author and the agent.
- **`docs/` is truth, `specs/` is work.** A spec is one vertical slice of work, links the truth it implements and never restates it; durable facts are folded back into `docs/` before a spec closes. Workflow and index: [specs/README.md](specs/README.md).
- Machine contracts live in code once implementation starts (`src/shared/schema.ts`); until then `docs/02-model.md` is the contract.