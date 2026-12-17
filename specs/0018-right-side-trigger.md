# 0018 — Right-side entry points

Status: verified
Milestone: M17
Covers: `docs/03-editor.md` (Kind, UI copy), `docs/01-flow.md` (F0), `docs/05-build.md` (M17), README
Next step: Closed; right-side triggers shipped in M17.

## Goal

Keep the companion in the secondary sidebar (right side, where students read best) and make it reachable with a click from the normal VS Code UI without the command palette.

## Scope

- Right-side title bar action: `lantern.open` with `$(book)` icon (`menus.titleBar`, `navigation`, order 20000; proposed `contribTitleBar` menu id enabled via `enabledApiProposals` and `--enable-proposed-api=local.lantern` in `.vscode/launch.json`), tooltip `Open Lantern`. The earlier `editor/title` contribution was removed because the native Open in Agents button overwrites that slot.
- Status bar item on the right: `$(book) Lantern`, tooltip `Open Lantern`, command `lantern.open`, always shown.
- `onStartupFinished` activation so the status bar item exists before the first command; the companion stays in `viewsContainers.secondarySidebar`.
- Manifest test and docs/smoke updates.

## Out of scope

- Moving the companion to the primary sidebar or adding a left Activity Bar container.
- First-run onboarding design/implementation (designer handoff; spec `0019` pending).

## Contract delta

- New visible entry points (right-side title bar, status bar) both invoke `lantern.open`; no state-machine, copy or data change.
- `docs/03-editor.md` and `docs/01-flow.md` F0 list the entry points.

## Approach

- `package.json`: command icon, `titleBar` menu entry, `enabledApiProposals: ["contribTitleBar"]`, `onStartupFinished` activation event; `.vscode/launch.json` adds `--enable-proposed-api=local.lantern`.
- `src/extension.ts`: right-side status bar item (`createStatusBarItem(StatusBarAlignment.Right, 100)`).
- `tests/manifest.test.ts`: assertions for secondary-sidebar view, `titleBar` contribution, proposed API declaration, activation events.
- Docs + host smoke.

## Tasks

- [x] T1 Manifest and status bar item.
- [x] T2 Manifest test and docs fold-back.
- [x] T3 Build, host smoke and close-out.

## Verification

- `npm run typecheck`
- `npm test`
- `npm run build`
- Extension Development Host smoke (with `--enable-proposed-api=local.lantern`) and manual click check on the right title bar book icon / status bar item.

## Findings

- User reads better with the companion on the right; keeping `secondarySidebar` and adding right-side triggers (title bar + status bar) avoids the left Activity Bar move.
- The `editor/title` icon was hidden/overwritten by VS Code's native Open in Agents title-bar action; moved to the proposed `titleBar` menu id (right side near Update/layout controls) with status bar fallback. Host smoke with the old manifest logged `titleBar is a proposed menu identifier`; with `--enable-proposed-api=local.lantern` the contribution is enabled in the Extension Development Host.
- Verification: `npm run typecheck` OK; `npm test` 29 files / 246 tests green (new `tests/manifest.test.ts`); `npm run build` host 931.1 kB; Extension Development Host smoke on Trackly passed `LANTERN_SMOKE_TOUR_OK`, `LANTERN_PATH_OK`, `LANTERN_OPEN_IN_FILE_OK`, `LANTERN_WIDE_TAB_OK`, `LANTERN_SMOKE_OK touring`, `EXIT=0`.
- Manual click check on the right title bar book icon and the right status bar item remains for the user after `Developer: Reload Window` (or F5 with the updated launch config).
