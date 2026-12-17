# 0017 — Interface redesign

Status: verified
Milestone: Interface redesign
Covers: `docs/03-editor.md` (Kind, Anatomy, Other states, Responsive, Visual rules, Accessibility, UI copy), `docs/01-flow.md` (views/commands affected by sidebar companion), `docs/05-build.md` (milestone/backlog)
Next step: Closed; M16 shipped and temporary design handoff artifacts removed.

## Goal

Implement the accepted V1 interface redesign: a secondary-sidebar companion (native editor as the code stage) as the primary surface, with the existing wide editor tab kept as the secondary variant. The state machine and agent behavior do not change.

## Scope

- Redesigned webview surfaces shared by both hosts: companion layout with stop plate, `Stop` / `Glossary` / `Ask` tabs, pinned footer and Ask composer, choosing ledger/tabs, question radiogroup, Markdown teach-back, path/glossary/loading/error/finish states.
- Secondary-sidebar `WebviewViewProvider` (`lantern.companion`) as the default `lantern.open` surface; `lantern.openInEditor` keeps the wide editor tab; `lantern.tourFile` opens the companion.
- Shared host controller per workspace root so sidebar view and editor panel reuse one `GuideSession`; native editor decoration/reveal on stop and reference changes for the sidebar target.
- Docs/copy/test fold-back and the cleanup of temporary `design/` handoff artifacts when verified.

## Out of scope

- State machine, schema, prompts, agent calls, storage formats.
- New features from the V2 backlog (idiom translator, blast radius, notes, Socratic hints, export).
- Invented brand identity: Bracketflame stays out of product UI/CSS.

## Contract delta

- Host→webview state message carries `viewMode: "sidebar" | "panel"`.
- New command `lantern.openInEditor`; `lantern.open` opens the secondary-sidebar companion; `lantern.tourFile` targets the companion.
- Accepted UI copy/layout facts are folded into `docs/03-editor.md`; error/action copy and flows stay as documented in `docs/01-flow.md`.

## Approach

- `src/panel/LanternController.ts`: shared session/controller, webview HTML + CSP, message routing, target attachments, native editor open/decorations/reveal, central state registry.
- `src/panel/LanternPanel.ts` + `src/panel/LanternCompanion.ts`: editor-tab and secondary-sidebar adapters; `extension.ts` command routing.
- `webview/src`: rewrite `App.tsx`, `TouringSurface.tsx`, `StateSurfaces.tsx`, `CodePane.tsx` and `styles.css` to the accepted design, keeping existing handlers/protocol.
- Update `docs/03-editor.md`, `docs/01-flow.md`, `docs/05-build.md`, README, snapshot/unit/host tests; then remove `design/` handoff artifacts and gallery tooling.

## Tasks

- [x] T1 Shared host controller, sidebar provider, commands, native editor stage.
- [x] T2 Redesigned webview components and CSS for both view modes.
- [x] T3 Tests and copy/docs fold-back.
- [x] T4 Build, host smoke/live verification, and handoff cleanup.

## Verification

- `npm run typecheck`
- `npm test`
- `npm run build`
- Extension Development Host smoke for companion + wide tab + file tour, plus manual Light/Dark/High Contrast and keyboard checks.

## Findings

- Accepted design handoff is at `/Users/marianif/Library/Application Support/Open Design/namespaces/release-stable/data/projects/43da372d-ce9b-42fa-8c0a-a49e6ecb0262` (round 2). One product fix during build: pin the Ask composer above the footer inside the Ask tab.
- Implemented on one `LanternController` per root with a sidebar `WebviewViewProvider` (`lantern.companion`) and the existing `LanternPanel` editor-tab adapter; `lantern.open` focuses the companion, `lantern.openInEditor` opens the wide tab, and `lantern.tourFile` targets the companion.
- Verification: `npm run typecheck` OK; `npm test` 28 files / 244 tests green; `npm run build` host 930.8 kB; Extension Development Host smoke on Trackly (`LANTERN_SMOKE_EXPECT=touring`, saved tour) passed `LANTERN_SMOKE_TOUR_OK`, `LANTERN_PATH_OK`, `LANTERN_OPEN_IN_FILE_OK`, `LANTERN_WIDE_TAB_OK`, `LANTERN_SMOKE_OK touring`, `EXIT=0`.
- Temporary `design/` handoff artifacts, gallery generator, `design:gallery` script and tsconfig include were removed after verification, as recorded in `design/README.md` before deletion.
