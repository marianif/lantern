# 0026 — Lantern V2.2: coverage, change entry, history and blast radius

Status: verified
Milestone: V2.2
Covers: `docs/01-flow.md` §3 frame, §4.1–4.2 (Overview change callout + History slot), §4.4 (live Stop blast card), §4.5–4.8, §4.10–4.11, §5–6; `docs/02-model.md` coverage/syllabus, change entry, history and blast radius shapes + validation rules 5–6 + views/local state; `docs/03-editor.md` §2–4 (frame, V2.2 scenes, breakpoints, keyboard/copy); `docs/04-agent.md` §1 read-only VCS commands; `docs/05-build.md` V2.2; `PRODUCT.md` V2.2; `README.md`.
Next step: None for V2.2 — verified. V2.3 agentic editing evaluation is the next pending row.

## Goal

Complete the read-only reading loop: let a person see what they have covered and what went stale, what is changing in the working tree, what was decided and whether the current code still agrees, and what depends on a symbol — all derived from the real local Trail graph, local git, ADR files and app-local state. Everything stays read-only, provenance is explicit, and gaps (no ADR, clean tree, empty radius, non-git folder) are honest states rather than fabricated content.

## Scope

- **Coverage overlay + territory syllabus (`coverage`, `syllabus`, `chapter`):**
  - Local `AppState.coverage` entries `{repoPath,targetId,chapterId,kind,status,visitedAt,anchorHashes}` stored in the app-local JSON state; normalization accepts older state without `coverage` and drops invalid entries.
  - Deterministic syllabus from the current graph (`model/coverage.ts`): Orientation (versioned from territory parts/entries/hotspots), one part chapter per non-Support part with ≥2 files or ≥1 symbol (files/outline + symbols/call degree), and the top resolved flow (resolved path + proof at stops). Advisory prerequisites/unlocks; Story Room derives 6 chapters / 13 concepts.
  - Anchor-hash staleness (`stableHash(node.id, span, body_hash, name, path)`): stored hashes differing from current concept hashes mark the concept stale and the chapter stale; next chapter prioritizes stale chapters; progress (covered + stale) is never reset. Re-marking a single concept, `Refresh anchor`, `Mark chapter covered` / `Refresh chapter` re-record current hashes and clear stale without losing other entries.
  - Coverage overlay is an overlay on the real Overview stage (no new section): banner with counts/next chapter primary transition, part coverage tags, System sidebar dots, right `Coverage · Overlay` inspector; Syllabus rows; chapter concept cards with anchor chips opening Files; amber stale banner naming expired concepts; `Open territory syllabus` from inspector; Coverage pill, rail, palette and `⌘3` wired.
  - Settings `Coverage overlay on open` applies on repository open when the graph is readable.
- **Change entry + diff proof (`changes`, `change-diff`):**
  - Rust `vcs.rs` + dev bridge: `read_change_set(repo_path)` read-only local git (`status --porcelain=v1 -uall`, branch, per-file diff against `HEAD` with cached fallback, untracked via `diff --no-index /dev/null`; count added/removed ignoring headers; caps; not-a-work-tree error). No writes, no network/PR API.
  - Deterministic units (`model/changes.ts`): mapped files grouped by path-prefix part; all added/untracked → New boundary; `packages/*` → State shape; `apps/*` app → Consumer; other mapped edits → Fix / small. New files inside an existing mapped part count as mapped new boundaries (`graphSpan: null`). Tests/scripts support, lockfiles, generated output and paths with no mapped part are `Safe to skim` with a reason.
  - UI: Overview change callout (counts, outside-units wording, clean state), behind banner `Open change entry`, sidebar grouped units + noise, stage stats/unit cards/anchors/empty/clean/error states, flat unified diff proof with line numbers/hunks/add-remove rows/truncation, inspector mapped/safe claims, `Open file in Files` only when path is in the read-only snapshot tree. No approve/merge/revert/edit controls.
- **History & why (`history`, `history-decision`, `history-commit`):**
  - Rust `vcs.rs` + dev bridge: `read_history(repo_path)` reads `docs/adr/*.md` (title, status, date, Decision quote, capped body, `adr:<stem>` id, source ref) and the latest 20 commits (`git log --name-only` with sorted unique files). `read_commit_detail(repo_path, hash)` validates 7–40 hex, returns metadata, numstat file stats and capped unified diff.
  - Frontend (`model/history.ts`): referenced-path extraction ignoring framework tokens (e.g. `Next.js`); `reasoningCheckForDecision` → `{agrees, contradicts, unknown}` against current repo files/graph; `currentCheckForCommit` → `{present, partial, absent, unknown}`; part relevance from part id, file stems and languages; related commits from referenced paths; deterministic dates/file labels.
  - UI: History overview with stats, decision cards and commit cards; explicit `No recorded rationale here` + `No generated story` + three evidence cards when no ADR exists; decision detail with quote, full body, timeline and referenced paths; `Still true?` inspector; commit detail with message, numstat files with present/missing labels, impact cards, unified diff and current-tree check inspector; Part inspector History & why slot showing up to two relevant decisions, `View all N decisions →`, or `No recorded why for this part` with commits-as-evidence wording.
- **Blast radius, scenarios and leaf (`blast-radius`, `blast-scenario`):**
  - `model/blast.ts` from resolved edges (`calls`, `references`, `extends` only): direct callers/callees, one-hop indirect callers, test callers (direct/indirect, test path rules), affected proposed flows, `otherNodes`, `unresolvedEdges`, graph stamp. Default anchor deterministic highest resolved degree non-file node; `listLeafCandidates` lists zero-link non-file nodes for the sidebar Leaf check.
  - Radius view: anchor bar + signature, 3-column board (callers + upstream / anchor card / callees), three impact cards (signature what-ifs, tests with honest gap note, affected flows), Not affected and Uncertainty strips, rule note. Inspector shows the signature-change claim, counts, scenario shortcuts and uncertainty.
  - Scenarios: segmented `Return shape` / `Request & signature` / `Remove`; rows labelled `breaks` / `fails` / `safe` with roles, paths/spans and reasons; counts summary; affected flow strip; honest empty scenario note; no code executed.
  - Leaf: when callers/callees/tests/indirect all zero, empty-rings visual (`0 resolved links`), three possible meanings (leaf helper, new code, dead candidate), explicit no-dead-code verdict and unresolved-edge/other-nodes info; reachable from sidebar zero-link list; non-leaf columns and flows reachable from Stop card and palette.
- **Shell wiring:** palette destinations live for Coverage & territory syllabus, Change entry, History & why, Blast radius; planned row only Agentic editing V2.3; top-bar Coverage pill live and active; rail Changes/Coverage live with view-aware active state; breadcrumbs for every new scene; `⌘3` opens Coverage overlay; Output and full-repo search become honest later-milestone toasts (not V2.2 claims); style additions follow flat neutral surfaces with no colored left-border accents.
- **Verification:** Rust/vitest model coverage, browser dev smoke on Story Room and temp clones, responsive dark/light checks, Tauri debug/release builds + shell smoke.

## Out of scope

- Any edit/approve/merge/revert/commit/push action; PR API integration; remote git fetch; runtime simulation, type-checker simulation or dead-code verdicts; server/cloud sync of coverage.
- Agentic editing plan/approval/checkpoint flow (V2.3).
- Full-repo search and Output channel; SQLite persistence (not needed for V2.2; local JSON and live reads suffice).
- Changing Story Room source files during verification (temp clone used for mapped changes and empty-history states).

## Contract delta

- New Rust/dev-bridge commands: `read_change_set`, `read_history`, `read_commit_detail` (read-only git/docs). New module `src-tauri/src/vcs.rs`.
- `AppState` adds `coverage: CoverageEntry[]` with backward-compatible normalization; Tauri app state persists it; coverage overlay on open now applies.
- New WorkbenchView values: `coverage`, `syllabus`, `chapter`, `changes`, `change-diff`, `history`, `history-decision`, `history-commit`, `blast-radius`, `blast-scenario`; new palette destinations live; `⌘3` behavior changes from toast to Coverage overlay.
- New models `coverage.ts`, `changes.ts`, `history.ts`, `blast.ts` + tests; new components `CoverageViews`, `ChangesViews`, `HistoryViews`, `BlastViews`; sidebar/overview/topbar/rail/stop/inspector/styles extended.
- Output and full-repo search no longer claim V2.2; they explain a later milestone.

## Approach

- Extend Rust `vcs.rs` and mirror in `scripts/dev-bridge.ts`; verify JSON shapes with curl/Rust tests before UI.
- Build pure derived models first (`model/{coverage,changes,history,blast}.ts`) with Vitest covering chapter/syllabus ordering, anchor staleness/refresh, noise/mapping/unit kinds and untracked new boundaries, diff parsing, referenced paths/checks, blast neighbors/scenarios/leaf/leaf candidates/selection. Then build four view modules and wire App state/effects/navigation; persist coverage through `AppState` patch; reuse `Overview` for coverage overlay.
- Keep read-only honesty: no new action verbs that imply editing; dynamic/runtime gaps named; no dead-code claims; failed git reads show inline banners with retry.
- Verify with Playwright headless against the Vite dev bridge at 1440/1280/1024 dark/light, mutate app state for staleness, temp clone for mapped change units and missing ADR history, build Tauri debug/release and run shell smoke.

## Tasks

- [x] T1 — Rust `vcs.rs` commands + tests, AppState coverage field, dev-bridge mirrors, bridge API/types.
- [x] T2 — Pure coverage/syllabus/staleness model + tests; Change model/diff parser + tests; History checks + tests; Blast radius/scenarios/leaf/leaf candidates + tests; state normalization tests.
- [x] T3 — Coverage views (overlay/syllabus/chapter/inspectors) + Overview coverage overlay + System sidebar dots + Settings apply.
- [x] T4 — Changes views (sidebar, entry, diff, inspector) + Overview callout + rail live.
- [x] T5 — History views (sidebar, overview, decision, commit, inspectors, Part History slot) + empty state.
- [x] T6 — Blast views (sidebar with Leaf check, radius, scenario, inspector) + Stop card live + palette default anchor.
- [x] T7 — Routing/breadcrumbs/topbar/rail/palette/⌘3, CSS + responsive breakpoints, copy cleanup for Output/search later-milestone toasts.
- [x] T8 — Typecheck/Vitest/Cargo/build, browser smoke + mapped clone + empty history + staleness + overlay-on-open, responsive dark/light matrix, Tauri debug/release + shell smoke, docs/spec fold-back.

## Verification

- `npm run typecheck` — pass (TS strict). `npm test` — **39/39 passed** across 6 files, including 10 new V2.2 tests in `src/model/v22.test.ts` and 2 new state-normalization/palette tests in `src/model/state.test.ts`.
- `cargo test` — **21 passed, 0 failed, 1 ignored** in 0.99 s; the ignored live Pyright test passes separately with `LANTERN_PYRIGHT_LANGSERVER=app/.tools/node_modules/.bin/pyright-langserver` (1 passed, 0.61 s).
- `npm run build` — pass (main JS 491.46 kB, TerminalView lazy 335.58 kB, MonacoCode lazy 4,144.70 kB; built in ~0.95 s).
- `npm run tauri:build` — pass; debug bundle **36.51 MiB**. `npm run tauri:release` — pass; release bundle **13.73 MiB**. `npm run smoke:shell` — final release launched in **1,060 ms**, idle RSS **96.3 MB**, `LANTERN_PAGE_LOADED`.
- Browser dev smoke on Story Room (1440×900 dark, Playwright + Vite dev bridge + real git/docs):
  - Overview: 7 parts, change callout `1 changed file outside derived code units +31 −0`, History & why slot with two ADR rows + `View all 6 decisions`.
  - Coverage overlay: 13 concepts, 0/13, 4 part tags; Syllabus: 6 ordered chapters; chapter 01 has 3 concepts; marking chapter covered persisted **3 entries** with 5 anchors; refresh state verified.
  - Staleness regression: tampering one stored anchor hash → overlay shows `1 stale` / `Needs revalidation` / `Revisit chapter 01`; chapter 01 shows the amber banner naming `Read the territory`, status STALE, `2 of 3 concepts covered · 1 stale`; refreshing clears stale back to COVERED 3/3 with progress kept.
  - History: 6 decision cards + 20 commit cards; ADR 0001 quote/body/timeline; `Still true?` = unknown (`No code paths are referenced in this record`); commit 04305d3 shows 8 files, 7 present, 3 impact cards, 183 diff lines and `partial` check.
  - Blast radius: palette default `BinderError` / Stop anchor `build_style_preview` shows callers/callees/tests/flows; Return shape scenario shows 3 rows + 1 flow chip; Leaf check lists 8 of 264 zero-link symbols; clicking `__call__` shows leaf panel, 3 meanings, no-dead-code strip and zero counts.
  - Changes (Story Room): untracked `.vscode/settings.json` in Safe to skim (`not in the code map`), 0 units, diff proof +31 lines, Open file disabled honestly.
  - Zero console errors / page errors.
- Browser smoke on a temp clone (`lantern-v22-repo`, local clone of Story Room with copied `.trail`, edits in `packages/binder/core.py` and `apps/api/.../routes.py`, new `apps/web/src/v22NewBoundary.tsx`, new test + README note): behind banner with `Open change entry`, callout `5 changed files across 3 derived units`, units `New files in apps/web` (New boundary), `State & library · packages/binder` (State shape), `Consumer surface · apps/api` (Consumer), 2 Safe to skim rows, zero approve/merge buttons; mapped diff proof for `routes.py` shows 2 added lines, graph span, enabled Open file.
- Empty-history + overlay-on-open smoke on temp clone without `docs/adr`: lands directly on Coverage overlay; History shows `No recorded rationale here`, 3 evidence cards, 0 decision cards, 20 commit cards, inspector explicitly says no ADR/decision note exists and no generated story is written; no errors.
- Responsive matrix: 1440×900, 1280×800, 1024×640 in dark and light across Overview, Coverage, Syllabus, Chapter, Changes, History, Decision, Commit, Blast radius, Blast scenario and Leaf. `documentElement/body.scrollWidth === innerWidth`; all `.stage-scroll`, `.inspector`, `.sidebar-inner`, `.topbar` and V2.2 grid/banner containers show no horizontal overflow after ellipsizing long ADR status tags in stage headers. No console/page errors. Key 1024 dark/light screenshots inspected for coverage, chapter, history, decision, blast radius, scenario and leaf.
- Visual assets: screenshots in local smoke output; no repository source of Story Room was modified (only its `.trail` cache was refreshed in an earlier slice; status still only `?? .vscode/settings.json`).

## Findings

- 2026-12-19 — **Coverage model and staleness.** Syllabus derivation lives entirely in `app/src/model/coverage.ts` and is recomputed from the current graph on every render; only concept visits are persisted in `AppState.coverage`. Staleness compares stored sorted anchor hashes with current anchors; chapter status precedence is `stale > covered > in_progress > not_started` and `nextChapter` prioritizes `stale > in_progress > not_started` so a stale chapter is surfaced with `Revisit chapter NN` instead of being buried behind new chapters. Chapter `visited %` uses covered + stale (visited) so stale progress is visible without losing it; the chip label was changed from `progress` to `visited` to avoid a misleading 100% while stale.
- 2026-12-19 — **Change entry grouping edge found in smoke.** Initially, any file absent from the current Trail code map was sent to Safe to skim, which incorrectly kept new files in existing mapped parts out of `New boundary` units. Fixed `noiseReason` so a new/untracked file inside an existing graph part is mapped as a new boundary (`graphSpan: null`), and `unitKindFor` treats both `added` and `untracked` as new files. Story Room + temp clone smoke now derives New boundary / State shape / Consumer units correctly, while `.vscode/`, root notes, tests/scripts, lockfiles and generated output remain Safe to skim. `openRepo` snapshot file lists skip hidden dirs, so `Open file` in diff proof is disabled for `.vscode/settings.json`; this is honest rather than forcing a read.
- 2026-12-19 — **History checks.** `read_history` reads only `docs/adr/*.md` and recent commits; there is no PR API. ADR 0001's `Next.js` token was initially extracted as a referenced file path, making its truth check contradict/unknown on a false positive. `extractReferencedPaths` now ignores common framework names (`Next.js`, `Node.js`, etc.), so ADR 0001 honestly reports no referenced code paths → unknown. ADR status values can be long prose; card tags and detail meta ellipsize them with `text-overflow` at narrow widths after the 1024×640 matrix caught a 100 px horizontal overflow in the decision stage header (fixed with `.stage-header > div { min-width: 0 }` and ellipsized tags).
- 2026-12-19 — **Blast radius reachability.** Selecting the default anchor via palette picks the non-file node with highest resolved in/out degree (Story Room `BinderError` in later runs). Leaf state is reachable in the UI through the Blast radius sidebar `Leaf check` (`listLeafCandidates`, 264 zero-link non-file symbols in Story Room) — clicking `__call__` shows empty rings, three meanings and explicit no-dead-code verdict. Test `"leaf candidate -> empty radius leaf state"` confirms 8 displayed candidates of 264.
- 2026-12-19 — **Empty and error states.** Temp clone with `docs/adr` removed shows `No recorded rationale here` and three evidence cards while keeping 20 commit cards; coverage overlay on open lands on Coverage without showing the plain Overview. Change entry not-a-git-tree and git errors show an inline `Changes unavailable` banner with Retry (implemented; default Story Room/temp clone are git repos). Output and full-repo search are no longer labeled V2.2 now that V2.2 is verified; they close with a later-milestone toast.
- 2026-12-19 — **Verification counts and bundle.** Vitest 39/39 (6 files), Cargo 21 passed + 1 ignored live Pyright (passes separately), debug 36.51 MiB, release 13.73 MiB, release smoke 1,060 ms / 96.3 MB idle RSS. Main JS rose to ~491 kB with the four V2.2 view modules; Monaco stays lazy (4.1 MB) and TerminalView lazy (336 kB). Vite dev smoke script had a test-harness `\s` escaping typo in `innerText` normalization (the app itself unaffected) — fixed before final assertions.
- 2026-12-19 — **Docs folded back:** `docs/01-flow.md` (§3, §4.1–4.2, §4.4–4.11, §5–6), `docs/02-model.md` (coverage/syllabus, change, history, blast radius, views/local state, validation rules), `docs/03-editor.md` (§2 frame/breakpoints, §3 V2.2 scenes + states, §4 keyboard/copy, §5 artifacts), `docs/04-agent.md` (§1 read-only VCS commands + deterministic V2.2 reading), `docs/05-build.md` (status, stack, layout, milestone, gates, risks), `PRODUCT.md`, `README.md`, `design/lantern-v2/README.md`, `specs/README.md`.
