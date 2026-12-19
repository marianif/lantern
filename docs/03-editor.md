# Lantern — Workbench design and surfaces

V2 workbench, designed from scratch in Open Design (`Lantern V2`: `brand-brief.md`, `design-system.html`, `index.html`, `states.html`, `chrome.html`, `change-entry.html`, `history-why.html`, `blast-radius.html`, `multi-rep.html`, `coverage-syllabus.html`). This document is the implementation truth; the Open Design project is the visual prototype reference.

## 1. Visual language: flat Notion craftsmanship

- **Direction:** flat, calm, airy, modern; Notion-like surfaces + Linear clarity. Dark default, light theme with a toggle (also System in Settings).
- **Never:** glow, neon/Tron styling, gradients, glassmorphism/heavy blur, colored shadows, editorials serif in the chrome, brutalism, hero/landing pages, wizard simplification, card walls, gamification/streaks, purple AI-slop.
- **No colored left borders on rounded cards/blocks.** No accent `border-left`, inset left accent bars or box-shadows following rounded corners. Use surface tone, background contrast, spacing, a neutral/full border or a full focus outline. (Global AGENTS rule, 19 Dec 2026.)
- **Surfaces:** canvas, panel, surface, surface-2, surface-3; 1px hairlines; radii 4 (controls), 5–6 (tags/buttons), 6 (nodes/cards), 7–8 (panels/sheets), 10 (floating layer). Shadow only on floating layers (palette, settings modal, toast): neutral soft shadow, no colored glow.
- **Color:** neutrals carry ~90%; **blue** = primary action, links, focus, selection, covered; **amber** = flow/path attention, staleness, next-up; **green** = valid/test/covered confirmation sparingly; **red** = hard error/removal only. No decorative color.
- **Type:** SF Pro / system sans; SF Mono/system mono for code, paths, IDs, line references, small captions. Heading scale ~20–24 px/600; body 12–13; UI chrome 11–12; mono 8.5–12 depending context. No ALL-CAPS editorial serif; small uppercase labels only for metadata.
- **Motion:** restrained and functional 120–220 ms; prefer opacity/simple transitions; no decorative loops; respect `prefers-reduced-motion` (Settings Reduce motion maps to it).

### Dark / light tokens (source of truth for the build)

| Token | Dark | Light |
|---|---|---|
| canvas | `#191919` | `#FFFFFF` |
| panel | `#202020` | `#F7F7F5` |
| surface | `#202020` | `#FFFFFF` |
| surface-2 | `#272727` | `#F1F1EF` |
| surface-3 | `#303030` | `#E8E8E6` |
| line / line-strong | `#2F2F2F` / `#424242` | `#E6E6E4` / `#D3D3D0` |
| text / text-2 / text-3 / text-4 | `#EBEBEB` / `#ADADAD` / `#919191` / `#6E6E6E` | `#37352F` / `#6A6964` / `#7C7B76` / `#9B9A97` |
| blue / blue-fill | `#6AA6F8` / `#2F80E8` | `#2383E2` / `#2383E2` |
| amber | `#E0A36B` | `#C2772F` |
| green | `#7FC99A` | `#2F8F5B` |
| red | `#E58780` | `#C2685F` |
| code-bg / code-head | `#1E1E1E` / `#252525` | `#F7F7F5` / `#EFEFED` |

Monaco uses a paired theme per mode (flat neutral syntax palette; line highlight is a blue-soft band with a 2px inset left edge on a **line**, never on rounded cards).

## 2. Frame

- **Top bar (48 px, flat panel):** native macOS title bar/traffic lights (the Tauri window keeps standard decorations), brand mark + `Lantern`, repo pill (`storyroom` + branch), code-map status pill (`Code map · In sync` blue dot / `Behind` amber / `Unavailable` red / `Syncing` blue while refreshing), clickable breadcrumb, top actions: `Coverage` pill, `Jump to…` palette trigger `⌘K`, theme sun/moon button, Settings gear. No model/backend controls, no fake traffic lights in the web content.
- **Rail (48 px):** System map, Files, Search (palette), `Change entry` (badge = working-tree entries from `git status --porcelain`; hidden when zero), spacer, Coverage, Settings. Active rail item uses surface-3 + blue icon; no neon bar.
- **Sidebar (252 px; 222 / 202 / 184 px at ≤1360 / ≤1220 / ≤1120):** one panel per mode (see `docs/01-flow.md`): V2.0 ships System tree and Files tree; later slices add Changes, Flow, Syllabus, History & why, Blast radius/Scenarios. Section headers use small neutral cap labels, body rows 25–28 px, hover surface-2, selected surface-3.
- **Stage (flex):** the object scene; padding 20–26 px (14 px at ≤1120); scrolls vertically if needed; never horizontal page scroll (code blocks own their horizontal scroll). Files uses full-height tabs + Monaco + 26 px status bar.
- **Inspector (340 px; 304 / 288 / 264 px at ≤1360 / ≤1220 / ≤1120):** contextual Guide/Inspector panel. Eyebrow + provenance chips on top, title, mono path, claims as a neutral `surface-2` block with a full 1px neutral border and 6px radius (never a colored left border), facts grid (2 columns, 1 at ≤1120), evidence rows, scoped actions, disabled Ask shell at bottom in V2.0. No global chat.
- **Footbar (28 px):** Terminal / Problems / Output anchors (planned V2.1 toast; hidden at ≤1120), code-map node count + status, guide status (`Local guide · off` amber dot; no agent in V2.0), `Read-only` label.
- **Breakpoints (implemented):** primary 1440×900; verified 1280×800 and 1024×640 in dark and light. Widths compress instead of hiding panels so the Files tree and inspector stay usable at 1024: ≤1360 sidebar 222 / inspector 304; ≤1220 sidebar 202 / inspector 288, Coverage and Jump-to labels become icon-only, overview grid and info strip stack to one column, Settings body to one column; ≤1120 sidebar 190 / inspector 274, facts become one column, footbar tabs hidden; ≤1024 sidebar 184 / inspector 264, branch hidden in the repo pill. No horizontal page overflow at any verified size.

## 3. Screen inventory and layout notes

| Screen | Stage | Inspector focus |
|---|---|---|
| Welcome layer (V2.0) | full-window flat layer with brand top, centered headline, `Open folder…`, local recent repos, local promise, version foot | no inspector |
| Syncing layer (V2.0) | full-window layer, brand + repo + `Syncing…`, three read steps (Repository files / Trail code map / Territory overview), no skip | no inspector |
| Territory Overview (V2.0) | header + graph stamp, behind banner when needed, 4 summary tiles, territory map by layer, resolved cross-part edge chips, entry candidates + hotspots panels, unknowns/languages/no-verdict strip; unavailable state with command, `Try again`, `Open Files` | selected part derived claim, facts, connections, evidence files, entry candidates, disabled Ask |
| Files (V2.0) | tabs, Monaco read-only at real content, language + Read-only tags, status bar (cursor, lines, bytes, language) | file facts (language, lines, size, code map membership, group, access), code-map evidence, `Show in System map` (disabled when not in map), `Open flow` (V2.1), disabled Ask |
| Settings modal (V2.0) | 880 px modal over dimmed workbench: Appearance, Reading, Local guide, Code map, Local data; Cancel / Done | — |
| Command palette (V2.0) | 580 px dialog, filter, grouped implemented destinations + planned tagged items, ↑/↓/Enter/Esc footer | — |

Planned V2.1–V2.2 surfaces (design reference in Open Design, not built yet):

| Screen | Stage | Inspector focus |
|---|---|---|
| Component zoom | three-column boundary board (Depends on · Inside · Used by), boundary foot, two note cards | anchored reading, evidence, **History & why** entry, Ask |
| Flow · Map | flow board across boundaries + explicit view switcher + notes | flow step guide with anchored claim |
| Flow · Sequence | lifelines + 8 messages; selected 05 in amber | message guide with evidence |
| Flow · Data flow | 5 ordered transformation stages with field chips | stage guide |
| Flow · Narrative | 3 anchored prose chapters | narrated/graph provenance + evidence |
| Stop/Proof | code stage in Monaco at anchored lines; stop header + range chip; chips | anchored explanation, connections, **Blast radius** card, Ask (submits → answer) |
| Coverage | Overview + coverage overlay banner and map tags; inspector stats/next/syllabus entry | coverage summary, next chapter |
| Syllabus / Chapter / Stale | progress bar + 6 ordered chapter rows; concept rows + summary; stale banner + changed list + expired claims | why order / chapter rules / stale revisit |
| Change entry / Diff | stats + ordered units + Safe to skim; diff code stage with hunk + anchored note | why this change matters / proof claims |
| History decision / commit / empty | ADR quote + timeline; commit message + files + hunk + impact; empty evidence cards | **Still true?** checks; provenance `history` + `graph` |
| Blast radius / Scenario / Leaf | 3-column radius board + impact cards; scenario segmented + rows + flow strip; empty rings + possible meanings | "If this signature changes" claims with uncertainty |

Surface states (loading, stale, behind, unavailable, no agent, failed, answer, errors) follow `docs/01-flow.md`; every state is a real screen or panel, never a toast-only explanation.

## 4. Copy and accessibility

- UI copy is **English**; labels in prototypes are the reference (e.g. `Open folder…`, `Choose a path` is legacy and absent, `Open change entry →`, `Revisit chapter 05 →`, `No recorded rationale here`).
- Sample data uses Story Room (`storyroom`, Python/FastAPI + React/TS): Journey API, Journey store, Binder, Operators, `routes.py`, `store.py`, etc. Tests/scripts are Support and de-emphasized in the map/tree.
- Keyboard: visible 2px blue focus outline (offset 2), `⌘K` toggles the palette (↑/↓/Enter inside it), `⌘1` goes to Overview, `⌘2`/`⌘3` show the planned Flow/Coverage toasts in V2.0, Escape closes the path dialog, palette or Settings; controls are real buttons/inputs.
- Contrast: body/secondary text meets readable contrast in both themes; never use color alone for status (dot + label + icon/tag).
- Icons: 1.5–1.75 stroke rounded line icons, no emoji in chrome.

## 5. Design artifacts

- Open Design project `Lantern V2` (local) holds the full interactive mock: `index.html` is the integrated walkthrough; `design-system.html` is the token/component sheet; feature decks are `states.html`, `chrome.html`, `change-entry.html`, `history-why.html`, `blast-radius.html`, `multi-rep.html`, `coverage-syllabus.html`.
- The Open Design prototype is **design only**: static HTML/CSS/JS with sample data, no accounts, no backend, no repository touches. The implemented V2.0 app lives in `app/` and follows the same tokens; its `src/styles.css` is the compiled implementation of this section.
- Claims and honest/stale notes in the mocks use neutral `surface-2` blocks with a full 1px neutral border and 6px radius (no colored left borders). The app uses the same treatment (`.claim`, `.fact`, evidence rows, settings cards); keep the rule: no accent `border-left` on rounded cards or blocks; use surface tone, spacing, a neutral full border or a full focus outline.
