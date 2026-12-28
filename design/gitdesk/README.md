# GitDesk — design study (static)

**Status: draft study, 28 Dec 2026.** This is the updated design proposal for **GitDesk**, the first-party local UI plugin that replaces and broadens GitActions (spec `0099`, verified 27 Dec 2026). GitDesk keeps the GitHub Actions console and adds the rest of the repository on GitHub: open pull requests (with Auto queue trains), issues, remote branches and an overview. Read-only from the same `gh` sign-in; no token in the iframe, no shell, no new write actions.

Open `index.html` for the Italian review page, or the prototype directly:

| File | Role |
| --- | --- |
| `gitdesk.html` | **Prototype** (dark by default, light toggle): GitDesk inside Lantern's shell. Overview, Pull requests, Issues, Branches plus the existing Runs / Schedules / dispatch / Agent views. |
| `index.html` | Review page (Italian): what GitDesk is, where it came from, links to every prototype state, design choices, what is simulated. |
| `gitdesk.css` | Lantern tokens and the GitActions shell/views copied as the base (dark + light). |
| `gitdesk-extra.css` | GitDesk additions: overview cards, pull/issue detail, branch list, labels and pills. |
| `gitdesk-data.js` | Sample data in memory: repo, 5 pull requests, 4 issues, 4 branches, 3 workflows, 10 runs, jobs, log excerpts, setup states. |
| `gitdesk.js` | In-memory runtime (extended from the GitActions prototype): views, master-detail, filters, Agent dock, dispatch/cancel modals, theme, study pill. |

## What changes relative to GitActions

- **Name and identity:** plugin **GitDesk** (new plugin, not a silent rename of `gitactions`); sidebar icon is the pull-request glyph; title and crumb read GitDesk.
- **Sidebar:** two groups — **Repository** (Overview · Pull requests · Issues · Branches) and **Actions** (Runs · Schedules), plus Workflows for the existing run filters. Counts for open PRs/issues, branches, runs and schedules; footer keeps `Connected as marianif · gh` and the sandbox note.
- **Overview:** flat cards (no stat tiles) for open pull requests, open issues, latest Actions runs and branches; the repo strip shows visibility, default branch and last push. Rows open the matching detail directly.
- **Pull requests:** master-detail with `Open · Closed · All` filters. Rows show number, author, title, `head → base`, draft, **Auto queue** badge on `auto/*` heads, checks summary (`Checks passed`, `Checks failed`, `Checks running`, `No checks`) and relative time. Detail shows status chips (Open · Merged · Closed), mergeable/review pills, file/additions/deletions/commit/comment stats, a check list, description excerpt, labels, **Open on GitHub** and **Explain with Agent**. Merging/approving/commenting is explicitly left on GitHub.
- **Issues:** same master-detail pattern with open/closed/all filters, labels, comments count, description excerpt and Open on GitHub.
- **Branches:** full-width list of remote branches: `main` with default/protected, the `auto/YYYY-MM-DD` train with its Auto queue badge and linked PR, working branches, latest commit sha/subject and relative time.
- **Auto queue visibility:** every PR whose head starts with `auto/` gets the blue **Auto queue** badge in lists, detail, overview and branches; the blue color stays in the existing token family (no new palette).
- **Agent:** `Explain with Agent` on a pull request or an issue attaches a bounded metadata excerpt (not the whole body) and shows a sample reply that says the Agent can't merge, comment or close. Existing run explanation and `gitdesk` skill are kept in the prototype; the real plugin keeps the skill name/ID decision for the spec.
- **Setup states:** copied from GitActions (`gh` missing, not signed in, no remote), now with GitDesk copy. Connection simulator lives in the study pill.

## Host contract the spec must settle (not in this study)

- Extend the `github` capability (declared only by UI plugins, `gh` argv allowlist, repo-derived `-R`, no shell, token stays host-side) with read-only methods: `github.pulls`, `github.pull`, `github.issues`, `github.issue`, `github.branches`, and open helpers for PR/issue/branch. Reuse the existing error codes and output caps; validate numbers/states/limits.
- Capability disclosure text in install/detail updates from "GitHub Actions" to the broader GitHub read ("Reads pull requests, issues, branches, runs, schedules and log excerpts; can dispatch, re-run or cancel workflows through your GitHub CLI sign-in").
- Manifest: new plugin `id: gitdesk`, `name: GitDesk`, `capabilities.github: true`, `agent: true`, `storage: true`, `network: []`.
- Tests to add when implementing: Rust `github` methods + dev bridge parity; plugin smoke with fake `gh`; Vitest for any app-side contract; package/zip + checksum as for prior plugins.

## Prototype honesty

- **Sample data only.** Repo `marianif/lantern` is real; PRs #3–#5, PRs #1–#2 merged, issues #9–#12, branches and run numbers are illustrative and in memory. No network, no `gh`, no GitHub calls; all buttons simulate their feedback (toasts, dock sample replies).
- **No persistence:** reload resets everything except the theme (`lantern-study-theme`); the study pill simulates `gh` connection states.
- **Base reused:** Runs, Schedules, dispatch/cancel modals and the Agent run explanation are the GitActions prototype runtime copied and renamed; existing `design/gitactions/` is untouched as the shipped design reference.
- **No app/plugin/docs/spec changes yet:** only `design/gitdesk/` is new. The next step is author review, then a Lantern spec that covers `docs/06-plugins.md` (GitHub capability) and `plugins/gitdesk/` + host methods.

## Try it

```sh
cd design/gitdesk
python3 -m http.server 5414
# http://127.0.0.1:5414/index.html
# http://127.0.0.1:5414/gitdesk.html
# http://127.0.0.1:5414/gitdesk.html?view=pulls
# http://127.0.0.1:5414/gitdesk.html?view=pulls&pr=4
# http://127.0.0.1:5414/gitdesk.html?view=issues
# http://127.0.0.1:5414/gitdesk.html?view=branches
```

## Verification

- `node --check gitdesk.js`, `node --check gitdesk-data.js` clean.
- Playwright headless smoke (Chromium 1440×900): overview renders; Pull requests lists 3 open rows, Closed filters to 2 merged rows; PR #4 detail shows 2 checks; Explain with Agent attaches `GitHub pull request · #4`; Issues renders and selects #11; Branches renders 4 rows; Runs and Schedules render from the inherited runtime; `gh` unauthenticated switches to the Setup state; zero console/page errors. Screenshots in `/tmp` from the smoke run only.
- **Not verified:** real `gh`/GitHub data, the sandboxed iframe and host methods (not implemented yet), real Agent provider turns, full keyboard/screen-reader audit, all viewport combinations beyond 1440×900.