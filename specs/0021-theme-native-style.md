# 0021 — Lumen UI on VS Code theme tokens

Status: verified
Milestone: M19
Covers: `docs/03-editor.md` (Visual rules, wide code stage, focus), `docs/05-build.md` (M19), README, `design/onboarding/` handoff gallery/brief
Next step: Closed; theme-native Lumen UI shipped in M19. Onboarding (`0019`) remains pending.

## Goal

Keep the modern Lumen UI geometry and components (M18) but let every color role follow the user's active VS Code theme (Light, Dark, High Contrast, any installed color theme), so Lantern reads like Copilot Chat: modern surfaces, native palette.

## Scope

- `webview/src/styles.css`: replaced fixed light/dark/High Contrast oklch color palettes with `--l-*` roles derived from `--vscode-*` variables (canvas, ink, muted, borders, surfaces, accent text vs primary fill, semantic ok/warn/err and soft tints, progress, focus, shadow, code tokens). High Contrast flattens soft tints to canvas and uses contrast borders; no theme branches in JS.
- Split theme accent semantics: `--l-accent` = link/text/outline accent, `--l-accent-fill`/`--l-accent-ink`/`--l-accent-hover` = VS Code button tokens; primary buttons, user chat bubble, active path step, stop pill and stale action use button tokens; ordinal/rail/links/refs/selected tiles use link accent.
- Component restraints: neutral outlined badges by default (entry reason keeps a soft theme tint), semantic answer keycaps use contrasting glyph on semantic fill, focus states use `--vscode-focusBorder` + ring, hardcoded shadows/dots replaced with widget-shadow/semantic tokens; all `color-mix` in srgb.
- `webview/src/components/CodePane.tsx`: restored theme-aware Shiki highlighting (`detectVsCodeThemeKind` observer + `highlightLines(..., themeKind)`) and VS Code editor colors via tokens for the rounded wide-tab code stage.
- Refreshed onboarding gallery/brief to VS Code theme tokens; docs/spec/README updated.

## Out of scope

- Geometry/spacing/typography/layout changes (kept from M18), state machine, data, copy, native editor decorations and commands.
- Onboarding implementation (`0019`, pending).

## Contract delta

- Visual rules: colors no longer come from fixed Lumen palettes; they derive from VS Code theme variables; wide-tab code stage follows editor theme and light/dark Shiki instead of always-dark.
- `docs/03-editor.md` Visual rules/wide-stage/focus updated; `docs/05-build.md` stack line + M19 added; README status/bullets updated; brief tokens wording updated.

## Approach

- Token layer in `.lantern-root` with `.lantern-root.view-sidebar` canvas/ink override and minimal High Contrast override.
- Replace fill/text accent usages and hardcoded literals in `styles.css`; keep component markup unchanged.
- Restore `themeKind` state/observer in `CodePane.tsx`.
- Verify with SSR previews using real VS Code theme token sets (Dark+, Light+, High Contrast Black, Monokai-style) for choosing, touring, question, ask, glossary, finish, error and wide tab.

## Tasks

- [x] T1 Theme-derived token layer and component color adjustments.
- [x] T2 Theme-aware wide-tab code stage + Shiki light/dark.
- [x] T3 Theme previews (Dark+, Light+, HC Black, Monokai) and contrast fixes.
- [x] T4 Docs, spec, onboarding gallery/brief, test/build/smoke.

## Verification

- `npm run typecheck` OK.
- `npm test`: 29 files / 246 tests green.
- `npm run build`: webview built; host 931.1 kB.
- SSR previews reviewed with Dark+, Light+, High Contrast Black and a Monokai-style theme: no fixed palette leaked; surfaces/borders/accent/semantic colors adapt; wide code stage follows light/dark editor tokens.
- Extension Development Host smoke on Trackly with `--enable-proposed-api=local.lantern`: `LANTERN_SMOKE_OK touring`, `LANTERN_WIDE_TAB_OK`, `EXIT=0`.
- `grep` check: no hex/rgba/oklch color literals remain in `webview/src/styles.css` (only VS Code variables and color-mix).

## Findings

- `--l-accent` cannot serve both button fills and text: VS Code `button-background` (e.g. #0e639c) is too low-contrast as text on dark surfaces, while `textLink-foreground` is designed for text. Splitting `--l-accent` (link/text) from `--l-accent-fill` (button tokens) fixed contrast in Dark+, Light+ and Monokai.
- Neutral outlined badges look more native than accent-tinted pills; entry reason badges keep a soft theme tint as the one intentional accent chip.
- Semantic keycap fills (`testing-iconPassed` / error) need a glyph in canvas color rather than button-foreground, which is white in both Light+ and Dark+ and can fail contrast on light semantic fills.
- The onboarding gallery's mock VS Code variables needed `themeCss` re-injected into `docFor` once tokens became theme-driven; DOM upgrader from M18 remains valid.
- High Contrast works from native variables with a small override flattening tints and using `contrastBorder`/`panel-border`; no separate HC palette is stored in the webview.
