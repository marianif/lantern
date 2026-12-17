# 0018 — Right-side entry points

Status: verified
Milestone: M17
Covers: `docs/03-editor.md` (Kind, UI copy), `docs/01-flow.md` (F0), `docs/05-build.md` (M17), README
Next step: Closed; right-side triggers shipped in M17.

## Goal

Keep the companion in the secondary sidebar (right side, where students read best) and make it reachable with a click from the normal VS Code UI without the command palette.

## Scope

- Editor title bar action: `lantern.open` with `$(book)` icon (`editor/title`, `navigation`, when `resourceScheme == file`), tooltip `Open Lantern`.
- Status bar item on the right: `$(book) Lantern`, tooltip `Open Lantern`, command `lantern.open`, always shown.
- `onStartupFinished` activation so the status bar item exists before the first command; the companion stays in `viewsContainers.secondarySidebar`.
- Manifest test and docs/smoke updates.

## Out of scope

- Moving the companion to the primary sidebar or adding a left Activity Bar container.
- First-run onboarding design/implementation (designer handoff; spec `0019` pending).

## Contract delta

- New visible entry points (editor title bar, status bar) both invoke `lantern.open`; no state-machine, copy or data change.
- `docs/03-editor.md` and `docs/01-flow.md` F0 list the entry points.

## Approach

- `package.json`: command icon, `editor/title` menu entry, `onStartupFinished` activation event.
- `src/extension.ts`: right-side status bar item (`createStatusBarItem(StatusBarAlignment.Right, 100)`).
- `tests/manifest.test.ts`: assertions for secondary-sidebar view, editor title bar contribution, activation events.
- Docs + host smoke.

## Tasks

- [x] T1 Manifest and status bar item.
- [x] T2 Manifest test and docs fold-back.
- [x] T3 Build, host smoke and close-out.

## Verification

- `npm run typecheck`
- `npm test`
- `npm run build`
- Extension Development Host smoke and manual click check on the editor title icon / status bar item.

## Findings

- User reads better with the companion on the right; keeping `secondarySidebar` and adding right-side triggers (editor title bar + status bar) avoids the left Activity Bar move.
- Verification: `npm run typecheck` OK; `npm test` 29 files / 246 tests green (new `tests/manifest.test.ts`); `npm run build` host 931.1 kB; Extension Development Host smoke on Trackly passed `LANTERN_SMOKE_TOUR_OK`, `LANTERN_PATH_OK`, `LANTERN_OPEN_IN_FILE_OK`, `LANTERN_WIDE_TAB_OK`, `LANTERN_SMOKE_OK touring`, `EXIT=0`.
- Manual click check on the editor title bar book icon and the right status bar item remains for the user after `Developer: Reload Window`.
