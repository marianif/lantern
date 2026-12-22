# 0040 — Reicon icon adapter

Status: verified
Milestone: Shell fixes after Syllabus & guided tour (after 0037)
Summary: `Icon.tsx` becomes the single adapter over Reicon (`reicon-react@1.2.7`, MIT, pinned exact); semantic icon names keep the same public API and only the used Outline icons are imported (tree-shaken). `BrandMark` stays custom. Inline SVGs touched by spec 0038 are replaced with `<Icon>`; `THIRD_PARTY_NOTICES.md` carries the license and credits.
Covers: `app/package.json`, `app/package-lock.json`, `app/src/components/Icon.tsx`, `app/src/components/AreaDetailView.tsx`, `app/src/components/TopBar.tsx`, `THIRD_PARTY_NOTICES.md`, `docs/03-editor.md`, `docs/05-build.md`.

## Goal

Adopt reicon.dev as the icon set with a flat modern line look that matches Lantern's tokens. The full library is never bundled: only the ~25 icons the workbench uses are imported. Because the Reicon site may shut down (founder notice, Oct 2026) the package version is pinned exactly, icons are bundled locally (no CDN) and the license/credits are kept in the repo.

## Scope

- `reicon-react@1.2.7` added as an exact dependency (no caret/lock drift). Package ships per-icon modules + TypeScript types, no runtime dependencies, tree-shakeable; only imported icons land in the bundle.
- `Icon.tsx` keeps `export type IconName`, `Icon({ name, size = 16, className, style })`, `BrandMark`. Existing semantic names (`map`, `files`, `folder`, `search`, `changes`, `coverage`, `settings`, `sun`, `moon`, `command`, `chevronRight`, `chevronDown`, `arrowRight`, `x`, `refresh`, `info`, `book`, `shield`, `fileText`, `code`, `alert`, `check`) map to Reicon Outline components on the 24×24 grid (~1.5 px stroke, `currentColor`) with `aria-hidden`/`focusable="false"`; four new names are added: `arrowLeft` (left sidebar Back), `panelLeft` (sidebar toggle), `panelRight` (Agent dock toggle), `flow` (flow rows). `BrandMark` is unchanged.
- Inline SVGs in `TopBar` (sidebar toggle) and `AreaDetailView` (chapter/file/flow rows) use semantic `<Icon>` names. Other untouched custom SVGs (language glyphs, brand mark, area-map edges, git graph, status dots) remain.
- `THIRD_PARTY_NOTICES.md` records Reicon's MIT license and the credit note for base icon sets (Solar Icons, Zappicon) as listed on reicon.dev/license.
- **Out of scope:** `reicon-file` language icons, filled weight, replacing BrandMark or graph/chart SVG components.

## Verification

- `npm run typecheck` and `npm test` — pass (130 tests across 18 files).
- `npm run build` — pass; main JS **635.24 kB** (gzip 179.91 kB) vs 613.73 kB (gzip 170.68 kB) before the whole 0038–0040 pass; minified bundle contains exactly the **26** used Reicon icon definitions (tree-shaking verified, unused probes absent; ~19 kB raw Outline markup, average ~0.73 kB raw per icon). CSS **188.44 kB** (gzip 28.56 kB).
- Visual check of icons at 12–16 px in dark and light through Playwright smoke screenshots (`fixes-area-card-dark.png`, `fixes-area-card-light.png`, `fixes-area-card-1024.png`); `THIRD_PARTY_NOTICES.md` present with MIT text and Solar Icons/Zappicon credits.

## Findings

- **2026-12-22 — Keep the semantic wrapper, swap the drawing.** `Icon.tsx` stays the only place that knows icon names; 181 `<Icon name=…>` call sites are unchanged. Reicon's 24×24 Outline set at 1.5 px stroke matches the old 24×24/1.6 line icons; 1.5 at 16 px gives a crisp 1 px stroke. A few mappings are curated rather than literal: `changes` → `Hierarchy2` (bold branch glyphs turned muddy at 11 px), `coverage`/`book` → `Book2`/`Book6`, `info` → `InfoCircle`, `flow` → `Route`, `panelLeft`/`panelRight` → `SidebarLeft`/`SidebarRight`.
- **2026-12-22 — Shutdown risk and licensing handled locally.** Reicon's founder notice (Oct 2026) says site/CDN/docs may close, though published npm packages stay MIT. The app pins `reicon-react@1.2.7` exactly, bundles icons locally with no CDN, imports only the used modules, and records MIT text plus upstream credits (Solar Icons CC BY 4.0 + MIT, Zappicon) in `THIRD_PARTY_NOTICES.md`; the npm package itself ships no LICENSE file.
