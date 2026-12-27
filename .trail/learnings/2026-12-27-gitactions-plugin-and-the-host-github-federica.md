---
title: GitActions plugin and the host github capability (gh allowlist)
author: Federica
date: 2026-12-27
branch: main
id: l-ac7516bd
scope: repo
status: active
src: agent
touches:
  - app/src/components/RichPluginSurface.tsx
  - app/scripts/dev-bridge.ts
---

Spec 0099: GitActions ships as a local UI plugin on a new host-owned github capability. Boundary: RichPluginSurface refuses github.* unless capabilities.github (UI only, requires ui entry); the iframe never gets a token or arbitrary spawning. Rust github.rs owns all gh calls: resolve gh via LANTERN_GH_BIN then ~/.local/bin, /opt/homebrew/bin, /usr/local/bin, PATH; fixed argv, no shell, GH_PROMPT_DISABLED/NO_COLOR/GIT_TERMINAL_PROMPT env, 15 s reads / 30 s mutations, repo from gh repo view in the open repo dir then -R owner/name. Errors are coded strings '<code>: <message>' from Rust/dev-bridge; bridge.ts parses them into GitHubBridgeError and RichPluginSurface returns { ok:false, code, message } to the plugin. Real gh facts: gh auth status --json hosts returns hosts -> accounts (state success, active, login); gh workflow list --json id,name,path,state; gh run view --log only works per job (--job) and prefixes each line 'job\tstep\ttimestamp\tmessage' (errors can carry ##[error] mid-line); in-progress runs reject logs (map to run_not_completed). Trigger parsing lives in plugins/gitactions/ui/lib.js from raw workflow source; Rust only does a tolerant workflow_dispatch line check and validates refs/inputs/ids. UI: real Workbench plugin stage is 766px wide, so the <=840px container rule opens on detail with an 'All runs' back control (design threshold; change CSS/app together). Smoke (app/scripts/smoke/gitactions-smoke.cjs): fake gh via LANTERN_GH_BIN records argv and serves fixtures; plugin frames have encoded URLs (match /__lantern-plugin-ui/ only); never call innerText on an optional selector in a wait loop (Playwright waits 30 s) - use count first.
