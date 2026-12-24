# Lantern landing page

Static one-page site for Lantern — plain HTML, CSS and JavaScript, no build step, no external fonts or scripts.

- `index.html` — copy and structure
- `styles.css` — tokens mirrored from the app (`app/src/styles.css`) with the site's own layout
- `app.js` — mobile navigation, hero screenshot Dark/Light switch, copy-to-clipboard
- `assets/` — screenshots and demo video/poster (copied from `../media/`)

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
cp ../media/demo/* assets/demo/
```

Note: Cloudflare Pages project `lantern` was not usable as a clean subdomain (`lantern.pages.dev` is taken globally); the available clean name was `lantern-ide.pages.dev`. The 2026 `wrangler` default tried to turn `pages project create` into a Workers static-assets deployment; use the pinned `wrangler@4.100.0` Pages commands above for this project.
