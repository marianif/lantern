# 0072 — Launch film and hero handoff: "The bench assembles itself"

- **Status:** verified
- **Milestone:** 30 s motion-design launch film (16:9 master) + 24 s hero cut that hands off to the live workbench composer
- **Date:** 2026-12-24
- **Covers:** `media/launch-film/`, `media/demo/lantern-launch-30s.mp4`, `media/demo/lantern-launch-poster.*`, `site/index.html`, `site/styles.css`, `site/app.js`, `site/assets/demo/lantern-film-*`, `site/README.md`, `README.md`, `specs/README.md`
- **Preceded by:** spec 0065 (site storytelling v2 and the interactive workbench composer).

## Context

The redesigned site opened on a live, interactive workbench composer, which explained the plugin model accurately but asked a first-time visitor to read before feeling anything. The launch film opens the page with 24 seconds of motion design over the real product, then lands on the exact state the live composer starts in, so the film crossfades into the interactive workbench instead of ending on a poster.

## Film

- **Format:** 1920×1080, 60 fps, 30 s, H.264 + AAC. 0–24 s story (hero cut), 24–30 s end card. Built with HyperFrames 0.9.65 (`media/launch-film/`), deterministic GSAP timeline, frame-stepped render.
- **Beats (120 BPM grid, 15 bars):**
  - 0:00–0:04 — cold open: the mark draws, breathes a ring once, flies into the title bar while the window chrome unrolls and the System map assembles itself (cards stagger, Journey API highlights, Agent dock and shelf pop in).
  - 0:04–0:11 — *Every surface is a plugin.* Camera settles to WIDE, pushes to MID; cursor clicks Files (code lines reveal), Git (diff lines), Coverage (rows and pills). A punch-in on the Syllabus reveals rows 2–4, then System map returns.
  - 0:11–0:18 — *Every plugin gets the agent.* A `flow-canvas/` plugin card (manifest, skill, sandboxed UI) arcs in and latches into the shelf; the Flow canvas pill and rail icon pop in, Flow opens (toolbar, three cream artifact cards), the Agent dock switches scope, expands the `Flow canvas skill` bar, Build mode and skill/context chips. Storyboard is selected (ring slides), Wireframe flips all three cards (Design → edit → Design), then the camera pushes to the Agent dock with a scrim, three numbered annotations and connector lines: Scope · Flow canvas chat; Plugin skill · injected in this chat; the context chip flips to `Storyboard · Wireframe` → Storyboard · Wireframe travels as context.
  - 0:18–0:24 — *Make your workbench yours.* Git and Coverage switch off in the shelf (pills grow slightly, rail icons collapse, indicator tracks Flow), Light/Dark theme flips (CSS variable tween), Flow, System map and Files go off through the real fallback chain to *Nothing switched on* with Plugins & Marketplace; the button turns System map back on, the shelf pills re-enable in a rapid ratchet, Flow is clicked in the rail, and the camera pushes to the handoff framing. The background tint fades so the last frame is exactly `#101011`.
  - 0:24–0:30 — end card: mark + wordmark perform in, *Make your workbench yours.*, tagline, `Get Lantern v0.1.0` button + `github.com/marianif/lantern`, `lantern-ide.pages.dev · MIT · macOS unsigned build`.
- **Product truth:** every surface, label, stage, sidebar, crumb, scope chip, skill bar, suggestion, mode and foot text is lifted from `site/app.js` (the plugin model preview) and the composer; the only film liberties are motion (folder install, cursor, camera, theme sweep) and holding the context chip flip until the Agent shot.
- **Fonts:** SF Pro Text/Display + SF Mono via local() on macOS (matching the site's -apple-system stack); Flow canvas cream cards use the OFL Gelasio variable font, metric-compatible with Georgia, so the card headings wrap the same way in the renderer and in the browser.
- **Score + sound design (`scripts/score.py`):** original 120 BPM half-time electronic bed in D major / B minor (additive pad, FM plucks, sub bass, synthesized drums, convolution reverb; riser into the 24.0 s hit; gentle end-card resolve) and ~100 aligned UI sounds (camera whooshes, rail clicks, pill pops, card flips, the `flow-canvas/` latch, context-chip pop, the rapid re-enable ratchet, end-card impact). Raw textures generated with ElevenLabs sound effects; music generation was not available on the current plan, so the bed is hand-written.
- **Mix:** −14.0 LUFS integrated, true peak −1.2 dBFS (ffmpeg ebur128); hero cut fades the riser out over 0.55 s. Verified by measurement and hit alignment, not auditioned by ear.

## Hero handoff (site)

- `#hero-stage` is a 16:9 box (`max-width: clamp(760px, calc((100vh - 298px) * 16 / 9), 1160px)`), so the whole film — titles, WIDE workbench and caption — fits the fold at 1440×900, 1280×800 and 1024×768. Below 1021 px, or with `prefers-reduced-motion` / Save-Data, the film is skipped and the live composer renders in its normal layout.
- The live `#workbench` sits under the video at the film's handoff geometry: `left: 1.6667%`, `top: 16.8148%`, natural 1160 px width, `transform: scale(stageWidth / 1200)` (`--wb-s`, updated on resize). The video is `muted playsinline preload="auto" poster=…`; it has no loop. `#hero-live` is `inert` + `aria-hidden` while the film plays.
- `site/app.js` adds `.film-on` immediately, starts playback, and drives the handoff from a rAF `currentTime` check at 23.96 s (plus `ended`): `.film-fade` reveals the live composer underneath and fades the video (0.5 s), then `.film-on`/`.film-fade` are removed, the video pauses, and the composer becomes interactive. If autoplay is refused or the video errors, the handoff is instant.
- Film controls: `Try it now →` appears after 2.4 s bottom-right (next to `♪ Play sound`) and hands off immediately; the sound button toggles `video.muted` (autoplay stays muted).
- The live composer's initial state changed to match the film's last frame: `selectedArtifact = 'storyboard'` (Agent chips read `Context · Storyboard · Wireframe`). Shelf metrics in `site/styles.css` were compacted to the film's (shelf gap 7 / padding 8×10, list gap 5, pill gap 5 / padding 6×8) so all six pills and the hint fit at 1160 px and the handoff layout matches.
- Hero copy tightened so the film fits above the fold: h1 `clamp(38px, 4.2vw, 60px)` (two lines), eyebrow margin 12, lede margin 16, CTA/promise spacing reduced, `.hero` padding-top `clamp(22px, 2.6vw, 34px)`.
- Assets: `site/assets/demo/lantern-film-hero.mp4` (24.0 s, 1920×1080, 60 fps, CRF 27, 3.85 MB, AAC 128k, faststart), `lantern-film-poster.webp` / `.jpg` (frame at 23.9 s). Master 30 s in `media/demo/lantern-launch-30s.mp4` (6.5 MB H.264 CRF 22); the 40 s screen demo lower on the page is untouched.

## Verification

- HyperFrames: lint 0 errors / 9 warnings (local macOS fonts, hover transitions neutralised by the film reset, real-UI tiny text and short holds flagged by generic heuristics); 60 fps delivery renders in ~26 s. `check --json` adds 7 `contrast_aa_failure` findings on the app's secondary text tokens (3.79–4.07:1 on the dark ground) — inherited from the real composer palette and kept so the film matches the live handoff frame; they do not block render.
- Film contact sheets and targeted frames (0, 0.6, 1.0, 2.5, 4.4, 6.3, 8.6, 11.4, 12.3, 13.0, 15.25, 15.31, 16.55, 16.9, 17.75, 18.9, 19.95, 20.25, 21.0, 21.65, 22.5, 22.75, 23.3, 23.6, 23.9, 23.95, 24.05, 24.5, 25.4, 28.0) reviewed; flipped cards use sequential scale-Y swaps (no double exposure), sidebar/stage crossfades shortened to 0.1 s gaps, rail/pill slot widths animate, fallback state clean.
- Audio: section RMS builds −22 → −17 → −15 dBFS; peaks land within a frame of picture events (files click, latch, impact); loudness measured −14.0 LUFS / −1.2 dBFS true peak for the hero cut.
- Local Playwright (19/19): film autoplays and advances at 1440×900; live workbench rect equals expected handoff geometry (±1.5 px); inert while playing; no horizontal overflow; sound toggle unmutes; skip appears after 2.4 s and reveals an interactive composer (Flow + Storyboard + Git toggle works); natural handoff at 8× playback ends with video display none, live visible, `ended = true` at 24 s; 1280×800 / 1024×768 no overflow, film on, fold bottoms inside the viewport (WIDE 726 / 749 px, handoff 698 / 722 px); reduced-motion and 390×844 mobile skip the film and show an interactive composer; zero console/page/network errors.
- Handoff frame diff: poster frame (t = 23.9) vs live composer screenshot in the same stage — margins identical (0.34/255 mean abs), workbench area 7.3/255 (compression + raster), median 0.67; card headings wrap identically after switching the film serif to Gelasio and body text to SF Pro Text.
- Live site verified after deploy: 19/19 checks against https://lantern-ide.pages.dev (film autoplay, skip, sound, natural handoff, 1280/1024 folds, reduced motion, mobile, zero errors); page sanity check: all images and both videos load (readyState 4), tabs work, no overflow.

## Boundaries

- The film's Flow stage selects Storyboard and flips Design/Wireframe, but it never installs Spec visualizer (it stays an install pill) so the final state equals the live composer's initial state for the handoff.
- The film is illustrative product motion built from the composer's real markup and labels, not a screen recording of the Tauri app; real screenshots and the 40 s demo remain the proof below.
- The 3.85 MB hero video is the only heavy asset added; mobile, reduced-motion and Save-Data clients never play it.
