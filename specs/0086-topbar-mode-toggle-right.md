# 0086 — Workbench/Agent mode toggle on the right

- **Status:** verified
- **Milestone:** Top-bar layout — `Workbench | Agent` segmented control moved from the left cluster to the right-hand actions
- **Date:** 2026-12-26
- **Covers:** `app/src/components/TopBar.tsx`, `docs/01-flow.md` §3, `docs/07-ui.md` top bar / Agent workspace mode
- **Preceded by:** spec 0085 (design system interview)

## Context

The `Workbench | Agent` segmented control (spec 0078) sat in the left cluster right after the repository pill and before the code map sync pill and breadcrumb. The author asked to move it to the right of the top bar.

## Scope

- **Right-hand placement:** the `.shell-mode` group (`role="group"`, `aria-label="Workspace mode"`, both buttons unchanged) is now the first child of `.top-actions` in `TopBar.tsx` — right of the breadcrumb, before the reading pill, search trigger, dock toggle, theme button and settings.
- **Unchanged behavior:** same buttons, labels, icons, pressed states, `onShellModeChange`, persistence (`lantern-shell-mode-v1`) and visibility in Agent mode; the code map sync pill and breadcrumb keep their positions on the left.
- **No CSS change:** `.shell-mode` and `.topbar.shell-agent` rules already work inside `.top-actions`; the group keeps its 32 px pill height in the 28–32 px action cluster.
- **Truth:** `docs/01-flow.md` §3 and `docs/07-ui.md` (top bar / Agent workspace mode) now place the toggle in `.top-actions` on the right instead of after the repository pill.

## Out of scope

- Moving the code map sync pill, changing mode-switch behavior or persistence, reordering the other top-bar actions, app/plugin version bumps, a new release or site deploy.

## Contract delta

None in code contracts; only the top-bar position described in `docs/01-flow.md` and `docs/07-ui.md` changes.

## Verification

- `npx tsc --noEmit` clean.
- Vitest **252/252** across 29 files.
- `npm run smoke:flow` **19/19** and `npm run smoke:agent` **11/11** (both still find `.shell-mode button` and switch Workbench ⇄ Agent).
- DOM order check in the browser smoke / static source: `.shell-mode` follows `.breadcrumb` and precedes `.reading-pill`/`.search-trigger` inside `.top-actions`.

## Findings

- The screenshot cropped the mode switch and the `Code map · In sync` pill together; the switch was read as the subject because it was the leftmost control in the crop and the author's phrase was "now it's on the left". If the sync pill was meant instead, that is a separate one-line move.
