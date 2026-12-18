# Lantern — Design handoff: a local desktop IDE for understanding whole systems

**Date:** 18 Dec 2026  
**From:** product/research thread  
**To:** design team  
**Status:** conceptual brief for a from-scratch UI design. Not a spec. Do not implement product code from this document.  
**Test repository:** Story Room (`~/Developer/storyroom`, Python/FastAPI + React/TS; ~104 files, ~1,100 code-map nodes).

## 1. What we are building

Lantern is a **local desktop IDE that teaches a person to understand an entire real codebase** — architecture first, not just one flow or one line. It is a standalone app (macOS first), not a VS Code plugin, not a website, not a VS Code fork. The UI is being designed from scratch: do not carry over the existing extension UI.

The core idea: the codebase is shown as a **territory** you can understand at four zoom levels, all of the same thing:

| Zoom | Name | Question it answers | What the learner does |
|---|---|---|---|
| 1 | **Territory** (architecture) | What is this system made of, and how are the parts related? | Orients on the whole system: parts, boundaries, dependencies, entry points, state/data ownership, hotspots, dead zones, unknowns |
| 2 | **Paths** (flows) | How does work travel end to end through the system? | Traces a real flow across the territory; a flow is a zoom lens, never the home screen |
| 3 | **Proof** (stops/lines) | What does this code do, and why is it here? | Reads real code at a symbol/line with anchored context and evidence |
| 4 | **Coverage** | What have I covered, what expired, what should I look at next? | Sees a personal overlay over the whole system, not a separate product |

The product exists because, in 2026, **explaining code is free and understanding is not**. Every coding agent answers “explain this codebase” for free; what remains unbuilt is helping a human actually understand a whole system and know what they have understood. Lantern’s reason to exist is **verified, persistent understanding of the system**, not another explainer, wiki, map or chat.

**Non-goals — do not design these:** a wiki or static generated docs product; a graph dashboard or hairball explorer (the graph is the engine, not the product); a code-writing agent (the guide never edits the student’s code); PR/diff review as the job; team dashboards or surveillance; generic courses or public-repo catalogues; streaks/gamification; multimedia ingestion; vendor lock-in or hosted API keys. The app is local-first, read-only in its learning flows, with no accounts and no provider keys stored inside it.

## 2. Research context (why the UI must work this way)

The full benchmark is at `~/.local/share/opencode/files/docs/code-understanding-benchmark-2026-12.md`. The findings that should shape design decisions:

- **Explanation is a commodity.** In 2026 coding agents dominate: Stack Overflow 2026 reports 65.5% Claude Code, 58.7% Copilot, 29.5% Codex among coding-agent users; JetBrains 2026 shows 90% of professional developers using agents weekly. Every major agent ships “explain/understand this codebase” for free, with thin, unverified learning affordances.
- **The gap is comprehension.** Controlled 2026 studies: an AI-assisted group scored **15.4% lower** on a comprehension quiz with no speed gain (Shen & Tamkin, n=52); a coding agent improved task completion but **harmed comprehension** (Balepur et al., n=54, p<.002, d>.80); higher reliance reduced comprehension (Oertel et al., n=35). Only **26%** of reviewers fully understand the AI code they review (LeadDev 2026); **76%** say they generate AI code faster than they verify it, only **39%** always check (Sonar 2026); only **19.7%** delegate onboarding to an AI agent vs **72.9%** coding (Stack Overflow 2026).
- **Timing matters more than frequency.** Students who open GenAI as the first step have less confidence without AI and copy more (Aishy et al., n=80, preprint). Students under deadline do not choose “learning mode” when offered — it must be the default path, not an option.
- **What helps (context, not a mandate).** Enforced teach-back before accepting AI edits raised AI-blackout maintenance success from 23.1% to 61.5% (preprint, n=78); deliberately buggy near-miss code drove reading and repair (ICER 2026, 917 students); diverse aspect-focused explanations beat repeated generic ones by 7.7% (SIGCSE poster, 971 students); Socratic hints are contested (178-student RCT found more time and attempts, no long-term gain). Eye-tracking showed AI shifts attention away from the code and makes summaries longer without improving quality.
- **How people use tools in 2026:** 69% of young developers/students use AI for **learning/understanding concepts**, and in the switch to agents **71% use terminal or separate-app tools vs 32% editor assistants** (Cloudflight 2026, n=1,050). Practitioners in 2026 ask for “a map: entry points, where state lives, where the tests are, which dirs are dead”, and say tracing one real user flow reveals more truth than mapping the whole repo.
- **Market:** standalone code-wiki/map products consolidated or pivoted in 2026; the gap is a persistent, in-context path to **verified human understanding** of the whole system.

**Open product question (O1) — do not hard-code it.** Whether the UI should require “predict → reveal → explain-back” on every stop or level is **not decided**. Existing tour questions/teach-back mechanics remain as they are and are not a redesign mandate. Design a clean, optional slot where such a check could live later; do not make assessment the headline of this round.

## 3. What design needs to know

- **Local desktop app**, macOS-first: not a website, not a VS Code plugin or fork. The workbench chrome and layout are ours.
- **Editor is Monaco** (confirmed — not CodeMirror). Code is shown in a real editor surface (syntax highlighting, hover/definition/diagnostics available); the app and editor themes should be designed as a pair. Python and TypeScript are the first sample languages.
- **Terminal/output exists** in a collapsible bottom panel as part of the IDE base, but is **not** part of the learning flow in this round.
- **The facts come from a local code map, not from AI.** The UI must work fully with **no agent configured**; AI narration is optional, anchored to real code, and never invents structure. Unavailable, stale or unknown things must be shown honestly.
- **Desktop, keyboard + mouse first** (⌘K command palette). Design primary at **1440×900 logical**, verify at **1280×800** and **1024×640**; no mobile/touch layouts. Light and dark themes expected. All UI copy and sample data are in **English**.
- **Tone:** dense, crafted professional tool — not a consumer learning app. Sans for UI (11–13 px chrome), monospace for paths, IDs and code meta. No editorial serif in the chrome, no hero/landing-page patterns, no wizard simplification. The existing Lumen geometry can be a reference if useful; exact visual language, palette, map representation and motion are yours to propose.

## 4. The workbench shape

One workspace, no modes, no separate “learning mode” toggle. A proposed layout to challenge with design, not a pixel spec:

```
┌ Top bar: repo · branch · code map status (in sync / behind) · zoom breadcrumb · ⌘K ┐
├ Left rail ──────────┬ Centre stage (two synchronized views) ─────┬ Right: Guide / Inspector ┤
│ Toggle: System      │  Territory Overview (map + chapters)       │  card for selected object │
│         Files       │  ⇄ Monaco editor at real code span         │  anchored claims · provenance │
│ System tree:        │                                            │  "Ask about this" (scoped) │
│  system → scopes →  │                                            │                              │
│  packages → files → │                                            │                              │
│  symbols + coverage │                                            │                              │
│  & staleness badges │                                            │                              │
├─────────────────────┴────────────────────────────────────────────┴──────────────────────────────┤
│ Bottom (collapsible): Terminal · Problems · Output                                              │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- **Top bar** anchors orientation: repository, branch, **code-map freshness** (“code map · in sync” / “behind the code”), and a persistent **zoom breadcrumb** such as `System › apps/api › journey › Flow: Create a project › Stop 2`. No model/backend controls in the primary surface (settings only).
- **Left rail** has two trees, not two apps: `System` (territory hierarchy with coverage and stale dots; default) and `Files` (classic explorer). `System` makes the whole codebase feel finite and navigable.
- **Centre stage** is one scene with two synchronized views. On repo open it shows the **Territory Overview**. Clicking evidence, a dependency, an annotation or a symbol flips to the **Monaco editor** at the exact span, keeping the breadcrumb and a "back to map" affordance. From code you can return to the map in one action.
- **Right inspector** is contextual to the selected object and zoom level: component card, flow step, stop explanation, or coverage suggestion. It is **not** a free-floating chat sidebar. “Ask about this” is a scoped prompt attached to the selection. Every claim exposes **provenance**: `graph` (direct Trail node/edge), `derived` (deterministic rule), `narrated` (AI text with anchors) — with an affordance to show the evidence in the editor. If narration has no anchor, it must not appear.
- **Coverage** is an **overlay** on the map/tree (and a lightweight “what next” card), not a fifth section or a separate product.
- **Navigation model:** coherent zoom across `Territory → Component/boundary → Flow → Stop/Proof`; the user always knows where they are in the whole. The system map is never a hairball: prefer structured, layered/grouped representation (parts, boundaries, grouped dependencies, entry points, hotspot emphasis) with readable labels over force-directed node mess.

## 5. The flow we want designed

**0. Open a repository.** The app checks/syncs its local code map (if behind, say so honestly, never fake facts) and lands directly on the **Territory Overview**. No “Choose a path” landing, no setup wizard.

**1. Territory Overview — the home (M1).** Answer “what is this system?”: parts and boundaries, entry points, where state/data lives, major dependencies/hotspots, dead zones/candidates, unknowns. Include a short chapterized orientation (one concept per chapter; “picture → plain words → code”) rendered natively for structural facts and anchored narration for prose. The learner can stay at surface level or click any part to zoom.

**2. Component / boundary zoom.** For the selected part: what is inside/outside, inbound/outbound dependencies, files and symbols, entry points, ownership of state, invariants, history/why where available, representative flows. “Show evidence” jumps to real code. Unknowns are shown as unknowns.

**3. Path (flow) zoom.** From a part or entry point, open a representative end-to-end flow: its steps plotted across the territory, which boundaries it crosses, where it starts and ends. A flow is an itinerary over the map, not a separate course.

**4. Stop / Proof.** Monaco opens the real code span (highlight the range, not just the line); inspector shows anchored explanation, callers/callees/role in the flow, evidence. Existing tour questions/teach-back remain available as presentational patterns only; O1 decides whether they become mandatory across levels. No repair/write tasks in this design round.

**5. Coverage overlay (M2).** On the map and tree: what is covered/seen, what is stale (code/graph changed since), what is still uncovered, and “next best thing to understand”. Lightweight “covered” definition for now (visited/toured/existing checks); “demonstrated” is deferred to O1. No streaks, points, leaderboards, or team surveillance.

**6. Later second door (do not design now, leave room):** change entry — “the agent or a PR changed these files: here is what of the system you need to understand.”

## 6. Screens and states to design in this round

**P0 — core prototype**
1. **Territory Overview** (default landing): map + chapter/overview content + inspector; light/dark.
2. **Component zoom**: selected part highlighted in context, boundary/dependency view, component inspector.
3. **Flow zoom**: flow path across map with step list/rail, current step, inspector.
4. **Stop/Proof**: Monaco code stage at real span + anchored inspector + evidence/provenance affordances.
5. **Coverage overlay**: coverage/staleness states on map and tree, “what to revisit/next” card.
6. **Synchronized navigation**: map ↔ component ↔ flow ↔ code ↔ map prototype with breadcrumb continuity and focus/keyboard behavior.

**P1 — essential states**
- Code map: syncing, behind the code, missing/unavailable, error — never invent structure.
- Agent absent/off: deterministic overview and map still work; narration slots explain subtly that local guidance is unavailable; settings path to connect a local agent.
- Narration streaming / failed / anchor-missing (discard or show as unavailable, never unanchored prose).
- Stale claims after code change; stale coverage badges.
- Long repository names, long paths/titles (wrap, no hidden critical info), deep hierarchy, large repo with many parts.
- Keyboard-only navigation, visible focus, reduced motion, contrast in light/dark, accessible map alternative (tree/list view).
- Minimal command palette (⌘K) as the power-user entry.

**Sample content:** use realistic Story Room data so designs feel real: parts like `apps/api/storyroom_api/journey` (routes, store), `apps/web` (screens, journey, api, ui), `packages/binder`, `packages/operators`, `scripts`, `tests`. Tests and scripts are noise for a learner: they should be de-emphasized or clearly labelled, not dominate the map. All copy and sample data in English.

## 7. Design deliverables and success criteria

**Deliverables**
- An interactive, self-contained HTML/CSS/JS prototype (or equivalent design file + clickable prototype) covering the P0 flow and P1 key states at 1440×900, checked at 1280×800 and 1024×640, light + dark.
- A short design rationale: core metaphor and map visual language, layout system, zoom/transition model.
- A token sheet: typography scale, spacing, radii, elevation/borders, color roles for light/dark, iconography, focus/hover/selected/stale/coverage treatments. Monaco theme pairing.
- Copy table with every English label/microcopy and states (loading, empty, behind, stale, no agent, error).
- Interaction spec: keyboard/focus, motion (and reduced-motion), map ↔ tree ↔ editor sync, “show evidence” behavior.
- Explicit list of what was not designed or remains open.

**Success criteria**
- In under 30 seconds a new viewer can say what Lantern is and what the current system is made of.
- The map reads as a structured territory, not a node hairball or a card dashboard.
- Every claim on screen has visible provenance or is absent.
- A learner always knows where they are in the whole while reading a line of code.
- No “learning mode” toggle, no chat-first layout, no dark-pattern gamification, no fiction when the graph/agent is unavailable.
- It feels like a beautiful, crafted professional tool — not a bootcamp landing page.

## 8. Decided vs open

**Already decided:** local desktop app, macOS-first, no web; not a VS Code plugin/fork; **Monaco** editor (the desktop app shell and stack are decided separately — not part of this brief); UI copy in English; whole-system territory/paths/proof/coverage model; architecture-first and map as home; read-only learning flows, guide never edits code; local-first, no accounts/keys; app works without an agent; agent only narrates from anchored graph facts; no chat-first, no wiki, no graph-hairball dashboard, no team surveillance, no streaks/gamification; O1 assessment not mandated; new UI from scratch (old plugin UI is not a reference).

**Open / proposed to owner or to design:** exact visual language, palette, typography and whether any Lumen DNA survives; map visualization technique; map/editor split and motion; how chapterized overview is composed; how coverage/staleness is encoded; iconography; naming of zoom levels and microcopy; final M1/M2 MVP scope (proposed: M1 territory model + read-only Territory Overview first, M2 coverage overlay next); where the new desktop shell lives and its name.

**Context links (for the full evidence):** benchmark document at `~/.local/share/opencode/files/docs/code-understanding-benchmark-2026-12.md`; current Lantern repo at `~/Developer/lantern` (UI is being redesigned separately; do not assume existing VS Code components).