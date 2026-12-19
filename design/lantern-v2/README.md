# Lantern V2 — design reference

Design was produced directly in the local Open Design project **Lantern V2** (flat Notion direction, dark default + light; no backend, static HTML mock with Story Room sample data). The prototype is design-only: no accounts, connections, or repository access. The **app now implements V2.0, V2.1a and V2.1b** in `app/` (Tauri + React/Vite + Monaco; see `specs/0023`, `specs/0024`, `specs/0025`): Territory, Component zoom, Flow with four lenses, Stop/Proof, LSP language intelligence, PTY terminal/Problems and the optional Codex read-only scoped guide. The remaining prototype surfaces are the design reference for the pending V2.2 slice.

Prototype files in the Open Design project:

- `brief` → `brand-brief.md` (tone, palette, anti-patterns)
- `index.html` — integrated clickable walkthrough (Welcome → Syncing → Overview → Component/History → Flow/lenses → Stop/Blast radius → Coverage/Syllabus → Change entry/Diff → Files → Settings; ⌘K palette with all surfaces and edge states)
- `design-system.html` — tokens, typography, components, do/don't
- `states.html` — 8 P1 states (syncing, behind, unavailable, no agent, stale claim, loading, failed, scoped answer)
- `chrome.html` — Welcome, Files free reading, Settings modal
- `change-entry.html` — E8 change entry and diff proof
- `history-why.html` — E4 decisions, commit evidence, no recorded why
- `blast-radius.html` — E7 radius, break scenarios, leaf edge
- `multi-rep.html` — E6 Map / Sequence / Data flow / Narrative lenses
- `coverage-syllabus.html` — E5 coverage overlay, syllabus, chapter detail, stale chapter

Implementation truth is `docs/03-editor.md` (tokens, workbench frame, surfaces, copy) and `docs/01-flow.md` (state flow). The global rule from 19 Dec 2026 — **no colored left borders on rounded cards or blocks** — is already applied in the mocks: claims and honest/stale notes use neutral `surface-2` blocks with a full 1px neutral border and 6px radius. Keep it during porting; use surface tone, spacing, a neutral full border or a full focus outline instead of accent bars.
