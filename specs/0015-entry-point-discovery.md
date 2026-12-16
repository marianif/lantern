# 0015 — M14 Deterministic entry-point discovery

Status: verified
Milestone: M14
Covers: `docs/01-flow.md` (tab states `choosing`, F1 cards/fallback, F12 entry-point discovery), `docs/03-editor.md` (choosing `Start from an entry point` section + copy), `docs/04-agent.md` (proposal context `Entry-point chapters`, proposals prompt anchor rule), `docs/05-build.md` (M14, deferred backlog), `README.md`, `AGENTS.md`
Next step: done; deferred backlog (idiom translator, syntax side-notes, structured role tags, blast radius, contract tracker, boundary explainer, glossary, module/folder read order, Socratic mode, notes/summary) and UI redesign/sidebar remain; M6b stays pending.

## Goal

Answer “where do I start?” deterministically: discover real entry-point chapters from the Trail graph plus bounded source windows (routes/handlers, CLI/main, UI roots and route screens), surface the top 4 in `choosing` as clickable starting points, anchor the agent's proposals on the top 20, and use the chapters as a fallback when agent proposals fail after repair. No new agent call, no storage, no broad UI work.

## Scope

- `src/trail/entryPoints.ts`: pure `discoverEntryPoints({ root, snapshot, limit? })` returning `{ nodeId, name, kind, path, span, reason, score }[]` sorted deterministically. Candidate kinds `function|method|class|struct`; excludes tests/specs/fixtures/e2e/stories/mocks, build/generated dirs, config files, `.d.ts`, `package.json`. Path bases `app/pages/routes/screens/` → `UI route` (38); basenames `ui`/`root` → `UI entry` (28). Source windows: top 120 pre-ranked candidates, 80 lines from the node span plus 5 leading lines (decorators). Source signals: `App entry` 74 (`registerRootComponent`, `registerHeadlessTask`, `AppRegistry.registerComponent`), `UI root` 72 (`createRoot`, `ReactDOM.*`, `@main`, `createApp`, `app.mount`), `CLI entry point` 70 (`if __name__ == "__main__"`) / 58 (`@click.command`, `process.argv`), `Scheduled or event handler` 68 (cron/event decorators), `HTTP route` 66 (Nest/Spring decorators, Express/Fastify app/router verb calls, Flask/FastAPI decorators, Next/route handlers exporting `GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS`), `Request handler` 64 (`exports.handler`, `export const/function handler`, `function handler(`, `lambdaHandler`, `handleRequest`, `handleEvent`, `onRequest`, `onEvent`), `Main entry point` 60 (`func/fn main`, `static void main`, `export/function main`). No generic timer source signal (`setTimeout`/`setInterval` removed after a Trackly false positive). Token hints: `Route or controller` 32, `Handler` 30, `Background job` 28, `CLI or command` 28, `UI entry` 26 (`page/pages/screen/screens/view/views/app`), `Startup entry` 26 (`server/index/entry/bootstrap`). Graph terms: +10 no incoming `calls`, +5 exported, +min(outgoing reach over `calls`/`references`, depth 4 / 200 nodes, 25). Reasons: source signal → path/token hint → `Exported symbol with no internal callers` / `Exported symbol` / `Symbol entry candidate`. Sort: score desc, reach desc, path asc, id asc; default limit 8.
- `src/agent/context.ts`: proposal context section `## Entry-point chapters` with top 20 lines `nodeId | kind | name | path:span | reason | score` (replaces old cruder candidate heuristic); removed unused `ENTRY_NAME`/`incomingCount`.
- `src/agent/prompts/proposals.md`: anchor flows at Entry-point chapters when they fit the repo, prefer distinct chapters, described as high-confidence anchors detected from code map + source, not a whitelist.
- `src/shared/messages.ts`: `EntryPointView` (`nodeId`, `name`, `path`, `span`, `reason`); `ChoosingState.entryPoints?`; webview message `choose-entry-point { nodeId }`.
- `src/panel/guideSession.ts`: `entryPointViews()` (top 4 on showChoosing); `chooseEntryPoint(nodeId)` accepts only a currently listed chapter, builds a `FlowProposal` (`id` uuid, title `Start at {name}` clipped to 60 chars, goal `Read the flow that starts at {name} ({reason}).` capped 140, startNodeId/startPath) and runs the normal F2 tour generation; fallback in `loadProposals`: on `GenerationError` failure `no-proposals` or `agent-nonjson`, if chapters exist, show `choosing` with `flows: []` and chapters (no error state), otherwise keep existing error behavior.
- `src/panel/LanternPanel.ts`: route `choose-entry-point` → `session.chooseEntryPoint`.
- Webview (minimal): `ChoosingSurface` renders `Start from an entry point` section with up to 4 `.flow-card` buttons showing name, reason, `path:span`; `StateSurfaces`/`App.tsx` wiring; `.entrypoint-section` shares `.paths-section` border spacing in CSS.
- Tests: new `tests/entryPoints.test.ts` (3) for synthetic Nest/Next/Lambda/CLI/UI/route-dir/exclusions/determinism/limit and tiny fixture UI entry; new `tests/entryPointsSession.test.ts` (2) for choosing chapter exposure + entry-point flow start and proposal-failure fallback; context test updated to `Entry-point chapters`; SSR entry-card tests; existing proposal-error tests given a no-entry snapshot so their error surfaces stay covered.
- Smoke runner logs `LANTERN_ENTRY_POINTS` from choosing and asserts it is an array.
- Docs/README/AGENTS/spec index fold-back.

## Out of scope

- Full AST/framework semantics, route table extraction, HTTP method/path parsing, or ranking by product complexity.
- New command keybindings, persisted chapters, a dedicated entry-point tour type, or UI redesign; fallback for other failures (`agent-missing`, `agent-timeout`, `agent-error`, `stale`, etc.).
- Storing discovered chapters or caching across calls.

## Contract delta

- `ChoosingState.entryPoints?: EntryPointView[]`; webview message `choose-entry-point { nodeId }`.
- Proposal context section `## Entry-point chapters` (replaces candidate entrypoints heuristic); proposals prompt gains an anchoring rule.
- Copy: `Start from an entry point` section (up to 4 cards with name, reason, `path:span`).
- Fallback behavior for `no-proposals`/`agent-nonjson` when chapters exist (`choosing` with `flows: []`, no error surface).
- No schema, validator, storage or agent-call changes.

## Approach

- Deterministic pure module over the existing graph snapshot plus bounded source windows: structural path/token hints pre-rank candidates, source regex signals confirm frameworks/CLI/UI entry points, graph terms (no internal callers, exported, bounded downstream reach) break ties; stable sort gives repeatable chapters at negligible cost.
- Same discovery feeds both the UI cards (top 4) and the agent proposal context (top 20), so visible chapters and prompt anchors agree; an entry card reuses the existing flow-generation pipeline with a deterministic flow title/goal.
- Keep the webview delta to one section reusing `.flow-card`; show chapters also when proposals fail (agent alive but invalid output) while preserving existing error surfaces and M3 tests with a snapshot that has no candidates.
- Tune against Trackly directly with a bundle probe before smoke; smoke uses a fresh profile to exercise real proposal generation and the entry-point log.

## Tasks

- [x] T1 Deterministic discovery module + focused tests.
- [x] T2 Proposal context/prompt anchors.
- [x] T3 GuideSession chapters, `chooseEntryPoint`, proposal fallback; panel route.
- [x] T4 Minimal choosing cards + SSR tests; smoke log.
- [x] T5 Probe Trackly, live smoke with fresh profile, docs/spec fold-back.

## Verification

- `npm run typecheck` passes.
- `npm test`: **26 files, 223 tests** green (up from 24/216): `tests/entryPoints.test.ts` (3) covers synthetic Nest controller, Next route-`GET` handler, Lambda handler, UI root, CLI main, route-directory screen, fallback reasons/ordering/determinism, exclusions and limit 0 plus tiny-fixture UI entry; `tests/entryPointsSession.test.ts` (2) covers choosing chapters + invalid id ignored + entry-point flow start prompt and proposal-failure fallback to chapters followed by a generated tour; 2 SSR tests cover entry cards; context test asserts the new chapter line.
- `npm run build` passes; host bundle **908.4 kB** (up from 898.9 kB).
- Trackly probe (bundled `discoverEntryPoints` over the real graph): after refinement, top 12 = `website-next/app/llms.txt/route.ts#GET` (HTTP route, score 119) then `src/app/...` Expo Router screens/layouts (`UI route`, scores 66–59). Initial probe had top results dominated by `Background worker` from component `setTimeout` calls; fixed before smoke.
- Live smoke on fresh profile (`/private/var/folders/_h/f4n5k0q12_d_5b9bpdtywx9m0000gn/T/opencode/lantern-host-m14`, `LANTERN_SMOKE_EXPECT=touring LANTERN_SMOKE_ASK=0 LANTERN_SMOKE_TEACH_BACK=0`):
  - `LANTERN_ENTRY_POINTS` logged the 4 cards: `website-next/app/llms.txt/route.ts#GET` (`HTTP route`), `src/app/(tabs)/index.tsx#HomeScreen`, `src/app/(tabs)/history.tsx#HistoryScreen`, `src/app/settings/month.tsx#MonthScreen` (`UI route`);
  - real proposal generation with the updated prompt produced flows (first chosen: `Capture and save an expense`, start `src/app/capture.tsx#CaptureScreen`); real tour generated 7 stops, walked with question/answer, select-stop, open-in-file, finish/start over and path creation all green; `LANTERN_PATH_OK` showed 4 steps (`Capture and save an expense` active); `LANTERN_SMOKE_OK touring`, `EXIT=0`;
  - the persisted older profile restored a saved current tour, so it did not exercise proposal generation; the fresh profile was required for that live check.
  - Not visually inspected: card layout in Light/Dark/High Contrast and narrow widths (SSR + theme CSS variables only); UI redesign pending.

## Findings

- The first Trackly probe misclassified React screens as `Background worker` because source windows contain `setTimeout(`; removing generic timer source signals and adding route-directory hints (`app/`, `pages/`, `routes/`, `screens/` → `UI route`), basename hints (`ui`/`root`), Expo/RN `App entry` signals and Next route-handler exports (`GET`/`POST`/...) produced useful chapters on Trackly and kept synthetic framework cases testable.
- Proposal-failure fallback intentionally covers only `no-proposals` and `agent-nonjson` (agent reachable but output invalid after repair); other errors still surface. Existing M3 tests for those two error paths now use a snapshot with no eligible entry candidates (`noEntrySnapshot`) so the error surfaces remain verified alongside the new fallback tests.
- Discovery is recomputed on `showChoosing` from the graph snapshot; it reads source only for the top 120 pre-ranked candidates (80 lines each, cached per call), so no persistence or cache invalidation is needed and output depends only on graph + files.
- `chooseEntryPoint` trusts only the node ids present in the current `choosing.entryPoints`; the generated flow uses `Start at {name}` (≤ 60 chars) and goal `Read the flow that starts at {name} ({reason}).` (≤ 140 chars). The resulting tour keeps normal `goalSource: "proposal"` flow semantics.
- `entryPointViews` limits choosing to 4 cards while proposal context lists 20 chapters; both use the same module and ordering.
- Smoke with the persisted profile (`lantern-host-m3`) restored its current saved tour and skipped proposals; a fresh short temp profile (`lantern-host-m14`) ran the real proposals + tour generation path and validated the new prompt live.

### Fold-back

- `docs/01-flow.md`: tab states `choosing`; F1 chapter cards and fallback note; new F12 entry-point discovery (candidates/exclusions, source signals, path/token hints, graph scoring, anchors, cards/start, proposal-failure fallback, Trackly probe observation).
- `docs/03-editor.md`: choosing surface entry-point section; entry-points copy row with reasons.
- `docs/04-agent.md`: proposal context `Entry-point chapters` replacing old candidate heuristic; proposals prompt rule anchoring flows at chapters.
- `docs/05-build.md`: repo layout `trail/entryPoints.ts`; M14 implemented section; deferred backlog wording (entry-point discovery no longer deferred; M11–M14 range).
- `README.md`: status, feature bullet, usage step 4, architecture trail description, spec ranges, flows F0–F12, testing coverage, limitations, roadmap M14 + deferred backlog cleanup.
- `AGENTS.md`: current state M0–M6 + M9–M14, file pointer `src/trail/entryPoints.ts`, deferred backlog wording, next step pointer.
- `specs/README.md`: 0015 verified row + coverage map rows.
- No ADR needed: deterministic local discovery with additive message/state fields and existing flow/tour pipeline.
