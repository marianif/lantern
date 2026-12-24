# Lantern — agent notes

## Language

**Everything we create is English.** Identifiers, file and folder names, comments, docstrings, schema keys, JSON fields, enum values, test names, commands, commit messages, product documentation, UI copy, error messages, prompt instructions and agent-generated student content. There is no Italian in the repository: the only Italian is the live conversation between the author and the agent.

## Human-readable first (always)

**Human-readable first: Lantern explains a codebase in human language first.** Chapters and guided reading come before flows, and flows come before entry points and files. Code is evidence and an edge-case reference, never the primary destination or primary action. Every surface, prompt, design study and new component puts the chapter/explanation first and keeps code reading one click away.

This is a product principle, not a one-spec preference: its product statement lives in `PRODUCT.md`, the owning docs apply it to their surfaces, and any new layout, prompt or component follows it. When a layout asks what comes first, the answer is the human explanation; code and files come last and stay one click away.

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
| plugins: lifecycle, registry, local manifest, page & surface rules | `docs/06-plugins.md` |
| UI system: surface ladder, shell geometry, components, themes | `docs/07-ui.md` |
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

The current product is **Lantern V2**, a local read-only desktop workbench in `app/` (Tauri 2.13 + React 19 + TypeScript + Vite + Monaco 0.58), not the legacy VS Code extension. Verified slices — V2.0–V2.2c, Overview V3–V3.3, the Git area, Change entry v2, System journey compass & area card, Agent reading entry & generation and Syllabus & guided tour — are indexed in `specs/README.md`; stack, repo layout, milestones and verification live in `docs/05-build.md` (one fact, one file). Specs 0038–0040 record the current shell pass (navigation history with sidebar `← Back`, chapter-first area card, Inspector and scoped Ask removed with an Agent-only toggleable and resizable right dock), window zoom and the Reicon icon set; their verification status lives in `specs/README.md`, never copied here. Specs 0041–0042 added the plugin registry, Plugins & Marketplace page and the extension host process; spec 0043 modernizes the whole workbench UI with layered surfaces, one-card rail + sidebar, sentence-case labels and dark/light parity (truth: `docs/07-ui.md`). Spec 0044 makes Coverage & syllabus a standalone top-rail section with its own sidebar and scopes Back/history to the selected rail item (truth: `docs/01-flow.md` §3/§6, `docs/06-plugins.md`, `docs/07-ui.md`). Legacy M0–M20 VS Code extension code remains in `src/` + `webview/` as history kept in verified specs 0001–0022 and is not extended (`0009` Claude Code/Gemini CLI adapters pending, `0019` onboarding dropped; `spikes/m0/` is throwaway and nothing in `src/` may import it). Test target is Story Room (`~/Developer/storyroom`), not Trackly. Spec 0045 makes reading runs resilient — inactivity timeout with ceiling, automatic single repair, per-repo checkpoint with resume/start over, poll retries and Save again (truth: `docs/01-flow.md`, `docs/02-model.md`, `docs/04-agent.md`). Spec 0046 keeps agent sessions warm (readings + change narration), memoizes digest/models, persists change narration and records prompt version, digest hash and usage on readings (truth: `docs/02-model.md`, `docs/04-agent.md`, `docs/01-flow.md`). Spec 0047 moves heavy Tauri commands off the main thread, caches change sets, batches agent streaming and defers hidden-dock Agent sessions (truth: `docs/02-model.md`, `docs/04-agent.md`, `docs/01-flow.md`). Spec 0048 closes the review follow-ups from 0045–0047 (checkpoint lifecycle, session cleanup, cancel/start races, UI guards; truth: `docs/02-model.md`, `docs/01-flow.md`). Spec 0049 makes the remaining LSP and state-backed Agent session commands async (shared Arc manager handles; truth: `docs/04-agent.md`). Spec 0050 sends a compact projection of the code-map graph over IPC and caches parsed graphs by wiring file signature (truth: `docs/02-model.md`). Spec 0051 refreshes readings incrementally: per-area graph fingerprints, incremental prompt and validated merge of changed areas with unchanged prose/chapters (truth: `docs/02-model.md`, `docs/04-agent.md`, `docs/01-flow.md`). Spec 0052 adds sandboxed UI plugin surfaces: a local `ui` manifest entry served from a token-scoped plugin protocol with strict CSP, embedded as an isolated `iframe` in the stage with a minimal postMessage bridge (truth: `docs/06-plugins.md`). Spec 0053 adds real plugin capabilities: declared `capabilities` for quotaed storage and a user-granted workspace folder (read/write), host bridge methods, a leak-guarded workspace read/write API, a tokenized read-only `lantern-asset` protocol for sandboxed HTML previews, Plugin access UI with revoke, and uninstall cleanup (truth: `docs/06-plugins.md`). Spec 0054 adds the plugin agent context bridge: `capabilities.agent` lets a UI plugin attach a labeled selection to the native Agent composer (`agent.attachContext`/`agent.clearContext`), opening/focusing the dock, carrying a bounded context block in the prompt, and clearing the plugin chip on request or unmount; the agent remains read-only (truth: `docs/06-plugins.md`). Spec 0055 adds plugin skills and scoped Agent chats: `SKILL.md` files declared in the manifest, validated and injected as a bounded preamble only into a plugin-scoped conversation with its own persisted thread, scope chip and visible skill bar/chip, and explicit error states when unreadable (truth: `docs/06-plugins.md`). Spec 0056 adds scoped agent writes: only a plugin-scoped chat with both a workspace-write capability and a read/write user grant can edit files, through ACP edit/external-directory permission asks resolved against canonical granted roots (all other edits, repository writes, shell/web/subagent remain denied); grants are cleared on scope change and the host adds a writable-workspace prompt note (truth: `docs/06-plugins.md`). Spec 0057 adds the Flow canvas reference plugin in `plugins/flow-canvas/` (infinite artifact canvas, wireframe/design workflow, element selection and inspector text editing, Send to Agent context, links, workspace project + revisions, restore/reload, skill guidance) built only on the public plugin contract (truth: `docs/08-flow-canvas. Spec 0058 adds scoped Agent conversation history (History popover, New preserves/Clear removes, reopen + `session/load` resume with fallback, legacy migration, 100-entry cap) and the OpenCode Commands & skills `/` palette driven by ACP `available_commands_update` with raw `/name args` command turns (`@` stays context-only; provider `session/delete` best-effort). Truth: `docs/04-agent.md`, `docs/06-plugins.md`; spec `specs/0058-agent-history-commands.md`.md`).

## Conventions

- Repo at `~/Developer/lantern`, git. Real repos live in `~/Developer`.
- **Trail first, always, without exceptions** — even for a single read or a quick question. Start every task with `trail map` + `trail ask "<task>"`; if the graph is missing (`no graph`), run `trail build` once (the graph lives in git-ignored `graft/`), then repeat. Before opening files, use `trail grep "<literal>"` for exhaustive matches, `trail skeleton <file>` for a file's API and `trail callers <symbol>` for blast radius. Run `trail check` before commit/push. Running `trail build` may touch `.gitignore` and create `.ignore`: revert those if the task does not commit Trail tooling changes.
- Node 24 / npm; V2 app is Tauri 2.13 + React 19 + TypeScript + Vite with Vitest model tests; icons come from the pinned `reicon-react` package through the single `app/src/components/Icon.tsx` adapter (no icon CDN). Legacy extension (`src/` + `webview/`, esbuild + Vitest) is kept as history.
- UI changes follow `docs/07-ui.md`: tone ladder + tokens in `app/src/styles.css`, rounded panels on the frame, sentence-case labels, no gradients/glass/coloured left borders, dark and light parity.
- Tested external versions: Trail 0.30.5, OpenCode 2.4.3 (macOS); legacy extension tested on VS Code 1.150.0.