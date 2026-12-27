# Lume — design study (static)

> **Shipped:** this study became the real plugin **`plugins/lume` 0.1.0** (specs `0087` and `0088`, verified 27 Dec 2026). The prototypes below stay as the design reference; real-plugin deviations are recorded in the two specs (deterministic IAM probe, no mock dock replies, two-column At the table down to 600 px, one review card per bridge card).

Design-only HTML for **Lume**, the learning-paths plugin (specs `0087` and `0088`). Lume teaches a practice in 2–3 hour paths that mix short theory with hands-on work: a curated library (DevOps first, a language to prove the standard), an Agent-authored custom path in the same format, deterministic checks, guided local labs and an advisory examiner. No code execution, no gamification.

The interview fixed the constraints: **Lantern's visual identity with inherited tokens**, a **Codecademy-like skeleton** (path syllabus → lesson steps → guidance beside a workbench), a warm **Mentor** voice with a user-selectable tone, and two audiences (a student, or an experienced developer learning something new).

**Status: A · Aula is the chosen direction (27 Dec 2026).** B and C stay as comparison studies. On top of A, `A-calibration.html` adds **Calibration & At the table** — after a first pass that was too crowded and flat, it was rebuilt as a calmer v2: one job per screen, one primary action, no forced split. None of this is shipped plugin code.

Open `index.html` for the review page (notes in Italian; the mock UI copy stays in English), or the prototypes directly:

| File | Role |
| --- | --- |
| `A-aula.html` | **A · Aula — chosen direction.** Split Codecademy layout for lessons: a guidance column (320–336 px) with progress, step text and Back/Check/Continue; the workbench on the right changes with the lab kind. Library carries the Calibration & At the table entry; the native sidebar has a Profile row. |
| `A-calibration.html` | **A+ — Calibration & At the table, v2 on A.** Lands on the full-page Profile. Pill: Library · Calibrate · Profile · At the table. The study starts with sidebar and dock collapsed (both remain top-bar toggles) so the new screens get the full stage; the dock opens itself when the interviewer or sparring partner is invoked. |
| `B-manuale.html` | **B · Manuale — comparison study.** The lesson reads as one well-set page (~740 px measure) with a sticky progress header and numbered steps; every lab is a practice plate inside the page. |
| `C-officina.html` | **C · Officina — comparison study.** The artifact workbench takes the screen; a 300 px brief collapses to a 44 px spine, and checks/results live in a bottom drawer. |
| `index.html` | Review page (Italian): A marked as chosen, the three directions, the Calibration & At the table section with screenshots, locked decisions, what is shared, how to try it, gallery, scope notes. |
| `lume.css` | Lantern tokens copied from `app/src/styles.css` (dark + light), shell, review page, all three variant layouts, Calibration v2 styles. Container queries adapt lessons and the table to the stage width when sidebar or dock is toggled. |
| `lume-data.js` | Sample data for A/B/C: two curated paths, the full 9-step Dockerfile lesson, a 5-step Rust ownership lesson, two review cards. |
| `lume-calibration-data.js` | Sample data for A+: profile seed, role/stack/domain chips, five words with levels and targets, the IAM-role probe, the bridge card (why, YAML example, service-account visual, pushback scenario with three turns/evidence/debrief, more tables). |
| `lume.js` | In-memory runtime: shell, stage renderers per variant, lab checks, progress, review, dock skills/attachments, generate-path modal, theme, study pill; A+ adds the Profile page, Calibration wizard, bridge runner and the full-stage table scene. |
| `previews/*.jpg` | 1440×900 screenshots for the review page: `a`, `a-library`, `a-path`, `b`, `b-lab`, `b-library`, `b-path`, `c`, `c-library`, `c-path`, and A+ `a-profile`, `a-calibrary`, `a-calibrate`, `a-probe`, `a-table`, `a-table-debrief`, `a-table-live`. |
| `README.md` | This file. |

## Chosen direction — A · Aula

- **Shape (lessons):** guide column left, workbench right. Guide holds breadcrumb, segments, kind chip, step title, body, _Ask the tutor_ and a Back / Check / Continue footer. Workbench changes with the kind: code cards and layer-cache visual, options, inline fill blanks, Parsons line pile, Dockerfile editor + six static checks, guided local lab, writing pad + rubric.
- **Shell:** top bar with `Workbench | Agent` on the right (Workbench active), sidebar toggle, repo pill, breadcrumb, dock toggle, theme toggle (dark/light, persisted), settings icon. Native sidebar mimics `surface.setPanel`: active path lessons + minutes, `Library`, `Review` due count, `Profile` row (links to the A-calibration study in `A-aula.html`; live inside it).
- **Shared flows (A/B/C):** Library (two curated paths, progress, content-language select, Generate a path modal → `track-author` brief, Calibration entry), path page (why, when not, outcomes, syllabus), DevOps lesson in 9 steps, Rust ownership lesson, Review (reveal, Got it / Missed it, honest empty state), dock (`Lume chat`, skills `tutor` / `examiner` / `track-author`, context chips, sample-marked replies), study pill outside the app.

## A+ — Calibration & At the table (v2)

After the first pass was critiqued as “affollato e tutto sullo stesso piano”, the screens were split by job and hierarchy tightened: **Profile = one page**, **Calibration = a wizard**, **At the table = the whole stage**. The lesson split of A stays where it works (bridge card intro/theory/done).

- **Profile · Where you stand (full page, single column, max ~780 px):** top row `← Library` and `Re-calibrate`; identity line (role · stack) and the goal quote; then **one primary CTA** — the Next step block: *Service accounts, conversation-ready*, `8 min · bridge card before Lesson 5 · target Explain`, one paragraph, blue **Start the 8-min card** + text link **Skip to the call →**. Under a hairline: **Also worth knowing** — `IAM role · Shaky · misconception` with a short explanation and a secondary **Fix in 4 min** (stub toast); then a single **Solid** line — Ingress · Explain, CI runner · Use, Image layer · Explain — and one quiet note (“a snapshot, not a grade”). No counts chips, no gap cards wall, no Terraform state, no duplicate adjusted-path card.
- **Calibration (full-page wizard, ~700 px):** top `← Profile` + `Step 1 of 3`, three thin segments, one title and one short lede, then content, then a footer with one blue button (Back appears from step 2). Step 1: role, stack, work domains chips and the goal field. Step 2: five words as hairline rows (term + context + `goal: Explain`); a five-stop segmented picker `Never · Recognize · Explain · Use · Decide` on the right; one short legend at the bottom; no target chips. Step 3: IAM-role probe in a writing pad; **Check with the interviewer** attaches context (skill `interviewer`) and the dock opens automatically with a sample reply calling out the misconception; the bench shows `Misconception · shaky`, the primary turns into **See your map →**; **Skip the check and see the map** stays as a text link. Finishing returns to Profile with the edited goal.
- **Bridge card (8 min):** Profile → **Start the 8-min card** opens the bridge runner in A's split (sidebar/dock still collapsed): Why (use cases / when not worth it) → Mental model (_A name for the machine_, highlighted YAML, two-identity visual) → At the table → Done (takeaways, trap, “Review scheduled · Tomorrow · 3 cards”, Back to profile / Open review). The step 3 crumb still reads `Profile · Bridge card · Step 3 of 4`.
- **At the table (full-stage scene, ~1040 px):** no split. Header: `← Profile`, `Bridge card · Step 3 of 4`, right `Turn 1 of 3` (or `Debrief`). Title block: eyebrow `At the table · Vendor call · 4 min`, title _The “your defect” call_, role line. Two-column body: **left** the transcript + reply block; **right** a sticky **Evidence** panel (three facts with source lines) that is always visible, never a toggle. Reply options are short one-liners; **Send reply** sits right under the list next to a quiet hint. After sending, the turn is appended with a compact inline coach note (✓ strong / • ok / ⚠ weak), the transcript re-renders and scrolls to the new turn. After turn 3, the reply block is replaced by a compact **Debrief** (what you did well, say it sooner, ground truth, three fact chips to keep for Review, blue **Continue** → Done, secondary **Play it live with the sparring partner**), the table auto-scrolls to it, Evidence stays; below it the other tables in the library (_Works on my machine_, _Just whitelist *_, _It’s a P1, drop everything_). Live switches the dock to `sparring` with the scenario context and a sample in-character opening; replying returns a sample vendor line. The no-split table keeps two columns with the dock open at 1440.
- **Library on A+:** Calibration card on top with `3 solid · 1 conversation gap · 1 to check first`, **Open profile** and **Re-calibrate**; DevOps path marked “Adjusted for you”; path page shows the blue “Adjusted for you” banner. Review has 3 due cards including the kept service-account fact. Sidebar (when opened) lists the bridge item before lesson 05 and Profile.
- **Prototype honesty:** the Profile seed is sample data; role/stack/domain edits, the goal, word levels and counts are live in state where computed, while the Profile copy and rows are the seeded example (the QA switches a level and switches it back). “Fix in 4 min” is a study stub with an honest toast. The path `.lantern/lume/profile.json` is illustrative.

## Try it

Any static server works; no build step, no external fonts or scripts.

```sh
cd design/lume
python3 -m http.server 5411
# http://127.0.0.1:5411/index.html
# http://127.0.0.1:5411/A-aula.html          (chosen direction)
# http://127.0.0.1:5411/A-calibration.html   (Calibration & At the table on A, v2)
# http://127.0.0.1:5411/B-manuale.html       (comparison)
# http://127.0.0.1:5411/C-officina.html      (comparison)
```

The review server from the session serves this folder on `http://127.0.0.1:5411/`. Reloading resets the in-memory demo state; the theme preference stays. The study pill sits **below** the 100dvh app (the app is 38 px shorter) so it never covers product UI. In `A-calibration.html`, sidebar and dock start collapsed to show the intended roomy composition; both are toggles in the top bar (in Lantern they are the user’s toggles, not plugin-controlled).

## Verification

- `node --check` clean on `lume.js`, `lume-data.js`, `lume-calibration-data.js`.
- Playwright (Chromium, 1440×900, dark + light):
  - **A/B/C regression: 76/76 checks pass**, zero page errors, console errors or failed responses. Covers all lab kinds, both paths, review, generate modal, language switch, sidebar/dock toggles, theme, reset, layout sanity at 1280×800 and 1024×768.
  - **A-calibration v2: 49/49 checks pass**, zero errors. Covers: Profile default (sidebar/dock collapsed, full-width stage, one primary CTA, copy, IAM row, solid line, stub toast); Start 8-min card → bridge split intro → theory (YAML + visual) → full-stage table (no split, Evidence beside transcript, 3 facts, short options, Send in the reply block); all three turns with inline coach notes, auto-scroll to the new turn, debrief replaces reply block, facts + more tables, actions in view after auto-scroll; live sparring opens dock + context + sample reply at two columns; Continue → back to table/dock; Done → Back to profile; Skip to the call → turn 1 → crumb to Profile; Calibration wizard (full page, 8 seeded chips + toggle, goal edit, 5 words × 5 levels, picker edit, probe → dock opener + reply + misconception + primary swap, finish → Profile with edited goal + toast); Library card counts (3 / 1 / 1) and adjusted path; sidebar toggle, Review 3 cards, sidebar bridge resume; light theme profile + table; 1280×800 and 1024×768 no-overflow, pill and two-column table checks.
- Index page: all previews load (including `a-table-live`), proposal cards and A-calibration links resolve, theme toggle works, no console errors.
- **Not verified:** real provider turns (`interviewer`, `sparring`, `examiner`, `track-author` all use sample replies), real plugin iframe/CSP/host theme payload (spec 0087 T1), persistence across reloads, screen-reader audit beyond semantic buttons/labels/aria attributes.

## Scope and truth

- **Design study only:** no files under `app/`, `plugins/` or docs were changed. Project files touched are `specs/0087-lume-learning-plugin.md` (draft, updated with A chosen + 0088 hooks) and `specs/README.md` (0087 row updated; pending rows 0088, Lantern themes, Lume runner, Lume catalogue).
- **Tokens are mirrored, not connected:** `lume.css` copies the dark and light token values from `app/src/styles.css`. In the real plugin they arrive from the host through the theme payload added in spec 0087 T1 (`init` + theme-change event); user-selectable Lantern themes are a separate pending slice and flow through the same payload.
- **Sample data only:** tracks, lesson copy, answers, checks, review cards, profile data, evidence and dock replies live in memory in `lume-data.js` / `lume-calibration-data.js` / `lume.js`; nothing is written to disk and no network request is made. Real `connect-src 'none'` and bundled-asset limits are plugin-build concerns.
- **Prototype affordances:** the study pill is outside the app; every canned dock message is tagged `sample`; stubs show an honest toast; study samples exclude Terraform state to keep the Profile to one gap + one check first.
- **Generality:** the vendor “your defect” call is one At the table scenario beside _Works on my machine_, _Just whitelist *_ and _It’s a P1, drop everything_; Calibration, levels, targets and bridge cards are domain-agnostic — the service-account case is an example, not Lume’s identity. Code execution and container labs are out of scope; the guided lab is the local option. UI copy is English; `index.html` is Italian for the review. No gamification anywhere.
- **After the pick:** spec 0087 T0 records A chosen and this Calibration design; the next slice is pending `0088-lume-calibration-and-at-the-table` (profile declaration, probes, gap map, adjusted path with bridge cards, `pushback` lab kind, live `sparring`). Implementation starts from T1 of 0087 — not before.