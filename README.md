# Waymark

Working name for a VS Code extension that teaches a student to read a real codebase by walking it: Trail maps the code, a local OpenCode agent plans a guided route, and a dedicated editor tab shows the route stop by stop next to the real code.

**Status:** MVP specification — docs only, implementation not started (2026-12-15).

## Map

- [PRODUCT.md](PRODUCT.md) — what it is, why, for whom, MVP scope, principles, metrics, risks.
- [docs/01-flow.md](docs/01-flow.md) — flows F0–F6, tab states, errors.
- [docs/02-model.md](docs/02-model.md) — Tour/Stop contract, validation rules, storage.
- [docs/03-editor.md](docs/03-editor.md) — the dedicated editor tab: layout, behavior, Italian UI copy.
- [docs/04-agent.md](docs/04-agent.md) — Trail and OpenCode adapters, context budgets, prompts, validation pipeline.
- [docs/05-build.md](docs/05-build.md) — stack, repo layout, manifest, milestones, acceptance checklist, deferred work.
- [AGENTS.md](AGENTS.md) — notes for agents working in this repo.

## Rules

- **One fact, one file.** If a fact changes, it changes in its owning document; the others link to it.
- **Documents are in English**; student-facing UI copy is Italian and lives in `docs/03-editor.md` (labels) and `docs/01-flow.md` (error messages) until the code strings exist.
- Machine contracts live in code once implementation starts (`src/shared/schema.ts`); until then `docs/02-model.md` is the contract.