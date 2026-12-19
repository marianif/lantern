---
title: "Lantern V2.1b: LSP, PTY terminal and Codex read-only guide boundaries"
author: Federica
date: 2026-12-19
branch: main
id: l-1afd0818
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/lsp.rs
  - app/src-tauri/src/terminal.rs
  - app/src-tauri/src/guide.rs
  - app/src/model/guide.ts
  - app/src/model/lsp.ts
  - app/src/components/BottomPanel.tsx
  - app/src/components/LspSection.tsx
  - app/scripts/dev-bridge.ts
---

V2.1b (spec 0025, commit follows): LSP lives in src-tauri/src/lsp.rs with a dev-bridge mirror; real servers are optional and NOT bundled - app/.tools (git-ignored) can hold pyright + typescript-language-server + typescript, resolved via env (LANTERN_PYRIGHT_LANGESERVER / LANTERN_TYPESCRIPT_LANGSERVER), .tools/node_modules/.bin, nvm bins, then PATH. Pyright uses its default env on Story Room, so unresolved FastAPI imports are real diagnostics; do not treat them as app bugs. Hover/definition are inspector buttons at the caret (display locations; no Monaco go-to jump). Terminal: portable-pty in Rust + lazy xterm.js TerminalView, desktop only; browser dev shows an honest notice. Guide: only Codex CLI is an adapter; detect_local_agents still reports opencode/codex/claude names but only codex powers the guide. guide_ask runs codex exec --sandbox read-only --skip-git-repo-check --ephemeral --color never -C repo --output-schema tmp -o tmp -, prompt stdin, 120s timeout; LANTERN_GUIDE_BIN overrides for tests/mock. Prompt/allow-list + validation live in model/guide.ts (<=24 anchors, <=5 claims, ranges must lie inside an allowed anchor, invalid/unanchored claims dropped; invalid JSON or zero claims => failed with no prose). Answers are memory-only, cleared on scope/repo/graphStamp change. Do not read whole styles.css/App.tsx via Read tool (>2000 lines truncates); use shell when appending CSS.
