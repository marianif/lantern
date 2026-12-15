# Waymark — agent notes

## Language

- Code and everything machine-readable is **English**: identifiers, file and folder names, comments, docstrings, schema keys, JSON fields, test names, commands, commit messages.
- Product documentation (`PRODUCT.md`, `docs/`, `README.md`) is **English**.
- Student-facing UI copy is **Italian**. It is specified in `docs/03-editor.md` (labels) and `docs/01-flow.md` (errors), and implemented as-is in the extension and webview.
- Agent prompt instructions are English; agent-produced student content is Italian.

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

If a fact changes, update its owning document; the others link to it, never copy it.

## Current state

Docs only, no code yet. Next step: **M0 spike** (`docs/05-build.md`) — verify OpenCode `run --format json` events, session id and tool-permission behavior, and the Trail graph file path on Trackly. Record any correction in `docs/04-agent.md`.

## Conventions

- Repo at `~/Developer/waymark`, git. Real repos live in `~/Developer`.
- Trail is the default before grepping once code exists (`trail ask`, `trail map`, `trail skeleton`, `trail callers`). Trail is not initialized in this repo yet because it is docs-only: run `trail init` when implementation starts.
- Node 24 / npm; extension host bundled with esbuild; webview Vite + React + TypeScript; tests vitest.
- Tested external versions: VS Code 1.150.0, Trail 0.30.5, OpenCode 2.4.3 (macOS).