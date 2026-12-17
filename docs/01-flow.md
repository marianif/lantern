# 01 — Flow

> **Answers:** who does what, in which order, with which states and errors.
> **Does not answer:** product scope (`PRODUCT.md`), data shapes (`docs/02-model.md`), layouts (`docs/03-editor.md`), agent contracts (`docs/04-agent.md`).
> **Backed by:** `docs/02-model.md` for the entities named here; the surface copy is in `docs/03-editor.md`.

## Actors

- **Student** — one person, VS Code open on the repository.
- **Lantern companion / editor tab** — the secondary-sidebar companion (primary surface, paired with the native editor code stage) and the optional wide editor tab, backed by one shared extension-host controller per workspace folder.
- **Trail** — local CLI and graph, the engine.
- **Agent backend** — a local CLI/agent configured by the student: **OpenCode** (default; exposes a model catalog) or **Codex CLI** (native backend; model entered manually). Selected in settings `lantern.backend` or via `Lantern: Select guide backend`.

## Surface states

```
checking ──► indexing (optional) ──► proposing ──► choosing ──► generating ──► touring ──► asking
   │              │                      │                         │              │
   └── error ◄────┴──────────────────────┴─────────────────────────┴──────────────┘ (recover actions)
```

- `checking`: resolve the repo root, run `trail status`, load the graph.
- `indexing`: the student asked to run `trail build`; on success back to `checking`.
- `proposing`: build the graph context and call the agent for flow proposals.
- `choosing`: show proposals, deterministic entry-point chapters, learning paths, spaced-review row when due, free-text goal and recent tours.
- `generating`: the agent plans a tour for the chosen flow, goal or file; validation and enrichment.
- `path`: learning path overview (ordered flows, completion from tour progress).
- `touring`: companion with stop plate and `Stop` / `Glossary` / `Ask` tabs (no timeline; navigation via `Back`/`Next` and guide links); the sidebar target uses the native editor as the code stage, the wide tab adds the webview code stage; also hosts the ephemeral `Review due` mini-tour.
- `asking`: an ask is waiting for its answer in the `Ask` tab. It is a substate of `touring`: the thread shows the thinking indicator, the composer stays pinned with `Stop`, a second concurrent ask is disabled.
- `error`: a recoverable surface with one primary action (see Errors).

One shared controller per workspace folder. Running `Lantern: Open guide` again focuses the existing companion; `Lantern: Open in editor tab` opens or reveals the wide tab over the same session.

## F0 — Open the guide

1. The student opens Lantern from **`Lantern: Open guide`** in the command palette, the book icon on the **right side of the title bar** (near the Update/layout controls), the **status bar item** `$(book) Lantern` on the right, or the secondary-sidebar container once open. The secondary-sidebar companion opens/focuses on the right; the native editor is its code stage. **`Lantern: Open in editor tab`** opens the wide editor-tab variant.
2. No workspace folder → error surface `Open a project folder to use Lantern.`
3. Repo root = the workspace folder. In a multi-root workspace, a Quick Pick lists the folders (those containing `.trail` first).
4. Lantern resolves `trail` (setting `lantern.trailPath`, else login-shell PATH) and runs `trail status <root> --json`.
   - No graph → `graph-missing` surface with primary action `Build with Trail`. It runs `trail build <root>` showing `Building the code map…`; on success continue to step 5, on failure show `build-failed`.
   - Graph present → step 5.
5. Enter `proposing` (F1).

## F1 — Choose a flow

1. In `proposing`, the extension reads a cached proposal set if the graph stamp matches; otherwise it builds the proposal context and calls the agent (`docs/04-agent.md`).
2. Ready → `choosing`:
   - heading `Choose a path`; header controls `Guide: {Backend} · {model}`, `Change backend`, `Regenerate` (ignores cache);
   - active-file ticket when the active workspace file (the last editor focused in this repo) has at least 3 symbol nodes in the graph: `Active file`, file path, `Start with the file you are reading.`, primary `Start` → F10; it refreshes when the student switches editor;
   - when at least one review question is due, a row with count, `Review due`, `{n} missed question(s) from past tours` and button `Review due` (F11);
   - `Flows` ledger with `Proposed by {backend}`: 3–5 indexed flows (title, goal one-liner, `Starts at <file>`, `Start`); first flow featured; no stop chain or recommendation badge;
   - `Start a learning path` with `Walk {n} flows in order, then explain them back.` when at least 2 flows exist (F8);
   - secondary starting points: `Or start from` tabs in the sidebar (`Entry points`, `Learning paths`, `Describe a goal`, `Recent tours`) or a second column in the wide tab:
     - `Entry points` when deterministic discovery finds chapters: helper `Chosen by Trail, not the agent`, up to 4 rows (name, reason, `{path}:{span}`, `Start`); clicking one starts a tour from that node with the flow `Start at {name}` (F12);
     - `Learning paths` cards with title, `{n} steps`, `{completed} of {n} steps done · {goal}`, `Open path` (F8);
     - `Describe a goal`: label `Or describe what you want to understand…`, placeholder `e.g. How is an expense saved?`, `Generate tour`;
     - `Recent tours` rows with title, `Stop {i} of {n}`, `Continue` when recent tours exist;
   - when flows are empty but entry points exist, the fallback shows the calm note `No flows were proposed for this repository. Entry points come straight from the code map.` with entry rows directly (no flow cards or learning-path CTA);
   - minimal choosing (flows present, no active file, nothing due, no entry points, paths or recent tours) shows the flow ledger, four quiet empty rows and the `Describe a goal` section.
3. Clicking a flow → F2 with `goalSource: "proposal"`.
4. Submitting free text → F2 with `goalSource: "student"`; the agent builds the tour from that goal directly (no proposal cards).
5. Clicking a recent tour → `touring` at its saved stop (F6).
6. No usable proposals after the repair retry → if deterministic entry-point chapters exist, `choosing` is shown with an empty flow list and the chapter cards (no error surface); otherwise error surface `The agent did not produce any valid paths.` actions `Retry`, `Describe a goal yourself` (F12).

## F2 — Generate the tour

1. Enter `generating` (`Building the route…`, chosen flow title, free-text goal or file path, `Cancel`).
2. The extension builds the bounded graph slice for the flow or goal, calls the agent for a tour draft, validates and enriches it (`docs/02-model.md`, `docs/04-agent.md`).
3. On success: persist the tour, set it as current, enter `touring` at stop 0.
4. Invalid draft: one repair retry; still invalid → `tour-invalid` surface with `Retry`, `Choose another flow`.
5. `Cancel` aborts the process and returns to `choosing` (or to `touring` if a tour was already open).

## F3 — Walk the tour

1. The companion stop plate shows `{i} / {n}`, `Stop {i} of {n}`, stop title, flow title, `Guide: {Backend} · {model}`, `lines {a}–{b} · Read-only · Lantern never edits your files`, progress rail and the `Guide actions` menu (`Change backend`, `Change model`, `Choose another flow`). The wide tab additionally shows the webview code stage strip with the same stop counts.
2. There is no timeline strip: the tour is walked with `Back` / `Next` (and Alt+Left / Alt+Right when the surface has focus), one stop at a time. Direct jumps remain available from guide links (previous stop title, tour-stop neighbors). Progress marks visited stops.
3. Code stage shows the current stop's symbol source at its real file lines, read-only, with line numbers and the span highlighted:
   - **sidebar target:** the native VS Code editor is the code stage. The extension opens the stop file, selects/highlights the span with a decoration (selection background, 3px left gutter bar, overview-ruler tick) and reveals it without stealing focus from the companion. No Lantern-drawn strip or footer is placed inside the native editor. Clicking a `path:line` opens that file/line in the native editor and shows `Reference · {path}:{line}` + `Back to stop` in the companion.
   - **wide tab:** the webview code stage shows breadcrumb + `Read-only` pill, path, `Show more context` / `Show less context`, `Open in file` (opens the native editor with the span range selected and focused; the tab stays open), a stop strip with `{i} / {n}`, stop name and `lines {a}–{b}`, code window (default 8 lines before/after, `⋯ {n} lines` for omitted regions), and footer `Lantern never edits your files`.
4. The companion guide is split into tabs `Stop`, `Glossary` and `Ask` (review: `Stop` and `Ask`). The Stop tab shows:
   - `Why we are here`: stop title + `why`;
   - `Where we came from`: relation badge + previous stop title (a link to that stop), or `Start of the route` on stop 1; when the relation is `conceptual`, the `jumpNote`;
   - `Who calls it` and `What it calls`: neighbor lists derived from the graph. A neighbor that is a stop of this tour jumps to it; any other neighbor opens in the native editor at its span. Lists show up to 6 items, the rest behind `and {n} more`.
   - When a question is active, the Stop tab shows the question block instead of the sections above.
5. Moving forward from stop `i` to stop `i+1` with `Next`:
   - If stop `i` has an unanswered `question`: show the question block in the Stop tab (`Where do we go next?`, one radiogroup option per answer with keycaps, `Skip question`); the footer forward button is disabled with the screen-reader hint `Answer or skip the question to continue.`.
     - Selecting an option records the answer and reveals `Correct` or `Not quite`, marks the correct option, shows the explanation and turns the footer action into `Continue` (focus moves there). `Continue` advances to stop `i+1`.
     - `Skip question` advances immediately without feedback; the question counts as skipped.
   - Otherwise advance immediately.
   - Answers and skips are stored in `TourProgress.answers` (`docs/02-model.md`).
6. On the last stop the forward button reads `Finish tour` and goes to F5. There is no question on the last stop.
7. Current stop, visited stops and answers are persisted per tour after every change. A new stop or tour resets the active tab to `Stop` and clears any open reference bar.

## F4 — Ask about the current stop

1. The `Ask` tab always shows the thread and a composer pinned above the footer (`Ask the guide…` label, placeholder `Ask something about this stop…`, button `Send`, helper `Enter to send · Shift+Enter for a new line`, plus the quick preset button `Explain this syntax` before the input, disabled while an ask is pending). Clicking the preset sends the built-in question `Explain the syntax used in this stop, separately from the architecture.` through the normal ask flow (it appears as a `You` message). After sending, `Send` becomes `Stop` and the pane shows the waiting indicator `The guide is thinking…`; a second ask is disabled until the first ends or is stopped. Answers are labelled `Guide` and the student's messages `You`.
2. Request context: tour title and goal, stop list titles, current stop details, full source excerpt of the current symbol (capped, `docs/04-agent.md`), relation and neighbors, the student's question. The request continues the tour's `agentSession` only when the active backend matches the session's backend and the backend supports sessions; otherwise a new session starts and the previous exchange on the current stop is included in the context. The stored `agentSession` is replaced with the new backend/session id and saved.
3. The answer arrives as one sanitized Markdown block — the CLI delivers each text part complete, not as token deltas (`docs/04-agent.md`) — and is anchored to the stop it was asked on. `path:line` references in the answer become links that open the native editor at that position. An empty answer shows `The guide returned an empty answer.`.
4. Messages stay in memory for the session (not persisted). Switching stop changes the anchor for new messages; old messages keep the stop title they were asked on.
5. Error or timeout → inline message `The guide is not responding.` with `Retry`; the tour and its progress stay intact. An agent error event shows `The guide could not complete the request.` with the error message in muted text and `Retry`. A missing backend binary shows `The guide is not installed or not on PATH.`.

## F5 — Finish

`Tour complete` with tour title, stop count and, when the tour is a step of a learning path, a line `Learning path · Step {i} of {n}: {title}` plus `Continue path`. Actions:

- `Start over` → stop 0, same tour; `currentStop` reset to 0, `visited`, `answers` and `completed` cleared so the student can replay.
- `Continue path` → F8 path overview for that path (when present).
- `Choose another flow` → F1.
- `Open last file` → native editor at the last stop span.
- **Explain it back** (F9) appears inside the finish surface.

## F6 — Reopen, staleness, changes

1. Running `Lantern: Open guide` again focuses the existing companion; `Lantern: Open in editor tab` attaches/reveals the wide tab over the same session. If a current tour exists for the repo, it is restored at its saved stop.
2. On entering `touring`, the extension compares the tour's `graphStamp` with the current graph stamp and checks that each stored stop still resolves to a node whose `path` exists and whose `span` is within the file:
   - mismatch or missing span → non-blocking banner `The code changed after this tour was generated.` with `Regenerate tour` and `Ignore`;
   - `Regenerate tour` re-runs F2 for the same title/goal and replaces the current tour on success;
   - `Ignore` hides the banner for this tab session; stops keep showing the stored spans.
3. `Choose another flow` returns to `choosing`; cached proposals are reused only if the graph stamp is unchanged.

## F7 — Choose the guide backend and model

1. Backend entry points:
   - the `Change backend` button in the `choosing` header and the `Guide actions` menu in the stop plate (F1, F3) — available even when an existing tour is restored directly in `touring`;
   - the command **`Lantern: Select guide backend`** from the command palette;
   - the secondary `Change backend` action on the `agent-missing` error surface (Errors);
   - the setting `lantern.backend` (`opencode` default, `codex`).
   The extension shows a native Quick Pick listing the available backends (`OpenCode`, `Codex`), with the current one marked `Current`. The selection writes `lantern.backend` in the user (Global) settings; Lantern never writes workspace settings or files in the repository. If a workspace setting overrides it, a warning says `This workspace overrides lantern.backend in its settings.`
2. Model entry points:
   - the model indicator in the `choosing` header and the stop plate (F1, F3), plus `Change model` in the stop-plate menu — label `Guide: {Backend} · {model}` where `{model}` is `default model` or `provider · model#variant`;
   - the secondary `Change model` action on the `agent-timeout`, `agent-error` and `agent-nonjson` error surfaces (Errors);
   - the command **`Lantern: Select guide model`** from the command palette.
3. For a backend with a model catalog (OpenCode), the extension opens a native Quick Pick: first `Use the default model` (OpenCode's configured default), then the models returned by `opencode models`, grouped by provider with a separator. The current model is marked `Current`; a current model id missing from the catalog is kept as a `Current` item. A variant is labelled `{name} ({variant})`. If `opencode models` fails or returns no models, an input box asks for a model id (`provider/model`) or an empty value for the default. The catalog is cached for 60 s.
4. For a backend without a model catalog (Codex), an input box asks for a model id (`Enter a model id for Codex, or leave empty for its default.`); empty uses the backend's configured default.
5. The selection writes the backend's model setting (`lantern.opencodeModel` or `lantern.codexModel`) in the user (Global) settings; a workspace override triggers the same warning pattern. The header always shows the effective backend and model.
6. Open panels refresh their indicator through the configuration change. The selected backend and model apply to subsequent agent runs (proposals, tours, ask); an already running request keeps its backend/model. Existing tours keep their stored `agentSession`; a session is resumed only on the same backend.

## F8 — Learning path

1. In `choosing`, when at least two flows are available, `Start a learning path` appears with the hint `Walk {n} flows in order, then explain them back.` (`n = min(4, flows.length)`). Existing paths are listed under `Learning paths` with title, `{completed} of {n} steps done` and `Open path`.
2. Creating a path orders the proposed flows by graph reachability between their start nodes (outgoing `calls`/`references` BFS, stable Kahn by proposal order; mutual pairs keep proposal order), takes 2–4 flows, and persists a `LearningPath` with title `Main flows of this repository` and goal `Walk {n} real flows in dependency order, then explain the system back in your own words.` No agent call is made.
3. The path overview (`path` state) shows each step with status:
   - `completed` — the step's tour exists and its `TourProgress.completed` is true; action `Review`;
   - `active` — first non-completed step; action `Start` when no tour exists, `Continue` when the step's tour was already generated;
   - `upcoming` — later steps, no action.
   When every step is completed the overview shows `Learning path complete`. `Back to flows` returns to `choosing` (cached proposals when available).
4. `Start`/`Continue` generates the step's tour lazily from the stored flow (`generateTour`), records `steps[i].tourId`, saves the path and enters `touring` with `learningPath` context (`pathId`, `title`, `stepIndex`, `stepCount`). `Review` resumes the existing tour at its saved state (a completed tour opens directly at `Tour complete`).
5. Completion is derived from tour progress: walking a step to its last stop and pressing `Finish tour` saves `completed: true`; `Start over` clears it. Reopening the path reflects the new status.

## F9 — Explain it back

1. In the finish surface (F5), the student sees `Explain it back`, the note `In 2–3 sentences: what does this flow do, in what order, and why does each step matter?`, a textarea with placeholder `Write how this flow works in your own words…` and `Submit explanation` (disabled while empty).
2. Submitting persists nothing until evaluation finishes: the block shows the submitted response and `The guide is reading your explanation…`. The request goes to the active agent backend with the tour title/goal, every stop (title, symbol/kind, path:span, relation, jump note, why), real source excerpts within a 14k-char context budget and the student's explanation (capped at 4,000 chars). It continues the tour's agent session when its backend matches and supports sessions, and uses `TEACH_BACK_TIMEOUT_MS = 120 s`.
3. On success the response is stored in `teachBacks/<tourId>.json` with the generated Markdown feedback and `submittedAt`; the block renders sanitized Markdown with clickable `path:line` references and `Try again` (opens the form prefilled to submit a new version, overwriting the record).
4. On timeout/missing backend/agent error, an inline error appears with the response preserved and `Retry`; the last successful record is not overwritten. A second submission while evaluating is ignored.
5. The feedback is restored when the tour is reopened (a completed tour opens at `Tour complete`). `Start over` leaves the stored record in place but hides the block until the tour is finished again.

## F10 — Tour the file you are reading

1. Entry points:
   - command **`Lantern: Tour this file`** from the Command Palette or the editor/explorer context menu of a workspace file. It resolves the file's workspace folder, opens or focuses the Lantern companion and starts the tour of that file.
   - in `choosing`, the `Active file` ticket with the active file path and primary `Start` (F1).
2. A file with fewer than 3 symbol nodes (including a file with no symbols in the graph) does not call the agent: it goes to the `file-not-tourable` error surface (Errors); the detail states how many symbols were found.
3. Otherwise the extension enters `generating` with the file path as the subject, builds the file context (`docs/04-agent.md`), calls the agent for a tour draft and validates it with V1–V12 plus V13 (every stop must be a symbol node in that file). The resulting Tour carries `scope: { kind: "file", path }` and `goalSource: "file"` (`docs/02-model.md`); the one repair retry applies as in F2. Within the existing `why` text, the prompt also asks the guide to make each part's role/layer clear when relevant, state the data contract at that boundary (what goes in and what comes out), and explain why the part is separate from its caller or callee when an intermediate step could look redundant; this uses no new fields and no new controls.
4. Walking, questions, ask, explain it back, resume, finish and `Start over` work as F3–F6/F9; the recent tours list shows file tours by their title. File tours never belong to a learning path. `Regenerate tour` (stale banner) and `Retry` keep the file scope; `Cancel` during generation returns to the previous surface.

## F11 — Review due (spaced review)

1. **Queueing:** in any flow or file tour, answering a prediction question incorrectly or skipping it records/updates a `ReviewItem` (`docs/02-model.md`) due in **1 day** at box 0, incrementing `lapses` and keeping `createdAt`; correct first-time answers are not queued. The item id is `{tourId}:{stopIndex}`; a repeat miss resets `box` to 0 and the due date to +1 day.
2. **Schedule:** intervals are **1, 3, 7, 16, 35 days** (`box` indexes the next interval, capped at 4). On a review answer: correct → `box + 1` (cap 4) and due after that interval's days (`+3, +7, +16, +35, +35` from the answer time), `lapses` unchanged, `lastReviewedAt` set, `lastResult: "correct"`; incorrect or skipped → `box = 0`, due +1 day, `lapses + 1`, `lastResult: "incorrect" | "skipped"`. A question answered in a normal tour does not alter an existing schedule except as a miss/skip above.
3. **Entry:** when `choosing` is shown and at least one valid item is due (`dueAt <= now`, source tour and stop with question still loadable), the row `Review due` appears with the number of due items (`{n} missed question(s) from past tours`) and a `Review due` button. It is not an action while nothing is due; no agent call is made anywhere in review.
4. **Start:** `Review due` starts an in-memory `Review due` mini-tour (`goalSource: "review"`, ephemeral id `review-…`) made of up to **3** due items, sorted oldest due first with stable tie-breakers, skipping duplicate `nodeId`s. Each stop reuses the source stop's `nodeId`, `path`, `span`, `name`, `kind`, `title`, `why` and `question`; transitions after the first are `conceptual` with `jumpNote: Review from "{source tour title}"` (first `relationFromPrevious: null`). Review tours are never saved to `tours/`, never change `currentTourId` and never write `progress.json`; due items not selected remain queued. The companion stop plate shows `Review due`, `Stop {i} of {n}`, no Glossary tab, and later stops carry the `Review from "{title}"` jump note; there is no missed-answer disclosure or invented date.
5. **Walk:** the mini-tour reuses the `touring` surface, questions, `Back`/`Next`, neighbors, ask and finish. Answers update `reviews.json` immediately; the review tour's own progress stays in memory. The finish surface shows `Tour complete`, optional `{n} stop(s)`, `Choose another flow` (primary) and `Open last file`; `Start over` and `Explain it back` are hidden and ignored by the host; `Next`/`Finish tour` complete the session. Leaving with `Choose another flow` returns to `choosing` with the due count recomputed.
6. **Reopen / limits:** schedules persist across reloads; that due count drives the next `Review due` row. Closing the surface mid-session does not restore the ephemeral mini-tour (answered items keep their updated schedules; unanswered due items remain due). There is no review command, dedicated screen, or automatic agent call.

## F12 — Entry-point discovery (deterministic)

1. **Candidates:** `discoverEntryPoints` (`src/trail/entryPoints.ts`) reads the Trail graph snapshot and bounded source windows; no agent call, no network, same inputs → same ordered list. Candidate nodes are symbols with `kind` in `function`, `method`, `class`, `struct`. Excluded paths: tests/specs/fixtures/e2e/stories/mocks; build/generated folders (`dist`, `build`, `out`, `coverage`, `node_modules`, `vendor`, `generated`, `migrations`); config/boilerplate (`*.config.*`, named tool configs, `*.d.ts`, `package.json`).
2. **Source signals:** for the top 120 pre-ranked candidates, read at most 80 lines of the node span plus 5 leading lines (to catch decorators) and take the highest-scoring signal:
   - `App entry` (74): `registerRootComponent(`, `registerHeadlessTask(`, `AppRegistry.registerComponent(`;
   - `UI root` (72): `createRoot(`, `ReactDOM.createRoot/render/hydrate`, `@main`, `createApp(`, `app.mount(`;
   - `CLI entry point` (70): `if __name__ == "__main__"`; (58) `@click.command`/`@command`, `process.argv`;
   - `Scheduled or event handler` (68): `@Cron`, `@Interval`, `@Timeout`, `@Scheduled`, `@EventPattern`, `@MessagePattern`, `@EventHandler`, `@OnEvent`;
   - `HTTP route` (66): `@Controller`, `@Get/@Post/@Put/@Patch/@Delete`, `@Route`, `@RequestMapping` and Spring mapping decorators, `app/router/server.get|post|put|patch|delete|all|route(`, Flask/FastAPI `@app.route/@app.get/...`, Next/route handlers `export (async) function|const GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS`;
   - `Request handler` (64): `exports.handler`, `export const/function handler`, `function handler(`, `lambdaHandler`, `handleRequest`, `handleEvent`, `onRequest`, `onEvent`;
   - `Main entry point` (60): `func main(`, `fn main(`, `static void main(`, `export (async) function main`, `function main(`.
   Generic timer calls (`setTimeout`/`setInterval`) are deliberately not source signals: they appear in almost every component and produced false positives on Trackly.
3. **Name/path hints:** before token hints, path directories `app/`, `pages/`, `routes/`, `screens/` yield `UI route` (38) and basenames `ui` or `root` yield `UI entry` (28). Then tokenized name (camelCase split) + path, first match among: `Route or controller` (32; route/routes/controller/controllers/endpoint/endpoints/api), `Handler` (30; handler/handlers/webhook/webhooks/listener/listeners/lambda), `Background job` (28; worker/job/jobs/cron/task/tasks/queue/queues), `CLI or command` (28; cli/bin/command/commands/script/scripts/main), `UI entry` (26; page/pages/screen/screens/view/views/app), `Startup entry` (26; server/index/entry/bootstrap).
4. **Graph score:** +10 when the node has no incoming `calls` edge, +5 when `exported`, plus `min(outgoing reachable calls/references nodes, 25)` with reach bounded to depth 4 and 200 nodes. Final score = source signal + path/token hint + the graph terms. Reasons: source signal reason, else path/token hint reason, else `Exported symbol with no internal callers`, `Exported symbol`, or `Symbol entry candidate`. Sorting: score desc, reach desc, path asc, id asc; default limit 8 (proposal context top 20; `choosing` cards top 4). On Trackly (M14 probe) the top chapters were `website-next/app/llms.txt/route.ts#GET` (`HTTP route`) followed by Expo Router screens under `src/app/**` (`UI route`).
5. **Proposal anchors:** the proposal context (`docs/04-agent.md`) lists `## Entry-point chapters` with `nodeId | kind | name | path:span | reason | score` (top 20), and the proposals prompt tells the guide to anchor flows at those real nodes and prefer distinct chapters when they fit the repo (they are anchors, not a whitelist).
6. **Choosing cards and start:** `choosing` carries `entryPoints` (`nodeId`, `name`, `path`, `span`, `reason`) and renders `Entry points` (helper `Chosen by Trail, not the agent`) with up to 4 rows. Selecting one sends `choose-entry-point { nodeId }`; the host accepts only a `nodeId` currently listed in `choosing.entryPoints`, builds a flow with id uuid v4, title `Start at {name}` (name clipped to 45 chars + `…` if longer, title ≤ 60), goal `Read the flow that starts at {name} ({reason}).` (≤ 140), `startNodeId`, `startPath`, and runs F2 as for a proposed flow (`goalSource` becomes `"proposal"` on the saved tour, as with any flow).
7. **Proposal-failure fallback:** when proposal generation fails with `no-proposals` or `agent-nonjson` after its repair retry and discovery returns at least one chapter, the surface shows `choosing` with `flows: []`, the calm entry-point fallback note, entry-point rows, free-text goal, review row and recent tours still available — no error surface. Other failures (`agent-missing`, `agent-error`, `agent-timeout`, `stale`, `trail-missing`, etc.) still surface their errors.

## F13 — Concept glossary (on demand)

1. **Entry:** in `touring` (not finished, not a Review due mini-tour) the companion has a `Glossary` tab. When no glossary is stored for the tour the tab offers `Build glossary`; clicking sends the webview message `build-glossary`. Building twice while a build is pending is ignored; the host also ignores the request after finish or in review.
2. **Request:** the extension enters loading (`Building the glossary…`) and calls the active agent backend with `buildGlossaryContext` and `buildGlossaryPrompt` (`docs/04-agent.md`): tour title/goal, every stop line (order, title, symbol/kind, `path:span`, relation/jump, why), numbered source excerpts per tour stop (1-based line numbers), and `GLOSSARY_TIMEOUT_MS = 120 s`. It resumes the tour's session when the stored `agentSession` matches the active backend and supports sessions; a new/changed session id is written to the tour's `agentSession` (`docs/02-model.md`).
3. **Validation:** the draft must be JSON with 1–12 terms (prompt asks 5–10); `term` 1–60 chars and `definition` 1–300 chars, trimmed, no raw HTML, unique case-insensitively; every anchor `path`+`line` must match a stop path of this tour, have the line inside a stop's span, and be inside the real file. Invalid JSON/shape gets one repair retry in the same session; still invalid or any other non-agent error shows `The guide could not build the glossary.` inline with detail and `Retry`. Agent failures map to `The guide is not installed or not on PATH.` / `The guide is not responding.` like ask/teach-back; the last successful record is kept if a later build fails.
4. **Success:** the `GlossaryRecord` is stored in `glossaries/<tourId>.json` and shown in the same `Glossary` tab: each item lists the term name, its definition and a clickable `path:line` reference that opens the native editor at that line (same `Open in file` path); the list is restored when the tour is reopened or after `Start over`.
5. **Scope/limits:** the glossary is per tour and generated only on demand (no automatic call at stop change or tour load); ask conversations stay unaffected. There is no cancel button, editing, custom term authoring, multiple versions, or cross-tour glossary; a review mini-tour has no glossary.

## Errors

One row per failure class (`docs/04-agent.md` lists the classes).

| Class | Message | Actions |
|---|---|---|
| no workspace | `Open a project folder to use Lantern.` | — |
| `trail-missing` | `Trail is not installed or not on PATH.` | `Open settings` (`lantern.trailPath`) |
| `graph-missing` | `Trail cannot find the code map.` | `Build with Trail` |
| `build-failed` | `Trail could not build the code map.` + short stderr summary | `Retry` |
| `agent-missing` | `{Backend} is not installed or not on PATH.` (`OpenCode` or `Codex`) | `Open settings` (`lantern.opencodePath` or `lantern.codexPath`), `Change backend` |
| `agent-timeout` | `The guide did not respond in time.` | `Retry`, `Change model` |
| `agent-error` | `The guide could not complete the request.` + brief error message | `Retry`, `Change model` |
| `agent-nonjson` | `The agent's response is not valid.` | `Retry`, `Change model` |
| `tour-invalid` | `The tour is invalid: some stops do not exist in the code.` | `Retry`, `Choose another flow` |
| `no-proposals` | `The agent did not produce any valid paths.` | `Retry`, `Describe a goal yourself` |
| `file-not-tourable` | `This file cannot be toured with the current code map.` + detail (`Only {n} symbols in {path}; a tour needs at least 3.` or `No symbols were found in {path}.`) | `Choose another flow` |
| stale tour | banner `The code changed after this tour was generated.` | `Regenerate tour`, `Ignore` |
| `unsupported-graph-layout` | `This version of Trail is not supported (tested with 0.30.5).` | `Open settings` |