# GitDesk

GitDesk is a first-party local UI plugin for Lantern that brings the open repository's GitHub state into the workbench, read through the `gh` CLI already signed in on this Mac:

- **Overview** — open pull requests, open issues, latest Actions runs, remote branches and the repository's default branch.
- **Pull requests** — open/closed/all filters, master-detail: number, author, title, `head → base`, draft, **Auto queue** badge on `auto/*` trains, checks summary, mergeable/review pills, checks, description excerpt, stats, **Open on GitHub** and **Explain with Agent**. Read-only: merging, approving and commenting stay on GitHub.
- **Issues** — open/closed/all filters, labels, comments count, description excerpt, **Open on GitHub**. Read-only.
- **Branches** — remote branches with default/protected, latest commit sha/subject and relative time. Read-only.
- **Actions** — Runs (jobs, steps, bounded log tail, re-run/cancel with confirmation) and Schedules (cron in UTC/local, next/last run, **Run now…** for `workflow_dispatch`).
- **Explain with Agent** — attaches a bounded excerpt of a pull request, issue or failed run to the plugin's Agent chat (`gitdesk` skill). The Agent explains; it never merges, comments, triggers, re-runs or cancels.

## What it asks for

`plugin.json` declares `capabilities.github`, `storage` and `agent`, with `permissions.network: []`. The plugin iframe never sees a token and never runs a command: the host talks to GitHub through `gh`, with fixed arguments, an allowlist, the open repository derived host-side and bounded output. Install it from **Plugins & Marketplace › Local plugins** (Add local plugin), pointing at this folder.

## Requirements

- The GitHub CLI (`gh`) installed and signed in once (`gh auth login`).
- A GitHub remote on the open repository.
- The desktop app. In browser dev the same bridge is mirrored; opening a pull request, issue, branch or run in the browser reports that it needs the desktop app.

## Development

No build step: `ui/index.html` loads `ui/lib.js`, `ui/app.js`, `ui/gitdesk.css` and `ui/gitdesk-extra.css`. Pure helpers in `ui/lib.js` are also loaded by `app/src/model/gitdeskPlugin.test.ts`. The host side lives in `app/src-tauri/src/github.rs`, `app/src/components/RichPluginSurface.tsx` and `app/scripts/dev-bridge.ts`. Smoke: `npm run smoke:gitdesk` from `app/`.