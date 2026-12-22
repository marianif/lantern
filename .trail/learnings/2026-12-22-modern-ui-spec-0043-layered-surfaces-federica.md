---
title: "Modern UI (spec 0043): layered surfaces via token remap + .side-card wrapper; uppercase labels neutralized in CSS"
author: Federica
date: 2026-12-22
branch: main
id: l-a67c2bb8
scope: repo
status: active
src: agent
touches:
  - app/src/styles.css
  - app/src/App.tsx
---

Modern UI (spec 0043, design D = A + C from Open Design lantern-v2-22c4): restyle done through tokens + appended CSS, not component rewrites. Root cause of the old flat/brutalist feel: every area used the same --panel tone separated by 1px lines, radii 4-6px, and uppercase micro-labels. Fix: remap --canvas/--panel/--surface/--surface-2/--surface-3/--line* to the D ladder (dark frame #101011, panel #19191b, surface #212124, surface-2 #29292d, surface-3 #313136; light frame #e7e7e4, panel #ffffff, surface #f7f7f5, surface-2 #f0f0ee, surface-3 #e8e8e6) + new tokens --panel-line, --area-selected, --seg-track, --r-panel 13, --r-card 11, --r-ctrl 8, --r-chip 7, --gap-panel 8, --panel-shadow, --card-shadow, --status-text/icon. Shell: App.tsx wraps Rail + sidebar in ONE .side-card (collapses to 46px rail when sidebar closed); .workspace gap 8px; .stage and .right-dock become rounded cards; .bottom-panel card with 8px margin; .topbar and .footbar are chrome transparent on the frame. CSS sections appended at end of styles.css: "modern UI: layered workbench (spec 0043)", "modern UI: component polish (spec 0043)", "modern UI: polish pass 2". IMPORTANT gotcha: appended non-media rules override earlier @media rules for the same selectors (e.g. .stage-scroll padding, .sidebar widths) — avoid re-declaring width/sidebar and re-declare responsive padding at the end (1360/1120). Uppercase voice lived in CSS, not copy: one grouped override neutralises text-transform/letter-spacing for label classes; adjusted TMP/plugins-smoke.mjs expectation .st-label from 'PLUGINS' to 'Plugins' (80/80). .area-card moved to --surface-2 (selected --area-selected + blue-line + 3px blue-soft ring) so map cards read as raised inside .panel. .jrn-step restyled as soft cards; git tabs as pills; Files floating pill tabs + rounded editor card; plugins pills; modals radius 16, palette 14. Truth: docs/07-ui.md. Verification: tsc clean; Vitest 145/145 (20 files); Playwright plugins-smoke 80/80 zero errors; plugins-1280 no overflow; build JS 718.12kB (gzip 200.34), CSS 219.29kB (gzip 33.71); Tauri debug 40.41MiB / release 15.50MiB; shell smoke 1625ms RSS 93.5MB; screenshots TMP/ui-modern/app-shots (v2/v4/w1280). No new deps; behaviour/Rust untouched.
