# 0087 — Lume: learning paths plugin

- **Status:** verified
- **Milestone:** Lume — learning paths plugin v0.1 (`plugins/lume`) + host theme-token push for sandboxed UI plugins
- **Date:** 2026-12-26 (updated 2026-12-27)
- **Covers:** `docs/06-plugins.md` (Sandboxed UI plugin surfaces, Plugin capabilities, Agent context bridge, Plugin skills and scoped Agent chats, Reference plugins), `docs/04-agent.md` (plugin-scoped chats), `docs/07-ui.md` (UI system, tokens and themes, plugin theme contract), `docs/05-build.md` (stack, tests, packaging), `README.md`
- **Next step:** None — delivered 27 Dec 2026 together with Calibration & At the table (spec 0088, verified). Provider-backed chat turns stay a manual follow-up.
- **Preceded by:** spec 0086 (top-bar mode toggle); **paired with** spec 0088 (Calibration & At the table)

## Goal

Lume is a standalone local UI plugin that teaches a new practice through **2–3 hour paths mixing theory and hands-on work**, across domains and not only programming languages. A curated catalogue ships ready (DevOps, a language); the plugin's scoped Agent chat can author a custom path on request in the same standard format. Practice gives immediate feedback without running learner code: deterministic checks for closed labs, bundled static validators for written artifacts, guided local labs in the learner's own terminal, and an advisory Agent examiner for open answers. Executing learner code is deliberately deferred to a future platform capability.

The surface keeps Lantern's identity — it inherits the active theme tokens from the host — and follows a Codecademy-like skeleton (path syllabus → lesson steps → guidance beside a workbench), with no gamification and a warm Mentor voice by default.

## Scope

### Host prerequisite: theme tokens for sandboxed UI plugins (T1)

- Today the host `init` message carries only `pluginId` and `ui`, and the opaque-origin iframe cannot read the workbench DOM or its CSS variables. Lume must inherit Lantern tokens, so this slice adds a small host→plugin push: a **theme payload** (theme name plus the resolved design tokens the UI needs) sent on `init` and on every theme change thereafter, delivered through the existing postMessage bridge.
- The same payload carries any future user-selected Lantern theme without plugin changes. The token list is a documented, bounded contract in `docs/07-ui.md`; sandboxed plugins opt in by applying the variables they know. No network, no extra permissions, no new iframe privileges.
- Dev bridge (`scripts/dev-bridge.ts`) mirrors the push and the plugin smoke covers init + live theme switch. No other app or Rust changes are expected.

### Plugin package

- `plugins/lume/`: local UI plugin, `id: lume`, `version: 0.1.0`, MIT. Uses only the existing public plugin contract: `ui`, `storage`, `workspace.read/write`, `agent`, `skills`, `surface.setPanel`, `surface.setTitle`, plus the T1 theme payload.
- Manifest permissions: `repository: false`, `storage: true`, `network: []` — the plugin UI is offline.
- Installed as a local plugin folder; packaged with `scripts/package-plugin.mjs lume`.

### Track standard (`schemaVersion: 1`)

Every curated or generated path is a JSON document validated at load and in tests:

- **Track:** `schemaVersion`, `id` (slug), `title`, `summary`, `domain` (`language | devops | data | security | testing | architecture | networking | other`), `locale`, `level` (`starter | practitioner`), `minutes`, `source` (`curated | generated`), `outcomes[]`, `lessons[]`.
- **Lesson:** `id`, `title`, `objective`, `minutes`, `prerequisites[]`, `why: { summary, useCases[], whenNot[] }`, `pitfalls[] { title, detail }`, `blocks[]` (ordered), `reviewCards[] { id, front, back }`. Lessons carry optional `concepts: []` slug ids pointing at the shared glossary (consumed by Calibration, spec 0088).
- **Blocks are ordered and typed**, so theory and practice interleave like a Codecademy step sequence: `{ type: 'theory', id, title, markdown, example?: { title, language, code, explanation } }` and `{ type: 'lab', id, kind, required, prompt, explanation, …kind fields }`. The lesson's `why` opens the sequence as its own step; `pitfalls` may be shown on the relevant step and in the summary.
- Every lesson carries non-empty `why.useCases` and `why.whenNot` and at least one pitfall; every curated track is 5–7 lessons of 15–25 minutes (2–3 h total). Kind-specific answers, checks and rubrics stay in the track data and are never exposed before an attempt.

### Lab kinds and verification

| Kind | What the learner does | Verification in v1 |
|---|---|---|
| `scenario` | Chooses the right option or branch in a real trade-off or "when not" case | Deterministic; per-option feedback |
| `predict` | Predicts output or behaviour of a snippet, config or command | Deterministic; normalized answer set or choice |
| `order` | Orders steps or lines (Parsons, pipeline, request flow) | Deterministic canonical order |
| `fill` | Completes blanks in code, config or command | Deterministic accepted tokens |
| `diagnose` | Picks the likely cause and the next check from a symptom or log | Deterministic |
| `build` | Writes or repairs an artifact (code, Dockerfile, Compose, CI YAML…), with optional starter | Bundled static checks when the lab defines them; otherwise (or also) examiner rubric |
| `explain` | Explains the concept or own solution in their own words | Self-marked after optional examiner rubric feedback |
| `guided` | Runs real steps on their own machine: plugin writes lab files under `labs/<track>/<lesson>/` in the plugin workspace and shows steps + expected output | Self-check steps; optional examiner review of pasted output |

- **Bundled static checks** are Lume-owned pure validators shipped in the plugin bundle: JSON/YAML parsing, Dockerfile, Compose and GitHub Actions rule predicates, text expectations. No learner code, config or command is executed and no network is used.
- Every deterministic lab and check has a content test: the canonical solution passes and a known wrong answer fails.
- Agent and self outcomes never gate offline progress: the tutor is optional.

### Progress, storage and review

- Lume storage at `<repo>/.lantern/plugin-data/lume.json`, schema `version: 1`: `settings.contentLocale` (default `en`), `settings.voice` (default `mentor`), active track, per-track and per-lesson status (`not-started | in-progress | done`), lab attempts and outcomes (`passed | self-done | reviewed`), completion timestamps, review items `{ dueAt, step }`.
- Review ladder 1/3/7/21 days; a miss resets to step 0 (due next day). No streaks, points, badges, mascots or leaderboards.
- A lesson is done when every required lab has an outcome: a deterministic pass, or an explicit mark-as-done after an `explain`, `guided` or examiner-reviewed `build`. Progress is per repository; clearing Lume storage restarts learning.

### Surface and bridge

- Sandboxed UI surface with three views: **Library** (curated and custom paths, progress, content language, generate-a-path entry), **Lesson** (ordered steps from `why` through theory and labs to completion), **Review** (due cards and missed labs).
- **Visual identity:** inherits Lantern's active theme tokens through the T1 payload; no proprietary palette or theme of its own. Layout follows the chosen direction from `design/lume/`: a path syllabus, and a lesson that alternates short theory with hands-on practice; never a gamified dashboard.
- Native sidebar through `surface.setPanel`: the active path's lessons with counts and the active row, plus Library and Review (due count); `panel.select` navigates. `surface.setTitle` sets `Lume` or `Lume — <track or lesson>` within the 1–60 character limit.
- UI chrome and plugin UI copy stay English (Lantern's product language). Learning-content locale follows `settings.contentLocale`: generated tracks are authored in it; curated v1 tracks ship in English, additional locales come later.
- **Voice:** `settings.voice` defaults to `mentor` (warm, encouraging). Alternative presets may be offered as a preference; the tone travels in attached context for tutor and examiner turns and in the brief for generated tracks. Curated copy stays as authored.

### Agent skills and chat

- Three skills in this spec (spec 0088 adds `interviewer` and `sparring`, five total), each ≤ 8 KB:
  - `tutor` — Socratic subject tutor; uses attached lesson context and the learner's preferred voice; one hint at a time, never the full solution before an attempt; no writes.
  - `examiner` — evaluates `build`, `explain` and `guided` evidence against the lab rubric, states it cannot run code, advisory only, no writes.
  - `track-author` — writes a custom track under `.lantern/lume/tracks/custom/<slug>.json` (optional lab files under `.lantern/lume/labs/<slug>/`), `source: "generated"`, in the learner's content locale and voice, only supported lab kinds, never touching curated tracks.
- `agent.useSkill` switches the active skill by view or action. `agent.attachContext` sends a bounded snapshot (track and lesson ids, objective, lab, learner attempt, last feedback, preferred voice) when the user clicks **Ask the tutor**, **Check with the examiner** or sends a path request; the user still writes and sends in the plugin chat.
- **Generate a path…** collects topic, level and length (2–3 h), selects `track-author`, attaches the brief via context, marks a pending custom row, then polls `workspace.files` / `workspace.readText` under `tracks/custom/` until a valid new track appears. Invalid generated tracks show a clear needs-a-fix state and never break the library. **Refresh library** rereads custom tracks.

### Curated v1 catalogue (two paths, English)

1. `devops-for-developers` (`devops`): containers vs images; Dockerfile, layers and multi-stage; Compose; CI pipelines; deploy and rollback; operating and when NOT to reach for Kubernetes. Mix of `scenario`, `predict`, `order`, `fill`, `diagnose`, `build` with bundled validators, one or two `guided` local labs (Docker optional) and `explain`.
2. `rust-for-typescript-developers` (`language`): ownership and borrowing vs garbage collection; types, enums and `Result` vs TypeScript unions; mutability and references; error handling; traits and iterators. Closed labs, `build` with static checks, examiner and `explain`.

## Out of scope

- Executing learner code, configs or commands; containers, VMs or clusters; any runner/lab capability (pending as a later platform slice).
- Calibration & At the table lives in **spec 0088** (delivered in the same Lume 0.1.0 plugin): profile declaration, the deterministic IAM-role probe and interviewer chat, gap map with per-concept targets, adjusted paths with bridge cards, `pushback` labs and live `sparring` role-play. This spec keeps the hooks (optional lesson `concepts`, the `pushback`-free generated schema, the `cal` storage slot and skills capacity).
- More curated domains and languages (Terraform/IaC, Kubernetes, SQL/databases, security, testing, architecture, networking, Python-from-zero) and localized curated packs — pending catalogue expansion.
- User-selectable Lantern themes (multiple theme packs and a picker) — a separate pending slice; Lume inherits whatever tokens the host pushes.
- Gamification: streaks, XP, badges, mascots, leaderboards, urgency mechanics.
- Lasting LLM grading as a gate, certificates, accounts, cloud sync, voice audio, mobile, marketplace listing.
- Changes to Agent workspace mode or surfacing plugin-scoped chat threads in the Agent mode rail; plugin chats stay in the Workbench dock.
- Host theme propagation to plugin files or native block plugins beyond the token payload in T1.

## Contract delta

- **Host contract:** UI plugin bridge gains the theme payload (on `init` and on theme change) for sandboxed plugin surfaces; documented in `docs/06-plugins.md` and `docs/07-ui.md`. No ACP, storage-layout or permission changes.
- **Plugin-local contracts:** track document `schemaVersion: 1` with ordered `theory | lab` blocks; Lume storage `version: 1` (including `settings.voice`); custom tracks under `.lantern/lume/tracks/custom/`, prepared lab files under `.lantern/lume/labs/`.
- **Truth at fold-back:** host theme payload in `docs/06-plugins.md` and `docs/07-ui.md`; Lume as a second reference local UI plugin in `docs/06-plugins.md`; commands in `docs/05-build.md`; a bullet in `README.md`.

## Approach

- **Host:** extend `RichPluginSurface` postMessage handling with the theme payload and theme-change event; mirror in `scripts/dev-bridge.ts`; token list sourced from the existing `docs/07-ui.md` token table, applied by Lume as CSS custom properties.
- `plugins/lume/plugin.json` (id `lume`, version `0.1.0`, icon `book`, `ui: ui/index.html`, three skills, capabilities `storage` + `workspace.read/write` + `agent`, permissions `repository: false`, `storage: true`, `network: []`), `LICENSE`, `README.md`.
- `plugins/lume/ui/`: static HTML/CSS/ES modules; pure modules for track schema and normalizer, lab checkers and static validators, progress/review and the bridge. Curated tracks live as JSON in `plugins/lume/content/tracks/` and are bundled into a JS module by a small build script (the iframe cannot fetch JSON: `connect-src 'none'`).
- `plugins/lume/skills/{tutor,examiner,track-author}/SKILL.md`, within the 8 KB per-file and 40 KB total caps.
- Tests in `app/src/model/lumePlugin.test.ts` plus host bridge tests; dev-bridge smoke `app/scripts/smoke/lume-smoke.cjs` wired as `npm run smoke:lume`.
- Design study: `design/lume/` (index + three proposals `A-aula`, `B-manuale`, `C-officina`), built from the interview before any plugin code.

## Tasks

- [x] T0 Design interview and design study in `design/lume/`; author picked **A · Aula** (27 Dec 2026); the Calibration & At the table extension on A was redesigned to v2 and implemented as spec 0088.
- [x] T1 Host theme-token payload for sandboxed UI plugin surfaces: `app/src/model/pluginTheme.ts` (43-token bounded contract, `buildThemePayload` / `collectThemePayload`), `init.theme` + `{ type: 'event', name: 'theme', theme }` in `RichPluginSurface` (sent on ready and every theme change, waiting for the DOM theme to settle), `theme={resolvedTheme}` plumbed through `PluginsView`/`App`, dev bridge parity is automatic (same frontend code) and covered by `smoke:lume` (host token equality in the real iframe); `pluginTheme.test.ts` + `smoke:flow` 19/19. Host contract documented in `docs/06-plugins.md` and `docs/07-ui.md`.
- [x] T2 Plugin scaffold: `plugins/lume/plugin.json` (id lume, 0.1.0, MIT, category Study, icon book, storage + workspace read/write + agent, 5 skills), `LICENSE`, `README.md`, and later `interviewer` + `sparring` skills as well (8,387 bytes total; no escaped quotes/backticks, all within the 8 KB / 40 KB caps).
- [x] T3 Track schema v1 (ordered `theory | lab` blocks), tolerant normalizer, strict validation, review ladder, storage model in `ui/schema.js` (UMD, shared by app, build script and tests) with negative tests for malformed content.
- [x] T4 Check evaluator (`regex`/`absent`/`count`/`order`/`lastMatch`/`all`), content build script `scripts/build-content.mjs` (+ `--check`), and tests (`lumePlugin.test.ts`).
- [x] T5 Curated track `devops-for-developers` (6 lessons, 123 min, 27 blocks: 8 theory + 19 labs: predict 4, scenario 2, fill 2, order 3, build 1, guided 1, explain 3, diagnose 3; 12 review cards) in `content/tracks/devops-for-developers.json`; the Dockerfile build lab starter passes 1/6, the worked example 6/6, wrong variants 5/6.
- [x] T6 Curated track `rust-for-typescript-developers` (5 lessons, 120 min, 19 blocks: 7 theory + 12 labs across predict/fill/order/scenario/diagnose/explain; 10 review cards) in `content/tracks/rust-for-typescript-developers.json`; every Rust snippet checked with `rustc`.
- [x] T7 UI: Library, path overview, lesson runner (all eight lab kinds + guided file writes + optional examiner attach), Review, content-language and voice settings, sidebar panel, title, `v-a` Aula styles from `design/lume/lume.css` converted to media queries; Lantern tokens from the host; no gamification, no mock chrome; two-column lesson split retained at the 766 px default stage.
- [x] T8 Agent flows: skill selection and context attachments for tutor/examiner/track-author (+ interviewer/sparring in 0088), voice and content language in every attachment, generate-a-path modal with pending state, 2.5 s polling of `tracks/custom/`, validation errors and Refresh library.
- [x] T9 Dev-bridge smoke (`smoke:lume`, 11/11 checks in the real Workbench layout at 1440×900), packaging (`scripts/package-plugin.mjs lume` → `dist/plugins/lume-0.1.0.zip` + `.sha256`), truth-doc fold-back (`docs/06-plugins.md`, `docs/07-ui.md`, `docs/05-build.md`, `README.md`, `specs/README.md`).

## Verification

- `cd app && npx vitest run` — **286/286 across 31 files**, including `src/model/lumePlugin.test.ts` (manifest, five skills and caps, UI CSS/script static contract, host-bridge guard, bridge methods + theme handling, schema markdown-lite safety, every check kind, positive/negative track and calibration validation, build-lab starter/solution/wrong variants, content sync via `--check`, review ladder, profile). `npx tsc --noEmit` clean; `npm run build` clean.
- Host push: `pluginTheme.test.ts` (bounded deduplicated 43-token list, trimming, empty omission, non-string handling, no document, parser isolation); `smoke:flow` still **19/19**; `smoke:lume` compares the host and iframe `--panel` / `--blue-fill` tokens and theme name on the real init payload.
- `node --check` on `plugins/lume/ui/{schema,content,app}.js`, `scripts/build-content.mjs` and the smoke; `scripts/build-content.mjs --check` → `content OK: 2 curated tracks + calibration`.
- `npm run smoke:lume` (real Vite dev bridge + real host, throwaway git repo, plugin installed project-scoped, 1440×900 viewport, 766×820 stage): **11/11 checks** — install + open; sidebar panel/title/theme tokens; library (3 cards); Dockerfile lesson via real sidebar across all lab kinds (predict, fill, order, build starter 5 fails → worked example 6 passes, guided wording: prepared 3 files under `.lantern/lume/labs/devops-for-developers/read-and-write-a-dockerfile/` with real contents, explain attaches to `examiner`), done screen + persisted `lume.json`; reopen via `storage.get` keeps progress; Review empty state lists scheduled cards; due cards reveal and `Got it` moves step 0 → step 1 (due +3 days); calibration wizard → wrong IAM probe → interviewer attach; Profile; bridge card → At the table (two-column at 766 px, 3 evidence, 3 turns) → debrief → `Play it live` attaches `sparring` → completion schedules the kept card; library calibrated chips + adjusted DevOps card; Generate a path → `track-author` brief; custom fixture auto-picked by polling, generated path opens, invalid custom file warns and clears. Zero page errors, zero unexpected console errors/failed requests (three known dev-bridge HTTP 500s for the missing `tracks/custom` folder are filtered, the same class of noise as `smoke:flow`).
- Development-harness QA (mock host, static plugin files, 800×820): **52/52 checks**, zero errors; covers live theme event, guided self-check, preview of custom track error state, probe feedback, table geometry, budget.
- Manual provider follow-up: real `tutor`, `examiner`, `track-author`, `interviewer` and `sparring` turns in the plugin chat (smokes use fake providers, as with Flow canvas).
- `node scripts/package-plugin.mjs lume` produces `dist/plugins/lume-0.1.0.zip` (140,197 bytes; includes manifest, LICENSE, UI, content sources, scripts, skills) and `dist/plugins/lume-0.1.0.zip.sha256` (SHA-256 `82c913eb…97e169`).

## Findings

- **Design interview constraints:** identity inherits Lantern tokens; Codecademy skeleton (path syllabus, step sequence, guidance beside a workbench), no gamification; voice default Mentor with optional user-selected tone; two audiences (student and already-senior developer learning something new).
- **Theme tokens are not available to sandboxed UI plugins today:** `init` carries only `pluginId` and `ui`, and the opaque-origin iframe cannot read workbench CSS variables, so token inheritance needs the host push in T1 rather than a plugin-side palette copy.
- **Ordered blocks are required by the chosen skeleton:** a single `mentalModel` followed by `labs[]` cannot alternate short theory with practice, so lessons become ordered `theory | lab` blocks.
- **Gamification is explicitly out:** no streaks, XP, badges, mascots or leaderboards in any surface, including path pages and completion.

- **Author picked A · Aula (27 Dec 2026):** the split guidance + workbench layout is the direction. B (Manuale) and C (Officina) stay in `design/lume/` as comparison studies only.
- **Calibration & At the table is the next slice, pending spec 0088:** profile declaration, five-state scale (Never heard + Recognize, Explain, Use, Decide) with per-concept targets, `interviewer` probes inside the Lume chat, gap map (solid / conversation gaps / check first), adjusted path with an 8-minute bridge card, and the `pushback` lab kind (Evidence, turns, debrief, optional live `sparring` role-play). The design extension lives in `design/lume/A-calibration.html` with data in `lume-calibration-data.js`.
- **The vendor call is one scenario, not Lume's identity:** the service-account "your defect" call sits in a library of At the table scenarios (Works on my machine, Just whitelist *, It's a P1, drop everything); profiles, probes, bridge cards and tables stay domain-agnostic. v0.1 keeps its published scope; only optional lesson `concepts` and the versioned profile shape are reserved as hooks.
- **At the table is deterministic by default:** three curated turns with per-option coach notes, evidence cards, a debrief with ground truth and kept facts added to Review; the live `sparring` chat is an optional ungraded role-play. No grading gate, no streak or score.

### Implementation findings (27 Dec 2026)

- **Content is JSON compiled to a classic script.** `connect-src 'none'` blocks fetching JSON inside the iframe, so curated tracks and calibration live as JSON in `plugins/lume/content/` and `scripts/build-content.mjs` validates them with the shared schema and writes `ui/content.js` (`window.LUME_CONTENT`); `--check` fails when the bundle drifts, and the test suite runs it.
- **One UMD schema module, three consumers.** `ui/schema.js` is a classic script in the browser and a CommonJS module in Node (build script + Vitest), so validation, markdown-lite rendering, check evaluation, review scheduling and profile computation cannot drift between the plugin and its tests.
- **The schema is stricter than the prose brief.** Lab answer keys, checks and rubrics are validated at load; `guided` file paths cannot be absolute or contain `..`; `pushback` is refused in generated tracks; review-card ids are unique per track; `all` checks nest at most two levels. Real curated content passes: markdown-lite only (inline code spans like `Option<T>` are literal text, not HTML), order permutations valid and different from the answer, fill placeholders match blanks.
- **Lab details that matter in the browser.** One fill blank id may appear twice in a template (`{{volume-name}}` in two Compose places); typing in one input mirrors the value into every copy. Guided lab files are written through `workspace.writeText` under `labs/<track>/<lesson>/`; the test only syntax-checks the prepared server file because running it starts a listening server. The Dockerfile build lab’s guided files are a working trimmed runtime image, not the build exercise’s solution (no lockfile in the fixture).
- **The real plugin has no mock chrome.** Only stage content renders inside the iframe; navigation lives in the native sidebar via `surface.setPanel`/`panel.select`, titles via `surface.setTitle`, and the Agent dock is the user’s native dock. So the study’s sample replies and study pill do not exist in the plugin: **Ask the tutor** and **Attach answer to the examiner** attach context and show an honest toast; the dock reacts only as the host’s native attachment behavior does.
- **Review is calendar-only.** Cards are scheduled when a lesson is marked done and land tomorrow; Review shows an honest empty state until a card is due (the smoke edits the stored `dueAt` while the surface is closed to exercise grading). There are no streaks or scores.
- **Generated tracks are polled and validated, never trusted.** Generate a path attaches a bounded brief to `track-author`, marks a pending note, and polls `workspace.files` + `workspace.readText` every 2.5 s (3 min cap); files are re-validated with the same normalizer, invalid JSON or schema errors surface under Library with the file path, duplicate ids are refused and the library keeps working. The dev bridge answers a missing `tracks/custom` folder with HTTP 500, which Chromium logs as a console error; both smokes filter that known noise.
- **Host theme push is one-way and bounded.** `init.theme` carries `{ name, tokens }` for the 43-token contract; a `theme` event follows on ready and on every theme change after the DOM has applied `data-theme`, so name and tokens always agree. Unknown keys are ignored by plugins; missing keys fall back to the plugin’s CSS custom-property defaults. Only the applied theme changes, never permissions or iframe privileges.
- **Skills and copy are clean English.** The track-author and other skills avoid escaped quotes/backticks (a test guards it); UI copy is English and content language stays a preference sent in attachments and briefs (curated v0.1 content is English).
- **Real stage sizes drive the layout.** In the default Workbench layout with sidebar and dock open the stage is about 766×820 px; the lesson split keeps guidance ~320–336 px beside the workbench and At the table stays two-column down to 600 px, so the design’s full-stage widths are not required.