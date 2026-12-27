# 0090 — Settings: Quick settings modal + dedicated Settings page

- **Status:** verified
- **Milestone:** Settings layout — split crowded settings into a top-level quick modal and a dedicated workbench page
- **Date:** 2026-12-27
- **Covers:** `docs/01-flow.md` §2 (item 6), §3, §4.10, §4.11; `docs/03-editor.md` screen table, reading control, keyboard shortcuts; `docs/07-ui.md` component language + source map
- **Preceded by:** spec 0089 (auto queue in build docs, draft)

## Context

The 880 px two-column `SettingsModal` had grown to seven groups: appearance toggles, reading preferences, long-running status/actions (System reading, Agent probe, Code map refresh), a full plugin manager that duplicated the existing Plugins & Marketplace page, and a local-data notice. The author asked for a new approach: a dedicated settings page, with the modal kept only for first-level preferences.

## Scope

- **Quick settings modal** (`app/src/components/SettingsModal.tsx`): 460 px single column over the dimmed workbench with only Appearance (Theme Dark/Light/System, Reduce motion) and Reading (Show support folders, Coverage dashboard on open). Footer: `Open all settings →`, `⌘,` hint, Done; ×, Done, backdrop and Escape close it. Opened by the top-bar Settings gear, the rail Settings button, `⌘,`, and the palette `Quick settings` entry.
- **Settings page** (`app/src/components/SettingsView.tsx`): new Workbench view `settings` built like Plugins & Marketplace — `SettingsSidebar` (categories Appearance, Reading, Agent, Code map, Plugins, Data & about) and `SettingsStage` (one pane at a time, 720 px card column). Moving the old blocks verbatim: System reading under Reading, Agent status/Check agent/detected CLIs under Agent, Code map status/Refresh now/Refresh on open under Code map, Local data + changes note under Data & about.
- **Plugins**: the third-party and built-in plugin toggles leave Settings; the pane is a pointer with `Open Plugins & Marketplace →` that opens the Plugins page on the Installed tab, where toggles already live.
- **Navigation**: `'settings'` added to `WorkbenchView`; `settingsSection` is a sub-state field (like step/lens) so switching categories keeps one history entry; the last visited category is used when reopening the page. Entering `settings` activates the rail Settings item (`aria-current="page"`, active class), sets the breadcrumb to `Settings`, auto-opens the sidebar (`CONTEXTUAL_SIDEBAR_VIEWS`) and renders `SettingsSidebar` / `SettingsStage`. Palette gains `Open settings page` (`open-settings-page`) and the `settings` entry is renamed `Quick settings`.
- **Shared controls** (`app/src/components/settings/controls.tsx`): `Switch`, `ThemeSegmented`, `SettingsRow` used by both surfaces.
- **`⌘,`** toggles Quick settings in the Workbench (in the global keydown handler); `⌘K` still closes it first.
- **CSS** (`app/src/styles.css`): quick modal (`.quick-settings`, `.st-quick-foot`, `.st-open-all`, `.st-quick-hint`) and page (`.set-side`, `.set-wrap`, `.set-card`, `.set-prose`, `.set-actions`, `.set-tag`, `.set-foot`) on the existing `--surface` / `--line` / `--r-card` tokens; no gradients, no colored accents.
- **Docs**: `docs/01-flow.md`, `docs/03-editor.md`, `docs/07-ui.md` updated to the two-surface model.
- **Test**: new `app/scripts/smoke/settings-smoke.cjs` + `npm run smoke:settings`; nav/palette unit tests extended (`navHistory.test.ts`, `state.test.ts`).

## Out of scope

- The approved top-bar/footbar layout redesign (its HTML study sits in `design/topbar-workbench/`; code change is a later slice).
- Moving plugin management itself (install/enable/disable/update UI) — it already lives on Plugins & Marketplace.
- App/plugin version bumps, release, site deploy.

## Contract delta

- `WorkbenchView` gains `'settings'`; `NavSection` gains `'settings'`; `NavLocationFields` gains `settingsSection: SettingsSectionId` (`'appearance' | 'reading' | 'agent' | 'code-map' | 'plugins' | 'data'`); `navKey('settings') = 'settings'` (category changes are sub-state, not history entries).
- Palette: `settings` → label `Quick settings`; new `settings-page` (`Open settings page`); new action id `open-settings-page`.
- `SettingsModal` props shrink to `{ appState, onPatch, onOpenAll, onClose }`; the status/action/plugin props move to `SettingsStage`.
- Docs truth updated as listed under Covers.

## Verification

- `npx tsc --noEmit` clean.
- `npx vitest run` **286/286** across 31 files.
- `npm run build` succeeds.
- `npm run smoke:settings` **9/9**, zero page errors: quick settings has only the 4 top-level controls (2 theme/reading sections, 1 segmented, 3 switches) and no status/action text; theme applies immediately and persists; `⌘,` opens, Escape closes; `Open all settings` lands on the page with six categories, active rail item, `Settings` breadcrumb and Appearance pane; Reading/Agent/Code map panes render their blocks; Plugins pane has no switches and opens Plugins & Marketplace on Installed; palette `Open settings page` reopens the last visited section; leaving via the rail clears the active state and a collapsed sidebar reopens on the page.
- `npm run smoke:flow` **19/19**, `npm run smoke:agent` **11/11**, `npm run smoke:lume` **11/11**.
- Screenshots at 1440×900 (dark + light) reviewed for quick modal, Appearance, Reading, Agent, Code map, Plugins, Data & about, and the Plugins Installed tab.

## Findings

- `.stage-header` is a flex row meant for a left text block plus right tools; the Settings stage wraps eyebrow/title/lede in a single `div` like PluginsStage, otherwise the three elements align side by side.
- `.st-row:first-of-type` never matched in the old modal because the `.st-label` div came first; the page uses `.set-card > .st-label + .st-row` to drop the first row's top padding.
- Toasts about the Agent/Code map remain reachable from the page: the Agent pane's Check agent and the Code map pane's Refresh now keep their original callbacks.
