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

- **Top bar (48 px, flat panel):** native macOS title bar/traffic lights (the Tauri window keeps standard decorations), brand mark + `Lantern`, repo pill (`storyroom` + branch), code-map status pill (`Code map · In sync` blue dot / `Behind` amber / `Unavailable` red / `Syncing` blue while refreshing), clickable breadcrumb (extends through Coverage overlay, Syllabus/Chapter, Changes/Diff, History/Decision/Commit and Blast radius/Scenario), top actions: `Coverage` pill (opens the overlay, active on coverage/syllabus/chapter), `Jump to…` palette trigger `⌘K`, theme sun/moon button, Settings gear. No model/backend controls, no fake traffic lights in the web content.
- **Rail (48 px):** System map, Files, Search (palette), `Change entry` (badge = working-tree entries from `git status --porcelain`, hidden when zero), spacer, Coverage, Settings. All live: Change entry/Change diff highlight the Changes button, coverage/syllabus/chapter highlight Coverage, Files highlights Files, all other scenes highlight System map. Active rail item uses surface-3 + blue icon; no neon bar.
- **Sidebar (252 px; 222 / 202 / 184 px at ≤1360 / ≤1220 / ≤1120):** one panel per mode (see `docs/01-flow.md`): System tree (with part coverage dots), Files tree, **Flow** (traced flow + proposals + active steps), **Changes** (derived units, files +/−, Safe to skim), **Syllabus** (ordered chapters, status dots, stale covered counts), **History & why** (decision records + recent commits) and **Blast radius** (scenarios, callers/callees/tests, affected flows, Leaf check picker). Section headers use small neutral cap labels, body rows 25–28 px, hover surface-2, selected surface-3.
- **Stage (flex):** the object scene; padding 20–26 px (14 px at ≤1120; Stop 16/20 px); scrolls vertically if needed; never horizontal page scroll (code blocks and the sequence board own their horizontal scroll). Files uses full-height tabs + Monaco + 26 px status bar; Stop uses a compact header, optional stale banner and a full-height Monaco card with highlight and status bar.
- **Inspector (340 px; 304 / 288 / 264 px at ≤1360 / ≤1220 / ≤1120):** contextual Guide/Inspector panel. Eyebrow + provenance chips on top, title, mono path, claims as a neutral `surface-2` block with a full 1px neutral border and 6px radius (never a colored left border), facts grid (2 columns, 1 at ≤1120), evidence rows, scoped actions, scoped Ask shell; Part adds a **History & why** section, Stop adds connections and the live **What depends on this?** card with tests count and `Open blast radius`, and V2.2 adds Coverage/Syllabus/Chapter, Change set/Diff proof, History/Decision/Commit and Blast radius/Scenario inspector variants. No global chat.
- **Footbar (28 px):** **Terminal** toggle (PTY bottom panel), **Problems** toggle with diagnostic count badge, **Output** (not built yet; milestone toast); code-map node count + status; guide status (`Local guide · ready` blue dot when Codex CLI is available, `Local guide · off` amber otherwise); `Read-only` label. Foot tabs stay visible at ≤1120 with tighter padding.
- **Breakpoints (implemented):** primary 1440×900; verified 1280×800 and 1024×640 in dark and light. Widths compress instead of hiding panels so the Files tree, inspector and bottom panel stay usable at 1024: ≤1360 sidebar 222 / inspector 304; ≤1220 sidebar 202 / inspector 288, Coverage and Jump-to labels become icon-only, overview grid and info strip stack to one column, Settings body to one column, bottom panel 212 px; V2.2 scenes at ≤1220 stack Coverage overlay actions below the banner, History overview/detail grids to one column, put the Blast anchor card above a 2-column board, stack blast impact cards and leaf panels; at ≤1120 sidebar 190 / inspector 274, facts become one column, bottom panel 200 px, bottom-head note hidden, foot tabs remain visible with tighter padding, Coverage overlay and leaf meaning grids become one column, blast leaf rings center; ≤1024 sidebar 184 / inspector 264, branch hidden in the repo pill. Long ADR status tags ellipsize in card headers and stage meta. No horizontal page overflow at any verified size; only intentional code/diff/sequence containers scroll horizontally inside their own frames.

## 3. Screen inventory and layout notes

| Screen | Stage | Inspector focus |
|---|---|---|
| Welcome layer (V2.0) | full-window flat layer with brand top, centered headline, `Open folder…`, local recent repos, local promise, version foot | no inspector |
| Syncing layer (V2.0) | full-window layer, brand + repo + `Syncing…`, three read steps (Repository files / Trail code map / Territory overview), no skip | no inspector |
| Territory Overview (V2.0 + V2.2) | header + graph stamp, behind banner when needed (with `Open change entry`), Change entry callout (counts or clean tree), 4 summary tiles, territory map by layer, resolved cross-part edge chips, entry candidates + hotspots panels, unknowns/languages/no-verdict strip; unavailable state with command, `Try again`, `Open Files` | selected part derived claim, facts, `Open flow`, **History & why** (up to 2 relevant ADR rows or `No recorded why for this part`, `View all N decisions →`), connections, evidence files, entry candidates, scoped Ask |
| Files (V2.0 + V2.1b) | tabs, Monaco read-only at real content with LSP diagnostic squiggles, language + Read-only tags, status bar (cursor, lines, bytes, language) | file facts, code-map evidence, **Language intelligence** (server, problem list, Hover / Definition at caret, results/unavailable states), `Show in System map`, `Open flow`, scoped Ask (enabled when guide ready + anchors exist) |
| Component zoom (V2.1a + V2.2) | header + 4 stats, 3-column boundary board (`Used by` · `Inside` top symbols with `Trace` · `Depends on`), boundary note, entry candidates panel; stacks to 1 column at ≤1220 | part claim, facts, `Open flow from part`, **History & why** slot, connections, evidence files, entry candidates, scoped Ask |
| Flow (V2.1a) | header + goal, lens switcher (`Map` · `Sequence` · `Data flow` · `Narrative`), lens panel; Map groups by part, Sequence draws lifelines/messages, Data flow lists graph signatures, Narrative lists anchored paragraphs with stale hiding | flow claim/goal, lens explanation, selected-step card with `Open Stop/Proof`, disabled Ask |
| Stop/Proof (V2.1a + V2.1b + V2.2) | `Stop i of n · Proof` header + range chip + `Flow` / `Previous` / `Next` / `Open file`; stale banner when revalidation fails; Monaco at real file with span highlighted (blue line decoration + gutter marker + reversed selection scrolled to start) and LSP squiggles; status bar | stop claim, anchor chips, facts, **Language intelligence** (diagnostics / Hover / Definition), connections, live `What depends on this?` card (caller/callee/test counts + `Open blast radius`), scoped Ask with loading/answer/failed states |
| Bottom panel · Terminal (V2.1b) | desktop: xterm.js attached to a local PTY shell rooted at the repo (dark/light theme synced, fit on resize), header tabs Terminal/Problems + close, meta line `shell · cwd`; browser dev preview: honest “Terminal needs the desktop PTY shell” note | — |
| Bottom panel · Problems (V2.1b) | active file path, language server name, problem summary, rows with severity badge / line:col / message / source, honest no-file/no-server/no-problems states | — |
| Scoped Ask states (V2.1b) | inside the active inspector: loading skeleton + `Drafting anchored answer…`; answer cards with `narrated` chip, text, anchor chips; failed amber note with reason/dropped count and `Try narration again`; disabled input with `Local guide is off` when no guide | — |
| Settings modal (V2.0) | 880 px modal over dimmed workbench: Appearance, Reading, Local guide, Code map, Local data; Cancel / Done | — |
| Command palette (V2.0) | 580 px dialog, filter, grouped implemented destinations + planned tagged items, ↑/↓/Enter/Esc footer | — |

V2.2 derived read-only surfaces (implemented, spec 0026):

| Screen | Stage | Inspector focus |
|---|---|---|
| Coverage overlay (`coverage`) | real Overview stage + coverage overlay banner (counts, stale, next chapter, primary transition + syllabus) and part coverage tags; System sidebar dots | `Coverage · Overlay`: derivation rule, 6 facts, Next up / Needs revalidation card, `Open territory syllabus` |
| Syllabus / Chapter / Stale (`syllabus`, `chapter`) | progress summary + ordered chapter rows with status tags and stale meta; chapter summary + concept cards with anchor chips and mark/refresh actions; amber stale banner naming expired concepts and `Refresh chapter` | `Coverage · Syllabus`: rule, chapter/covered/stale/concept facts, continue card; `Chapter · Syllabus`: covered/stale facts, advisory prerequisites/unlocks, mark/refresh and open next chapter |
| Change entry / Diff (`changes`, `change-diff`) | 4 stat tiles, ordered unit cards (kind tags, file rows with status/span/+/−/`Diff proof`, anchors), `Safe to skim` panel with reasons, clean-tree empty card, error banner + Retry; diff stage with file header/tags, evidence note and flat unified diff (line numbers, hunks, add/remove colors, truncation) | `Change set`: branch, stats, derived reading rule; `Diff proof`: mapped/safe explanation, status/lines/hunk count/group, `Open file in Files` when present, read-only actions note |
| History / Decision / Commit / Empty (`history`, `history-decision`, `history-commit`) | 4 stat tiles, Decision records cards (quote + check tag + open), Recent commits cards (files summary + check tag + open); decision quote, full ADR body, timeline, referenced paths; commit message, stat tiles, numstat files with present/missing labels, impact cards, unified diff; explicit no-recorded-rationale card + 3 evidence cards when no ADRs | `History`: rule, counts, empty evidence rule, decision/commit shortcuts; `Decision`: **Still true?** live path check + present/missing paths; `Commit`: current-tree check, what the check proves, back to history |
| Blast radius / Scenario / Leaf (`blast-radius`, `blast-scenario`) | anchor bar + signature; 3-column board (callers + indirect upstream / anchor symbol card / callees), 3 impact cards (signature what-ifs, tests with direct/indirect/gap, affected flows), Not affected + Uncertainty strips; scenario segmented tabs, counts, rows with breaks/fails/safe tags/reasons, affected flow strip, empty-row state; leaf rings + 3 possible meanings + explicit no-dead-code strip | `Blast radius`: signature-change claim, 4 counts, what-if list, scenario shortcuts, uncertainty, open anchor in Files; `Scenario`: break/fail/safe counts, affected flows count, back to radius; leaf shows empty claim + possible meanings + no verdict |

Surface states (loading, stale anchor, behind, unavailable, no agent, language-server unavailable, narration loading/failed/answer, stale chapter, clean working tree, change-entry unavailable, no recorded why, empty history, empty radius/leaf) follow `docs/01-flow.md`; every state is a real screen or panel, never a toast-only explanation. V2.1a implements the stale-anchor state; V2.1b implements LSP unavailable and scoped-guide loading/answer/failed/off; V2.2 implements stale chapter, clean working tree, missing git history, no recorded why, empty scenario and leaf states.

## 4. Copy and accessibility

- UI copy is **English**; labels in prototypes are the reference (e.g. `Open folder…`, `Choose a path` is legacy and absent, `Open change entry`, `Revisit chapter NN`, `Refresh chapter`, `No recorded rationale here`, `No generated story`, `Safe to skim`, `Nothing depends on this`, `No dead-code verdict`).
- Sample data uses Story Room (`storyroom`, Python/FastAPI + React/TS): Journey API, Journey store, Binder, Operators, `routes.py`, `store.py`, etc. Tests/scripts are Support and de-emphasized in the map/tree.
- Keyboard: visible 2px blue focus outline (offset 2), `⌘K` toggles the palette (↑/↓/Enter inside it), `⌘1` goes to Overview, `⌘2` opens Flow, `⌘3` opens the Coverage overlay, `←`/`→` move steps in Stop when focus is outside inputs, Monaco and the bottom panel, Escape closes the path dialog, palette or Settings; controls are real buttons/inputs. xterm owns keyboard input while the terminal is focused.
- Contrast: body/secondary text meets readable contrast in both themes; never use color alone for status (dot + label + icon/tag).
- Icons: 1.5–1.75 stroke rounded line icons, no emoji in chrome. Severity is never color alone (severity label + line/column + message); provenance chips pair a dot with text (`narrated`, `derived`, `graph`).

## 5. Design artifacts

- Open Design project `Lantern V2` (local) holds the full interactive mock: `index.html` is the integrated walkthrough; `design-system.html` is the token/component sheet; feature decks are `states.html`, `chrome.html`, `change-entry.html`, `history-why.html`, `blast-radius.html`, `multi-rep.html`, `coverage-syllabus.html`.
- The Open Design prototype is **design only**: static HTML/CSS/JS with sample data, no accounts, no backend, no repository touches. The implemented app lives in `app/` (V2.0 + V2.1a + V2.1b + V2.2) and follows the same tokens; its `src/styles.css` is the compiled implementation of this section.
- Claims and honest/stale notes in the mocks use neutral `surface-2` blocks with a full 1px neutral border and 6px radius (no colored left borders). The app uses the same treatment (`.claim`, `.fact`, evidence rows, settings cards); keep the rule: no accent `border-left` on rounded cards or blocks; use surface tone, spacing, a neutral full border or a full focus outline.
