---
title: "Agent reading entry & generation: streamed ACP run, model picker, StrictMode pitfalls"
author: Federica
date: 2026-12-22
branch: main
id: l-786800a5
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/acp.rs
  - app/scripts/dev-bridge.ts
---

Agent reading entry & generation (spec 0036): opening a repo with no stored reading opens a full-window reading layer (ReadingFlowLayer) at 'choice' over the workbench; stored readings (fresh or stale) skip the gate. App state readingFlow { id, stage: 'choice'|'setup', gateEntry } | null; openRepository awaits readingStoreGet/loadReadingRecord before setPhase('workbench') and opens the gate when there is no record. Generation is no longer the one-shot agentAsk: new Tauri commands reading_models / reading_run_start / reading_run_poll / reading_run_cancel (acp.rs ReadingRunManager, one dedicated read-only ACP child per run; reader thread translates thought/message/tool/permission updates into events; worker applies the chosen model via session/set_config_option (fails 'Could not select <model>'), then plan mode, waits for the prompt with 150ms cancel polling; cancel sends session/cancel + kills the child; finish_reading_run never overwrites cancelled). Events are polled with a cursor (reading_run_poll(run_id, since), 160ms) instead of a new Tauri event channel so dev-bridge parity is simple (readingModelsDev/readingRunStartDev/readingRunPollDev/readingRunCancelDev mirror it). Frontend model/readingRun.ts is pure: buildReadingTimeline folds events (coalesce thoughts, upsert tools by toolCallId, permission rows, writing blocks), buildReadingPhases drives the five-phase rail, digestSummaryLine/readingModelChoices/readingModelDisplay/readingResultFacts/formatElapsed/displayReadingPath; 14 tests. React StrictMode pitfalls: a layer mounting directly at setup must still fetch models (modelRequestedRef false + effect on stage==='setup'); do NOT increment the model request id in the mount cleanup (StrictMode's double effect invalidates the in-flight request and leaves the picker on 'Loading models' forever) — guard late results with mountRef + request id, and treat modelsInfo null && !error as loading in the button/Start disabled logic. Layer state: seqRef invalidates stale polls/start after Stop/Change model/unmount; stopRun checks stageRef/savingRef (not closure state) because the poll loop can call it from an older render; save failure is a runtime failure; Stop is hidden while saving. hasPreviousReading chooses the wording and close link ('Explore with code-map facts →' vs 'Back to Overview →'). Smoke: fake ACP script streams reading updates from a daemon thread with delays and supports fake-reading-mode.txt values slow/invalid/fail; a second Vite server needs --bypass-lock for the agent-off scenario; 174 Playwright checks on the fixture clone.
