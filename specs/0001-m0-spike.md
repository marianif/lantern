# 0001 — M0 spike

Status: verified
Milestone: M0
Covers: `docs/04-agent.md` (TrailAdapter, OpenCodeAdapter), `docs/05-build.md` (Milestones M0), `docs/02-model.md` (Graph facts)
Next step: done; next increment is 0002 (pending until M1 starts).

## Goal

De-risk the two external contracts before writing any extension code: prove that the local OpenCode CLI can act as a headless JSON generator and answerer under our constraints, and that the Trail graph on Trackly supports a real 3–10 stop tour that passes validation.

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

Two corrections were required by the probes and folded into the docs:

- **OpenCode `--format json` delivers complete text parts, not token deltas**; the MVP guide pane shows a waiting indicator and renders the answer whole. `PRODUCT.md`, `docs/01-flow.md`, `docs/03-editor.md`, `docs/05-build.md` updated accordingly.
- **OpenCode tools are available and may be used** by the default agent; the offered slice is starting context, not a whitelist. Validation V1 checks against the full graph snapshot (`docs/02-model.md`), and `docs/04-agent.md` records tools, event schema and the rejected no-tools profile. Also added failure class `agent-error` and corrected V4 line counting for Trail's trailing-newline span.

## Approach

- Work in `~/Developer/lantern/spikes/m0/` with plain Node 24 scripts (no dependencies unless unavoidable); nothing from `spikes/` is imported by `src/`.
- Target repo: `~/Developer/trackly-expense-tracker` (Trail graph observed: 3,369 nodes, 6,047 edges). Re-check counts at T1 and record them.
- Keep evidence small and sanitized in `spikes/m0/evidence/` (event samples, timing table, node ids); no full transcripts committed.
- Run every OpenCode probe with `cwd` set to Trackly so the test matches the real invocation.

## Tasks

- [x] T1 — Trail baseline: run `trail status`, `trail map --json --no-refresh`, `trail ask "how is an expense saved" --json --no-refresh -n 8` on Trackly; record shapes, counts, and the exact `wiring.json` path; confirm span regexes (`Lx-Ly`) and file line bounds.
- [x] T2 — OpenCode JSON mode: one tiny self-contained prompt asking for JSON only (`{"ok":true}` or similar); capture the full event stream: event types, delta field names, session id, completion, stderr, exit code.
- [x] T3 — Delivery and permissions: test a long prompt (≥ 8k chars) via argument vs stdin; confirm the agent does not block on tool approval when told to use only the supplied context; if it does, test a dedicated no-tools/read-only agent profile (e.g. `--agent`) and document the exact setup; never pass `--auto` blindly.
- [x] T4 — Sessions, streaming, timing, abort: continue the T2 session with `--session <id>` and verify context continuity; measure time-to-first-text and total for ask-sized, proposal-sized (~24k chars) and tour-sized (~32k chars) prompts on the default model; kill a run mid-stream and verify no orphan process remains.
- [x] T5 — Slice prototype: script loads `wiring.json`, builds the compact node lines and the 3-edge tour slice from a real seed in Trackly (cap 200 nodes, excerpts ≤ 80 lines for top 12 symbols); report total chars against the 32k budget; same for the proposal context against 24k.
- [x] T6 — One validated tour: feed the slice to OpenCode with the tour prompt draft and validate the returned draft against V1–V6 (node membership, uniqueness, 3–10 stops, real file/span, first stop, relation honesty with `calls`/`references`); record stops, relations, conceptual-jump count; confirm at least one traversable flow exists and note any gap in the graph.
- [x] T7 — Fold back: update `docs/04-agent.md` (and `docs/02-model.md` Graph facts if needed) with confirmed facts; add an ADR if required; set this spec `verified`; update the index and coverage in `specs/README.md`.

## Verification

- Every probe has the exact command and a short observed result recorded in Findings (event sample shape, session id observed, exit code, latency numbers in a small table).
- `opencode run --format json` yields parseable output and a usable session id; a follow-up with `--session <id>` works; abort leaves no orphan process.
- No tool-permission block on a self-contained prompt, or a documented dedicated profile that avoids it.
- One real Trackly flow produces a draft with 3–10 stops; every stop passes V1–V5 and V6; at least one real `calls`/`references` edge is used; conceptual jumps are declared with notes.
- Context sizes reported and within, or explicitly over, the budgets in `docs/04-agent.md`.
- `docs/04-agent.md` reflects what was actually observed; `spikes/m0/` code is not imported by `src/` (there is no `src/` yet).
- `git status` clean after the fold-back commit; this spec is `verified` and the index no longer lists it as draft.

## Findings

Evidence lives in `spikes/m0/evidence/`; probe scripts in `spikes/m0/*.mjs`. Target repo `~/Developer/trackly-expense-tracker` (read-only; no `trail build` or `trail init` was run).

### T1 — Trail baseline (Trail 0.30.5)

- `trail status --json` → `{"codeMap":{"nodes":3369,"inSync":true},"learnings":{"repo":4,"branches":0,"personal":0},"workspace":null,"week":{"savedTokens":0}}`.
- Graph file: `~/Developer/trackly-expense-tracker/.trail/cache/.graph/wiring.json`, 2,949,640 bytes, sha256 first 16 = `7c6e1052fff45890` (matches the `graphStamp` formula). `meta.nodeCount` 3,369, `meta.edgeCount` 6,047, languages `bash, javascript, swift, tsx, typescript`.
- `trail map --json --no-refresh` keys: `totals, dirs, scopes, hotspots, dropped, saved`; `totals = {files:329, symbols:3040, edges:6047, languages:[javascript,swift,tsx,typescript]}` (map totals omit `bash`), 5 scopes.
- `trail ask "how is an expense saved" --json --no-refresh -n 8` keys: `query, mode, hits, scopes, coverage, coverageStrong, notesChecked`; `mode` is `"lexical"`; 8 hits, each `{kind,title,pointer,snippet,score,scope}`; `pointer` format is `path:Lstart-Lend` (e.g. `website-next/app/(blog)/personal-expense-tracker/page.tsx:L37-L139`), not a node id → resolve by `(path, span)`. The top 3 hits are marketing/blog pages with degree 0 in the flow graph; `useAddExpense` (7th) and `NewExpenseRoute` (8th) are more useful starts. Seed list must be down-ranked by graph degree.
- Nodes: 3,369; kinds `function` 1068, `interface` 621, `type` 592, `method` 508, `file` 329, `class` 174, `struct` 59, `enum` 11, `module` 7. Edges: `contains` 3036, `calls` 1425, `imports` 1405, `extends` 165, `references` 10, `implements` 6; confidence `extracted` 5759, `inferred` 288. All 3369 summaries `pending` (no `--deep`).
- Span check: 3,369/3,369 match `^L(\d+)-L?(\d+)$`; 0 missing files; 0 bad ranges. Counting lines as `text.split('\n').length`, every span is in bounds; counting real content lines (stripping the trailing newline) reported 329 "out of range", exactly the `file` nodes: Trail counts the empty segment after the trailing newline as a line. V4 in `docs/02-model.md` now uses `text.split('\n').length`; renderers should tolerate the phantom last empty line.

### T2 — OpenCode JSON mode (OpenCode 2.4.3)

- Command: `opencode run --format json --title "Lantern M0 probe" "Return only ... {\"ok\":true}"`, cwd Trackly. Exit 0, stderr empty, 5,124 ms, first stdout byte 4,885 ms.
- Output is NDJSON: 3 lines with `type` `step_start`, `text`, `step_finish`. Every line has top-level `timestamp`, `sessionID` (`ses_d8533eddaffeIQYxpsxGqTNZOb`), `part`; `step_finish.part` has `tokens` (`input` 24677, `output` 7, `reasoning` 21) and `cost`.
- `text` carries the **complete** text of a part (`part.text = "{\"ok\":true}"`), not a delta. No token-level streaming.

### T3 — Delivery, permissions, tools

- Argument delivery: 10,979-char prompt worked, exit 0, 5,605 ms, output `{"marker":"M0-9K2P","ok":true}`, no tool events.
- Stdin delivery: prompt written to stdin with no message argument worked (4,353 ms short probe; 20,643-char tour prompt and 6,769-char probe also worked). Prefer stdin for the extension.
- Default agent (`build`) permissions from `opencode debug agents`: `{action:"*", resource:"*", effect:"allow"}`. In T6 the agent used two `execute` tool calls (`trail --version && trail status`; a loop of `trail callers ...`) despite a prompt saying "use only the provided listing"; both completed without approval or block. Prompt instruction alone does not disable tools.
- Dedicated no-tools probe: `spikes/m0/lantern-probe-agent.json` defines agent `lantern-probe` with `permission: {"*":"deny"}`. It is only loaded with `--standalone` + `OPENCODE_CONFIG=...` (the background service ignores `OPENCODE_CONFIG`). Standalone without an explicit `--model` fell back to a free model and returned an `error` event `provider.free-limit` (HTTP 429). With `--model opencode-go/deepseek-v4.1-flash` the profile suppressed tools (zero `tool_use`; answered `{"tools":"unavailable"}`), but on the tour prompt the model emitted raw DSML tool-call markup as text (`<｜DSML｜ calls>...`) and no JSON. Rejected for the MVP. Standing caveat: tool use is accepted, validation uses the full graph snapshot, no `--auto` is passed.

### T4 — Sessions, streaming, timing, abort

- Session continuity: `opencode run --format json --session ses_d8533eddaffeIQYxpsxGqTNZOb "What exact JSON object did I ask ...?"` returned the same `sessionID` and the remembered text `{"ok":true}` in 1,293 ms.
- Streaming shape: a 130-word prose answer (740 chars) produced one `text` event of 740 chars; stdout chunks: `step_start` at 2,777 ms, `text` at 9,843 ms, `step_finish` at 9,884 ms. Total 9,895 ms. No incremental tokens; "first byte" is `step_start`, not answer text.
- Representative timing (small JSON output, default model/background service; high variance between runs):

| Prompt | Chars | Run A elapsed | Run B elapsed | B first stdout byte | B tokens in/out |
|---|---|---|---|---|---|
| ask-shaped | 15,940 | 51,923 ms | 21,725 ms | 4,213 ms | 28,942 / 11 |
| proposal-shaped | 24,063 | 25,593 ms | 17,038 ms | 2,613 ms | 6,283 / 11 |
| tour-shaped | 32,131 | 26,215 ms | 11,538 ms | 2,327 ms | 8,503 / 11 |

- Abort: spawned a long-answer run, sent SIGTERM on first stdout byte (2,566 ms), process closed at 3,610 ms (exit code 143), 304 bytes emitted (`step_start` only); `pgrep -fl "Lantern M0 abort probe"` returned nothing after 1 s. No orphan process.
- Timeout constants in `docs/04-agent.md` updated: ask is 120 s total, no first-token timeout (the CLI has no first-token event).

### T5 — Context prototype

- Proposal context: 23,459 chars (budget 24,000) — 30 hubs, 40 entrypoints, 40 model-ish nodes, 8 ask hits.
- Tour slice for seed `src/store/trackly.tsx#useTrackly`: 43 nodes (all reached within 3 hops), 19,222 chars (budget 32,000), 3 model-ish nodes, 12 source excerpts. Seed `addExpenseThunk`: 39 nodes, 18,537 chars. Seed `useAddExpense`: 22 nodes, 14,981 chars, 0 model-ish nodes, mostly unrelated prototype JS. The three blog-page ask seeds have degree 0 and produce a 1-node slice. `useTrackly` is the best-connected start for the expense flow: it is the action surface whose `addExpense` closure dispatches `addExpenseThunk` (trail edge `useTrackly → addExpenseThunk calls`; `addExpenseThunk → moveWallet calls`).
- Graph coverage gap: `addExpenseThunk` also calls `getRepo().insertExpense(...)` and dispatches `addExpense`; the graph only has `addExpenseThunk → moveWallet`. `CaptureScreen.save` has no edge to `addExpenseThunk`. Conceptual jumps with notes are required for those links.

### T6 — One validated tour

- Command: tour prompt (20,643 chars, stdin), `opencode run --format json --title "Lantern M0 tour generation"`, cwd Trackly; default `build` agent, default model. Elapsed 50,247 ms; events: `step_start, tool_use, step_finish, step_start, tool_use, step_finish, step_start, text, step_finish`; session `ses_d852dd40dffem57MguntEqAncM`; 2 `execute` tool calls (`trail status`, `trail callers ...`), status `completed`; raw text 5,418 chars.
- Draft: title `How an expense is added and saved`; 8 stops, all real nodes and all inside the offered slice: `useTrackly → addExpenseThunk → moveWallet → updateExpenseThunk → markRecurringPaidThunk → chargeExpense → settleDueRecurringThunk → StoreRecurringSettle`.
- Validation: V1–V5 pass (0 invalid ids, 0 duplicates, 8 within 3–10, all files/spans in bounds, first relation null); V6 pass — 6 structural edges (3 `calls`, 3 `called_by`) and 1 declared conceptual jump with a note. Relations by transition (stop index → index): 0→1 `calls`, 1→2 `calls`, 2→3 `called_by`, 3→4 `conceptual` with note, 4→5 `calls`, 5→6 `called_by`, 6→7 `called_by`. No relation was normalized.
- V8 failure: the last stop carried a `question` (4 errors: invalid options/length/correctIndex/explanation because options was empty, and last-stop rule). V7/V8 text limits otherwise pass. One repair retry is expected to fix this; repair was not run in M0 (M3 owns it). The draft is syntactically valid JSON and shows the model can produce the TourDraft shape from the slice.
- Quality note: from stop 4 the route drifts from "expense added and saved" into recurring charges (`markRecurringPaidThunk → chargeExpense → settleDueRecurringThunk → StoreRecurringSettle`). It is a traversable, valid route through real code, but M3 needs a tighter flow prompt (or a validator/refinement pass) to keep the tour on the chosen goal. Stop 1→2 and 2→3 (`useTrackly → addExpenseThunk → moveWallet`) are the strongest part.
- T6b no-tools rerun (standalone profile, explicit model): 7,253 ms, events `step_start, text, step_finish`, 0 tool events, 346 chars of raw DSML markup, no JSON extracted → confirmed the profile is not usable for tour generation with this model. Standalone session follow-up with `--session` worked (`same sessionID`, returned `{"first":"src/store/trackly.tsx#useTrackly"}`, 5,908 ms).

### T7 — Fold-back

- `docs/04-agent.md`: Trail JSON shapes and `ask` pointer resolution; verified OpenCode transport (stdin, NDJSON event schema, session, abort), no token streaming, tools available/rejected no-tools profile, updated adapter interface, updated context/prompt wording, `agent-error`, timeout constants.
- `docs/02-model.md`: V1 against full graph snapshot; V4 trailing-newline line counting; graph facts for Trackly.
- `docs/01-flow.md`: F4 waiting/complete answer, `agent-error` row; `docs/03-editor.md`: waiting indicator and copy, no-streaming wording; `docs/05-build.md`: M4/acceptance/deferred; `PRODUCT.md`: answer wording and target.
- No ADR needed: the transport choice follows the existing A-tab-not-a-fork / local-first constraints and is recorded in `docs/04-agent.md`. `spikes/m0/` is not imported by `src/`.