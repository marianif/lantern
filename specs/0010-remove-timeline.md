# 0010 — Remove the timeline

Status: verified
Milestone: UI simplification (after reverted M7/M7b map experiments)
Covers: `docs/01-flow.md` (tab states, F3), `docs/03-editor.md` (anatomy, navigation, accessibility, visual rules), `README.md`
Next step: done; M8 practice in the real editor is next (M6b pending CLIs).

## Goal

Remove the remaining timeline strip from the touring surface after the map experiments were reverted: the tour is walked one stop at a time with `Back` / `Next` (and Alt+Left/Right) plus guide-pane links, with the header's `Stop {i} of {n}` as the position indicator.

## Scope

- `webview/src/components/TouringSurface.tsx`: remove the `<nav aria-label="Tour stops">` timeline block and the now-unused `visited` destructuring.
- `webview/src/styles.css`: remove the timeline CSS rules.
- Tests: update SSR assertions to require the timeline to be absent; existing navigation tests stay green.
- Docs: `docs/01-flow.md`, `docs/03-editor.md`, `README.md` updated (no timeline; stale banner between header and panes; accent/accessibility notes adjusted).

## Out of scope

- The flow map / architecture map (removed by revert commits `ebac910`, `ed73c32`).
- Changing `Back`/`Next` behavior, keyboard shortcuts, guide-pane stop links, question flow, or host state (`TouringState.visited` stays in the contract).

## Contract delta

None for host/webview messages; only DOM/CSS and docs changed.

## Verification

- `npm run typecheck` passes.
- `npm test`: 20 files, **178 tests** green; SSR tests assert the touring surface no longer renders `Tour stops` / `timeline-item` / `aria-current="step"`, while header, panes, footer, questions, ask and finish still render.
- `npm run build` passes; working tree clean after commit.

## Findings

- `TouringState.visited` is still produced by the host (progress persistence, future use) even though the current webview no longer displays it; leaving the contract unchanged avoids churn in GuideSession/store tests.
- Direct jumps remain possible through guide-pane links (`Where we came from` previous stop and tour-stop neighbors), so removing the timeline does not isolate the student to sequential navigation only.
