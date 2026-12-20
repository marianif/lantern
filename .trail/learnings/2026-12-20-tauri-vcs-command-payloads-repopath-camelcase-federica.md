---
title: "Tauri VCS command payloads: repoPath camelCase vs dev bridge path"
author: Federica
date: 2026-12-20
branch: main
id: l-a0ec91d9
scope: repo
status: active
src: agent
touches:
  - app/src/api/bridge.ts
  - app/scripts/dev-bridge.ts
---

Tauri command arg names must match JS camelCase: Rust `read_change_set(repo_path: String)` etc. expect `{ repoPath }`, not `{ path }`. The dev bridge previously read `body.path`, masking the mismatch; Change entry failed in Tauri with "missing required key repoPath" (same for read_history and read_commit_detail). Bridge now sends repoPath for all three and dev bridge accepts `repoPath ?? path`. Regression test in src/api/bridge.test.ts mocks fetch in browser-preview mode and asserts the payloads. When adding Tauri commands with snake_case Rust params, mirror them in bridge.ts and add/extend a payload test; don't rely on dev-bridge field names.
