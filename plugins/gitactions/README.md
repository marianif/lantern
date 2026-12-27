# GitActions

GitActions is a first-party local UI plugin for Lantern that brings the open repository's GitHub Actions into the workbench:

- **Runs** — recent workflow runs with jobs, steps and the tail of a job's log, refreshed while the surface is visible.
- **Schedules** — each workflow's cron in UTC and local time, the next and last run, and **Run now…** for workflows that declare `workflow_dispatch`.
- **Explain with Agent** — attaches a bounded log excerpt to the plugin's Agent chat. The Agent explains a failure; it can never dispatch, re-run or cancel.

## What it asks for

`plugin.json` declares `capabilities.github`, `storage` and `agent`, with `permissions.network: []`. The plugin iframe never sees a token and never runs a command: the host talks to GitHub through the `gh` CLI already signed in on this Mac, with fixed arguments, an allowlist, the open repository derived host-side and bounded output. Install it from **Plugins & Marketplace › Local plugins** (Add local plugin), pointing at this folder.

## Requirements

- The GitHub CLI (`gh`) installed and signed in once (`gh auth login`).
- A GitHub remote on the open repository.
- The desktop app. In browser dev the same bridge is mirrored; opening a run in the browser reports that it needs the desktop app.

## Development

No build step: `ui/index.html` loads `ui/lib.js`, `ui/app.js` and `ui/gitactions.css`. Pure helpers in `ui/lib.js` are also loaded by `app/src/model/gitactionsPlugin.test.ts`. The host side lives in `app/src-tauri/src/github.rs`, `app/src/components/RichPluginSurface.tsx` and `app/scripts/dev-bridge.ts`. Smoke: `npm run smoke:gitactions` from `app/`.
