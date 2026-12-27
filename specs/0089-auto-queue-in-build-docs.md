# 0089 — Auto queue in Build docs

- **Status:** verified
- **Milestone:** Auto queue — document the unattended workflow in the build truth
- **Date:** 2026-12-27
- **Covers:** `docs/05-build.md` (stack, repo layout, verification gates)
- **Executor:** agent
- **Kind:** feature
- **Test changes:** denied
- **Next step:** done — verified by Auto queue (https://github.com/marianif/lantern/actions/runs/52103470236)

## Goal

Make `docs/05-build.md` the single truth owner for how this repository runs the
opt-in Auto queue: the workflow, the files it drives, the branches it uses and
the boundary it enforces.

## Scope

- Add one concise `## Auto queue` section to `docs/05-build.md` covering:
  - workflow `.github/workflows/auto-queue.yml` (schedule 22:00 UTC + `workflow_dispatch`), prompt `.github/auto-queue/PROMPT.md`, root-owned OpenCode permissions `.github/auto-queue/opencode.json`, trusted orchestrator `scripts/auto-queue.mjs`;
  - queue from approved `Executor: agent` specs in `specs/README.md`; branches `feature/NNNN-slug` / `fix/NNNN-slug`, integration train `auto/YYYY-MM-DD`, morning PR to `main`, merge is human only;
  - trust boundary in two lines: agent and verification run as the unprivileged `auto` user without the push token; config is root-owned; guard + independent verification decide `verified`.
- Link to `AGENTS.md` (Auto queue block) and `specs/README.md` (`## Auto queue`) for the operational rules; do not copy rules or commands into the build doc.
- Keep it to about 10–15 lines, in English, no code or configuration changes.

## Out of scope

- Any edit to `AGENTS.md`, `specs/README.md`, `specs/TEMPLATE.md`, `.github/**`, `scripts/**`, app code, tests or product docs.
- Changing the workflow, model, schedule, guard, branch scheme or trust boundary.
- Documenting Auto queue in `README.md` or any other truth doc.

## Contract delta

`docs/05-build.md` gains the Auto queue ownership section and nothing else
changes. No product, schema, API or UI contract works.

## Approach

- Read `docs/05-build.md` around Repo layout and Verification gates, plus the `## Auto queue` section of `specs/README.md` and the Auto queue block in `AGENTS.md`.
- Insert `## Auto queue` after the Repo layout section so the build doc stays the single owner.
- Run the Verification commands and fold back only this doc.

## Tasks

- [x] T1 Add the `## Auto queue` section to `docs/05-build.md` with the files, branches and trust boundary in scope.
- [x] T2 Run the Verification commands and confirm every check passes.

## Verification

```bash
(cd app && npx tsc --noEmit)
node scripts/auto-queue.mjs --dry-run
grep -qF "## Auto queue" docs/05-build.md && grep -qF ".github/workflows/auto-queue.yml" docs/05-build.md && grep -qF "scripts/auto-queue.mjs" docs/05-build.md && grep -qF "auto/YYYY-MM-DD" docs/05-build.md && grep -qF "unprivileged" docs/05-build.md
```

## Findings

Append-only while `doing`.

- `docs/05-build.md` owns the Auto queue section between `## Repo layout (implemented)` and `## V2 milestones`, linking to `AGENTS.md` and `specs/README.md` instead of duplicating rules.

## Runs

- 2026-12-27 · agent · done · Added the `## Auto queue` section to `docs/05-build.md`; typecheck, `node scripts/auto-queue.mjs --dry-run` and the grep Verification block passed.
- 2026-12-27 · agent · done · verification passed · branch feature/0089-auto-queue-in-build-docs · run https://github.com/marianif/lantern/actions/runs/52103470236