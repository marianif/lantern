<p align="center">
  <img src="media/logo.png" width="84" height="84" alt="Lantern logo">
</p>

<h1 align="center">Lantern</h1>

<p align="center"><strong>Make your workbench yours.</strong><br>Every surface is a plugin. Every plugin gets the agent.</p>

<p align="center">
  A local, plugin-first desktop workbench for real codebases and the agents that work on them.
</p>

<p align="center">
  <a href="https://lantern-ide.pages.dev">Website</a> ·
  <a href="https://lantern-ide.pages.dev/#demo">40s demo</a> ·
  <a href="https://github.com/marianif/lantern/releases">Releases</a> ·
  <a href="docs/06-plugins.md">Plugin docs</a> ·
  <a href="#quickstart">Quickstart</a>
</p>

<p align="center">
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-2f80e8?style=flat-square">
  <img alt="Version: v0.1.1" src="https://img.shields.io/badge/version-v0.1.0-2f80e8?style=flat-square">
  <img alt="Platform: macOS" src="https://img.shields.io/badge/platform-macOS-6b7280?style=flat-square">
  <img alt="Stack: Tauri 2.13, Rust, React 19, Monaco" src="https://img.shields.io/badge/Tauri_2.13-Rust_·_React_·_Monaco-6b7280?style=flat-square">
</p>

![Lantern — the System map plugin reading a real codebase, with the native Agent dock open](media/screenshots/overview-dark.png)

Keep the System map. Turn off Git. Add the release board your team invented. Lantern is a **local, plugin-first desktop workbench** where every surface is a plugin — swap them, build your own, and keep one native agent beside all of them. The System map, Files, Git and Coverage &amp; syllabus ship as first-party plugins in the same registry as anything you add. Flow canvas is a local plugin built on the same public contract — with its own interface, data format, skill and permissions, and zero app-code special cases. All of them share one native Agent dock running OpenCode, Codex or Claude over ACP.

> **Status: v0.1.1 public alpha.** The core workbench, plugin runtime and agent dock are real and tested. The online plugin marketplace is marked *coming soon* — local plugins install from a folder today.

## Why plugin-first

Classic IDEs hard-code their surfaces and ask every workflow to fit. Agent-first tools are fast, but they live in a terminal beside the code and lose the shape of the system. Neither lets you reshape the tool itself.

Lantern inverts that. The **workbench kernel** is small and fixed: local repository access, the Trail code map, a sandboxed plugin runtime and one native Agent dock. **Everything in the stage is a plugin** — including the built-in System map, Files, Git and Coverage &amp; syllabus. Built-ins can be disabled but never uninstalled; local plugins get their own rail icon and fill the stage.

The System map is a plugin, not the core. That is the whole point.

## How a plugin works

A plugin is a folder with a validated `plugin.json`. It never touches the workbench DOM or Tauri APIs. The host serves it inside a sandbox and refuses anything a plugin did not declare.

| Level | Manifest | What runs | Boundaries |
|---|---|---|---|
| **Native blocks** | `blocks` | No code — title, lede, stats, sections and rows rendered by Lantern | Declarative manifest only |
| **Extension host** | `entry` | JavaScript in a separate host process (QuickJS) | Memory/time limits, read-only tracked repository files, no network, no filesystem |
| **Sandboxed UI** | `ui` | Your own HTML/CSS/JS bundle in an isolated `iframe` | Token-scoped origin, strict CSP, no direct network (a declared network permission allows web-enabled workspace artifact frames), assets served only via the plugin and workspace asset protocols |

**Capabilities are opt-in, declared and host-enforced:** quotaed local storage (`storage`) kept in `<repo>/.lantern/plugin-data/<plugin-id>.json`, a repository-scoped workspace folder (`workspace.read` / `workspace.write` at `<repo>/.lantern/<plugin-id>/`, optionally narrowed for the plugin's Agent chat with `workspace.agentFolder`), read-only asset previews (web-enabled for workspace HTML frames only for the hosts declared in `permissions.network` — `"*"` for any https host, an explicit host list for just those hosts, and the strict `script-src 'none'; connect-src 'none'` policy otherwise), agent context (`agent`), plugin skills (`skills`, `SKILL.md`) and scoped edits. The host resolves every path and enforces each call inside the open repository — a plugin never receives the absolute path, only a sandboxed workspace API — and `<repo>/.lantern/.gitignore` (`*`) keeps that data out of git.

### Every plugin shares the native Agent dock

- **Context** — a UI plugin attaches its selected artifact or element to the composer as a context chip; the prompt carries it only for that turn.
- **Skill** — `SKILL.md` instructions are validated, size-capped and injected **only** into that plugin's own Agent chat. Repository chats never receive them.
- **Scope** — each plugin has its own persisted conversation history, provider, model and effort; the `/` Commands &amp; skills palette comes from the real ACP catalog.
- **Permission** — Plan is the read-only default. Build is always selectable: in repository chats (and plugin chats without a writable workspace) it edits inside the open repository, runs shell commands and uses web; in a plugin chat whose plugin declares `workspace.write` it stays scoped to `<repo>/.lantern/<plugin-id>/` (or its declared `agentFolder`) plus web, with shell off. Reading folders outside the chat's scope asks you first (`Allow once`, `Always allow this folder`, `Deny`), and edits attempted in Plan ask `Allow and switch to Build` or `Deny` instead of failing with a blocked row; always-allowed folders are listed with a Remove button in Settings → Agent. Subagent children inherit the parent mode and scope; `.git` metadata, symlink escapes and out-of-scope targets are refused.

![Flow canvas as a local plugin, with its own scoped Agent chat, skill bar and a context chip for the selected artifact](media/screenshots/flow-canvas.png)

<sub>Screenshot captured before plugin 0.2.7: Flow canvas studio views now live in the native Surface sidebar.</sub>

## What's inside

- **System map &amp; reading (first-party plugin)** — a validated agent reading anchored to real files opens the repository as human areas. Stale readings drop their prose; derived areas keep the app usable; Trail freshness is always honest. The System map is a full-bleed map-first stage with measured orthogonal connectors, a legend and an in-stage selection inspector; an area opens a chapter-first dossier with `How it connects` neighbour chips and `View on map`. Includes the path compass, the Syllabus reading programme (Coverage is absorbed into it) and two-column guided code tours inside the stage.
- **Flow &amp; proof** — deterministic call paths from the Trail graph with Map, Sequence, Data flow and Narrative lenses; Stop opens the real file in read-only Monaco with the exact span highlighted and says when an anchor needs revalidation.
- **Git, history &amp; blast radius** — working-tree changes grouped into units of understanding with real unified diffs, a local commit tree, ADR decision records, resolved callers/callees and what-if break scenarios. No invented rationale.
- **Agent dock** — interactive ACP sessions with OpenCode (`opencode acp`), Codex and Claude; a startup provider chooser lists the agent CLIs found on this Mac and asks which one to use (no implicit OpenCode default; changeable later from Settings → Agent or the Agent panel, and missing adapters install on selection); streaming transcript, folded activity traces for reasoning and tool calls, Plan/Build mode (Plan read-only; Build with repository or plugin-workspace scope and shell/web policy), nested subagent session cards, OpenCode-style interactive ACP question docks and user permission prompts that replace the composer while pending, grouped model picker, effort picker, `/` commands, per-scope history and explicit permission outcomes.
- **Agent workspace mode** — the top-bar `Workbench | Agent` toggle turns the Agent panel into a thread-first, multi-folder workspace: threads belong to a working folder (the workbench repo, folders you choose, recent repos) rather than the top-bar repository, a working-folder selector under the composer starts drafts or adds folders (native picker in the desktop app, path dialog in browser preview), and the rail lists the active provider's threads across all known folders with a folder filter and counts (`All folders` / folder / `Archived`), clickable folder badges, search inside the view, pins, visible-subset reorder, inline rename, archive (read-only `Archived` view with Restore / Delete permanently and a 7 s Undo toast; running threads ask `Stop & archive…` / `Stop & delete…`) and a per-thread `Context` toggle that opens the real Flow canvas, System map or Files surface beside threads working in the open workbench repository. Plugin-scoped chats stay in the Workbench dock.
- **Plugins &amp; Marketplace** — one registry with separate install, enable and uninstall actions; built-in surfaces are versioned plugins too — disable them, or update them with Lantern from Installed / Updates when a newer build ships (nothing downloads, your data and switches stay); local plugins install from a folder; the bundled Spec visualizer reads `specs/` and ADRs. The online marketplace is marked coming soon.
- **Flow canvas 0.2.11 (local plugin)** — an infinite artifact board stored inside the open repository: project at `.lantern/flow-canvas/project.json`, artifacts under `artifacts/<id>/`, design-system tokens under `design-system/`, component variants under `components/`, host-rendered screenshots under `previews/` and immutable revision snapshots under `revisions/` + `revision-files/`; plugin prefs live in `.lantern/plugin-data/flow-canvas.json`. Four studio views in the native sidebar (**Canvas**, **Design system**, **Components**, **Revisions**): free-form **HTML artifact frames** authored by the Agent and rendered in sandboxed iframes (external fonts/CDNs allowed through `permissions.network: ["*"]`), readable dark wireframe cards (real text, nested panels/rows, key–value rows, links), wireframe-first `+ Artifact`, wireframes shown only in Wireframe view (Design view shows HTML artifacts only; a wireframe-only project offers **Switch to Wireframe**), an inspector “Ask Agent to design →” action that keeps the wireframe and asks for a new HTML artifact, multi-selection and marquee, group drag and nudge, inline-confirmed delete, duplicate with remapped internal links, align/distribute, resize handles and frame presets, rename, z-order, links, Send to Agent, a modal full preview, `tokens.css` propagation to mounted frames, conflict-guarded saves and restore (`Conflict — Reload`) and a partial-aware revision list. When no design system exists yet, the Agent first asks whether to run a short guided interview — three rounds where every question offers clickable answers plus Other — and writes `tokens.json`/`tokens.css` only after confirming the direction. Agent writes are confined to `.lantern/flow-canvas/`; every content change is revisioned. Changed HTML artifacts, component variants and token updates are rendered by the host to `previews/*.png` with a layout report and sent back to the Agent as a **mandatory automatic visual review** (round, screenshot path, safe areas, report; up to 3 rounds per user request); the Canvas, Design system and Components skills carry mobile design rules (44 px targets, ≥12 px text, iPhone safe areas, real imagery, compact scale) and the review protocol.
- **Lume 0.1.1 (local plugin, D · Quaderno)** — short paths that mix theory with hands-on practice, stored in the open repository. The plugin has no native sidebar panel: one header carries Desk / Review / Profile, a quiet Desk puts one next move first, a lesson is a single sitting with the step spine and lab bench inline, Review is a keyboard-friendly deck, At the table is a full-stage pushback scene with Evidence, and Calibration is one live page with the profile taking shape beside it. Curated **DevOps for developers** (6 lessons · 2h 03m), **Rust for TypeScript developers** (5 lessons · 2h), **SQL & databases for backend developers** (5 lessons · 2h), **Infrastructure as Code with Terraform** (5 lessons · 2h), **Testing that earns its keep** (5 lessons · 2h) and **Security for developers** (5 lessons · 2h) and **Networking for developers** (5 lessons · 2h) and **Kubernetes: debug a workload** (5 lessons · 2h) ship ready; **Generate a path** has the plugin’s own `track-author` chat skill write a new one to `.lantern/lume/tracks/custom/` in the same schema. Eight lab kinds (scenario, predict, diagnose, order, fill, build, explain, guided) check answers offline with deterministic rules — no learner code is run and the plugin has no network access; guided labs write real files under `.lantern/lume/labs/` for your terminal, and the advisory `examiner` reads explanations in the Lume chat. **Calibration & At the table** uses one live Calibration page: role/stack/domains, a goal, five words on five confidence levels, a deterministic IAM-role probe (wrong pick → *check first*) and a `Your profile, so far` card that updates as you answer; the Profile then shows the next step (the 8-minute service-account bridge card when there is a gap), anything worth checking first and what is solid. At the table is a full-stage pressure conversation with citable Evidence, coach notes, a ground-truth debrief and optional `sparring` role-play in chat. Review is a card deck with `Space` / `1` / `2` and an optional drag gesture on the 1 / 3 / 7 / 21-day ladder; progress and profile live in `.lantern/plugin-data/lume.json` (0.1.0 snapshots hydrate). It inherits Lantern’s active theme tokens from the host and declares no repository permission.
- **GitDesk 0.1.0 (local plugin)** — the open repository's GitHub state inside the workbench: **Overview** (open pull requests, issues, latest runs, branches), **Pull requests** and **Issues** (master-detail with checks, labels and Auto queue badges on `auto/*` pull requests), **Branches**, and **Actions** (Runs with jobs, steps and a bounded log tail; Schedules with cron/last/next run and **Run now…** for `workflow_dispatch`). Read-only for pull requests, issues and branches; every GitHub call goes through the host `gh` allowlist and the local sign-in, never a token in the iframe (spec 0101).
- **Trail is automatic** — if the Trail CLI is missing, Lantern installs `@trailhq/trail-code@0.32.0` with npm into its app-data `tools/` folder; a missing code map is built on open. Nothing is written to your source tree except `.trail/` metadata.

<p align="center">
  <img src="media/screenshots/flow-proof.png" width="49%" alt="Flow and proof: a call path beside the real source file with the selected span highlighted">
  <img src="media/screenshots/plugins-installed.png" width="49%" alt="Plugins and Marketplace: local Flow canvas plugin next to the built-in System map, Files, Git and Coverage &amp; syllabus plugins">
</p>

## Demo

<p align="center">
  <a href="https://lantern-ide.pages.dev/#demo">
    <img src="media/demo/poster.png" alt="Watch the 40-second Lantern demo" width="900">
  </a>
</p>
<p align="center"><sub><a href="https://lantern-ide.pages.dev/#demo">Watch the 40s demo</a> · also in the repo: <a href="media/demo/lantern-demo.mp4">MP4</a> / <a href="media/demo/lantern-demo.webm">WebM</a></sub></p>
<p align="center"><sub><a href="https://lantern-ide.pages.dev">Watch the 30s launch film</a> (it opens the landing page and hands off to the live workbench) · also in the repo: <a href="media/demo/lantern-launch-30s.mp4">MP4</a> · source in <a href="media/launch-film/">media/launch-film/</a></sub></p>

Recorded from the real app on a sample repository with a fake ACP provider: open a repository → select an area on the System map → follow a flow to its proof → switch to a local plugin → send a selection to its own Agent chat.

## Quickstart

### Download (macOS)

Grab [Lantern-0.1.1-macos.zip](https://github.com/marianif/lantern/releases/download/v0.1.1/Lantern-0.1.1-macos.zip) from the [v0.1.1 release](https://github.com/marianif/lantern/releases), unzip it and move `Lantern.app` to `/Applications`. The build is **unsigned** — the first time, right-click the app → **Open** (Gatekeeper will warn because there is no Apple Developer signature yet).

### Build from source

Requirements: macOS 12+, Node 24 / npm, Rust toolchain and the [Tauri 2.13 prerequisites](https://v2.tauri.app/start/prerequisites/) (Xcode command line tools).

```bash
git clone https://github.com/marianif/lantern.git
cd lantern/app
npm install
npm run tauri:dev      # native desktop app in development
npm run tauri:release  # release .app bundle
```

No accounts, no keys stored in Lantern. Lantern itself only uses the network for on-demand, pinned npm installs of the Trail CLI and Codex/Claude ACP adapters into its app-data `tools/` folder; a plugin whose manifest declares network permission (Flow canvas declares `["*"]`) can render workspace HTML artifact frames that load external https fonts/CDNs inside a sandboxed iframe — an explicit host list allows only those hosts. Agent chats start in Plan (read-only). Build is always selectable: repository chats can edit files inside the open repository, run shell commands and use web; plugin chats whose plugin declares `workspace.write` edit only inside `<repo>/.lantern/<plugin-id>/` (or its `agentFolder`) plus web, with shell off. Subagent children inherit the parent mode/scope, and ACP form questions open an OpenCode-style question dock in place of the composer, and permission requests for out-of-scope folder reads or Plan edits open a permission dock with Allow once / Always allow this folder / Deny or Allow and switch to Build; always-allowed folders live in Settings → Agent. The app's own bridge still stores no accounts or keys. GitDesk declares a separate host-enforced `github` capability: the host runs the `gh` CLI with fixed arguments and an allowlist for the open repository (no shell, no token to the iframe), and the plugin asks for confirmation before dispatch, re-run or cancel.

Working on the landing page? It is plain static HTML/CSS/JS in [`site/`](site/) and its hero film is a HyperFrames project in [`media/launch-film/`](media/launch-film/):

```bash
cd site
python3 -m http.server 5333
```

## Status — v0.1.1 public alpha

**Working today**

- System reading &amp; System map (map-first stage + inspector), Syllabus reading programme and guided code tours
- Flow with four lenses, Stop/Proof in read-only Monaco, LSP diagnostics and a local PTY terminal
- Git changes with diff proof, commit tree, ADR records, blast radius &amp; leaf check
- Agent dock over ACP: OpenCode, Codex and Claude; Plan/Build with repository or plugin scope, nested subagent sessions, interactive form questions, user permission prompts for folder reads and Plan edits, model and effort controls
- Plugin registry, local plugins (blocks, extension host, sandboxed UI), plugin skills, scoped histories and scoped edits
- Flow canvas local plugin with the full authoring loop
- Automatic Trail provisioning and code-map build

**Not yet — and we say so**

- **Online plugin marketplace** — marked coming soon in the app; local plugins install from a folder today and the bundled catalogue ships the Spec visualizer.
- **Signed &amp; notarized macOS build** — v0.1.1 ships unsigned.
- **Agentic editing previews** — select an object, agent proposes a plan, the map previews impact, you approve. Planned as a later evolution.
- **Linux and Windows builds** — the workbench is macOS-first; no releases for other platforms yet.

## Repository layout

```
app/        Tauri 2.13 desktop workbench — Rust shell + React 19, TypeScript, Vite, Monaco
plugins/    Local plugins built on the public contract — flow-canvas, lume, gitdesk
site/       Landing page — static HTML/CSS/JS, deployed on Cloudflare Pages
docs/       Truth for flows, model, editor, agent, build, plugins, UI and Flow canvas
specs/      Engineering work log (0001–0022 legacy VS Code extension history, 0023+ workbench)
media/      Screenshots and demo recording
```

The pre-V2 VS Code extension code was removed for the first public release; its verified specs (0001–0022) remain as history. The standalone desktop workbench in `app/` is the product.

## Docs

| Topic | File |
|---|---|
| Product: what/why, audience, principles, non-goals | [PRODUCT.md](PRODUCT.md) |
| Hard-to-reverse decision: standalone desktop IDE | [docs/adr/0001-standalone-desktop-ide.md](docs/adr/0001-standalone-desktop-ide.md) |
| Flows, surfaces, honest states | [docs/01-flow.md](docs/01-flow.md) |
| Territory, reading, syllabus, change, history, blast radius and shell models | [docs/02-model.md](docs/02-model.md) |
| Visual language, tokens, workbench layout, copy, accessibility | [docs/03-editor.md](docs/03-editor.md) |
| Agent providers, ACP boundary, Trail integration and scopes | [docs/04-agent.md](docs/04-agent.md) |
| Stack, repo layout, milestones, verification | [docs/05-build.md](docs/05-build.md) |
| Plugin model, lifecycle, extension host, sandboxed surfaces, skills and scoped edits | [docs/06-plugins.md](docs/06-plugins.md) |
| Workbench UI and interaction conventions | [docs/07-ui.md](docs/07-ui.md) |
| Flow canvas plugin truth | [docs/08-flow-canvas.md](docs/08-flow-canvas.md) |
| Spec workflow, verified slices and pending evolutions | [specs/README.md](specs/README.md) |

## Development checks

```bash
cd app
npx tsc --noEmit                 # TypeScript, clean
npm test                         # Vitest model suite (350 tests, 35 files)
cd src-tauri && cargo test --lib # Rust bridge, ACP, LSP, PTY, plugin host/workspace (98 passed, 3 ignored)
```

Browser smokes (from `app/`): `npm run smoke:gitdesk` passes **13/13 checks** (Overview, pull requests with Auto queue badge and failed check, issues, branches, plus Runs, log tails, Schedules, dispatch argv with a fake `gh`, cancel/re-run, Explain with Agent context and setup states), `npm run smoke:flow` passes **22/22 checks** (Flow canvas 0.2.11 in the real Workbench layout at 1440×900, including the empty-design-system interview request, a nested rich wireframe card, a changed mobile artifact captured to a real PNG and sent back as an automatic visual review turn, and wireframes hidden in Design view with Ask Agent to design in the Wireframe inspector / Switch to Wireframe hint) `npm run smoke:lume` passes **15/15 checks** (D · Quaderno 0.1.1: no native sidebar panel and zero `surface.setPanel`, Desk/Path/Sitting with every lab kind, Review deck keyboard + 96 px drag, live Calibration/Profile, At the table + sparring, custom path polling and a 0.1.0 snapshot hydrate), `npm run smoke:syllabus` passes **16/16 checks** (Itinerario: Syllabus index with no Coverage dashboard, chapter page, two-column tour inside the stage, map bridge, stale reading, settings label, responsive/dark-light), `npm run smoke:map` passes **13/13 checks** (Atlante: map-first Overview with lanes/links/legend, hover/focus highlight, inspector with real data and `Ask about this area`, keyboard navigation, sidebar/dock edge redraw, area dossier with chapter/tour bridge, compass, 1024 overlay inspector, dark/light), `npm run smoke:agent` passes **13/13 checks** (Plan/Build scopes, subagent child cards, in-scope reads answered silently, out-of-scope read permission dock with Allow once / Always allow this folder / Deny, persisted `lantern-agent-read-grants-v1` grant + Settings → Agent Remove + re-prompt, Plan edit dock with Deny keeping Plan and Allow switching to Build before the allow response, the OpenCode-style question dock that replaces the composer with progress ticks, minimize, `1–9` and `⌘⏎` shortcuts, inline custom answer, Dismiss/Back/Next/Submit, requestId reuse, and folded activity traces with collapsed thinking/tool groups, failed badge, live header and nested subagent folding using `scripts/smoke/fake-opencode-acp.py`), `npm run smoke:settings` passes **10/10 checks** (Quick settings, Settings page panes, and built-in plugin updates from a seeded legacy state: 0.1.0 → 0.1.1 chips, Updates tab, persisted `builtinVersions`, enabled state kept, detail up to date), `npm run smoke:provider` passes **8/8 checks** (first-launch chooser on a Claude-only Mac, adapter install on choice, persistence and reload, late provider change from Settings and the Agent panel, both-present no-preselect, missing saved provider, no-provider empty state + Check again + Continue without agent) and `npm run smoke:workspace` passes **14/14 checks** (multi-folder Agent mode: folder dialog error + valid path, draft creation/rebinding, folder badge filter + in-view search, archive/restore/delete with Undo, read-only Archived view with Context disabled outside the workbench folder, running `Stop & archive…` / `Stop & delete…` confirmations, draft adoption after the first turn, rename and pin, and reload persistence). They need Node 20+, `git` and Playwright + Chromium — not a committed devDependency; `smoke:syllabus`, `smoke:map`, `smoke:agent`, `smoke:provider` and `smoke:workspace` also need Python 3 for the fake ACP fixture and `smoke:gitdesk` needs no network (it supplies a fake `gh`). Install with `npm install -D playwright@1.66.1 && npx playwright install chromium` or globally; each runs Vite on an ephemeral port in a throwaway temp repo and cleans up unless `--keep`; `--headed` shows Chromium. Automated tests use the fake provider and never call a real model. Older Playwright dev smoke scripts were run from a scratch area outside the repo and are **not committed**; their counts in old specs are historical. Trail is a hard dependency and is provisioned automatically at runtime.

## Plugin licensing and releases

First-party plugins live in `plugins/<id>/` inside this MIT repository. Each public plugin also ships its own `LICENSE` file next to `plugin.json` and declares an optional SPDX `"license"` field (shown as **License** in the plugin Details); Flow canvas is `MIT`. Package a plugin for a GitHub Release with:

```bash
node scripts/package-plugin.mjs flow-canvas
# -> dist/plugins/flow-canvas-0.2.11.zip + .sha256
```

The script refuses a plugin that declares no license or has no matching `LICENSE` file and writes a zip containing the plugin folder (manifest, LICENSE, UI and skills) plus a `.sha256` checksum. The [v0.1.1 release](https://github.com/marianif/lantern/releases/tag/v0.1.1) ships `flow-canvas-0.2.7.zip` and its `.sha256`: unzip it and add the `flow-canvas/` folder from Plugins › Local plugins › Add local plugin. The current local plugin source is **0.2.8** (`flow-canvas-0.2.8.zip` is built with the same script; no GitHub Release has been published for it yet). Third-party local plugins choose their own license; the online marketplace is still marked coming soon.

## Credits &amp; license

[MIT](LICENSE) © 2026 Lantern contributors. Not affiliated with OpenCode, Codex, Claude, Trail or any other provider mentioned.

Built with [Tauri](https://v2.tauri.app/), React, Vite, Monaco Editor and xterm.js; map data comes from the local Trail CLI; icons come from the pinned `reicon-react` package. Third-party licenses and credits are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
