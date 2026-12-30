# 0110 — Flow canvas 0.2.10: mobile guidance and mandatory visual review

- **Status:** verified
- **Milestone:** Flow canvas 0.2.10 — mobile frame guidance and host-rendered, mandatory visual review loop
- **Date:** 2026-12-30
- **Covers:** `docs/08-flow-canvas.md` (capture, review, mobile skills, previews, verification), `docs/06-plugins.md` (workspace.captureHtml, agent.requestVisualReview, dev bridge), `docs/04-agent.md` (automatic visual review turns), `docs/07-ui.md` (Visual review badge + component map), `docs/05-build.md` (status, tests, smokes), `README.md`, `PRODUCT.md`
- **Preceded by:** spec 0100 (Flow canvas 0.2.9 readable wireframes), spec 0109 (user permission prompts)
- **Next step:** None; slice complete.

## Goal

Make Flow canvas mobile output stop falling back to generic stacked lists, and make visual verification mandatory instead of optional: every changed HTML artifact (and component variant, and every artifact after a token change) is rendered by the host to a real PNG with a layout report, and the Agent automatically receives an image-based visual review turn before the work can be considered done.

## Scope

- **Mobile guidance in the skills (all under the 8 KB cap):**
  - `skills/flow-canvas/SKILL.md` (8173 B): new **Mobile frames** section (44×44 px targets, text ≥12 px with 15–16 px body, one visual idea per screen, iPhone safe areas top 47 px / bottom 34 px, 46 px rounded corners, no fake status bar/clock/signal/battery, real imagery instead of flat tiles and generic outline icons, compact scale, no desktop density); new **Visual review (mandatory)** section (open `previews/<id>.png`, judge the pixels, fix real problems, bump `rev` and save `project.json`, never call a design done without its capture, fall back to the report when images cannot be opened); wireframe handoff states the wireframe is structure, not the final layout (HTML must add a real visual direction, not skin it 1:1); `previews/` is managed by the canvas.
  - `skills/design-system/SKILL.md` (8190 B): record product type and frame contexts in `description`; for phone screens add compact steps (for example `display-mobile`, tighter spacing) instead of one desktop scale; never write a `clamp()` minimum a 390 px frame cannot hold; the example display scale becomes `clamp(32px, 5vw, 64px)` (both JSON and the Rules text); token changes are captured back as an automatic visual review.
  - `skills/components/SKILL.md` (6839 B): components serve phone screens too (44×44 px targets, ≥12 px text, compact scale, no desktop-only density); every changed variant is captured to `previews/components-<component>-<variant>.png` and reviewed automatically.
- **Frame context in Agent messages:** `frameNote(artifact)` in `plugins/flow-canvas/ui/app.js` adds `Mobile · iPhone shell (safe area: top 47 px center clear of the 92×26 island, bottom 34 px clear, 46 px rounded corners, no fake status bar; touch targets ≥44 px, text ≥12 px)` for `device: "iphone"` and `mobile-width frame (design for touch: targets ≥44 px, compact scale, no desktop density)` for any frame ≤ 480 px wide; used in the missing-HTML create request, single/multi Send to Agent selection context and the wireframe multi-selection line; the create request also names the iPhone shell or mobile width.
- **Host capture command (`app/src-tauri/src/snapshot.rs`):** Tauri command `plugin_capture_html(plugin_id, repo_path, source, width, height, output)` validates the workspace (via `plugin_data::repository_workspace_root`), the source `.html` relative path inside the workspace, the output `.png` path under `previews/`, and the frame (160–1600 × 140–1200); renders the file in a hidden macOS `WKWebView` created on the main queue (`loadFileURL:allowingReadAccessToURL:` with the workspace canonical root as read root), waits 900 ms, runs an async JS readiness/metrics script (awaits `document.fonts.ready` and image load/error up to 4 s, 300 ms settle) and captures a 2× PNG via `takeSnapshotWithConfiguration` at the frame width with a 20 s timeout; writes the PNG atomically (symlink-safe) and returns `{ path, width, height, bytes, report }`. The layout report contains `viewport`, `document`, `horizontalScroll`, `overflowElements` (up to 5), `smallTapTargets` (up to 8) and `smallTapTargetCount`, `tinyText` (up to 5) and `tinyTextCount`, `imageCount`, `brokenImages`, `bodyEmpty` and `textLength`. macOS-only dependencies are target-scoped in `Cargo.toml` (objc2, block2, dispatch2, objc2-foundation/app-kit/web-kit/core-foundation, minimal features); other platforms return an error. `examples/capture_probe.rs` runs the same renderer outside Tauri for manual verification.
- **Bridge and dev mirror:** `api/bridge.ts` adds `pluginCaptureHtml` (`plugin_capture_html`); `RichPluginSurface` handles `workspace.captureHtml { source, width, height, output }` (requires workspace read + write, integer width/height) and `agent.requestVisualReview { items }` (requires agent capability, validated by `normalizeVisualReviewRequest` in `model/pluginUi.ts`: 1–8 items, slug id, title 1–80, kind artifact/component, relative `.html` source, `.png` image strictly under `previews/`, frame bounds, optional `iphone` device, reason ≤ 120, report object ≤ 4000 chars). The dev bridge adds `plugin_capture_html` writing a tiny placeholder PNG and returning a simulated report (`viewport`, zero issues); `writeDevAtomic` accepts byte arrays.
- **Plugin capture orchestration (`plugins/flow-canvas/ui/app.js`):** `previews/<artifact-id>.png` for artifacts and `previews/components-<component>-<variant>.png` for component variants, captured at the artifact frame or 360×240 for variants. Triggers: external `project.json` reload where `rev`/`source` changed (`artifact changed`), a new HTML artifact with an existing source (`new artifact`), a missing source that now exists (`HTML file written`); changed `tokens.css` hash in the Canvas poll or Design system load recaptures every present HTML artifact (`design tokens changed`); changed/added component variant files on Components polls (`component variant changed` / `component variant added`). Initial project/DS/Components loads record baselines only; local artifact add/duplicate prime the baseline; a Revisions restore primes silently; captures pause during restore. 450 ms debounce, single-flight queue with 120 ms gap, per-key coalescing, one retry after 700 ms, failure toast `Preview capture failed for <title>: …`. After 750 ms without new captures the plugin posts `agent.requestVisualReview` batches (≤ 8 items) and shows `Visual review requested from the Agent` (or `Visual review of N screens requested from the Agent`).
- **Mandatory review turn in the Agent panel:** `App.tsx` stores the active plugin review, opens the Agent dock and passes `visualReview` to `AgentPanel`; `AgentPanel` queues items by image/source (deduped), consumes the request, resets on repo/scope change and when the user sends a normal prompt, clears on Stop, and starts a new session if needed. When the panel is active, provider-ready and idle (not running/initializing/switching/config-busy/skill-loading/workspace-target-pending), it builds the prompt with `buildVisualReviewPrompt(items, round, VISUAL_REVIEW_MAX_ROUNDS = 3)` and sends it as an automatic user turn (`beginVisualReviewTurn`, `AgentUserItem.auto = true`, persisted/normalized by `normalizeAgentThread`). The transcript renders a `Visual review · automatic` badge (sparkle icon, same style as the provider command badge). The prompt: header `[Lantern visual review · automatic · round N of 3]`; required instruction to open every screenshot with the image-reading tool and judge the real pixels (never approve from source alone); save rules per kind (artifact screens: edit files, bump rev, save project.json → the canvas captures again and asks again; component variants: edit the variant HTML, keep ids and `chosen` stable); per item `title [kind] — source`, `Frame: W×H · device label · screenshot: previews/…png`, the iPhone safe-area note (top 47 px, 92×26 island, bottom 34 px, 46 px radius, no fake status bar), `Render report: …` (`describeRenderReport`, mobile adds tap targets < 44 px and text < 12 px), mobile checks, capture reason; the explicit “if your tools cannot open an image, say so” rule; reply with a short Visual review note ending in `Visual review passed · <id>`. Rounds are capped at 3 per user request; a user prompt resets the counter; no new capture means no further round.
- **Tests and smokes:** Rust unit test for capture size/source/output validation; Vitest tests for `normalizeVisualReviewRequest` (valid batch, path/png/id/frame/title rejections, oversized report dropped, device normalization), `model/visualReview.ts` (`isMobileVisualFrame`, device labels, report description mobile/desktop, prompt content for artifact/component and safe area), `beginVisualReviewTurn` + persistence of `auto`; `flow-canvas-smoke.cjs` gains a 21st step asserting the capture request, real PNG magic bytes, the visual review request (device/report), the automatic turn badge and the fake-provider prompt (working around JSON unicode escaping by parsing the log); flow smoke 21/21.
- **Version and docs:** `plugins/flow-canvas/plugin.json` patch bump 0.2.9 → 0.2.10 (test `EXPECTED_VERSION` updated); truth docs and indexes updated as listed under Covers.

## Out of scope

- Remote screenshot services, image generation or external image search for artifacts; the Agent still authors imagery with HTML/CSS/SVG or external https assets.
- Visual review for repository chats (only plugin surfaces that call `agent.requestVisualReview` get automatic turns; Flow canvas is the only caller) and a user-facing toggle: the review is always on for Flow canvas changes.
- Native capture on Windows/Linux; a non-macOS capture backend is not implemented (the command returns a clear error; editing still works).
- Capturing interactive states beyond the initial rendered state (hover/menus/route transitions after clicks) or scroll positions; the capture is the top of the page at the frame size.
- Pixel-diff scoring, OCR, automated aesthetic judgement, or storing screenshots in revision snapshots.
- App version bumps, site/launch changes, unrelated plugin versions.

## Contract delta

- Rust: new module `snapshot.rs` (command `plugin_capture_html`, `CaptureHtmlResult`, hidden WKWebView renderer, layout metrics JS, validator tests, macOS-only target deps in `Cargo.toml`; `plugin_data` helpers exposed `pub(crate)`: `repository_workspace_root`, `normalize_rel_path`, `ensure_child_dir`, `write_atomic_bytes`); new example `examples/capture_probe.rs`; command registered in `lib.rs`; `pub mod snapshot`.
- Dev bridge: `plugin_capture_html` handler + placeholder PNG/report; `writeDevAtomic` writes byte arrays.
- `api/bridge.ts`: `pluginCaptureHtml`, `PluginCaptureHtmlResult`.
- `model/pluginUi.ts`: `VisualReviewItem`, `VisualReviewRequest`, `VISUAL_REVIEW_MAX_ITEMS`, `normalizeVisualReviewRequest`; new `model/visualReview.ts`: `VISUAL_REVIEW_MAX_ROUNDS`, `buildVisualReviewPrompt`, `describeRenderReport`, `isMobileVisualFrame`, `visualReviewDeviceLabel`.
- `model/agent.ts`: `AgentUserItem.auto`, `beginVisualReviewTurn`, `normalizeItem` preserves `auto`.
- UI: `components/RichPluginSurface.tsx` (`onAgentReview`, two bridge cases), `components/PluginsView.tsx` (prop pass-through), `App.tsx` (`pluginVisualReview` state, open dock, consume), `components/AgentPanel.tsx` (review queue, enqueue/consume effect, auto-send effect, resets), `components/AgentTranscriptItems.tsx` (badge).
- Plugin: `plugins/flow-canvas/ui/app.js` (capture queue/helpers, hooks in project reload, design-system poll/load, components load, restore, add/duplicate; `frameNote` context); three `SKILL.md` files; `plugin.json` 0.2.10.
- Smokes/tests: `app/scripts/smoke/flow-canvas-smoke.cjs` (21 steps, `FAKE_ACP_LOG`), `app/src/model/*.test.ts`, `snapshot.rs` tests.

## Approach

- Put the rendering in the desktop host (native `WKWebView` snapshot) instead of browser-side canvas tricks so the capture is the real rendered pixels (page CSS, fonts, images, inline JS, device frame size).
- Choose the review trigger in the plugin (which owns project.json/rev semantics) and the review delivery in the host (which owns the session): the plugin captures and requests; App/AgentPanel queues the automatic turn so it never interleaves with a running turn, a permission prompt or a config change.
- Cap rounds per user request (3), reset on the user's own prompt, and let Agent edits re-trigger capture → review automatically, so the loop is mandatory for the work but bounded.
- Make the review useful for text-only models too: the screenshot path plus the layout report and mobile-specific checks travel together; the prompt explicitly forbids claiming to have seen an image that could not be opened.
- Keep the skills within the 8 KB host cap by trimming prose and adding only compact, high-signal rules.

## Tasks

- [x] T1 Native capture module, command, target deps and probe example; Rust validator tests.
- [x] T2 Bridge/dev-bridge capture mirror, RichPluginSurface requests, pluginUi visual-review validation + tests.
- [x] T3 Visual review prompt module + tests; agent model `auto` turn; App/AgentPanel queue and automatic send; transcript badge.
- [x] T4 Flow canvas capture orchestration (artifact/variant/token triggers, baselines, batching, toasts) and frameNote context; skills updates under 8 KB; plugin version 0.2.10.
- [x] T5 Flow smoke 21st step; full verification; docs, spec 0110, specs index; app rebuild/reinstall; commit.

## Verification

```bash
cd app && npx tsc --noEmit
cd app && npx vitest run
cd app && npm run build
cd app/src-tauri && cargo test --offline --lib
cd app/src-tauri && cargo run --offline --example capture_probe -- <artifact.html> <workspace-root> 390 844 <out.png>
cd app && NODE_PATH=$(npm root -g) npm run smoke:flow
cd app && NODE_PATH=$(npm root -g) npm run smoke:settings
cd app && NODE_PATH=$(npm root -g) npm run smoke:agent
cd app && NODE_PATH=$(npm root -g) npm run smoke:lume
cd app && NODE_PATH=$(npm root -g) npm run smoke:provider
cd app && NODE_PATH=$(npm root -g) npm run smoke:gitdesk
cd app && NODE_PATH=$(npm root -g) npm run smoke:workspace
cd app && NODE_PATH=$(npm root -g) npm run smoke:syllabus
cd app && NODE_PATH=$(npm root -g) npm run smoke:map
node scripts/spec-audit.mjs --strict
```

- `npx tsc --noEmit` clean; Vitest **350/350** across 35 files; Rust `cargo test --lib` **100 passed / 3 ignored**; `npm run build` clean.
- `capture_probe` on the Tracce mobile artifact rendered 390×844 → 780×1688 PNG (187 KB) with the report `viewport 390×844`, one tap target under 44 px, three texts under 12 px.
- `smoke:flow` **21/21** (new step: capture + PNG + visual review request + dock + badge + fake-provider prompt).
- Regression smokes: settings, agent, lume, provider, gitdesk, workspace, syllabus, map all green (see docs/05-build.md); `spec-audit --strict` clean.
- `npm run tauri:build` produced the debug `Lantern.app`, copied to `/Applications/Lantern.app` and launched.

## Findings

- **Why mobile looked basic:** the skills had no mobile art direction (only frame presets and the device shell), selection context did not name mobile/iOS, the design system was desktop-first (and its `clamp(48px, 6vw, 84px)` example was hostile to 390 px), the wireframe handoff was translated 1:1, and the Agent never saw its render. The new skills, frame notes, compact token guidance and mandatory capture loop address each cause.
- **Why native capture:** a sandboxed cross-origin iframe cannot be rasterized from the plugin document; a hidden WKWebView snapshot gives the true pixels (including the mobile 390×844 viewport) and lets the same render produce the layout report.
- **Avoiding capture loops on startup/local actions:** initial loads, local add/duplicate and revision restores prime the capture baseline silently; only external changes (Agent edits, token changes, variant edits) trigger capture and review.
- **Round budget:** an Agent that keeps editing would otherwise loop forever; 3 automatic rounds per user request bound the cost while still forcing at least one visually checked iteration (typically the review sends the Agent back to fix and re-capture once).
- **Provider prompt log escaping:** the fake ACP fixture logs JSON with \uXXXX escapes, so the smoke parses `session/prompt` entries before asserting on prompt text containing `·` and `×`.
- **macOS-only capture:** the hidden renderer uses `WKWebView` via objc2 crates already in the dependency tree (minimal features, no new downloads); other platforms surface a clear capture error and continue without review.

## Open questions

None.

## Runs

None.
