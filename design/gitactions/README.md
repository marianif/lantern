# GitActions — design study (static)

> **Shipped:** this study became the real plugin **`plugins/gitactions` 0.1.0** (spec `0099`, verified 27 Dec 2026). The prototypes stay as the design reference; real-plugin deviations are in the spec Findings (job-level log tail instead of per-step, durations from timestamps, storage keeps only view/filter preferences, extra `unavailable` Setup state, no sample Deploy site workflow in the real plugin).

Design-only HTML for **GitActions**, the first-party local UI plugin that brings GitHub Actions into Lantern (spec `specs/0099`, draft). GitActions works on the open repository only: live runs with jobs, steps and a bounded log tail; each workflow's schedules with next and last run; and explicit manual `workflow_dispatch` triggers through the machine's existing `gh` sign-in, behind a new narrow host capability. No command execution for arbitrary plugins, no token inside the sandbox, no automatic dispatch.

**Status: draft study, delivered 27 Dec 2026.** One direction — no A/B/C variants — because the product shape is not in question: a console with Runs and Schedules, a confirmation modal for triggers and an honest setup state. The author reviews the prototype before spec 0099 moves from draft to approved. Nothing here is shipped plugin code.

Open `index.html` for the review page (notes in Italian; mock UI copy stays in English), or the prototype directly:

| File | Role |
| --- | --- |
| `gitactions.html` | **Prototype** (dark by default, light toggle): the GitActions surface inside Lantern's shell, with every state reachable. |
| `index.html` | Review page (Italian): the idea, screenshots, design choices, security boundary, what is simulated, how to try it. |
| `gitactions.css` | Lantern tokens copied from `app/src/styles.css` (dark + light), shell, GitActions surface, dock, modals, setup, review page. Container queries adapt Runs to the stage width. |
| `gitactions-data.js` | Sample data in memory: 3 workflows, 10 runs, jobs, steps, log excerpts, setup states. |
| `gitactions.js` | In-memory runtime: shell, sidebar, Runs, Schedules, setup states, dispatch/cancel modals, live labels, study pill, theme. |
| `previews/*.jpg` | 1440×900 screenshots used by the review page: `runs`, `runs-running`, `schedules`, `trigger`, `trigger-inputs`, `agent`, `setup`, `light`. |
| `README.md` | This file. |

## The design, in short

- **Shell:** the real Lantern frame. Top bar with sidebar toggle, repo pill (`lantern · main`), crumb `Plugins › GitActions`, `Workbench | Agent`, dock toggle, theme, settings. Rail keeps the built-ins and marks GitActions active. The native sidebar (`surface.setPanel`) holds **Views** (Runs, Schedules) and **Workflows** with run counts; the footer shows `Connected as marianif · gh` or the amber unavailable state. The plugin draws only the stage; there is no fake plugin chrome. With `gh` not connected the sidebar rows dim, counts hide, and the stage shows Setup.
- **Runs — master-detail:** header (eyebrow `GitHub Actions · marianif/lantern`, title, lede, `Updated …` with live dot, Refresh, primary **Run workflow…**); filters (workflow select, status chips `All · In progress · Failed · Passed` with counts, run count, empty state with Clear filters). Rows show status icon, workflow, title when it differs from the workflow name, event badge (`Manual` blue, `Schedule` amber, `Push`), branch, short sha, relative time, duration; running rows count elapsed seconds live. The selected row uses a neutral raised surface, never a coloured side bar.
- **Run detail:** status chip, workflow + run number, action row, title, meta (event, branch + sha, started, duration). Actions are honest: **Re-run failed jobs** on failed runs; **Re-run all jobs** on cancelled runs; **Cancel run** on queued/in-progress runs; **Open on GitHub** on all; **Explain with Agent** on failed runs. Jobs expand to steps (failed step highlighted and selected by default); the **Log tail** panel shows the sample lines for the selected step with line numbers, error lines tinted red, and scrolls to the bottom on first view. In-progress runs say logs are published when the job finishes; other steps say no excerpt is available here.
- **Narrow stage:** below 840 px of stage width (dock open or narrow window), the detail replaces the list and shows `← All runs`; selecting a row returns to the detail. At 1440 with the dock closed and sidebar open the split is 372 px + 1fr; with the dock open the stage is ~772 px and switches to detail-only.
- **Schedules:** one card per workflow. Auto queue shows `0 22 * * *`, *Every day at 22:00 UTC · 23:00 CET*, next run (`in 7 h 42 min · Today at 23:00`, countdown updated every second), last run, the three most recent runs, and **Run now…**. Spec audit shows `Runs on push and pull request`, its last runs, and the note that it doesn't declare `workflow_dispatch` — so there is no Run button to lie about. Deploy site is manual-only (illustrative workflow with inputs). Footer: schedules run on GitHub's clock in UTC; Lantern never dispatches on its own.
- **Run workflow modal:** workflow select (dispatchable only), ref prefilled with the repository default branch, typed inputs when declared (choice, string, boolean; required marked), a read-only **Command preview** (`gh workflow run auto-queue.yml --ref main -R marianif/lantern`, with `-f key=value` pairs when an input differs from its default), the host-allowlist note, inline validation errors. Cancel/Escape/backdrop close; primary submits with `Dispatching…`, blocks double submit, then switches to Runs, selects the new queued run, toasts `<Workflow> dispatched on <ref>`, and the run moves to in progress after ~2.4 s (queued detail: waiting for a runner; in-progress detail: running steps, Cancel run, log-wait note).
- **Cancel confirmation:** `Cancel this run?` alert dialog naming the run, explaining that cancelling stops it on GitHub and partial work is not undone; **Keep running** is autofocused; after confirmation the run becomes Cancelled with **Re-run all jobs**.
- **Setup states:** `gh` missing (install steps with copyable commands), not signed in (`gh auth login`), no GitHub remote (`git remote add origin …`), each with **Check again** (simulated to connect after ~650 ms), the line that GitActions uses the existing `gh` sign-in and never sees the token, and the sandbox/allowlist note. The prototype mirrors the chosen run: queued → in progress after ~2.4 s, cancelled on confirm, re-run queued with a guard against a second in-flight re-run.
- **Agent dock:** **Explain with Agent** attaches a bounded excerpt (label `GitHub run · Auto queue #56`) as a context chip, opens the dock and selects the `gitactions` skill; a **sample**-tagged reply names `Run Auto queue`, quotes the verification-gate error, separates evidence from the next check, and says the Agent can't run, re-run or cancel workflows. Clearing the chip returns the dock to its empty state. The Agent is never given action buttons or `github` access.
- **Theme:** tokens arrive as a mirrored copy of Lantern's 43-token payload; dark and light share one layout. No gradients, no coloured left borders, no stat tiles, no custom palette, no gamification.

## Prototype honesty

- **Sample data only.** `auto-queue.yml` and `spec-audit.yml` mirror the real repository workflows (cron, triggers, absence of `workflow_dispatch` on Spec audit); **Deploy site** is an illustrative workflow added to exercise dispatch inputs, and its preview URL is fake. Run ids, numbers, durations, steps and log excerpts are illustrative, not a capture of real GitHub output. Timestamps are computed relative to page load so relative labels and next-run countdowns stay live.
- **Nothing is executed:** no network, no `gh`, no GitHub call, no real dispatch, cancel or re-run. `Open on GitHub` only shows the toast it would show; `Check again` simulates a successful connection; the running step's elapsed time comes from the in-memory start time.
- **No persistence:** reloading resets everything except the theme (`lantern-study-theme`, shared with the Lume study). The study pill (`Simula gh`: Connected / Not signed in / gh missing / No remote, Reset, Note) sits below the app so it never covers product UI.
- **URL params for review links:** `?view=schedules`, `?run=52120448801`, `?modal=dispatch&workflow=auto-queue|deploy-site`, `?modal=cancel`, `?state=unauthenticated|missing|no-remote`, `?dock=1&attach=52103121041`, `?sidebar=0`.
- **Spec boundary:** the UI confirmation, the ref/input validation and the exact `gh` argv rules live in spec 0099 (`specs/0099-gitactions-plugin.md`, draft). In particular, the host enforces the allowlist, the repo-derived `-R`, no shell and output clipping; the click-to-confirm rule is the plugin's own UX promise, not a host guarantee.

## Try it

Any static server works; no build step, no external fonts or scripts.

```sh
cd design/gitactions
python3 -m http.server 5413
# http://127.0.0.1:5413/index.html
# http://127.0.0.1:5413/gitactions.html
# http://127.0.0.1:5413/gitactions.html?view=schedules
# http://127.0.0.1:5413/gitactions.html?modal=dispatch&workflow=auto-queue
# http://127.0.0.1:5413/gitactions.html?dock=1&attach=52103121041
# http://127.0.0.1:5413/gitactions.html?state=unauthenticated
```

The review server from the session serves this folder on `http://127.0.0.1:5413/`.

## Verification

- `node --check` clean on `gitactions.js` and `gitactions-data.js`.
- Playwright (Chromium, headless; 1440×900 dark + light unless noted):
  - **Prototype interaction checks: 66/66 pass**, zero console errors, zero page errors. Covers: default failed detail + log scrolled to bottom; in-progress run + Cancel flow (Escape close, confirm → Cancelled + Re-run all jobs + toast); workflow/status filters + empty state + Clear filters; Schedules content (cron, UTC/local line, next run, Spec audit note, recent runs); dispatch Auto queue (exact preview `gh workflow run auto-queue.yml --ref main -R marianif/lantern`, ref edit updates preview, Dispatching state, modal closes, new queued run #59 selected, toast, queued → in progress, branch `feature/demo`); dispatch Deploy site inputs (`production`, note → preview with `-f environment=production` and `-f note='Spring release'`, Escape cancels without a run); invalid ref shows inline error; Explain with Agent (context chip, skill bar, sample reply naming the gate, narrow-stage back/forward, clear context, dock close); Setup states + Check again; theme toggle; sidebar collapse; Refresh; no horizontal overflow or clipped controls at 1280×800 and 1024×768; Reset.
  - **Review page and shell combinations: 23/23 pass**, zero console errors or failed requests. Covers: all 8 preview images load; all 11 local links resolve (HTTP 200); theme toggle persists and is inherited by the prototype; index has no horizontal overflow at 1440, 1024 and 768; prototype shell combinations 1280×800/sidebar+dock, 1024×768 with dock only or sidebar only, 1440×900 dock only: no overflow, no clipped controls, and the back control appears exactly when the stage is narrower than 840 px.
  - Previews regenerated at 1440×900 after the final style pass.
- **Not verified:** real `gh` calls, real GitHub data, the sandboxed iframe/CSP and the host `github` capability (not implemented yet), real host theme-token delivery (tokens are mirrored), real Agent provider turns (the reply is marked sample), screen-reader audit beyond semantic buttons/labels/`aria-*`/focus management.

## Scope and truth

- **Design study only:** no files under `app/`, `plugins/`, `docs/` or `README.md` were changed. Files touched: `design/gitactions/` (new), `specs/0099-gitactions-plugin.md` (draft, delivered study referenced from T0), `specs/README.md` (index row for 0099 in draft and a coverage-map row).
- **Tokens are mirrored, not connected:** `gitactions.css` copies the dark and light token values from `app/src/styles.css`; in the real plugin they arrive through the host theme payload documented in `docs/07-ui.md`.
- **Next:** author review of this study → approve spec 0099 and start at T1 (host `github` capability), as sequenced in the spec.