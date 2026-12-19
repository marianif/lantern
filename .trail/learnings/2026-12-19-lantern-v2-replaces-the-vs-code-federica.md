---
title: "Lantern V2 replaces the VS Code extension: docs are truth, spec 0023 is active"
author: Federica
date: 2026-12-19
branch: main
id: l-c6480a5d
scope: repo
status: active
replaces: l-256d61e1
src: agent
touches:
  - PRODUCT.md
  - README.md
  - docs/01-flow.md
  - docs/02-model.md
  - docs/03-editor.md
  - docs/04-agent.md
  - docs/05-build.md
  - specs/README.md
---

Decision (19 Dec 2026, ADR 0001): Lantern V2 is a standalone local desktop IDE (Tauri 2.13 + Rust first, Electron 45 fallback, React/TS/Vite, Monaco), not a VS Code extension. The current build is read-only; map-first agentic editing is the next evolution, not the current contract. docs/ (PRODUCT.md + docs/01..05) describes V2 truth; specs/0001-0022 are frozen legacy extension history; specs/0023-lantern-v2-foundation.md is the only active spec (approved). Legacy Choose V2 layout (ChoosingSurface, .choose-v2, guideSession check) is history and must not be extended or used as the V2 design reference. Design reference: local Open Design project Lantern V2. Global rule: no colored left borders on rounded cards/blocks.
