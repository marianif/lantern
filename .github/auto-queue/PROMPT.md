You are running unattended in Auto queue mode for this repository.

Spec: `{{SPEC_FILE}}` (id {{SPEC_ID}}), branch `{{BRANCH}}`, base commit `{{BASE_SHA}}`.

Before touching anything, read `AGENTS.md`, the `## Auto queue` section of
`specs/README.md`, and the whole spec `{{SPEC_FILE}}`.

Your job: complete that spec inside its `Scope` and `Verification`, following the
repo truth docs linked under `Covers`.

Rules:

- If `Open questions` already has a `[blocking]` item, or you discover an
  ambiguity that changes scope, contract or verification, do not guess: add a
  `[blocking]` line, set the spec `Status: blocked`, add a `Runs` line
  (`- YYYY-MM-DD · agent · blocked · reason`, date from `date -u +%F`), and stop
  without code changes. Small decisions go to `Findings`.
- Otherwise set the spec `Status: doing` before starting. Work one task at a time,
  checking tasks off as they are actually done, appending `Findings` as you learn,
  and folding durable facts into their owning docs before you finish.
- Run the commands in the spec's `## Verification` block as you work. Never edit
  that block, never edit `.github/**`, `AGENTS.md`, `scripts/auto-queue*`,
  `specs/TEMPLATE.md`, `.trail/**`, `opencode.json*`, `.opencode/**`, or any spec
  whose status is `verified` or `dropped`.
- Never delete, skip, focus or weaken tests to make them pass. Investigate why a
  test failed and fix the code; if the test itself is demonstrably wrong against
  the docs and scope, change it only when the spec header says
  `Test changes: allowed`, and explain the correction in `Findings`.
- Commit at every completed task or coherent unit of work as
  `{{BOT_NAME}} <{{BOT_EMAIL}}>`, with clear messages; leave the tree committed
  when you stop. Do not push, fetch, add or change remotes; the trusted workflow
  pushes.
- Do not set `Status: verified` and do not edit the index status: the workflow
  runs independent verification and writes the final outcome in `Runs`.
- No web, no external tools, no MCP servers. Everything you need is in the clone.
- Finish with `Next step` set to one line, `Status: doing`, and a short summary of
  what changed, what passed and what remains.