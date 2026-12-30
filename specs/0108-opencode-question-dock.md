# 0108 — OpenCode-style question dock replaces the composer

- **Status:** verified
- **Milestone:** Agent dock — ACP form question UX parity with OpenCode
- **Date:** 2026-12-30
- **Covers:** `docs/01-flow.md` (Transcript / Composer), `docs/04-agent.md` (ACP form questions, Agent panel), `docs/07-ui.md` (Right dock), `docs/05-build.md` (status, tests, verification gates), `README.md`, `PRODUCT.md`
- **Preceded by:** spec 0081 (ACP form questions), spec 0080 (subagent children). Reference: OpenCode source in `~/Developer/opencode` (`session/requests/model.ts`, `session/composer/session-composer-region*.ts`, `session/requests/session-question-dock.tsx`, `session-ui/src/components/question-prompt.css`).
- **Next step:** None. Implemented and verified; desktop bundle rebuilt.

## Goal

The ACP form question UI was a tall card stacked above a still-visible composer, with a visual language of its own (uppercase provider kicker, large progress bars, separate Other field, header × Cancel and footer Decline) and no keyboard shortcuts. OpenCode instead hides the composer while a form request is pending and renders one compact question dock in its place. Make Lantern's question dock match OpenCode's layout and interactions while keeping ACP validation and Lantern's tokens.

## Scope

- **Composer hidden while pending:** `AgentPanel` renders either `.agent-composer` (input, toolbar, hint, working-folder selector) or `.agent-question-dock`, never both. The dock occupies the composer slot with the same width/padding in the classic right dock and in Agent workspace mode (max-width 880, centred, top border). The composer returns when the question resolves; focus returns to the composer after the turn settles. Pending transcript records and subagent waiting notes read `Waiting for your answer below.`.
- **Dock structure (OpenCode parity):** body card with internal scroll + attached footer tray.
  - Header: `Question` or `Question N of M` (plus subagent attribution when a child asks), small clickable progress ticks for multi-field forms (answered accent, active muted; no locking of future ticks), and a minimize/restore chevron (collapses the content, clamps the question to three lines, keeps header + footer).
  - Details: context line (`item.message`, omitted when identical to the label), question text (`field.label`), hint (`field.description` or `Select one` / `Select all that apply`).
  - Content: full-width quiet option rows with 16 px radio/checkbox marks and blue-soft selection; a companion `<key>_custom` field rendered as an inline last option row `Type your own answer…` with a visual mark (no separate Other field); text/number/integer inputs and boolean checkbox in the same body; inline validation errors.
  - Footer: `Dismiss` ghost button on the left (resolves `cancel`, also `Esc`); right side `Back` when not on the first field (hidden on the first, `⌘[` on macOS / `Alt+←` elsewhere), and `Next` (neutral) or `Submit` (blue) with `⌘⏎` shortcut in the button/title/aria-keyshortcuts; the visible shortcut is hidden by container query below 400 px (classic 340 px dock) so buttons fit.
- **Keyboard:** `Escape` dismisses (in the custom input it just leaves editing); `1–9` pick an option or focus the custom answer; arrows/Home/End move focus across options and the custom input; `Enter` in the custom input commits/blurrs without submitting; `⌘⏎` / `Ctrl+⏎` advances/submits; `⌘[` / `Alt+←` goes back; shortcuts ignore typing targets and modifier combinations; first control autofocuses on mount and on step changes.
- **ACP validation kept:** `Next` stays disabled until the current required field is valid; final `Submit` re-validates every field and jumps to the first invalid one; validated `accept` content is sent. Ticks are freely clickable (OpenCode) instead of locking unvisited steps; `Next`/`Back`/tick navigation preserve answers.
- **Dismiss semantics:** supported forms expose a single `Dismiss` which resolves `cancel` (OpenCode's Dismiss / Esc). `decline` remains supported by the host/bridge and is exposed only for unsupported schemas, whose dock shows `Decline` + `Dismiss` with no fields.
- **Stop while running:** no Stop button is injected into the question dock (OpenCode parity); Dismiss/Esc resolves the question, the composer returns, and Stop cancels any still-running turn from there. No backend, bridge or ACP changes.
- **Request-id reuse fix:** reducer `applyItemEvent` no longer reopens an expired/cancelled question record when a provider/session reuses the same `requestId`: if the existing `question:<requestId>` item is not pending, a fresh pending item gets a unique id (`question:<requestId>:n`); `resolveQuestionInTree` only resolves pending questions. Found by the workspace smoke after archive → undo with the fake provider reusing id 7001; old transcript records stay intact.

## Out of scope

- Aligning permission or web-search prompts with OpenCode docks (Lantern answers ACP permissions by host policy; no such prompt UI exists).
- Changing ACP elicitation schemas, host validation, provider adapters or history format.
- Reworking transcript question records, subagent cards or the composer itself.
- Copying OpenCode colors/typography: the dock uses Lantern tokens in dark and light themes with flat surfaces (no gradients/glass).

## Contract delta

- `components/AgentPanel.tsx`: composer unmounted while an active pending question exists; dock rendered in the composer slot; focus restoration effect; waiting copy.
- `components/AgentQuestionCard.tsx`: interactive variant rebuilt as OpenCode-style dock (header/ticks/minimize/details/content/options/custom row/footer/shortcuts), record variant unchanged except the waiting note; `decline` only on unsupported schemas.
- `components/AgentTranscriptItems.tsx`: subagent waiting note `Waiting for your answer below.`.
- `model/agent.ts`: unique question item ids on reused `requestId`; resolve only pending questions.
- `styles.css`: ACP question interactive block replaced and Agent-workspace question overrides updated (container query for shortcut; body max-height; dock replaces composer in both layouts).
- `scripts/smoke/agent-build-smoke.cjs`: question scenario updated for the hidden composer, OpenCode dock selectors/actions/shortcuts/minimize, inline custom input, Dismiss/Stop flow; `scripts/smoke/workspace-smoke.cjs`: running-thread waits now target the question dock while pending.
- `model/agent.test.ts`: new requestId-reuse reducer test.

## Approach

- Read OpenCode's question dock source and CSS to pin behavior: composer hidden via blocked/showComposer, question dock in composer region, body+footer tray, header summary/progress/minimize, options/custom row, footer actions and keyboard map.
- Rebuild `AgentQuestionCard` around those structures using existing `agentElicitation` model helpers; keep record variant and ACP validation.
- Swap the composer for the dock in `AgentPanel`, add focus return, replace CSS block and workspace overrides.
- Fix the reused requestId reducer bug and test it; update both affected smokes.
- Verify, update truth docs/spec, commit, rebuild and reinstall the desktop app.

## Tasks

- [x] T1 OpenCode source verification (composer hidden; dock anatomy, copy, shortcuts, footer).
- [x] T2 Rebuild `AgentQuestionCard` interactive dock (header/progress/minimize, details, options, inline custom answer, footer, keyboard).
- [x] T3 `AgentPanel` composer/question-dock swap, focus restoration, waiting copy update.
- [x] T4 CSS rewrite (tokens, dark/light, classic + Agent mode, container query) and workspace overrides.
- [x] T5 Fix reused-requestId question reducer + unit test; update `smoke:agent` and `smoke:workspace`.
- [x] T6 Verification, truth-doc/spec fold-back, commit, rebuild/reinstall app.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app/src-tauri && cargo test --lib
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
cd app && NODE_PATH=$(npm root -g) npm run smoke:workspace
node scripts/spec-audit.mjs --strict
```

- `npx tsc --noEmit` clean, `npm run build` clean, Vitest **335/335** across 33 files (new request-id reuse test in `model/agent.test.ts`), Rust `cargo test --lib` **98 passed / 3 ignored** (no backend changes).
- `npm run smoke:agent` **11/11**: composer absent while question pending; single question layout/validation/option + inline custom answer; multi-question `Question N of 3` header, 3 clickable ticks, number shortcut, minimize/restore, Back/tick navigation, `⌘⏎` shortcut, inline custom scope and text note, Submit content; child attribution + `Waiting for your answer below.` + Dismiss cancel; Escape dismiss restores composer; Stop still sends `session/cancel` on a running turn; no page or unexpected console errors.
- `npm run smoke:workspace` **14/14** (running-thread archive/delete confirmations still pass with the dock replacing the composer and after Undo archive restores a thread containing an expired question).
- Visual check at 1440×900: OpenCode-style dock replaces the composer in classic 340 px dock and Agent mode (centred 880 px); body card + attached footer, progress ticks, blue selected option, inline custom input, minimize; regular composer returns after resolve.
- Desktop rebuild: `npm run tauri:build` (debug) and `/Applications/Lantern.app` replaced from `app/src-tauri/target/debug/bundle/macos/Lantern.app`.

## Findings

- **OpenCode hides the composer:** `createSessionRequestModel().blocked` is true while a form/question request exists, `SessionComposerRegion` renders `SessionQuestionDock` in the composer region and only renders the composer when `showComposer()` is true. Its dock is a `DockPrompt` (DockShell body + DockTray footer) with title `Question`/`Question N of M`, small ticks, minimize, inline custom-answer option and Dismiss/Back/Next/Submit with `⌘⏎`, `1–9`, arrows, Esc, `⌘[`.
- **Reused request ids after reload:** the fake provider reuses id 7001 across turns; after archive/undo the transcript already held an expired question with that id, so the reducer updated the stale record without resetting it to pending and the new dock never appeared. Unique per-question item ids + resolving only pending questions fixes it; the test covers the exact flow.
- **Supported forms use cancel on Dismiss:** OpenCode has one dismiss action; Lantern maps it to ACP `cancel`. `decline` stays available on unsupported schemas (no answers possible). No bridge/Rust change was needed.
- **Narrow dock shortcut:** a 340 px classic dock cannot fit `Submit ⌘⏎` with Dismiss/Back; a container query hides the visible shortcut below 400 px while the title and `aria-keyshortcuts` keep it discoverable; Agent mode (880 px) shows it.
- **Question dock replaces hidden composer on older questions too:** an expired/cancelled pending record stays compact in the transcript; only a live pending question mounts the dock.

## Open questions

## Runs
