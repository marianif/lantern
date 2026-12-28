# 0101 — GitDesk: GitHub desk plugin

- **Status:** verified
- **Milestone:** Plugins — GitDesk (`plugins/gitdesk`) and the broader `github` capability
- **Date:** 2026-12-28
- **Covers:** `docs/06-plugins.md` (GitHub capability, reference plugin, Agent context bridge), `docs/05-build.md` (stack, repo layout, tests, smokes), `README.md` (local plugins, browser smokes), `design/gitdesk/README.md` (design study)
- **Next step:** None — delivered 28 Dec 2026 in `app/` and `plugins/gitdesk/`. A real `gh` read on this Mac covers pull requests, issues and branches; a real browser open is covered by the desktop opener.
- **Preceded by:** spec 0099 (GitActions plugin and host `github` capability); design study `design/gitdesk/`

## Goal

GitDesk replaces and broadens GitActions: from a GitHub Actions console to a read-only GitHub desk for the open repository, adding Overview, pull requests (with checks, labels and Auto queue trains), issues and remote branches, while keeping the existing Actions runs, schedules and confirmed mutations. Every read goes through the host-owned `gh` allowlist already used by GitActions; the iframe never sees a token and never runs shell.

## Scope

- **Host `github` capability (read-only additions):**
  - `github.pulls { state?, limit? }` via `gh pr list` (normalized state/mergeable/review, labels, `authorIsBot`, `autoQueue` for `auto/*` heads, normalized `checks` from `statusCheckRollup`; state `open|closed|merged|all`, limit 1–50).
  - `github.pull { number }` via `gh pr view` (adds clipped body ≤ 4000 chars, additions/deletions/changedFiles, commentsCount, commitsCount).
  - `github.issues` / `github.issue` via `gh issue list/view` (labels, commentsCount, clipped body; `merged` folded to `closed` for issue state).
  - `github.branches { limit? }` via `gh api repos/<owner>/<repo>/branches?per_page=…` (name, isDefault, protected, autoQueue, sha, first-line commit, updatedAt; default branch first then newest commit).
  - `github.openPath { target }`: opens `https://github.com/<owner>/<repo>/<target>` for `pull/<digits>`, `issues/<digits>` or `tree/<validated ref>` through the Tauri opener.
  - All arguments validated before any process starts; fixed argv, no shell, repository derived host-side, bounded output, existing error codes; dev-bridge mirrors every method (openPath reports `unsupported` in browser dev).
- **Plugin `plugins/gitdesk/` 0.1.0 (new id, replaces `plugins/gitactions/`):** manifest `gitdesk` / GitDesk / icon `changes` with `capabilities.github`, `storage`, `agent` and `network: []`; skill `skills/gitdesk/SKILL.md`; host theme tokens; sidebar sections Repository (Overview, Pull requests, Issues, Branches) and Actions (Runs, Schedules) plus Workflows.
  - Overview: open pull requests, open issues, latest runs, branches and repo strip.
  - Pull requests: open/closed/all filters, master-detail list rows with Auto queue badge and checks summary; detail with checks, description, file/commit/comment stats, mergeable/review pills, Open on GitHub and Explain with Agent; read-only note.
  - Issues: open/closed/all filters, master-detail detail with labels, description, Open on GitHub and Explain with Agent.
  - Branches: remote branch list with default/protected/Auto queue badges and latest commit.
  - Inherited Actions flows: Runs (jobs/steps/log tail, re-run/cancel), Schedules, Run workflow modal and Agent run explanation.
  - Polling every 10 s (detail 5 s) while visible and focused for the GitHub views, backing off on errors; preferences survive reloads via plugin storage (`ui`).
- **Agent context:** `buildPullContext` / `buildIssueContext` in `lib.js` produce bounded excerpts (≤ 5500 chars) attached with `agent.attachContext`; `agent.useSkill` selects `gitdesk`.
- **Docs and tests:** truth docs updated (`docs/06-plugins.md`, `docs/05-build.md`, `README.md`); Rust `github::gitdesk_tests`, updated Vitest `gitdeskPlugin.test.ts`, and the renamed `smoke:gitdesk` browser smoke cover the new views.

## Out of scope

- Merging, approving, commenting, labelling, closing or pushing from the plugin; no write method is added for pull requests, issues or branches.
- Repository visibility, description or last-push metadata in the Overview (the status payload still exposes owner/name/default branch only).
- Cross-filter counts on Open/Closed/All chips (only the visible list count is shown; a filter change fetches its list).
- Plugin version minor bump of an existing id: GitDesk is a new plugin id `gitdesk` at 0.1.0; `gitactions` is removed from this repo and remains frozen in spec 0099 history.
- Marketplace publishing, app version bump, site deploy, Windows/Linux screenshots.

## Contract delta

- `capabilities.github` keeps its key and guard, but its user-facing name is **GitHub** and its description now covers pull requests, issues, branches, runs, schedules and logs plus the existing confirmed workflow mutations.
- Host bridge gains `github.pulls`, `github.pull`, `github.issues`, `github.issue`, `github.branches`, `github.openPath` (Tauri commands `plugin_github_*`), with matching dev-bridge methods and bridge types.
- Local plugin identity changes from `gitactions` / GitActions / skill `gitactions` to `gitdesk` / GitDesk / skill `gitdesk`; `plugins/gitactions/` is renamed accordingly.
- Truth docs updated: `docs/06-plugins.md` GitHub capability and reference plugin paragraphs; `docs/05-build.md` status, tests and smoke commands; `README.md` plugin list and smoke command; `design/gitdesk/` added as the design reference.

## Approach

- Extend `app/src-tauri/src/github.rs` with validation/normalization helpers and six commands, mirror them in `app/scripts/dev-bridge.ts`, expose typed calls in `app/src/api/bridge.ts` and cases in `RichPluginSurface.tsx`.
- Rename the GitActions plugin folder/tests/smoke to `gitdesk`, broaden manifest/skill/README, add new views and loaders to `ui/app.js`, add `gitdesk-extra.css` from the design study and wire `lib.js` context helpers.
- Update plugin capability copy in `PluginsView.tsx`, `PluginDialogs.tsx`, `PluginAccessCard.tsx` and `plugins.ts`; add tests/smoke coverage; fold truth docs and add this spec.

## Tasks

- [x] T1 Host: `github.pulls/pull/issues/issue/branches/openPath` in `github.rs`, registration in `lib.rs`, Rust tests.
- [x] T2 Dev bridge mirror + typed bridge calls + `RichPluginSurface` cases; capability label/copy updates.
- [x] T3 Plugin rename to `gitdesk` (folder, manifest, skill, CSS, tests, smoke, package script).
- [x] T4 GitDesk UI: Overview, Pull requests, Issues, Branches, loaders, polling, sidebar panel, titles, preferences, Open on GitHub and Explain with Agent.
- [x] T5 Tests and verification: `tsc`, Vitest, `cargo test --lib`, `smoke:gitdesk`, package script; spec audit.
- [x] T6 Fold-back docs (`docs/06-plugins.md`, `docs/05-build.md`, `README.md`, `design/gitdesk/`) and spec/index/coverage.

## Verification

- `cd app && npx tsc --noEmit` — clean.
- `cd app && npm test` — **303/303 across 32 files** (includes `src/model/gitdeskPlugin.test.ts` with manifest identity, lib helpers, preferences and context).
- `cd app/src-tauri && cargo test --lib` — **95 passed, 3 ignored** (includes `github::gitdesk_tests` 4 tests: normalization, validation/open targets, fixed argv).
- `cd app && npm run smoke:gitdesk` — **13/13 checks** in the real dev bridge + plugin surface at 1440×900: overview, pull requests (Auto queue badge, failed check on #4), issues, branches, plus inherited runs/cancel/re-run/schedules/dispatch/Agent/setup/theme checks; zero unexpected console, page or failed requests.
- `node scripts/spec-audit.mjs --strict` — no issues after the index/coverage update.

## Findings

- **Read-only is enforced by absence:** no write method exists for pull requests, issues or branches; only the Actions dispatch/re-run/cancel methods remain, unchanged and confirmed in the UI.
- **No cross-filter counts:** the list endpoint is queried per state; the UI shows the visible count instead of fetching all states just for badges.
- **Narrow stage:** like Runs, pull request and issue detail replaces the list when the stage is < 840 px; the back button returns to the list. The smoke clicks it explicitly before choosing PR #4.
- **Dev bridge opener:** `github.openPath` returns `unsupported` in browser dev like `openRun`; the desktop opener opens the URL.
- **GitActions history:** spec 0099 and `design/gitactions/` stay as frozen references; the renamed plugin and updated truth live here.