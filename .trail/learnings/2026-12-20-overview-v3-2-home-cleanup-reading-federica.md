---
title: "Overview V3.2 home cleanup: reading control in top bar + Settings, language icons, single search"
author: Federica
date: 2026-12-20
branch: main
id: l-6d16950a
scope: repo
status: active
src: agent
touches:
  - app/src/components/Overview.tsx
  - app/src/components/TopBar.tsx
  - app/src/components/SettingsModal.tsx
  - app/src/components/Rail.tsx
---

Overview V3.2 home cleanup (spec 0030): reading controls left the home. Reading status/digest/regenerate now live in a compact top-bar pill (`ReadingControl.tsx`, rendered via TopBar `readingSlot` before Coverage) with a right-aligned popover, and in Settings -> System reading; both share `ReadingManifest`. Overview no longer receives reading props and shows title/lede + System map + Orientation only; the stat-row and info-strip are gone. Language icons (`LanguageIcons.tsx`) sit inline with the repo name in the top-bar repo pill and should read `snapshot.graph.meta.languages` first (territory.languages merges tsx into typescript, losing the React/TSX icon). The rail search button was removed; the top-bar `Jump to… ⌘K` trigger is the single palette entry. System map visuals are intentionally untouched (user rule). Old `.reading-bar-panel` / `.reading-stale` / `.link-strip` CSS blocks remain unused; if reusing ReadingManifest in a 4-col grid keep labels short (files, outlines, `of 28k chars`) or tiles clip at 380px.
