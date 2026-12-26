# 0084 — Patch release v0.1.1

- **Status:** verified
- **Milestone:** Patch release — app v0.1.0 → v0.1.1 with folded agent traces, plugin licensing and the Flow canvas 0.2.7 plugin asset
- **Date:** 2026-12-26
- **Covers:** `README.md`, `site/index.html`, `docs/05-build.md`, `specs/README.md`, `app/package.json`, `app/package-lock.json`, `app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock`, `app/src-tauri/tauri.conf.json`
- **Preceded by:** spec 0083 (plugin licensing and packaging)

## Context

After the feature push `d2b909d` (Flow canvas 0.2.7, ACP form questions, subagents, folded activity trace, plugin licensing), the user asked for a patch release. The existing public release was `v0.1.0` with only `Lantern-0.1.0-macos.zip`; the new packaging script could already produce `flow-canvas-0.2.7.zip` + checksum, and the repository license metadata was in place.

## Scope

- **Version bump (patch only):** `0.1.0 → 0.1.1` in `app/package.json`, `app/package-lock.json` (root + workspace package entries), `app/src-tauri/Cargo.toml`, `app/src-tauri/Cargo.lock` (`lantern` package) and `app/src-tauri/tauri.conf.json`. Flow canvas stays `0.2.7`; no feature code changed after `d2b909d`.
- **Release links:** README badge/status/download link and `site/index.html` version labels, CTAs and download link point to `v0.1.1` / `Lantern-0.1.1-macos.zip`. README plugin licensing section links the `flow-canvas-0.2.7.zip` release asset and explains local installation of the `flow-canvas/` folder.
- **Artifacts:** release bundle rebuilt at **19.37 MiB**; `Lantern-0.1.1-macos.zip` (8,190,631 bytes, 7 files, no `._`/`.DS_Store` entries) packed from the bundle; `flow-canvas-0.2.7.zip` (65,017 bytes, 14 files including `plugin.json`, `LICENSE`, UI and skills) + `flow-canvas-0.2.7.zip.sha256`.
- **GitHub release:** commit `9e9a69e` (`chore(release): v0.1.1`), annotated tag `v0.1.1`, published GitHub Release `https://github.com/marianif/lantern/releases/tag/v0.1.1` with title “Lantern v0.1.1 — Folded agent traces, plugin licensing & Flow canvas 0.2.7” (not draft, not prerelease) and three assets: `Lantern-0.1.1-macos.zip`, `flow-canvas-0.2.7.zip`, `flow-canvas-0.2.7.zip.sha256`.
- **Site:** `site/` redeployed to Cloudflare Pages `lantern-ide` (`wrangler@4.100.0 pages deploy`); live `https://lantern-ide.pages.dev` shows `v0.1.1` and the `Lantern-0.1.1-macos.zip` download link.
- **Install:** `/Applications/Lantern.app` replaced with the 0.1.1 bundle (single app, `CFBundleShortVersionString` 0.1.1) and relaunched.

## Out of scope

- New features, Flow canvas version bump, notarization/signing, Linux/Windows builds, a public plugin registry/marketplace, or changing the app's MIT license.

## Verification

- `tsc --noEmit` clean; Vitest **250/250** across 29 files.
- `npm run tauri:release` succeeded; bundle reports 0.1.1 and 19.37 MiB; `npm run smoke:shell` passed (`readyMs` 917, `bundleMb` 19.4).
- Earlier feature smokes on the same code: `npm run smoke:flow` **18/18** and `npm run smoke:agent` **11/11**; Rust `cargo test --lib` **79 passed, 3 ignored**.
- SHA-256: `Lantern-0.1.1-macos.zip` `d066b67f0b5f5d8dc42809ab182deebba9f530872db292483c744309ed8136f0`; `flow-canvas-0.2.7.zip` `85b848a48dfb4b956851564d2f37d4a00a2bef9c66a7896b7617090d32a446f4`; GitHub asset digest matches each zip.
- Release asset URLs respond HTTP 200 (`Lantern-0.1.1-macos.zip`, `flow-canvas-0.2.7.zip`); live site contains `v0.1.1` and the new download filename.
- `unzip -l` on the app zip lists 7 files and zero `._` entries (the first `ditto` pack included AppleDouble entries and was replaced with a clean `zip -X` pack). `unzip -l` on the plugin zip lists the plugin folder with manifest, LICENSE, UI and three skill files.

## Notes

- The v0.1.1 macOS build remains unsigned and Apple-silicon-only; Gatekeeper right-click → Open still applies.
- The app zip is intentionally separate from the plugin zip: Flow canvas installs locally from its `flow-canvas/` folder through Plugins › Local plugins › Add local plugin.
