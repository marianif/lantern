# 0063 — Public release: plugin-first repositioning, landing page, v0.1.0

- **Status:** verified
- **Milestone:** First public open-source release
- **Date:** 2026-12-24
- **Covers:** `README.md`, `PRODUCT.md`, `AGENTS.md`, `docs/05-build.md`, `docs/04-agent.md`, `site/`, `media/`, `specs/README.md`
- **Preceded by:** spec 0062 (multi-provider ACP agents).

## Context

Lantern had grown into a local, plugin-first desktop workbench, but the repository still told two outdated stories: the GitHub description and README described a VS Code extension / guided code reading tool, and the product was framed as "map-first" even though the System map, Files, Git and Coverage & syllabus are built-in plugins in the same registry as local plugins, and the real platform value is the plugin contract plus the shared native Agent dock. The repo was private with no releases, and the legacy M0–M20 VS Code extension code and root tooling were still in the tree. A landing page and a single-file showcase artifact were needed for the first public release.

## Scope

- **Positioning — plugin-first.** Every surface is a plugin; every plugin shares one native Agent dock. The workbench kernel is the local repo, Trail code map, plugin runtime and Agent dock. System map/Files/Git/Coverage are first-party plugins; Flow canvas is a local plugin on the same public contract. `PRODUCT.md` one-liner, platform section and thesis updated; app Welcome copy changed from "Map-first local IDE" to "Plugin-first local workbench"; `app/package.json` and Cargo description updated; docs/04-agent evolution heading updated.
- **Legacy code removed.** Deleted `src/`, `webview/`, `tests/`, `spikes/`, `media/lantern-companion.svg`, `.vscode/`, `esbuild.mjs`, `vitest.config.mts`, `tsconfig.json`, root `package.json` / `package-lock.json`; root `.gitignore` simplified. Specs 0001–0022 remain as history and say the legacy code was removed. Nothing in `app/` depended on the removed files.
- **README rewritten** in English: hero with logo/badges, the plugin-first thesis, a contract table for the three plugin levels, plugin agent sharing (context / skill / scope / permission), what's inside, a screenshot/demo section, quickstart (unsigned macOS zip + source build + site preview), honest status, repository layout, docs table, development checks and credits.
- **Showcase artifact / visuals.** Real app screenshots captured at 1440×900 @2x from the Vite dev bridge with a fake ACP provider on a fresh `storyroom` fixture copy (System map dark/light, Reading ready, Flow/Proof with Monaco loaded, Plugins & Marketplace, Plugin detail, Installed, Flow canvas dark/light with scoped chat + context chip, Coverage dashboard, Syllabus) → `media/screenshots/` and `site/assets/screenshots/`. A 40s captioned cursor demo recorded with Playwright video from the same state: open repository → select an area → flow proof → Installed plugins → open local Flow canvas plugin → wireframe/design → select artifact → Send to Agent → context chip in the composer. Encoded to MP4 (H.264, ~1.1 MB) and WebM (VP9, ~1.1 MB) with a poster in `media/demo/` and `site/assets/demo/`.
- **Landing page** in `site/`: static HTML/CSS/JS, no build step/no external assets, app-matched dark tokens (graphite surfaces, hairline borders, blue accent, small radii), sticky nav with mobile menu, hero with headline "Every surface is a plugin. Every plugin gets the agent." and a Dark/Light screenshot switch, the idea section, a CSS architecture diagram (kernel → public contract → three plugin levels → capabilities), agent section, tour of four first-party/local plugin surfaces, embedded 40s demo video, honest working/not-yet status, download/build quickstart with copy button, footer. Responsive at 390px (no horizontal overflow), semantic landmarks, alt text, skip link, reduced-motion handling; `site/README.md` documents preview and deploy.
- **Cloudflare Pages.** Real Pages project `lantern-ide` created via the Pages API after `lantern.pages.dev` turned out to be taken globally (the `lantern` project received the auto-suffixed subdomain `lantern-an5.pages.dev`, and `lantern.pages.dev` returns 523; the `lantern` project and an accidental assets-only Worker created by the 2026 `wrangler pages project create` flow were deleted). Deployed with `wrangler@4.100.0 pages deploy site --project-name lantern-ide --branch main`: **https://lantern-ide.pages.dev**; all images, styles, script and the video return 200 and the page renders with zero console errors in Playwright.
- **GitHub & GitHub Release v0.1.0.** Repo metadata updated (description, homepage `https://lantern-ide.pages.dev`, topics); repository made public; annotated tag `v0.1.0`; GitHub Release with English notes and asset `Lantern-0.1.0-macos.zip` (unsigned `.app`, Gatekeeper right-click-to-open note). Release bundle rebuilt from the final tree (17.28 MiB installed as the single `/Applications/Lantern.app`; embedded `index-BOOWNjqN.js` + `index-CY2yj9_X.css`).

## Verification

- `npx tsc --noEmit` clean in `app/`; `npm test` **183/183** across 22 files; `cargo test --lib` **67 passed, 3 ignored**.
- Site checked locally and live at `https://lantern-ide.pages.dev`: zero console/network errors after propagation, every image loaded (2880×1800), video `readyState 4` with WebM + MP4 sources, no horizontal overflow at 1440px or 390px, hero Dark/Light switch and mobile nav tested.
- Release asset SHA-256 `03928d7bb10fb6c81ed77cc8f7b95c56dab8cfed27b278073e697064e13eb6e9` (7.2 MiB zip containing `Lantern.app`); one app copy in `/Applications`, relaunched.
- Real agent providers are not exercised by automated checks: screenshots/demo/smoke use the fake ACP provider; no paid model was called.

## Boundaries

- `site/` is intentionally static and self-contained; deploying it means re-running the pinned wrangler Pages command (no CI workflow is configured).
- The v0.1.0 macOS build is unsigned; the online plugin marketplace is still marked coming soon; Linux/Windows builds are untested.
- Screenshots and demo use a fixture repository copy named `storyroom` and a fake OpenCode ACP provider; the UI copy, numbers and states visible are the real app's.
