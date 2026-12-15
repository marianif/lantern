# 0001 — M0 spike

Status: draft
Milestone: M0
Covers: `docs/04-agent.md` (TrailAdapter, OpenCodeAdapter), `docs/05-build.md` (Milestones M0), `docs/02-model.md` (Graph facts)
Next step: approve this spec, then run T1–T7 in `spikes/m0/`.

## Goal

De-risk the two external contracts before writing any extension code: prove that the local OpenCode CLI can act as a headless JSON generator and streaming answerer under our constraints, and that the Trail graph on Trackly supports a real 3–10 stop tour that passes validation.

## Scope

- Probe `opencode run --format json` on the student's local OpenCode (v2.4.3): event shape, session id, prompt delivery, tool-permission behavior, latency on the configured default model, clean abort.
- Probe Trail 0.30.5 on Trackly: `trail status/map/ask --json` output shape, `wiring.json` snapshot, span parsing, one real flow resolved into 3–10 stops, relation honesty.
- Prototype the proposal context and tour-slice builders with a throwaway script to measure char sizes against the budgets in `docs/04-agent.md` (≤ 24k and ≤ 32k chars).
- Fold verified facts back into `docs/04-agent.md` and `docs/02-model.md` (Graph facts) if anything differs.

## Out of scope

- Extension scaffold, VS Code APIs, webview, UI.
- Production zod schemas, storage, real context builders (M2–M4).
- Final prompt tuning beyond what the probes need.
- Any change to Trackly: read-only against its repo and graph. Do not run `trail build`, `trail init`, or any write command in Trackly.
- Changing product truth (`PRODUCT.md`, `docs/01-flow.md`, `docs/03-editor.md`) in this slice.

## Contract delta

None expected. Corrections to the transport notes, event schema, flags or graph facts discovered here are written under Findings and folded into the owning docs at T7. If the probes force a hard-to-reverse choice (e.g. a dedicated OpenCode agent profile), add `docs/adr/0001-*.md`.

## Approach

- Work in `~/Developer/lantern/spikes/m0/` with plain Node 24 scripts (no dependencies unless unavoidable); nothing from `spikes/` is imported by `src/`.
- Target repo: `~/Developer/trackly-expense-tracker` (Trail graph observed: 3,369 nodes, 6,047 edges). Re-check counts at T1 and record them.
- Keep evidence small and sanitized in `spikes/m0/evidence/` (event samples, timing table, node ids); no full transcripts committed.
- Run every OpenCode probe with `cwd` set to Trackly so the test matches the real invocation.

## Tasks

- [ ] T1 — Trail baseline: run `trail status`, `trail map --json --no-refresh`, `trail ask "how is an expense saved" --json --no-refresh -n 8` on Trackly; record shapes, counts, and the exact `wiring.json` path; confirm span regexes (`Lx-Ly`) and file line bounds.
- [ ] T2 — OpenCode JSON mode: one tiny self-contained prompt asking for JSON only (`{"ok":true}` or similar); capture the full event stream: event types, delta field names, session id, completion, stderr, exit code.
- [ ] T3 — Delivery and permissions: test a long prompt (≥ 8k chars) via argument vs stdin; confirm the agent does not block on tool approval when told to use only the supplied context; if it does, test a dedicated no-tools/read-only agent profile (e.g. `--agent`) and document the exact setup; never pass `--auto` blindly.
- [ ] T4 — Sessions, streaming, timing, abort: continue the T2 session with `--session <id>` and verify context continuity; measure time-to-first-text and total for ask-sized, proposal-sized (~24k chars) and tour-sized (~32k chars) prompts on the default model; kill a run mid-stream and verify no orphan process remains.
- [ ] T5 — Slice prototype: script loads `wiring.json`, builds the compact node lines and the 3-edge tour slice from a real seed in Trackly (cap 200 nodes, excerpts ≤ 80 lines for top 12 symbols); report total chars against the 32k budget; same for the proposal context against 24k.
- [ ] T6 — One validated tour: feed the slice to OpenCode with the tour prompt draft and validate the returned draft against V1–V6 (node membership, uniqueness, 3–10 stops, real file/span, first stop, relation honesty with `calls`/`references`); record stops, relations, conceptual-jump count; confirm at least one traversable flow exists and note any gap in the graph.
- [ ] T7 — Fold back: update `docs/04-agent.md` (and `docs/02-model.md` Graph facts if needed) with confirmed facts; add an ADR if required; set this spec `verified`; update the index and coverage in `specs/README.md`.

## Verification

- Every probe has the exact command and a short observed result recorded in Findings (event sample shape, session id observed, exit code, latency numbers in a small table).
- `opencode run --format json` yields parseable output and a usable session id; a follow-up with `--session <id>` works; abort leaves no orphan process.
- No tool-permission block on a self-contained prompt, or a documented dedicated profile that avoids it.
- One real Trackly flow produces a draft with 3–10 stops; every stop passes V1–V5 and V6; at least one real `calls`/`references` edge is used; conceptual jumps are declared with notes.
- Context sizes reported and within, or explicitly over, the budgets in `docs/04-agent.md`.
- `docs/04-agent.md` reflects what was actually observed; `spikes/m0/` code is not imported by `src/` (there is no `src/` yet).
- `git status` clean after the fold-back commit; this spec is `verified` and the index no longer lists it as draft.

## Findings

Append-only while `doing`.

- (append as work proceeds)