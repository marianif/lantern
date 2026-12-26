# 0079 — Flow canvas 0.2.7 hardening and plugin contract fixes

- **Status:** verified (static, unit, Rust and browser smoke green; screenshots/launch film recapture still pending)
- **Milestone:** Flow canvas 0.2.7 — hardening + plugin-contract fixes
- **Date:** 2026-12-26
- **Covers:** `docs/04-agent.md`, `docs/05-build.md`, `docs/06-plugins.md`, `docs/08-flow-canvas.md`, `README.md`, `PRODUCT.md`, `site/`, `plugins/flow-canvas/skills/design-system/SKILL.md`, `app/src/styles.css`, `app/scripts/smoke/flow-canvas-smoke.cjs`, `app/package.json`
- **Preceded by:** spec 0064 (Flow canvas schema v2 and network CSP), spec 0075 (repository plugin data), spec 0076 (project-scoped installs), spec 0077 (per-repository enablement), spec 0078 (Agent workspace mode).

## Context

A batch of fixes landed across the Flow canvas plugin, the plugin storage/workspace host layer, the install model and the skill bridge. The plugin moves to **0.2.7** (patch). Several docs still described the old granted-folder model, the old 30% zoom floor, the stale first-load revision behavior and network hosts as descriptive metadata only. This spec records the slice and folds the truth back into the owning docs. Browser QA then found and fixed four issues (B1–B4: base Workbench `.stage-wrap` layout, preview Fit centering, preview focus trap, `fitView` inspector inset) and the committed Playwright smoke passed **18/18** in the real Workbench layout at 1440×900.

## Scope

### Platform and contract

- **Flow canvas manifest 0.2.7:** version `0.2.7`; third `adds` row now says “every content change is revisioned”; no `agentFolder` (workspace root `<repo>/.lantern/flow-canvas/` is already the Agent root).
- **Repository data hygiene:** when `<repo>/.lantern` is ensured the host creates `<repo>/.lantern/.gitignore` containing `*` (never overwriting or following an existing file or symlink); mirrored in the dev bridge.
- **Network permission enforced per declared host:** `permissions.network: ["*"]` grants any https host for artifact frames; an explicit list such as `["fonts.googleapis.com"]` grants only `https://<host>` sources in script/style/img/font/media/connect (and frame/form) directives; an empty/absent list keeps the strict CSP (`script-src 'none'; connect-src 'none'`). The plugin UI bundle and extension host stay offline.
- **Asset tokens:** `plugin_workspace_asset_base(plugin_id, repo_path, web?, network?)` accepts the declared `network` hosts. Tokens are scoped by plugin + repository + web flag + normalized network list, so the same plugin with different declarations (or repos) coexists. Registered roots live in a bounded FIFO cache of 64 tokens (oldest evicted); the dev bridge mirrors scoping, FIFO bound, per-host CSP and strict fallback.
- **Workspace status and files:** `workspace.status` reports the manifest's declared `capabilities.workspace.read/write` (not hardcoded host defaults; the bridge still enforces each call). `workspace.files` entries are `{ path, size, mtime }` with `mtime` in epoch milliseconds, used by studio views to detect same-size edits.
- **Storage/workspace safety:** atomic writes use unpredictable temp names (`.<name>.tmp-<pid>-<count>-<nanos>`) opened with `O_CREAT|O_EXCL`, verify a non-symlink temp file and reject symlink targets/parents (planted symlink temp paths are skipped, never followed). Storage read-modify-write is serialized under a mutex. Storage, workspace and asset-base Tauri commands are async via `spawn_blocking`, so no blocking I/O runs on the main thread.
- **Skill signature:** `pluginSkillSignature` returns `<pluginId>:<skillName>:<pluginVersion>:<hash>` with a short 8-hex FNV-1a 32-bit hash of the skill's name, description and body; editing a `SKILL.md` without bumping the version resends guidance. The selected surface skill name is cleared when leaving the plugin view and when switching plugin or repository.
- **Install model:** project-scoped records without `repoPath` are dropped on load instead of widened to global; global and project-scoped records for the same id coexist (project record wins inside its repo, global stays available elsewhere); choosing **Only this project** when a global record exists enables the plugin in the current repo (clears a disabled `repoEnabled` override); `permissionSummary` no longer duplicates `Local data · Plugin data` when both legacy `permissions.storage` and `capabilities.storage` are declared; modern manifest storage wording in the Plugins UI names `.lantern/plugin-data/`.
- **Design-system skill:** the numeric-token sentence now says finite numbers for `value`/`size`/`weight`/`lineHeight`/`tracking` are coerced to strings, strings remain preferred, and incomplete items are counted as ignored entries (file stays under 8 KB: 6,477 bytes).

### Flow canvas 0.2.7 UI

- **Zoom:** range is **10 %–180 %** (`ZOOM_MIN = 0.1`, `ZOOM_MAX = 1.8`); restored viewports are clamped to it.
- **Design system first load:** entering the view and loading existing files records **no** revision (matches spec 0070); `Updated design system` is recorded only when a later poll/reload detects a real change from a previously valid load. Error/missing states never record revisions.
- **Wireframe CTA:** keeps the wireframe artifact and asks the Agent to create a **NEW** HTML artifact nearby with its own id, source folder and frame (registered as `type: "html"`, `rev` 1, optionally linked); it must not convert or remove the wireframe. Context key is `<artifactId>:artifact`.
- **Missing HTML:** the placeholder has its own **Ask Agent to build this HTML →** CTA; Send to Agent on a missing source asks the Agent to create the document at `source` (rev → 1).
- **New artifact ids:** `new-screen-N` skips ids whose `artifacts/<id>/` folder already exists on disk.
- **Shared sources:** duplicate-shared sources are surfaced in the inspector (`Source shared with: …`) and in single/multi Send-to-Agent context, with a request not to edit shared files in place for a one-artifact change.
- **Agent context:** component and design-system context builders load design-system data first and put the `Request:` line first so truncation cannot drop it; context labels are clipped to ≤ 80 characters.
- **Design system normalization:** finite numeric token values/sizes (and weight/lineHeight/tracking) are coerced with `String()`; the catalog shows an ignored-entry warning chip or hint and the context reports the ignored count.
- **Components:** variant files must live at `components/<component-id>/<variant-file>.html` (component folder must match the id). An invalid `chosen` falls back to the first variant with an inline warning and can be re-persisted with **Use this variant**. Studio views re-render only on first load, forced reload or changed signature (focus and iframes preserved); `comp-focus` patches the card in place; choosing a variant records only `Chosen variant: <Component> · <Variant>`.
- **Revisions:** snapshot creation prioritises referenced artifact sources, `tokens.json`, `tokens.css` and `components/index.json`, then round-robins the roots; binaries are skipped before the 240-file budget; truncated listings, unreadable listed files, oversized/over-budget files and copy paths over 240 characters mark the snapshot `partial`; compact revision base names keep paths within the host's 240-character limit; unchanged file copies are reused in-session; total characters are checked before adding each file; the revisions list shows `(partial)`.
- **Tokens propagation and reload:** `tokens.css` changes propagate to mounted HTML frames via a shared style nonce on the Canvas poll and manual reload; frame reload is per artifact (only changed `source`/`rev` gets a new nonce; wireframe element changes refresh their frame).
- **Save/restore safety:** the save conflict guard re-reads `project.json` before writing and never overwrites unseen external changes — the saved status becomes `Conflict — Reload` with a toast. Manual reload and restore are single-flight and poll-skipped; restore reads all copies before writing anything.
- **Modal preview:** the full preview is a real modal (`role="dialog" aria-modal="true"`, background `inert`, Tab trap, focus restored to the opener); switching studio views closes it.
- **Interaction and states:** pointer capture (with `lostpointercapture`/`pointercancel` cleanup) prevents stuck drags; wheel over the inspector (and toast/preview/zoom pill/empty card) keeps native scrolling; Space activates a focused button/control instead of panning; the toast lives outside the Canvas section so it is visible in every view; a `workspace.status` failure shows the error card with **Reload project** and no loading overlay.
- **Validation:** revision `copyPath` must be under `revision-files/<safe-base>/` and match its map key; revision base names are compact; pointer/agent/revision copy validation tightened.

### Browser QA fixes and committed smoke (delivered)

- **B1 — Workbench stage layout:** the base `.stage-wrap` in `app/src/styles.css` now has `flex: 1; min-width: 0; min-height: 0; display: flex; flex-direction: column` with `.stage-wrap > .stage { flex: 1; min-height: 0 }`; before this the Workbench stage collapsed to 2 px when a plugin surface opened.
- **B2 — Preview Fit centering:** Fit in the full preview is flex-centered in the overlay body instead of being clipped/off-center at wide viewports.
- **B3 — Preview focus trap:** the Tab trap walks real tab stops only, excluding the SVG `<use>` icon and non-tab-stop iframe/order targets, so focus cycles reliably Fit → 100% → Close and never reaches the host buttons behind the modal.
- **B4 — Fit view inset:** `fitView` reserves 250 px when the inspector is open on Canvas so fitted artboards are not covered by it.
- **Committed browser smoke:** `app/scripts/smoke/flow-canvas-smoke.cjs`, run by `npm run smoke:flow` in `app/package.json`. It starts Vite for the Vite dev bridge from a throwaway temp working folder on an ephemeral port (so `.lantern-dev-state.json` never touches `app/`), creates a throwaway git repository, opens Flow canvas in the **real Workbench layout** (sidebar Surface panel; Agent-mode Context is only a fallback if the host stage is broken), installs `plugins/flow-canvas` as a project-scoped local plugin, and removes Vite, Chromium and the temp repo on normal exit, `SIGINT` and `SIGTERM` unless `--keep` is passed (`--headed` shows Chromium). Playwright resolution: local `node_modules`, then `NODE_PATH`, then the global `node_modules` beside the running Node binary; on a fresh machine install it with `npm install -D playwright@1.66.1 && npx playwright install chromium` or globally (`npm install -g playwright && npx playwright install chromium`). Requires Node 20+ and `git`; no Playwright devDependency is committed. The run covers: project-scoped install and the sidebar Surface panel; blank project (`project.json` v2, `Initial project` revision, `.lantern/.gitignore`, prefs); `+ Artifact` and the “No HTML yet” placeholder; external `index.html` + `rev` bump picked up by Reload; modal full preview (background inert, Escape + focus restore, Tab cycle, desktop Fit centered and fully visible); duplicate shared-source copy, drag, rename and confirm-delete; wireframe CTA context asking for a **NEW** HTML artifact while keeping the wireframe; Design system catalog with poll preserving DOM and focus plus a `tokens.css` edit reloading canvas frames; Components focus/hover not reloading iframes and one `Chosen variant` revision; Revisions list, single-flight Restore and bad `copyPath` rejection; conflict guard keeping disk content and showing `Conflict`; toolbar responsive rules at narrow widths; zero unexpected console/page errors or failed assets. Expected non-failing console noise: 19 dev-bridge HTTP 500 lines from optional missing-file probes (`project.json`, `tokens.css`, missing folder listings) — dev-only, no Tauri impact.

### Documentation and marketing copy

- `docs/04-agent.md`, `docs/05-build.md` (targeted rows/notes only), `docs/06-plugins.md`, `docs/08-flow-canvas.md`, `README.md`, `PRODUCT.md`, `site/index.html`, `site/app.js` and `specs/README.md` updated to repository-scoped `.lantern/flow-canvas/` + `.lantern/plugin-data/` copy and plugin 0.2.7.
- `docs/08-flow-canvas.md` Verification rewritten honestly: current static/unit/Rust counts, the green `npm run smoke:flow` 18/18 Workbench-layout run and its requirements, dev-bridge optional-probe noise noted, and old smoke counts marked historical/out-of-tree; personal machine path removed.
- No source, UI, manifest or other skill changes in this fold-back slice beyond the implemented batch; the site is not deployed.

## Out of scope

- Recapturing screenshots, the launch film or design studies (still pending; assets predate 0.2.7).
- Re-adding the 18 historical smoke scripts cited in old specs/`docs/08` (they remain absent from the repo; the committed `smoke:flow` script covers Flow canvas).
- Deploying the landing page.
- Any redesign of Flow canvas or the workbench.

## Contract delta

- `plugin_workspace_asset_base` gains an optional `network` host list; asset tokens include web + normalized network in their scope; 64-token FIFO.
- `workspace.files` entries gain `mtime` (epoch ms); `workspace.status.read/write` reflect declared capabilities.
- `permissions.network` is enforced per declared host in the artifact CSP (semantics change from broad web-enabled token).
- `<repo>/.lantern/.gitignore` (`*`) is created when `.lantern` is ensured.
- Plugin skill signature format becomes `<pluginId>:<skillName>:<version>:<hash>`.
- Install normalization drops project records without `repoPath`; global and project records coexist with project precedence; `permissionSummary` dedupes legacy/declared storage.
- Flow canvas `plugin.json` version `0.2.7` and third `adds` copy.

## Tasks

- [x] T1 Platform: per-host network CSP + scoped FIFO asset tokens; `.lantern/.gitignore`; `mtime` in `workspace.files`; declared capabilities in `workspace.status`.
- [x] T2 Platform: atomic unpredictable-temp writes, symlink rejection, storage mutex, async `spawn_blocking` commands.
- [x] T3 Platform: content-hash skill signature; clear surface skill on view/repo/plugin change; install-scope coexistence + permission summary dedupe.
- [x] T4 Flow canvas 0.2.7: zoom range, per-artifact reload + `tokens.css` propagation, conflict guard, single-flight reload/restore, modal preview, pointer/keyboard fixes.
- [x] T5 Flow canvas 0.2.7: CTA and missing-HTML create requests, new-id folder skip, shared sources, context order/labels, design-system coercion/ignored entries, components validation/fallback/patches, partial-aware prioritised snapshots.
- [x] T6 Design-system skill sentence updated (file still under 8 KB).
- [x] T7 Docs, README/PRODUCT/site copy, spec 0079 and specs index/roll-up updated.
- [x] T8 Committed browser smoke (`app/scripts/smoke/flow-canvas-smoke.cjs` + `npm run smoke:flow`): real Workbench layout, ephemeral Vite port/temp repo, cleanup on exit/SIGINT/SIGTERM, `--keep`/`--headed`.
- [x] T9 Browser QA fixes B1–B4: base `.stage-wrap` flex layout, flex-centered preview Fit, reliable preview focus trap (real tab stops only), `fitView` inspector inset.

## Verification

- `node --check plugins/flow-canvas/ui/app.js` — OK.
- `npx tsc --noEmit` — clean.
- Vitest — **230/230 passed** across 27 files (`npx vitest run`; `pluginSkills.test.ts`, `agent.test.ts` and `plugins.test.ts` include the new signature-hash and install-scope/permission-summary cases, and the new `flowCanvasPlugin.test.ts` checks the 0.2.7 manifest, skills and plugin contract).
- Rust — `cargo test --lib plugin_data` **10/10 passed**, `cargo test --lib plugin_ui` **5/5 passed**; full `cargo test --lib`: **74 passed, 3 ignored**.
- **Browser smoke:** `npm run smoke:flow` (`node scripts/smoke/flow-canvas-smoke.cjs`) — **18/18 checks passed** in the real Workbench layout at 1440×900, clean run (temp repo + Vite + Chromium cleaned up), zero page errors and zero failed assets. Verified in-browser: the Workbench `.stage-wrap` stage is visible (B1), modal preview focus trap + centered Fit (B2/B3), inspector-aware `fitView` (B4), conflict guard, single-flight restore, per-artifact reload, `tokens.css` propagation, a single `Chosen variant` revision, wireframe CTA “new HTML artifact” context, toolbar responsive rules and `project.json`/`.lantern/.gitignore` setup. Expected non-failing console noise: 19 dev-bridge HTTP 500 lines from optional missing-file probes (`project.json`, `tokens.css`, missing folder listings) — dev-only, no Tauri impact.
- **Still pending:** screenshots and the launch film predate 0.2.7 and still need recapturing. Old Playwright counts (39/39, 49/49, 19/19, 24/24, 27/27) are historical runs from an out-of-tree scratch area; those scripts are not in the repo.
- Docs checked with `grep -n` for the removed stale strings (`granted folder`, `flow-canvas/project.json`, `agentFolder: "flow-canvas"`, `0.2.6`, `30 %`, pending-smoke wording, etc.).

## Findings

- Per-host CSP needs the full declared host list on the token itself (not just a web boolean), so tokens are keyed by normalized hosts and old tokens fall out through the FIFO bound instead of colliding with a different declaration.
- A project install and a global install can legitimately describe different versions/paths of the same plugin id (for example a local checkout enabled only in one repo while the global copy serves the others); preferring the project record inside its repo keeps both usable without coercion.
- Content hashing the skill body in the signature avoids requiring a version bump for every instruction tweak, while `AgentThread.skillSignature` still persists the exact signature that was sent.
- Browser QA showed the 0.2.7 studio needed a healthy host stage: the base Workbench `.stage-wrap` had no flex layout (B1) and the stage collapsed to 2 px, so the committed smoke asserts the stage is actually visible in Workbench layout before driving the plugin. The first ad-hoc Vite run in this session also collided with an already-running dev server (`vite:command-lock`); the smoke avoids that by running Vite from a throwaway temp folder on an ephemeral port.
- Preview Fit was clipped/off-center when only transform-centered (B2), the focus trap walked the SVG `<use>` icon/iframe order (B3) and Fit ignored the inspector (B4); all three were fixed and are covered by the green 18/18 run.
- Static unit tests cannot see layout collapse, focus cycling or CSP/browser console noise; the browser smoke complements the 230 Vitest and Rust checks for the UI layer, while screenshot and launch-film recapture remain the only pending verification assets.
