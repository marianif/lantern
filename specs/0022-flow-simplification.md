# 0022 — Flow simplification: Choose a path V2

Status: verified
Milestone: M20
Covers: `docs/01-flow.md` (surface states, F1, F6, F7, F8, F10, F11, F12), `docs/03-editor.md` (choosing, responsive rules, UI copy), `docs/05-build.md` (M20), README, `specs/README.md`
Next step: Closed; Choose V2 shipped in M20. Touring V2 (Open Design flow map V2) and the parked accent unification remain future work.

## Goal

Make the home screen calm and orienting: one screen, one decision. Replace the crowded Choose with the three-door V2 layout from the Open Design prototype (`lantern-choose-a-path.html`), and make startup always land on Choose instead of reopening a saved tour by itself.

## Scope

- `webview/src/components/StateSurfaces.tsx`: `ChoosingSurface` rewritten as V2 — app header (brand mark + `Lantern` + repo pill), kicker (`Code map ready · {n} flow(s)` / `no flows`), `Choose a path`, `Resume` (in-progress tour card with `Stop {i} of {n}`, stop title + `lines a–b`, rail, primary `Continue`; active-file row; up to two other recent tours), `Flows` (`Proposed by {OpenCode|Codex} from the code map.`, `Regenerate`, numbered rows with title, goal, `Starts at`, `Start`) and `Describe a goal` (single-line growing composer, round arrow `Generate tour`, note). Removed the old Choose components (tabs, entry-point rows, learning-path cards, review row, model pill/header controls, empty rows) and their unused imports.
- `webview/src/components/Icon.tsx`: added `arrow`.
- `webview/src/styles.css`: appended `.choose-v2` styles under the Lumen UI geometry using VS Code theme tokens only (no fixed hex/oklch), container queries at 480/640px, wide-tab cap 720px, focus ring on the composer, reduced motion via existing global rules.
- `src/shared/messages.ts`: `CurrentTourSummary { id, title, currentStop, stopCount, stopTitle, stopSpan }`; `ChoosingState` gains `currentTour?` and `repoName?` (existing fields kept).
- `src/panel/guideSession.ts`: `check()` no longer auto-restores a saved tour; it keeps the session fields for the saved tour and always goes through proposals (cache or agent) to `choosing`; `showChoosing()` adds `currentTour` and `repoName`; `currentTourSummary()` reads the store's current tour + progress (null when completed); when no agent is present but a saved tour exists, cached proposals are shown.
- `src/panel/states.ts`: debug choosing state gains `repoName`.
- Tests updated: `tests/webviewStates.test.tsx` (new Choose assertions, obsolete old-UI assertions replaced); `tests/fileTour.test.ts`, `tests/glossarySession.test.ts`, `tests/guideM4.test.ts` reopen tests now assert choosing + explicit `resumeTour`.

## Out of scope

- Touring / Question / Outcome / Closing / Feedback V2 redesign (only mapped in flow map V2; pending).
- Removing backend features: `entryPoints`, `paths`, `reviewDue`, `guideModel`, `guideBackend`, `chooseEntryPoint`, learning path and review handlers stay in state/session.
- Accent unification (still parked) and any color/palette change: colors stay on `--l-*` derived from VS Code theme tokens.
- Wide-tab retirement, loading-state merge, onboarding (`0019`, pending).

## Contract delta

- `ChoosingState`: new optional `currentTour` and `repoName` fields.
- Startup behavior: `check()` always ends on `choosing`; an unfinished current tour is exposed as `choosing.currentTour` and only reopens via `resume-tour`.
- UI copy: Choose V2 labels replace the old choosing copy; entry points, learning paths, Review due row, model pill and `Change backend` leave the surface; `Regenerate` moves to the Flows header (see `docs/03-editor.md`).
- `docs/01-flow.md`, `docs/03-editor.md`, `docs/05-build.md`, README and `specs/README.md` updated.

## Approach

- Extend the state and compute the resume summary on the host, then rebuild the surface.
- Port the Open Design prototype geometry/spacing/typography into `.choose-v2` CSS using the theme tokens; leave the rest of the app untouched.
- Update SSR tests and reopen tests to the new startup contract; verify with builds, previews and host smoke.

## Tasks

- [x] T1 ChoosingState + session currentTour/repoName + startup landing.
- [x] T2 Choose V2 React surface + arrow icon.
- [x] T3 `.choose-v2` CSS on VS Code theme tokens.
- [x] T4 Tests, previews, build, host smoke, docs/spec fold-back.

## Verification

- `npm run typecheck` OK.
- `npm test`: 29 files / 243 tests green.
- `npm run build`: OK (host 932.1 kB).
- SSR previews at 390/520/700px with Dark Modern + Trackly overrides, Light Modern and High Contrast Black tokens: three doors, one primary (`Continue` / first flow / active-file Start), no-flow state, bare state (goal only), no horizontal overflow.
- Host smoke on Trackly with `--enable-proposed-api=local.lantern`: `LANTERN_SMOKE_TOUR_OK`, `LANTERN_PATH_OK`, `LANTERN_WIDE_TAB_OK`, `LANTERN_SMOKE_OK touring`, `EXIT=0`.
- No hex/oklch/rgba literals added to `webview/src/styles.css` (new CSS uses `--l-*` tokens and `color-mix(in srgb)` only).

## Findings

- The Open Design flow map V2 (2026-12-18) widened the earlier brief: three doors, one sidebar surface. Decisions D1–D3 and the wide-tab retirement stay marked 'da confermare' in that map and are not implemented by this slice.
- The prototype's fixed Lumen oklch light/dark palette maps to the shipped `--l-*` tokens; in Trackly the workspace button colour is green while accent text stays blue because the accent unification is still parked.
- Reopen tests asserted the old auto-resume; the new contract is choosing + `resumeTour`, and `check()` reads cached proposals without calling the agent.
- Old choosing CSS still sits unused in `webview/src/styles.css`; removing it is a separate cleanup with no behavior change.
