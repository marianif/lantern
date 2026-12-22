---
title: "Human-first shell fixes: back history, Agent-only resizable dock, zoom, Reicon adapter"
author: Federica
date: 2026-12-22
branch: main
id: l-5bb3ef2f
scope: repo
status: active
src: agent
touches:
  - app/src/App.tsx
  - app/src/components/AreaDetailView.tsx
  - app/src/components/Icon.tsx
---

Human-first shell fixes (specs 0038-0040):
- Left sidebar Back is real navigation history (`model/navHistory.ts`): `navKey` keys by view+subject (area/flow/chapter/file/change/decision/commit/blast anchor/scenario), sub-state (step, lens, tour position) stays only in the snapshot so Back moves one real jump; `restoringNavRef` stops the history effect from pushing the restored location; history resets on repo change. Breadcrumbs untouched. Back row lives inside `<aside className="sidebar has-back">`; CSS `.sidebar.has-back > :not(.side-back-row) { flex:1; min-height:0; height:auto }` is needed because sidebar roots assumed height:100%.
- Human-readable first is now a repo rule (AGENTS.md + PRODUCT.md): area card groups chapter -> flows -> files (`AreaDetailView`, `AreaCardModel.chapter`), compass derived/reading puts chapter before flow, derived system compass orientation -> area -> flow.
- Inspector removed outright (user said "togli tutto"): deleted Inspector.tsx/LspSection.tsx, removed Flow/Stop/Change/Decision/Commit/Blast inspector exports and legacy scoped Ask (buildGuidePrompt/validateGuideOutput/toGuideAskState + tests); guide scopes remain only for Agent attachments. Some features lived only in Inspector (Stop explanation/connections/blast button, file bridge/LSP hover-definition buttons, Decision still-true text) and are gone; docs were rewritten accordingly.
- Right dock is Agent-only: `AgentDock` keeps `AgentPanel` mounted while hidden (ACP session/transcript survive close); toggle via TopBar button, dock × or ⌘I; drag resizer pointer capture + keyboard arrows/Home/double-click reset; `model/dock.ts` clamps 280-640 with stage min 420 and conservative sidebar reserve 296; prefs in localStorage `lantern-agent-dock-v1`. `AreaGuideSidebar` Ask opens dock + bumps `focusSignal` so AgentPanel attaches the current object and focuses composer.
- Zoom: Tauri 2.13 `zoomHotkeysEnabled` defaults false and the stock polyfill is fixed 20% steps/non-persistent; app handles `⌘=`/`⌘+`/`⌘-`/`⌘0` itself with capture-phase keydown + `getCurrentWebview().setZoom`, needs `core:webview:allow-set-webview-zoom`, 70-150% step 10%, localStorage `lantern-zoom-v1`, Tauri-only (browser dev keeps native zoom). `model/zoom.ts` pure tests 22.
- Reicon: pinned `reicon-react@1.2.7` exact; `Icon.tsx` stays the semantic adapter (same API, 181 call sites unchanged) importing only 26 Outline icons (tree-shaken; ~19 KB raw, JS +21.5 KB raw/+9.2 KB gzip across the whole pass); strokeWidth 1.5 reads crisp at 16px; BrandMark custom; `THIRD_PARTY_NOTICES.md` includes MIT text + Solar Icons/Zappicon credits (npm package ships no LICENSE). Founder notice says site/CDN may close; package pinned & bundled locally.
- Verification gotcha: CSS text-transform made innerText uppercase (`AGENT`, `FLOWS THROUGH THIS AREA`) — smoke assertions must be case-insensitive; area card container query at 560px needs `.area-chapter-copy { flex:none }` so flex-basis doesn't create a tall blank block at 1024. Final: tsc clean, Vitest 130/18, Cargo 33 passed 2 ignored, JS 635.24 kB (gzip 179.91), CSS 188.44 kB (gzip 28.56), debug 38.24 MiB, release 14.19 MiB, shell smoke 1376 ms/96.3 MB RSS, Playwright fixes-smoke 81/81.
