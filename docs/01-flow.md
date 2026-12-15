# 01 — Flow

> **Answers:** who does what, in which order, with which states and errors.
> **Does not answer:** product scope (`PRODUCT.md`), data shapes (`docs/02-model.md`), layouts (`docs/03-editor.md`), agent contracts (`docs/04-agent.md`).
> **Backed by:** `docs/02-model.md` for the entities named here; the tab copy is in `docs/03-editor.md`.

## Actors

- **Student** — one person, VS Code open on the repository.
- **Waymark tab** — the dedicated editor tab (webview) plus the extension host behind it.
- **Trail** — local CLI and graph, the engine.
- **OpenCode** — local CLI/agent configured by the student.

## Tab states

```
checking ──► indexing (optional) ──► proposing ──► choosing ──► generating ──► touring ──► asking
   │              │                      │                         │              │
   └── error ◄────┴──────────────────────┴─────────────────────────┴──────────────┘ (recover actions)
```

- `checking`: resolve the repo root, run `trail status`, load the graph.
- `indexing`: the student asked to run `trail build`; on success back to `checking`.
- `proposing`: build the graph context and call the agent for flow proposals.
- `choosing`: show proposals, free-text goal and recent tours.
- `generating`: the agent plans a tour for the chosen flow or goal; validation and enrichment.
- `touring`: timeline + code pane + guide pane.
- `asking`: an ask is streaming in the guide pane. It is a substate of `touring`: the rest of the tab stays usable, a second concurrent ask is disabled.
- `error`: a recoverable surface with one primary action (see Errors).

One tab per workspace folder. Running `Waymark: Apri guida` again reveals the existing tab.

## F0 — Open the guide

1. The student runs **`Waymark: Apri guida`** from the command palette. The tab opens in the active editor column.
2. No workspace folder → error surface `Apri una cartella di progetto per usare Waymark.`
3. Repo root = the workspace folder. In a multi-root workspace, a Quick Pick lists the folders (those containing `.trail` first).
4. Waymark resolves `trail` (setting `waymark.trailPath`, else login-shell PATH) and runs `trail status <root> --json`.
   - No graph → `graph-missing` surface with primary action `Costruisci con Trail`. It runs `trail build <root>` showing `Costruisco la mappa del codice…`; on success continue to step 5, on failure show `build-failed`.
   - Graph present → step 5.
5. Enter `proposing` (F1).

## F1 — Choose a flow

1. In `proposing`, the extension reads a cached proposal set if the graph stamp matches; otherwise it builds the proposal context and calls the agent (`docs/04-agent.md`).
2. Ready → `choosing`:
   - heading `Scegli un percorso`;
   - 3–5 flow cards (title, goal one-liner, `Parte da <file>`);
   - `Rigenera` (ignores cache);
   - free-text field `Oppure descrivi cosa vuoi capire…` with placeholder `Es. Come viene salvata una spesa?` and button `Genera percorso`;
   - a `Riprendi` section when recent tours exist for this repo (tour title, `Tappa i di n`, `Continua`).
3. Clicking a card → F2 with `goalSource: "proposal"`.
4. Submitting free text → F2 with `goalSource: "student"`; the agent builds the tour from that goal directly (no proposal cards).
5. Clicking a recent tour → `touring` at its saved stop (F6).
6. No usable proposals after the repair retry → error surface `L'agente non ha prodotto percorsi validi.` actions `Riprova`, `Descrivi tu un obiettivo`.

## F2 — Generate the tour

1. Enter `generating` (`Costruisco il percorso…`, chosen flow title, `Annulla`).
2. The extension builds the bounded graph slice for the flow or goal, calls the agent for a tour draft, validates and enriches it (`docs/02-model.md`, `docs/04-agent.md`).
3. On success: persist the tour, set it as current, enter `touring` at stop 0.
4. Invalid draft: one repair retry; still invalid → `tour-invalid` surface with `Riprova`, `Scegli un altro flusso`.
5. `Annulla` aborts the process and returns to `choosing` (or to `touring` if a tour was already open).

## F3 — Walk the tour

1. Header shows the tour title, `Tappa {i} di {n}`, `Scegli altro flusso`.
2. Timeline shows stops 1..n. Clicking a stop jumps directly to it (no question gate on a direct jump); progress marks visited stops. `Indietro` / `Avanti` (and Alt+Left / Alt+Right when the tab has focus) move one stop.
3. Code pane shows the current stop's symbol source at its real file lines, read-only, with line numbers and the span highlighted:
   - default window: 8 lines before and 8 lines after the symbol span, clamped to the file; omitted regions appear as a thin `⋯` row;
   - `Mostra più contesto` expands to the whole file (still read-only); `Mostra meno contesto` collapses;
   - `Apri nel file` opens the native editor with the span range selected and focused; the Waymark tab stays open.
4. Guide pane shows:
   - `Perché siamo qui`: stop title + `why`;
   - `Da dove arriviamo`: relation badge + previous stop title (a link to that stop), or `Inizio del percorso` on stop 1; when the relation is `conceptual`, the `jumpNote`;
   - `Chi lo chiama` and `Cosa chiama`: neighbor lists derived from the graph. A neighbor that is a stop of this tour jumps to it; any other neighbor opens in the native editor at its span. Lists show up to 6 items, the rest behind `e altri {n}`.
5. Moving forward from stop `i` to stop `i+1` with `Avanti`:
   - If stop `i` has an unanswered `question`: show the question block in the guide pane (`Dove andiamo adesso?`, one button per option, `Salta la domanda`).
     - Clicking an option records the answer and reveals `Giusto` or `Non proprio`, marks the correct option, shows the explanation and a `Continua` button. `Continua` advances to stop `i+1`.
     - `Salta la domanda` advances immediately without feedback; the question counts as skipped.
   - Otherwise advance immediately.
   - Answers and skips are stored in `TourProgress.answers` (`docs/02-model.md`).
6. On the last stop the forward button reads `Fine percorso` and goes to F5. There is no question on the last stop.
7. Current stop, visited stops and answers are persisted per tour after every change.

## F4 — Ask about the current stop

1. The guide pane always shows the ask composer (`Chiedi a OpenCode…`, button `Invia`). While streaming the button becomes `Ferma`; a second ask is disabled until the first ends or is stopped.
2. Request context: tour title and goal, stop list titles, current stop details, full source excerpt of the current symbol (capped, `docs/04-agent.md`), relation and neighbors, the student's question. The request continues the OpenCode session stored on the tour; if the session cannot be resumed, a new one is started.
3. The answer streams as sanitized Markdown into the conversation area, anchored to the stop it was asked on. `path:line` references in the answer become links that open the native editor at that position.
4. Messages stay in memory for the tab session (not persisted). Switching stop changes the anchor for new messages; old messages keep the stop title they were asked on.
5. Error or timeout → inline message `OpenCode non risponde.` with `Riprova`; the tour and its progress stay intact.

## F5 — Finish

`Percorso completato` with tour title and stop count; actions:

- `Ricomincia` → stop 0, same tour; `currentStop` reset to 0, `visited` and `answers` cleared so the student can replay.
- `Scegli un altro flusso` → F1.
- `Apri l'ultimo file` → native editor at the last stop span.

## F6 — Reopen, staleness, changes

1. Running `Waymark: Apri guida` again reveals the existing tab. If a current tour exists for the repo, the tab restores it at its saved stop.
2. On entering `touring`, the extension compares the tour's `graphStamp` with the current graph stamp and checks that each stored stop still resolves to a node whose `path` exists and whose `span` is within the file:
   - mismatch or missing span → non-blocking banner `Il codice è cambiato dopo la generazione del percorso.` with `Rigenera percorso` and `Ignora`;
   - `Rigenera percorso` re-runs F2 for the same title/goal and replaces the current tour on success;
   - `Ignora` hides the banner for this tab session; stops keep showing the stored spans.
3. `Scegli altro flusso` returns to `choosing`; cached proposals are reused only if the graph stamp is unchanged.

## Errors

One row per failure class (`docs/04-agent.md` lists the classes). Copy is Italian because the student reads it.

| Class | Message | Actions |
|---|---|---|
| no workspace | `Apri una cartella di progetto per usare Waymark.` | — |
| `trail-missing` | `Trail non è installato o non è nel PATH.` | `Apri impostazioni` (`waymark.trailPath`) |
| `graph-missing` | `Trail non trova la mappa del codice.` | `Costruisci con Trail` |
| `build-failed` | `Trail non è riuscito a costruire la mappa.` + short stderr summary | `Riprova` |
| `opencode-missing` | `OpenCode non è installato o non è nel PATH.` | `Apri impostazioni` (`waymark.opencodePath`) |
| `agent-timeout` | `OpenCode non ha risposto in tempo.` | `Riprova` |
| `agent-nonjson` | `La risposta dell'agente non è valida.` | `Riprova` |
| `tour-invalid` | `Il percorso non è valido: alcune tappe non esistono nel codice.` | `Riprova`, `Scegli un altro flusso` |
| `no-proposals` | `L'agente non ha prodotto percorsi validi.` | `Riprova`, `Descrivi tu un obiettivo` |
| stale tour | banner `Il codice è cambiato dopo la generazione del percorso.` | `Rigenera percorso`, `Ignora` |
| `unsupported-graph-layout` | `Questa versione di Trail non è supportata (testata con 0.30.5).` | `Apri impostazioni` |