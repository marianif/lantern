# 0065 — Site storytelling v2: "Make your workbench yours."

- **Status:** verified
- **Milestone:** Landing page redesign (plugin-first storytelling + interactive workbench preview)
- **Date:** 2026-12-24
- **Covers:** `site/index.html`, `site/styles.css`, `site/app.js`, `site/README.md`, `README.md` (hero alignment), `specs/README.md`
- **Preceded by:** spec 0063 (first public release and landing page).

## Context

The v0.1.0 landing page explained the plugin model accurately but read like a technical brief: static hero screenshot, architecture diagram before desire, four alternating feature rows and dense paragraphs. The real draw — anyone can shape the workbench, turn built-ins off, add local plugins and get a plugin-scoped agent — was described rather than felt.

Design study via Inspo (`component-playground` macrostructure, dark / technical / developer-tools): **Headless UI** (live interactive components as the hero signature, dark calm clarity, crisp grotesk hierarchy, tab toggles) and **Uizard** (a single interactive control as the central action, generous negative space). Earlier study (Feature Stack / Sourcegraph / Superlist) retained for section rhythm and real product screenshots. Lantern keeps its own flat app-matched graphite + electric blue tokens (plus mint/amber only for status accents), no gradients/glow/glass and no external fonts or libraries.

## Scope

- **New narrative arc:** Make your workbench yours (desire) → your tools should fit you, not the other way round (problem + what-ifs + "what could live in your rail") → Flow canvas isn't special, that's the point (proof with annotated screenshot + built-ins share the registry) → the agent travels with the plugin → from a manifest to a whole surface (interactive tabs) → private by construction → 40s demo → take it / bend it / send a plugin + honest status.
- **Hero:** centered-left bold `Make your workbench yours.` with second-person lede ("Keep the System map. Turn off Git. Add the release board your team invented."), primary CTA `Get Lantern v0.1.0`, GitHub secondary, `Watch the 40s demo` text link, promise line `Every surface is a plugin. Every plugin gets the agent.`. No static hero screenshot.
- **Interactive workbench composer** (`#workbench`, vanilla JS, no deps) — live preview of the plugin model using the real app's surfaces:
  - rail icons, plugin sidebar, stage and Agent dock; workbench Dark/Light theme toggle;
  - plugin shelf toggling built-ins on/off (System map, Files, Git, Coverage & syllabus), installing the bundled Spec visualizer, toggling the local Flow canvas plugin;
  - removing an active surface falls back to the next enabled surface; disabling all surfaces shows the `Plugins & Marketplace` fallback with a working "Turn System map back on" button;
  - per-surface mini stages: System map areas, Files read-only Monaco snippet, Git changes + diff, Coverage syllabus rows, Spec visualizer native blocks, Flow canvas mini board;
  - Flow canvas board: 3 artifact cards (Story desk, Interview, Storyboard wireframe), Design/Wireframe toggle (all cards render wireframe skeletons in Wireframe), clicking an artifact selects it and updates the Agent context chip (`Context · <title> · <stage>`);
  - Agent dock reacts to the active surface: plugin scope chip (`Flow canvas chat` / `Spec visualizer chat`), skill bar (`Flow canvas skill · injected in this plugin chat · v0.1.0`), plugin skill + Context chips, Build mode and granted-workspace note for Flow canvas; neutral `Repository chat` / Plan / read-only note for built-ins and the marketplace fallback.
  - Accessibility: real buttons, `aria-pressed` / `aria-current`, focus restored to the control after re-render, keyboard-operable; `aria-live` on sidebar/stage. Caption explicitly says it is a live preview of the plugin model and links to the real demo.
- **Proof section:** real Flow canvas screenshot with four numbered pins and a matching explanation list (plugin folder, sandboxed UI, workspace data, own Agent chat); strong line "No line of app code was written for it"; built-ins band with `plugins-installed.png` and honest "local plugins from a folder today · online marketplace coming soon".
- **Build section:** tabbed plugin levels (`blocks` / `entry` / `ui`) with syntax-highlighted manifests/snippets and "What runs / Best for / Host guarantees / Shipped example" panels; ARIA tablist with arrow/Home/End keyboard handling; compact kernel → contract → levels strip and capability chips.
- **README header aligned** to "Make your workbench yours." with the plugin-first tagline and second-person lede.
- **Removed from the page:** old static hero screenshot/theme switch, dense architecture diagram, 4-row feature tour, duplicated paragraphs; status simplified to six working bullets / four honest not-yet items. Real screenshots (Flow canvas dark, Flow canvas light, Installed registry) and the 40s demo remain the evidence.

## Verification

- Local Playwright `site2-check.mjs` (desktop 1440×900 + mobile 390×844): **29/29 checks passed**, zero page/console/network errors.
  - Initial Flow canvas state: scope, skill bar, context chip, 3 artifacts, rail buttons; selecting Storyboard updates the context chip to `Storyboard · Wireframe`; Design/Wireframe toggle renders 3 wireframe cards and returns to 2 designed + 1 wireframe; disabling Git removes its rail icon; disabling Flow canvas falls back to System map with `Repository chat`, hidden skill bar and cleared chips; rail switches Files/Coverage; disabling every surface shows `Nothing switched on` + Plugins & Marketplace crumb and stages the fallback button; fallback restores System map; installing Spec visualizer activates it and renders `Documents in force`; Dark/Light preview toggle; tabs (blocks/entry/ui) + ArrowLeft keyboard navigation.
- Fold checks: 1440×900 workbench fully visible (top 403, bottom 851 < 900); 1280×800 workbench fully visible (top 345, bottom 767 < 800) via compact 1021–1340px rule; no horizontal overflow at 1440, 1280, 1024, 768, 390 or 360px; mobile workbench stacks rail → stage → agent → shelf and the 3 Flow cards fit (360px board 322 = client 322).
- Real assets loaded: 3 screenshots complete with naturalWidth 2880, video `readyState 4`, all images have alt text; page height 8,462px desktop.
- Live deploy on Cloudflare Pages project `lantern-ide` (wrangler 4.100.0) — see verification log; README on GitHub aligned in the same commit.

## Boundaries

- The composer is an illustrative preview built in plain HTML/CSS/JS, not the Tauri app embedded in the page; it mirrors real surfaces, labels, modes and fallbacks (dark and light tokens from `app/src/styles.css`).
- The annotation pins are positioned as percentages over the real 2880×1800 screenshot; on very narrow layouts the proof screenshot stacks above its list.
- No build step, dependencies, external fonts or analytics were added to `site/`.
