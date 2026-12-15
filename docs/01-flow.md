# 01 — Flow

> **Answers:** who does what, in which order, with which states and errors.
> **Does not answer:** product scope (`PRODUCT.md`), data shapes (`docs/02-model.md`), layouts (`docs/03-editor.md`), agent contracts (`docs/04-agent.md`).
> **Backed by:** `docs/02-model.md` for the entities named here; the tab copy is in `docs/03-editor.md`.

## Actors

- **Student** — one person, VS Code open on the repository.
- **Lantern tab** — the dedicated editor tab (webview) plus the extension host behind it.
- **Trail** — local CLI and graph, the engine.
- **Agent backend** — a local CLI/agent configured by the student: **OpenCode** (default; exposes a model catalog) or **Codex CLI** (native backend; model entered manually). Selected in settings `lantern.backend` or via `Lantern: Select guide backend`.

## Tab states

```
checking ──► indexing (optional) ──► proposing ──► choosing ──► generating ──► touring ──► asking
   │              │                      │                         │              │
   └── error ◄────┴──────────────────────┴─────────────────────────┴──────────────┘ (recover actions)
```

- `checking`: resolve the repo root, run `trail status`, load the graph.
- `indexing`: the student asked to run `trail build`; on success back to `checking`.
- `proposing`: build the graph context and call the agent for flow proposals.
- `choosing`: show proposals, free-text goal and recent tours.
- `generating`: the agent plans a tour for the chosen flow or goal; validation and enrichment.
- `touring`: code pane + guide pane (no timeline; navigation via `Back`/`Next` and the guide-pane links).
- `asking`: an ask is waiting for its answer in the guide pane. It is a substate of `touring`: the rest of the tab stays usable, a second concurrent ask is disabled.
- `error`: a recoverable surface with one primary action (see Errors).

One tab per workspace folder. Running `Lantern: Open guide` again reveals the existing tab.

## F0 — Open the guide

1. The student runs **`Lantern: Open guide`** from the command palette. The tab opens in the active editor column.
2. No workspace folder → error surface `Open a project folder to use Lantern.`
3. Repo root = the workspace folder. In a multi-root workspace, a Quick Pick lists the folders (those containing `.trail` first).
4. Lantern resolves `trail` (setting `lantern.trailPath`, else login-shell PATH) and runs `trail status <root> --json`.
   - No graph → `graph-missing` surface with primary action `Build with Trail`. It runs `trail build <root>` showing `Building the code map…`; on success continue to step 5, on failure show `build-failed`.
   - Graph present → step 5.
5. Enter `proposing` (F1).

## F1 — Choose a flow

1. In `proposing`, the extension reads a cached proposal set if the graph stamp matches; otherwise it builds the proposal context and calls the agent (`docs/04-agent.md`).
2. Ready → `choosing`:
   - heading `Choose a path`;
   - 3–5 flow cards (title, goal one-liner, `Starts at <file>`);
   - `Regenerate` (ignores cache);
   - free-text field `Or describe what you want to understand…` with placeholder `e.g. How is an expense saved?` and button `Generate tour`;
   - a `Resume` section when recent tours exist for this repo (tour title, `Stop i of n`, `Continue`).
3. Clicking a card → F2 with `goalSource: "proposal"`.
4. Submitting free text → F2 with `goalSource: "student"`; the agent builds the tour from that goal directly (no proposal cards).
5. Clicking a recent tour → `touring` at its saved stop (F6).
6. No usable proposals after the repair retry → error surface `The agent did not produce any valid paths.` actions `Retry`, `Describe a goal yourself`.

## F2 — Generate the tour

1. Enter `generating` (`Building the route…`, chosen flow title, `Cancel`).
2. The extension builds the bounded graph slice for the flow or goal, calls the agent for a tour draft, validates and enriches it (`docs/02-model.md`, `docs/04-agent.md`).
3. On success: persist the tour, set it as current, enter `touring` at stop 0.
4. Invalid draft: one repair retry; still invalid → `tour-invalid` surface with `Retry`, `Choose another flow`.
5. `Cancel` aborts the process and returns to `choosing` (or to `touring` if a tour was already open).

## F3 — Walk the tour

1. Header shows the tour title, `Stop {i} of {n}`, `Choose another flow`.
2. There is no timeline strip: the tour is walked with `Back` / `Next` (and Alt+Left / Alt+Right when the tab has focus), one stop at a time. Direct jumps remain available from links in the guide pane (previous stop title, tour-stop neighbors). Progress marks visited stops.
3. Code pane shows the current stop's symbol source at its real file lines, read-only, with line numbers and the span highlighted:
   - default window: 8 lines before and 8 lines after the symbol span, clamped to the file; omitted regions appear as a thin `⋯` row;
   - `Show more context` expands to the whole file (still read-only); `Show less context` collapses;
   - `Open in file` opens the native editor with the span range selected and focused; the Lantern tab stays open.
4. Guide pane shows:
   - `Why we are here`: stop title + `why`;
   - `Where we came from`: relation badge + previous stop title (a link to that stop), or `Start of the route` on stop 1; when the relation is `conceptual`, the `jumpNote`;
   - `Who calls it` and `What it calls`: neighbor lists derived from the graph. A neighbor that is a stop of this tour jumps to it; any other neighbor opens in the native editor at its span. Lists show up to 6 items, the rest behind `and {n} more`.
   - `Practice in the editor`: one deterministic task for the current stop (F8).
5. Moving forward from stop `i` to stop `i+1` with `Next`:
   - If stop `i` has an unanswered `question`: show the question block in the guide pane (`Where do we go next?`, one button per option, `Skip question`).
     - Clicking an option records the answer and reveals `Correct` or `Not quite`, marks the correct option, shows the explanation and a `Continue` button. `Continue` advances to stop `i+1`.
     - `Skip question` advances immediately without feedback; the question counts as skipped.
   - Otherwise advance immediately.
   - Answers and skips are stored in `TourProgress.answers` (`docs/02-model.md`).
6. On the last stop the forward button reads `Finish tour` and goes to F5. There is no question on the last stop.
7. Current stop, visited stops and answers are persisted per tour after every change.

## F4 — Ask about the current stop

1. The guide pane always shows the ask composer (`Ask the guide…`, button `Send`). After sending, the button becomes `Stop` and the pane shows the waiting indicator `The guide is thinking…`; a second ask is disabled until the first ends or is stopped. Answers are labelled `Guide` and the student's messages `You`.
2. Request context: tour title and goal, stop list titles, current stop details, full source excerpt of the current symbol (capped, `docs/04-agent.md`), relation and neighbors, the student's question. The request continues the tour's `agentSession` only when the active backend matches the session's backend and the backend supports sessions; otherwise a new session starts and the previous exchange on the current stop is included in the context. The stored `agentSession` is replaced with the new backend/session id and saved.
3. The answer arrives as one sanitized Markdown block — the CLI delivers each text part complete, not as token deltas (`docs/04-agent.md`) — and is anchored to the stop it was asked on. `path:line` references in the answer become links that open the native editor at that position. An empty answer shows `The guide returned an empty answer.`.
4. Messages stay in memory for the tab session (not persisted). Switching stop changes the anchor for new messages; old messages keep the stop title they were asked on.
5. Error or timeout → inline message `The guide is not responding.` with `Retry`; the tour and its progress stay intact. An agent error event shows `The guide could not complete the request.` with the error message in muted text and `Retry`. A missing backend binary shows `The guide is not installed or not on PATH.`.

## F5 — Finish

`Tour complete` with tour title and stop count; actions:

- `Start over` → stop 0, same tour; `currentStop` reset to 0, `visited` and `answers` cleared so the student can replay.
- `Choose another flow` → F1.
- `Open last file` → native editor at the last stop span.

## F6 — Reopen, staleness, changes

1. Running `Lantern: Open guide` again reveals the existing tab. If a current tour exists for the repo, the tab restores it at its saved stop.
2. On entering `touring`, the extension compares the tour's `graphStamp` with the current graph stamp and checks that each stored stop still resolves to a node whose `path` exists and whose `span` is within the file:
   - mismatch or missing span → non-blocking banner `The code changed after this tour was generated.` with `Regenerate tour` and `Ignore`;
   - `Regenerate tour` re-runs F2 for the same title/goal and replaces the current tour on success;
   - `Ignore` hides the banner for this tab session; stops keep showing the stored spans.
3. `Choose another flow` returns to `choosing`; cached proposals are reused only if the graph stamp is unchanged.

## F7 — Choose the guide backend and model

1. Backend entry points:
   - the `Change backend` button in the `choosing` and `touring` headers (F1, F3) — visible even when an existing tour is restored directly in `touring`;
   - the command **`Lantern: Select guide backend`** from the command palette;
   - the secondary `Change backend` action on the `agent-missing` error surface (Errors);
   - the setting `lantern.backend` (`opencode` default, `codex`).
   The extension shows a native Quick Pick listing the available backends (`OpenCode`, `Codex`), with the current one marked `Current`. The selection writes `lantern.backend` in the user (Global) settings; Lantern never writes workspace settings or files in the repository. If a workspace setting overrides it, a warning says `This workspace overrides lantern.backend in its settings.`
2. Model entry points:
   - the model indicator in the `choosing` and `touring` headers (F1, F3) — label `Guide: {Backend} · {model}` where `{model}` is `default model` or `provider · model#variant`;
   - the secondary `Change model` action on the `agent-timeout`, `agent-error` and `agent-nonjson` error surfaces (Errors);
   - the command **`Lantern: Select guide model`** from the command palette.
3. For a backend with a model catalog (OpenCode), the extension opens a native Quick Pick: first `Use the default model` (OpenCode's configured default), then the models returned by `opencode models`, grouped by provider with a separator. The current model is marked `Current`; a current model id missing from the catalog is kept as a `Current` item. A variant is labelled `{name} ({variant})`. If `opencode models` fails or returns no models, an input box asks for a model id (`provider/model`) or an empty value for the default. The catalog is cached for 60 s.
4. For a backend without a model catalog (Codex), an input box asks for a model id (`Enter a model id for Codex, or leave empty for its default.`); empty uses the backend's configured default.
5. The selection writes the backend's model setting (`lantern.opencodeModel` or `lantern.codexModel`) in the user (Global) settings; a workspace override triggers the same warning pattern. The header always shows the effective backend and model.
6. Open panels refresh their indicator through the configuration change. The selected backend and model apply to subsequent agent runs (proposals, tours, ask); an already running request keeps its backend/model. Existing tours keep their stored `agentSession`; a session is resumed only on the same backend.

## F8 — Practice in the editor

1. Every touring stop shows a `Practice in the editor` block in the guide pane. The task is derived deterministically from the Trail graph (no agent call): incoming calls → `Find a caller of {name} and place your cursor on it in the editor.`; else incoming references → find a reference; else outgoing calls → `Find a symbol that {name} calls and place your cursor on it in the editor.`; else outgoing references → find a reference; otherwise `Place your cursor on the definition of {name} in the editor.`. Accepted targets are real graph nodes (path and span), deduped by node id and capped at 20; the fallback always accepts the current stop definition.
2. The student works in the native editor (search, Call Hierarchy, `Open in file`, selection). While the block is pending it shows `Select the symbol in the editor to check it.`. When the active editor selection (cursor or selected lines, zero-based) overlaps an accepted node's span in the same resolved file, Lantern records `{ completed: true, verifiedBy: "editor" }`, persists it and the block shows `Verified in the editor`.
3. `I found it` is the fallback when automatic verification is not reliable or the editor cannot be observed: it records `{ completed: true, verifiedBy: "self" }` and the block shows `Marked as done`. A completed task is not re-graded (further selections or confirms are no-ops).
4. Completion is stored per stop in `TourProgress.practice` (`docs/02-model.md`); reopening the tour restores it and `Start over` clears it with the other progress.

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
| stale tour | banner `The code changed after this tour was generated.` | `Regenerate tour`, `Ignore` |
| `unsupported-graph-layout` | `This version of Trail is not supported (tested with 0.30.5).` | `Open settings` |