# Lantern — Designer handoff

This folder is the handoff package for the V1 interface redesign (target: sidebar companion + native editor code stage; secondary: wide editor tab).

## Files

- **`brief.md`** — self-contained design brief (English): what Lantern is, what it must let people do, who uses it, constraints, all states to design, non-goals, open problems, exact deliverable, judging criteria, and demo data.
- **`integration-brief.md`** — round-2 brief for the designer: fixes the editor ownership contract, restores missing controls/behaviors, removes unsupported data and adds prototype hygiene + copy reconciliation. Temporary handoff artifact.
- **`gallery.html`** — interactive reference gallery: 34 current states rendered from the real webview components, with Light / Dark / High Contrast and Sidebar (390px) / Wide tab (1120px) toggles. **Open it directly in any browser** — no server needed.
- **`gallery/render.tsx` + `gallery/client.js`** — source of the gallery (React SSR + small browser script). Edit samples or add states here and rebuild.
- **`../scripts/build-design-gallery.mjs`** — rebuilds `gallery.html` from the current `webview/src/components` and `webview/src/styles.css`:
  ```bash
  npm run design:gallery
  ```
- Reference truth: `docs/03-editor.md` (copy, layout, accessibility), `docs/01-flow.md` (flows F0–F13), `docs/02-model.md` (entities), `docs/04-agent.md` (agent behavior).

## Notes about the gallery

- Previews are static snapshots: code lines are shown without Shiki token colors (the extension highlights code at runtime), and buttons inside previews are inactive.
- Theme variables approximate VS Code Light+, Dark+ and High Contrast themes for review purposes; the extension uses the real theme variables.
- The gallery lists every current state including empty/loading/error variants (`choosing` full/fallback/minimal, learning path mixed/complete, question pending/correct/not quite, ask conversation/thinking/error, glossary loading/ready/error, teach-back form/evaluating/feedback/error, review mini-tour/finish, stale banner, error classes).

## After the designer returns

1. Review the prototype with the skill's review checklist: what works and why, real holes, regressions (fake placeholders/links/copy contradictions), verdict, and what is needed before build.
2. Write the integration brief for missing pieces using the same skill.
3. Implement the redesign in a dedicated spec (`0017-interface-redesign`, pending in `specs/README.md`): webview components/CSS first, then the sidebar hosting migration (`WebviewViewProvider`, secondary sidebar) and native editor decorations (`TextEditorDecorationType`, reveal/highlight).
4. Update `docs/03-editor.md` copy/layout rules and the snapshot tests in the same commit as the UI change.
5. When the redesign is implemented and verified, delete the temporary handoff artifacts listed below so the repository carries only product code and truth.

## Cleanup after the redesign ships (temporary handoff artifacts)

Everything in `design/` and the gallery build tooling exist only for the handoff. Once the redesign is implemented, verified and the accepted prototype is no longer needed:

- Delete the whole `design/` folder (`brief.md`, `integration-brief.md`, `gallery.html`, `gallery/render.tsx`, `gallery/client.js`, `README.md`) — or keep only a product asset that actually ships (e.g. an accepted extension icon), moved outside `design/`.
- Delete `scripts/build-design-gallery.mjs` (and `scripts/` if it becomes empty).
- Remove the `design:gallery` script from `package.json`.
- Remove `"design/gallery"` from the `include` array in `tsconfig.json`.
- Remove the `design/` tree line and the `design/README.md` link from the root `README.md`.
- Remove any prototype copy imported into the repo under `design/prototype/`.
- Re-run `npm run typecheck && npm test` after the cleanup.

The pending row `0017-interface-redesign` in `specs/README.md` records this cleanup as part of closing the redesign.
