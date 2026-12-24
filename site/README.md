# Lantern landing page

Static one-page site for Lantern — plain HTML, CSS and JavaScript, no build step, no external fonts or scripts.

- `index.html` — story structure: hero with the launch film and the live workbench it hands off to, why plugin-first, Flow canvas proof, Agent dock, plugin levels, trust, 40s demo, get started + honest status
- `styles.css` — tokens mirrored from the app (`app/src/styles.css`), the 16:9 hero stage and handoff geometry, and the preview workbench theme variables (Dark/Light)
- `app.js` — mobile navigation, hero film controller (autoplay muted, skip, sound, handoff to the live composer, reduced-motion / Save-Data / mobile fallbacks), interactive workbench composer (plugin shelf toggles, rail navigation, Flow canvas Design/Wireframe and artifact selection, agent scope/skill/context states, Spec visualizer install/fallback), plugin-level tabs, copy-to-clipboard
- `assets/` — real screenshots, the 40s screen demo, and the launch film assets (`demo/lantern-film-hero.mp4`, `demo/lantern-film-poster.webp` / `.jpg`)

## Hero film → live workbench

On desktop (`min-width: 1021px`, motion allowed, not Save-Data) the hero plays the 24-second cut of the launch film muted, with `Try it now →` after 2.4 s and a `Play sound` toggle. The last frame is composed to match the live composer's initial state (Flow canvas active, Storyboard selected, Design mode, dark theme, all built-ins + Flow on, Spec visualizer as an install pill). The live `#workbench` sits underneath the video at the handoff geometry (`left: 1.6667%`, `top: 16.8148%`, width 1160 px scaled by `stageWidth / 1200`); at `currentTime ≥ 23.96` the page crossfades to the live composer, then removes the video. Skipping or a failed autoplay hands off immediately; the film source lives in [`../media/launch-film/`](../media/launch-film/).

## Preview locally

```bash
cd site
python3 -m http.server 5333
# open http://127.0.0.1:5333/
```

## Deploy

The site is deployed to Cloudflare Pages project **lantern-ide**, live at <https://lantern-ide.pages.dev>.

```bash
npx wrangler@4.100.0 pages deploy . --project-name lantern-ide --branch main
```

If you change screenshots, the demo or the logo, copy them from `../media/` into `assets/` first:

```bash
cp ../media/screenshots/*.png assets/screenshots/
cp ../media/demo/lantern-demo.mp4 ../media/demo/lantern-demo.webm assets/demo/
cp ../media/demo/poster.png assets/demo/poster.png
```

Launch film assets are cut from the HyperFrames project in `../media/launch-film/` (see its README) and copied here as `assets/demo/lantern-film-hero.mp4`, `assets/demo/lantern-film-poster.webp` and `assets/demo/lantern-film-poster.jpg`.

The deploy only needs the screenshots actually referenced by `index.html`: `overview-dark.png`, `flow-canvas.png`, `flow-canvas-light.png`, `flow-proof.png`, `plugins-installed.png`, the demo folder and the launch film assets.

Note: Cloudflare Pages project `lantern` was not usable as a clean subdomain (`lantern.pages.dev` is taken globally); the available clean name was `lantern-ide.pages.dev`. The 2026 `wrangler` default tried to turn `pages project create` into a Workers static-assets deployment; use the pinned `wrangler@4.100.0` Pages commands above for this project.
