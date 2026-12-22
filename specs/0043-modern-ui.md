# 0043 — Modern UI: layered workbench (A + C)

- **Status:** verified
- **Milestone:** UI modernization — layered workbench
- **Date:** 2026-12-22
- **Covers:** `docs/07-ui.md` (surface ladder, shell, component language), `docs/05-build.md`, `PRODUCT.md`, `README.md`, `AGENTS.md`
- **Preceded by:** spec 0042 (extension host). User direction: modernize the whole UI, which felt flat and brutalist on one plane, toward rounded layered surfaces like the VS Code reference (frame, panels in the foreground, raised controls).
- **Design round:** interview + four single-page Open Design studies in project `lantern-v2-22c4` — `ui-modern-a.html` (Gutters), `ui-modern-b.html` (Framed with indigo frame), `ui-modern-c.html` (Desk), `ui-modern-d.html` (A + C) plus `ui-modern-index.html` (live previews + comparison table). User picked **A + C = D**.

## Context

Specs 0038–0042 left the workbench on a single `#202020` plane separated by 1 px hairlines, with 4–6 px radii and an uppercase micro-label voice. The approved study **D · A + C** keeps the pro density of the Gutters structure (neutral graphite frame, three floating cards on an 8 px gutter, rail + sidebar in one card, thin status bar in the frame) and borrows the softness of Desk (rounded pills, sentence-case labels, card-style sidebar steps, quiet shadows, balanced spacing). Locked choices from the interview: neutral graphite frame with the Lantern blue accent, balanced character, rail + sidebar in one card, thin status bar in the frame, fewer uppercase mono eyebrows / sentence case, light and dark parity; first pass shell + Overview, Files, Plugins, then all views.

## Scope

### Tokens (`app/src/styles.css` top `:root` + `html[data-theme='light']`)
- Palette remapped to the D ladder (dark / light): frame/canvas `#101011` / `#e7e7e4`; panel `#19191b` / `#ffffff`; surface (card) `#212124` / `#f7f7f5`; surface-2 (raised) `#29292d` / `#f0f0ee`; surface-3 `#313136` / `#e8e8e6`; line `rgba(255,255,255,.07)` / `rgba(18,20,28,.08)` and line-strong `.13` / `.16`; text `#eeedef` / `#1d1e22`, `-2` `#aaa9b1` / `#5f6068`, `-3` `#82818a` / `#80818a`, `-4` `#64636c` / `#9e9fa8`; blue `#6faaf9` / `#2378d6`, fill `#2f80e8` / `#2383e2`; amber/green/red tones; code-bg `#161618` / `#f7f7f5`, code-head `#1c1c1f` / `#efefed`; focus ring and popover shadow updated.
- New geometry/elevation tokens: `--panel-line`, `--area-selected` (`#202b3c` / `#e9f2fd`), `--seg-track`, `--r-panel: 13px`, `--r-card: 11px`, `--r-ctrl: 8px`, `--r-chip: 7px`, `--gap-panel: 8px`, `--panel-shadow` (inset top highlight in dark + low drop shadow), `--card-shadow`, `--status-text`, `--status-icon`.
- Because every component already reads these variables, the remap restyles all existing views without touching their logic.

### Shell
- `app/src/App.tsx`: inside `.workspace`, `Rail` and the conditional sidebar are wrapped in one `.side-card` element (no state/logic change).
- Appended CSS sections at the end of `styles.css`: `modern UI: layered workbench (spec 0043)` and `modern UI: component polish (spec 0043)` (+ a small polish pass 2).
- Top bar: chrome on the frame (transparent, no bottom border, 48 px); brand mark becomes a blue filled square with white lantern glyph (`BrandMark` via `.brand-mark` + `.mark-dot`); repo pill quieter; status (`sync-pill`), reading pill, Coverage, `Jump to…` pill and raised 28 px icon buttons (sidebar toggle, dock toggle, theme, settings); active toggles blue-soft; inline breadcrumb.
- Workspace: 8 px gutter (`--gap-panel`), padding 0 8 px. `.side-card` = one rounded panel holding the 46 px rail and the sidebar (rail transparent, active item blue-soft, 34 px items, rail separator line hidden; the card collapses to the rail when the sidebar is closed). `.sidebar` loses its border/background; heads, labels, tree rows and `← Back` row restyled for the card. `.stage` becomes a rounded panel (`--panel`, hairline, radius, shadow); `.stage-scroll` padding 24×26 (20×20 ≤1360, 16×16 ≤1120); stage title 27 px/650, `.stage-lede` 12.5 px `--text-2`, `.eyebrow` sentence-case 11.5 px, `.stamp-chip` card tone.
- `.right-dock` becomes a rounded card with hairline/shadow; header 52 px with the title as a pill (`● Agent` with ready/off dot) and a ghost close; resizer extends 5 px into the gutter with a 2 px blue inset line on hover. Agent panel inner polish (eyebrow, suggestion pills, model select, read-only tag, composer card).
- `.bottom-panel` becomes a rounded card with 8 px margin above the status bar; header transparent, tabs as pills. `.footbar` is a 30 px transparent status strip in the frame (terminal/problems/output quiet pills left, meta right).
- Overview sidebar (`JourneySidebar`, `.jrn-*`): header transformed to the study's “Where you are” block; “What next” steps become soft `--surface` cards with 7 px gap, soft kind pills without coloured outlines, hover `--surface-2`.

### Components and labels
- `.panel` cards: `--surface`, `--r-card`, hairline, `--card-shadow`, 16×18 px; headings 14.5 px/640, descriptions 11.5 px `--text-3`. `.area-card` raised to `--surface-2` (hover `--surface-3`; selected `--area-selected` + blue line + 3 px blue-soft ring). `.stat-tile` / `.area-chapter-card` on `--surface-2`; banner/card radii.
- Buttons: `.btn` 32 px radius `--r-ctrl` weight 560; `.small` 28 px radius 7; `.lg` 36 px radius 9; primary keeps the inset highlight; secondary `--surface-2`. Kbd, link buttons, inputs follow.
- Labels: a single grouped override neutralises `text-transform: uppercase` / letter-spacing for the label classes (`.eyebrow`, `.area-col-label`, `.sy-label`, `.covd-col-label`, `.st-label`, `.st-sublabel`, `.pg-side-title`, `.pg-side-soon`, `.pg-side-section`, `.pg-eyebrow`, `.pg-modal-label`, `.git-group-label`, `.git-pane-title`, `.git-section-label`, `.jrn-eyebrow`, `.jrn-cmp-label`, `.jrn-kind`, `.know-label`, `.area-block-label`, `.entry-tag`, `.chg-label`, `.rs-title`, `.status-tag`, `.file-status`, `.kind-tag`, `.palette-group`, and the remaining micro-label classes); visible label sizes raised where needed.
- Git sidebar tabs as pill segments; Files view: floating pill file tabs on the panel, rounded `.editor-card`, transparent editor header/status bars; Plugins page: sentence-case sidebar, 32 px pill items, `Soon` chip as a soft pill, pill category chips, pill search field, `--r-card` featured/card panels; modals (`.settings-modal`, `.pg-modal`, folder dialog) 16 px radius, palette 14 px, pill segmented theme control, pill switches, scoped row radius.
- Scrollbars: thin content-box thumbs on the long scrollers.
- Behaviour, routes, keyboard shortcuts, copy (except casing driven by CSS), persistence and Rust code unchanged.

### Out of scope
- No new features or navigation changes; no redesign of Welcome/Syncing layouts beyond inheriting tokens; Monaco theme untouched; code-bearing plugin surfaces unchanged; desktop click-through in the packaged app remains a manual check.

## Verification

- `npm run typecheck` (also part of `npm run build`) — pass.
- `npm test` — **145 passed across 20 files**, unchanged.
- `npm run build` — pass; main JS **718.12 kB** (gzip **200.34 kB**; +0.05 kB raw over 0042), main CSS **219.29 kB** (gzip **33.71 kB**; +15.86 kB raw / +2.98 kB gzip over 0042).
- `npm run tauri:build` — debug bundle **40.41 MiB** (unchanged); `npm run tauri:release` — release bundle **15.50 MiB** (unchanged); `npm run smoke:shell` — launched (`LANTERN_PAGE_LOADED`), **1,625 ms**, idle RSS **93.5 MB**, bundle 15.5 MB.
- **Playwright `plugins-smoke.mjs` (Vite dev bridge, fixture repo, 1440×1000): 80/80 checks passed, zero page/console errors.** The single test-script change: the Settings label expectation now reads sentence-case `Plugins` instead of CSS-uppercased `PLUGINS` (the label casing changed by design). `plugins-1280.mjs`: no overflow at 1280×900 (stage 638 px).
- **Visual QA (Playwright screenshots, headless Chromium):** Overview in dark and light at 1440×1000 and 1280×900; sidebar closed (rail-only card); area selected (blue ring + “Open area” sidebar); Files (Monaco open on a Python file, light + dark); Plugins Discover / detail / Installed / Local / Install modal; Git Changes, Commits and Decisions; Coverage, Syllabus, Flow, Blast radius; Settings; Command palette; Terminal bottom panel; Welcome — zero console errors and no horizontal overflow at 1440 and 1280. Screenshots: `TMP/ui-modern/app-shots/` (`v2-*`, `v4-*`, `w1280-*`) and regenerated `TMP/plugins-impl-shots/` (`01`–`22`).
- Study/preview files in Open Design `lantern-v2-22c4` (`ui-modern-index.html`, `ui-modern-a/b/c/d.html`) were verified served (200) and opened in Brave; they remain design archive, not product truth.

## Findings

- **2026-12-22 — Layering through tokens, not rewrites.** Remapping the existing `--canvas/--panel/--surface/--surface-2/--surface-3/--line*` tokens to the new ladder and appending scoped override sections restyled every view while leaving component logic, copy and Rust untouched; only `App.tsx` needed a structural change (`.side-card`).
- **2026-12-22 — One card for rail + sidebar.** Wrapping `Rail` and the sidebar in `.side-card` makes the left side a single rounded panel, and when the sidebar is closed the same card collapses to the 46 px rail. No sidebar state, shortcuts or plugin registry behaviour changed.
- **2026-12-22 — The uppercase voice lived in CSS, not copy.** Copy is authored in sentence case; neutralising `text-transform`/`letter-spacing` on the label selectors flipped eyebrows, step chips, plugin labels, settings groups and map columns to sentence case in one place. The smoke's Settings label check was the only expectation that had to follow.
- **2026-12-22 — Cards inside cards need the raised rung.** On Overview, `.area-card` originally shared `.panel`'s surface, flattening the map; moving it to `--surface-2` with a blue soft ring on selection restored the card-on-card depth of the study.
- **2026-12-22 — The gutter stays functional.** The dock resizer now reaches 5 px into the 8 px gutter and highlights a 2 px blue inset line on hover; the bottom panel sits as a card between the workspace row and the in-frame status bar, so both open states keep the frame rhythm.
- **2026-12-22 — One palette, two themes.** All tokens have explicit dark and light counterparts; the visual pass checked Overview, Files, Plugins, Git, Coverage, Settings, palette and bottom panel in both themes. No gradients, glass or coloured left borders were introduced.