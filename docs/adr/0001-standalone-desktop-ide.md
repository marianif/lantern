# ADR 0001 — Lantern V2 is a standalone local desktop IDE

- **Status:** accepted
- **Date:** 2026-12-19
- **Deciders:** owner + product/design thread

## Context

M0–M20 shipped Lantern as a VS Code extension (webview companion, tours, file tour, review, entry points, glossary) and was verified against Trackly. Its constraints became the product ceiling: the sidebar is narrow, the wide tab splits attention, VS Code chrome owns the layout, and the rich design direction (flat Notion-like workbench, dark default + light, own navigation, change/history/blast-radius/multi-representation/syllabus surfaces) cannot live cleanly inside it. The product direction also widened: from “teach one student one flow” to a map-first local IDE that keeps a whole system understandable, with agentic editing as the next evolution.

## Decision

1. **Lantern V2 is a local desktop IDE**, macOS-first, with its own workbench and UI designed from scratch. It is not a VS Code plugin and not a VS Code fork.
2. **Prototype shell is Tauri 2.13 + Rust**; **Electron 45** is the measured fallback if the prototype spike fails on required behaviour (processes/PTY, LSP, packaging, performance). UI uses React 19 + TypeScript + Vite; the code stage uses **Monaco** (confirmed, not CodeMirror).
3. **The current build is read-only** (understand, navigate, evidence, history, blast radius, coverage). Editing by agents is a later evolution; the guide never edits code in the current build.
4. **Legacy M0–M20 extension code and verified specs stay in history**; `docs/` truth describes V2 from 19 Dec 2026. Legacy extension work is not extended.
5. **Local-first, agent-agnostic, no accounts or provider keys in Lantern.** Optional narration uses local CLI agents and is anchored or dropped.

## Consequences

- Positive: the map-first UI, workbench geometry, themes and future editing loop can be designed coherently; no VS Code API limits.
- Positive: the existing Trail adapter, validation knowledge, prompt/evidence discipline and design work remain reusable.
- Negative: the extension code becomes legacy; platform work (file access, process spawning, LSP, PTY, packaging) is ours.
- Risk: Tauri/WebView differences; if the spike fails, Electron fallback is allowed by this ADR without revisiting the product decision.
