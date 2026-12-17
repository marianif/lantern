# Lantern — agent notes

## Language

**Everything we create is English.** Identifiers, file and folder names, comments, docstrings, schema keys, JSON fields, enum values, test names, commands, commit messages, product documentation, UI copy, error messages, prompt instructions and agent-generated student content. There is no Italian in the repository: the only Italian is the live conversation between the author and the agent.


## Reading the docs

One fact, one file:

| Topic | File |
|---|---|
| what/why/for whom/scope/principles/metrics/risks | `PRODUCT.md` |
| behavior, states, errors | `docs/01-flow.md` |
| data shapes, validation, storage | `docs/02-model.md` |
| editor tab layout and UI copy | `docs/03-editor.md` |
| Trail/OpenCode adapters, context, prompts, validation pipeline | `docs/04-agent.md` |
| stack, repo layout, manifest, milestones, acceptance | `docs/05-build.md` |
| specs: workflow, index, coverage, active slice | `specs/README.md` |

If a fact changes, update its owning document; the others link to it, never copy it.

## Spec-driven work (lean)

- **`docs/` is truth, `specs/` is work.** Read `specs/README.md` for the rules, index and coverage map; start from the active spec.
- One spec per increment, written when the increment starts; later milestones are `pending` rows in the index only. Only one spec is `approved` or `doing` at a time.
- Specs link truth (`Covers`) and never restate it. Contract deltas and approach live in the spec; tasks are checked off while working; `Findings` is append-only.
- Before closing a spec, fold every durable fact into the owning doc in the same commit, set the spec `verified`, update the index/coverage. A verified spec is frozen history.
- Hard-to-reverse choices go to `docs/adr/NNNN-slug.md`; nothing else needs an ADR.
- Everything in specs is English, like the rest of the repository.

## Current state

M0 through M6 plus M9–M15 are complete and verified (`specs/0001-m0-spike.md` … `specs/0016-glossary-syntax-side-note.md`; 0008 is the live Codex check; M7 map and M8 editor practice were dropped and removed): the MVP, guide model selection, pluggable agent backends (OpenCode default + native Codex adapter, both verified live on Trackly), learning paths, explain-it-back, the lean file tour (`Lantern: Tour this file`), its prompt-only explanation enrichment, spaced review (`Review due`), deterministic entry-point chapters and the concept glossary + syntax side-note preset ship. The extension lives under `src/` + `webview/` (`npm run build`, `npm test`, `npm run typecheck`); schema is `src/shared/schema.ts`, shared model/backend metadata in `src/shared/model.ts` + `src/shared/backend.ts`, graph in `src/trail/graph.ts`, deterministic entry-point discovery in `src/trail/entryPoints.ts`, validator in `src/tours/validate.ts` (V1–V13), generation in `src/tours/generate.ts`, agent contract in `src/agent/agent.ts`, backends in `src/agent/backends.ts` + `OpenCodeAdapter.ts` + `CodexAdapter.ts`, model catalog in `src/agent/models.ts`, prompts/context in `src/agent/prompts*` (including `teachback.md`, `filetour.md`, `glossary.md`) + `src/agent/context.ts`, glossary validator/generator in `src/glossary/validate.ts` + `generate.ts`, learning path builder in `src/panel/learningPaths.ts`, teach-back, path, file-tour and review flows in `src/panel/guideSession.ts` and `LanternPanel.ts` (panel + active-file tracking + `tourFile` command in `src/extension.ts`), spaced-review schedule in `src/review/schedule.ts`, picker in `src/panel/modelPicker.ts`, storage in `src/storage/store.ts`, surfaces in `webview/src/`; `spikes/m0/` is throwaway and nothing in `src/` may import it. Deferred onboarding backlog (idiom translator, structured role tags, blast radius, contract tracker, module read order, Socratic hint ladder, per-stop notes — prose role/contract/why-separate in file-tour `why` shipped in M12; spaced review shipped in M13; deterministic entry-point discovery shipped in M14; concept glossary + syntax side-note shipped in M15) and the Copilot-style sidebar/design pass are recorded in `docs/05-build.md` Deliberately later. Next step: M6b Claude Code + Gemini CLI adapters stay pending until those CLIs are available; see `docs/05-build.md`.

## Conventions

- Repo at `~/Developer/lantern`, git. Real repos live in `~/Developer`.
- **Trail first, always, without exceptions** — even for a single read or a quick question. Start every task with `trail map` + `trail ask "<task>"`; if the graph is missing (`no graph`), run `trail build` once (the graph lives in git-ignored `graft/`), then repeat. Before opening files, use `trail grep "<literal>"` for exhaustive matches, `trail skeleton <file>` for a file's API and `trail callers <symbol>` for blast radius. Run `trail check` before commit/push. Running `trail build` may touch `.gitignore` and create `.ignore`: revert those if the task does not commit Trail tooling changes.
- Node 24 / npm; extension host bundled with esbuild; webview Vite + React + TypeScript; tests vitest.
- Tested external versions: VS Code 1.150.0, Trail 0.30.5, OpenCode 2.4.3 (macOS).