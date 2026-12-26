# 0083 — Plugin licensing and release packaging

- **Status:** verified
- **Milestone:** Public MIT plugins — per-plugin license metadata, Flow canvas LICENSE and release packaging
- **Date:** 2026-12-26
- **Covers:** `README.md`, `docs/06-plugins.md`, `docs/05-build.md`, `specs/README.md`, `plugins/flow-canvas/plugin.json`, `plugins/flow-canvas/LICENSE`, `scripts/package-plugin.mjs`, `app/src/model/plugins.ts`, `app/src/components/PluginsView.tsx`, `app/src/model/plugins.test.ts`, `app/src/model/flowCanvasPlugin.test.ts`
- **Preceded by:** spec 0082 (folded agent activity trace)

## Context

Lantern is public on GitHub under the root MIT `LICENSE`, and `plugins/flow-canvas/` lives in the same MIT repository. The GitHub Release `v0.1.0` only attached the macOS app zip, plugin files are not bundled in the app, the online marketplace is still marked coming soon, and the plugin folder had no license of its own or license metadata. For public MIT plugins that others can fork and improve, the license needs to travel with the plugin package, and a release zip needs a reproducible packaging gate.

## Scope

- **Per-plugin license metadata:** local `plugin.json` accepts optional `license` (SPDX identifier or expression, trimmed, 1–40 characters from `[A-Za-z0-9.+\- ()]` starting with a letter or digit; absent stays undefined). Validation errors for unsafe values; the validated manifest snapshot keeps it; plugin Details shows a **License** row when declared.
- **Flow canvas:** `plugins/flow-canvas/plugin.json` declares `"license": "MIT"` and ships `plugins/flow-canvas/LICENSE` (same MIT text as the repository license).
- **Packaging script:** `scripts/package-plugin.mjs <plugin-id> [--out <dir>]` reads `plugins/<id>/plugin.json`, requires a declared `license` and a non-empty `LICENSE` file (and MIT text when MIT is declared), stages the plugin folder (manifest, LICENSE, UI and skills; skipping `.DS_Store`, `node_modules`, `.git`), writes `<out>/<id>-<version>.zip` via the system `zip` CLI, and writes `<zip>.sha256`. Default output is `dist/plugins/` (already ignored by `.gitignore`). A monorepo layout stays the source of truth; community authors may choose their own license for local plugins.
- **Docs:** README section “Plugin licensing and releases”, `docs/06-plugins.md` manifest/license and Details notes, build baseline test counts and spec index.

## Out of scope

- Online marketplace/registry, remote installs, separate plugin repositories, GitHub Actions release automation, or publishing a new GitHub Release/tag in this slice.
- Forcing a license on third-party local plugins.

## Tasks

- [x] T1 Manifest model + validation + Details row.
- [x] T2 Flow canvas MIT LICENSE and manifest license.
- [x] T3 Packaging script with license gates, zip and sha256.
- [x] T4 Tests and docs; commit and push the accumulated work to GitHub.

## Verification

- `node --check scripts/package-plugin.mjs` OK; `node scripts/package-plugin.mjs flow-canvas` produced `dist/plugins/flow-canvas-0.2.7.zip` (14 files including `flow-canvas/LICENSE`, `plugin.json`, UI and skills) plus `.sha256`; `unzip -l` confirmed contents.
- `tsc --noEmit` clean.
- Vitest **250/250** across 29 files: new manifest license tests in `plugins.test.ts` (valid MIT/expression, absent, unsafe value rejected, snapshot persists) and `flowCanvasPlugin.test.ts` (declares MIT and ships MIT LICENSE).
- `cargo test --lib` **79 passed, 3 ignored** (unchanged); `npm run smoke:agent` **11/11** and `npm run smoke:flow` **18/18** (unchanged, rerun before push).
