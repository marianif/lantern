# Lantern — Product

> Name: **Lantern** (repo `~/Developer/lantern`).
> Status: MVP implemented (M0–M4 verified); M5+ roadmap in `docs/05-build.md`. Date: 2026-12-15.
>
> **Answers:** what the product is, the problem, for whom, what the MVP does and does not do, principles, how success is measured, main risks.
> **Does not answer:** user flows (`docs/01-flow.md`), data contract (`docs/02-model.md`), the editor tab (`docs/03-editor.md`), agent and Trail integration (`docs/04-agent.md`), build plan (`docs/05-build.md`).

## In one line

**Lantern teaches a student to read a real codebase by walking it.** Trail maps the code, a local OpenCode agent plans a guided route through one flow, and a dedicated VS Code editor tab shows that route stop by stop next to the real code.

## Problem

A generation learning to program inside the AI era asks a new question: *why learn to code if the AI writes it?* Syntax is no longer the scarce skill. Reading an existing system is: where a flow starts, where the data model is declared, who calls whom, what happens after a click, which file owns a decision.

Courses teach syntax on toy projects. Coding agents do the work and hide the map. A student dropped into a large, real repository does not know where to start, and an assistant that answers every question on demand gives them the fish instead of the route.

## Thesis

Implementation is learned by **guided reading of real code** — not by tutorials and not by letting an agent write it. The graph knows the nodes and the edges; the agent knows how to tell a story through them; the editor is where the student sees the actual lines. The student still does the last step: predict, check, explain.

## For whom (MVP)

- **One student**, self-directed, on a **real existing repository** already indexed by Trail — not a demo, not a greenfield exercise.
- Knows the language syntax; has never held the implementation of a large codebase in their head.
- On macOS, VS Code desktop, with a local OpenCode installation already configured (default backend) or a logged-in Codex CLI (optional native backend).
- **Not for:** absolute beginners learning syntax; classrooms and teachers; team onboarding; sharing between people.

## What the MVP does

1. Opens as a **dedicated editor tab** in VS Code. No fork, no separate app.
2. Reads the Trail code map of the open repository (`trail status/map/ask/callers/skeleton --json`, plus the graph nodes and edges behind the Trail adapter). If the graph is missing, offers to run `trail build`.
3. Asks the **local OpenCode agent** — with the model the student selected among those their OpenCode configuration exposes — to propose 3–5 main flows of the repository, plus model/data-model landmarks. The student can also type a goal in plain English.
4. Has the agent **plan a tour** for the chosen flow as an ordered list of stops. Every stop is a real Trail node: the extension derives path, span and symbol from the graph. The agent supplies node ids, titles, explanations, the relation type and optionally a prediction question. Invalid stops are rejected.
5. Shows the tour in a **timeline** (`Stop i of n`): the code of the stopping symbol is shown read-only with syntax highlighting and the exact span highlighted; the guide pane explains why we are here, where we come from (calls / called by / reference / conceptual jump), and which symbols call or are called by this one.
6. Before moving to the next stop, asks a **prediction question** (`Where do we go next?`) when the tour provides one: 2–4 options, immediate feedback and explanation, option to skip.
7. Lets the student **ask the guide about the current stop**; the answer appears in the guide pane, anchored to that stop and to the tour.
8. **`Open in file`** jumps to the native editor at the stop span; the Lantern tab stays open.
9. Stores proposals, tours and progress locally; reopening the tab offers recent tours. If the graph or the code changed since generation, it warns and offers to regenerate.

## Non-goals (MVP)

- No fork of VS Code, no custom editor core, no standalone app, no VS Code for the web.
- The agent never edits code, runs commands for the student, or completes an exercise. Lantern is not a coding agent inside the editor.
- No syntax courses, lessons, graded quizzes, scores, streaks or progress analytics.
- No teacher dashboard, accounts, login, cloud sync, sharing or telemetry.
- No provider accounts, API keys or billing inside the extension, no VS Code Language Model API: models come from the student's local agent backend — OpenCode (default) or Codex CLI — and its configuration, and the student selects the backend and model. Claude Code and Gemini CLI native adapters are planned in M6b.
- No re-implementation of the code indexer: Trail is the engine. No Trail `--deep` requirement; summaries are optional if already present.
- No guarantee for every language or dynamic pattern: whatever Trail indexes is readable; dynamic flows may need conceptual jumps.
- No Windows/Linux promise for this test (standard VS Code APIs only; portability is a bonus).

## Principles

1. **The code is the lesson.** Every stop points to a real file, line span and symbol. Never synthetic examples, never invented references.
2. **Graph where deterministic, agent where interpretive.** Trail resolves nodes, spans and edges; the agent sequences and explains. Validation against the graph is not optional.
3. **Discovery before reveal.** When a question exists, the student commits to an answer before the next stop opens.
4. **Guide, not ghostwriter.** The agent explains the flow; it does not write, patch or refactor code.
5. **A tab, not a fork.** Stay inside the VS Code extension API so upstream updates, themes and the student's setup keep working.
6. **Local first.** Trail local, OpenCode local, tours local. Nothing leaves the machine except what the student's own OpenCode model configuration already sends.
7. **One tour, one flow.** A route has a beginning and an end. Not an exhaustive encyclopedia of the repository.
8. **Declared jumps.** When consecutive stops are not connected by a Trail edge, the relation is marked `conceptual` and explained. No silent hand-waving.
9. **Everything we build is in English.** Code, docs, UI copy, prompts, schema content and agent output. Italian exists only in the live conversation with the author.

## How success is measured

The MVP is a test on one real repository — first candidate **Trackly**, which has a Trail graph of 3,369 nodes and 6,047 edges. Success means a student who knows syntax can walk a real flow and explain it afterwards.

| Measure | MVP threshold |
|---|---|
| Proposals visible | ≤ 60 s from opening the tab on a warm local OpenCode |
| Tour generated | ≤ 300 s; 1 agent call (+ at most 1 repair retry) |
| Stops per tour | 3–10; every stop resolves to a real node and an existing file/span |
| Invented references shown | 0 — invalid stops are rejected before display |
| Traversal honesty | 100% of consecutive pairs are a real Trail edge with direction, or a declared `conceptual` jump with a note |
| Answer ("why this?") | appears in the guide pane; target ≤ 60 s on the warm local OpenCode |
| Dead ends | 0 stops that cannot be opened in the native editor; 0 tours without an ending |
| External cost | No cost added by Lantern beyond the student's existing agent CLI configuration/provider plan (OpenCode or Codex) |
| First test | 3 flows on Trackly; at least 2 completed end-to-end by the student without help |

Qualitative acceptance: after the tour, the student can say in their own words where the flow starts, where the data/model is declared, and which call or event connects the stops.

## Main risks

- **The Trail graph misses dynamic edges** (React hooks, events, runtime routes) → declare conceptual jumps with a note; never pretend there is a call edge.
- **The agent invents nodes or picks poor flows** → offer a bounded graph slice, accept only node ids from the offered set, validate against the graph, one repair retry, then a clear error.
- **The selected model is slow or weak at JSON** → strict JSON extraction, fixed context budgets, a waiting indicator for questions, one repair retry, timeouts, a `Retry` action, and a model picker with `Change model` on agent errors.
- **The tab becomes a wall of text** → one symbol span per stop, short `why`, full file only behind a context toggle.
- **Trail's internal graph file changes** → graph access is isolated in the Trail adapter; tested with Trail 0.30.5; CLI JSON is the public surface, the graph file is read behind the adapter.
- **The agent gives the solution instead of teaching** → the ask prompt is anchored to the current stop and asks to explain; the agent has no code-writing role.