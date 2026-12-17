# 0020 — Lumen UI restyle

Status: verified
Milestone: M18
Covers: `docs/03-editor.md` (Visual rules, anatomy, wide code stage, UI copy), `docs/05-build.md` (M18), README, `design/onboarding/` handoff gallery/brief
Next step: Closed; Lumen UI restyle shipped in M18. Onboarding (`0019`) remains pending.

## Goal

Apply the accepted modern-minimal **Lumen UI** visual direction (Open Design `lantern-before-after.html`) to the shipped Lantern webview so the companion and wide tab feel calm, tactile and contemporary without changing product flows, copy or behavior.

## Scope

- Own Lumen UI token layer (`--l-*` in `webview/src/styles.css`): light/dark palettes selected from VS Code body classes, dedicated High Contrast sets, oklch surfaces/ink/borders/accent/semantic colors, code tokens, shadow, radii and motion.
- Restyle every shipped surface: buttons and pseudo-arrow primary action dot, pill badges and guide-model indicator, stop plate as rounded card with editorial cobalt ordinal and pill rail, segmented pill tabs, reference bar, stale banner, choosing ledger (active-file task card, review reminder, flow cards, learning-path CTA, 2×2 tiles, entry-point symbol tiles, path dots, goal field shell, recent rows), path spine, question tiles and feedback callout, chat-style Ask thread and footer composer with preset pill, numbered glossary, notebook teach-back, error/loading/empty states and footer.
- Wide-tab code stage: rounded always-dark panel with Shiki dark highlighting, cobalt stop chip and highlight band; native editor decorations remain untouched.
- Small markup additions (`Icon.tsx`, `Icon` in `CodePane`/`ErrorSurface`/active-file ticket, `GuideModelButton` pill + hidden label, stop-plate wrapper, entry symbol tile, goal shell, composer footer row, stale icon, friendly glossary button) while preserving roles, keyboard behavior, labels and copy.
- Refresh the temporary onboarding handoff (`design/onboarding/current-states.html`, `brief.md`) so the designer reviews the new look.

## Out of scope

- State machine, data model, host/controller behavior, native editor decorations, commands/entry points and provider/agent calls.
- Copy changes; all English labels and ARIA strings remain as in `docs/03-editor.md` / `docs/01-flow.md`.
- First-run onboarding tour (`0019-onboarding-tour`, still pending).

## Contract delta

- Visual basis moves from VS Code theme-color variables to the Lumen UI token layer (VS Code font variables remain); the wide-tab webview code stage is always dark even in a Light theme; High Contrast gets its own black/white token sets.
- Guide indicator renders as a pill in Choosing and inline mono meta in the stop plate; accessible label/string `Guide: {Backend} · {model}` and `Change guide model` stay.
- `docs/03-editor.md` Visual rules, anatomy/wide-stage notes and UI copy rows updated; `docs/05-build.md` M18 and README status updated.

## Approach

- `webview/src/styles.css`: replaced with Lumen UI tokens + component styles, responsive rules at 820px/380px and reduced-motion.
- `webview/src/components/Icon.tsx` (new): small inline SVG icon set (alert, check, file, history, info, lock, menu, refresh, x) used where emoji or text glyphs were.
- `GuideModelButton.tsx`, `CodePane.tsx`, `StateSurfaces.tsx`, `TouringSurface.tsx`: minimal markup updates to support the new visual structure while keeping exact copy/roles.
- Onboarding gallery: embedded CSS swapped to `styles.css` and a DOM upgrader transforms the existing 31 SSR snapshots into the new structure at load; brief constraints updated to Lumen UI tokens.

## Tasks

- [x] T1 Lumen UI tokens and full stylesheet restyle.
- [x] T2 Component markup updates + inline icons; keep tests/copy contracts green.
- [x] T3 SSR previews in Light/Dark/High Contrast + 390/1120, refine issues.
- [x] T4 Docs fold-back, spec verification, onboarding handoff refresh, build/test/smoke.

## Verification

- `npm run typecheck` OK.
- `npm test`: 29 files / 246 tests green.
- `npm run build`: webview built; host 931.1 kB.
- SSR preview snapshots visually reviewed for choosing, touring (sidebar + wide), question answered, Ask waiting/conversation, glossary, finish/teach-back, reference bar, error, Light/Dark/High Contrast.
- Extension Development Host smoke on Trackly with `--enable-proposed-api=local.lantern`: `LANTERN_SMOKE_OK touring`, `LANTERN_WIDE_TAB_OK`, `EXIT=0`.
- Onboarding gallery opened locally: default dark choosing and tour-default render in the new Lumen UI structure.

## Findings

- The design sheet is a component before/after board, not a full screen spec; existing layout/behaviour and docs copy were preserved while adopting its tokens, shapes, typography, pills, cards and dark code slab.
- `question-mark` was hidden visually because the answer check/× already appears in the option keycap; the screen-reader text (`Correct answer` / `Your answer`) remains.
- Stop-plate model meta needed a single inline text span (`model-inline`) so long `OpenCode · provider · model` wraps naturally at 390px instead of breaking after `OpenCode ·`.
- The onboarding reference gallery carried embedded old CSS and pre-rendered old markup; it was upgraded in place (CSS swap + DOM upgrader on iframe load) rather than regenerating 31 snapshots.
- Test run had one transient timeout in `tests/backends.test.ts` on the first pass; immediate rerun was fully green (29 files / 246 tests) with no code change related to that test.
