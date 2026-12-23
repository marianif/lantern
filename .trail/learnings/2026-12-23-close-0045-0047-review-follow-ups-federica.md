---
title: "Close 0045-0047 review follow-ups: checkpoint lifecycle, session cleanup and race guards (spec 0048)"
author: Federica
date: 2026-12-23
branch: main
id: l-4404d113
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/acp.rs
  - app/src-tauri/src/vcs.rs
  - app/src/components/ReadingFlowLayer.tsx
  - app/src/components/AgentPanel.tsx
  - app/src/App.tsx
  - docs/02-model.md
---

Review follow-ups spec 0048 from parallel code review of 0045-0047. ReadingFlowLayer: unmount cleanup writes checkpoint only if stageRef.current !== 'ready'; persistValidated success clears digestRef/answerTextRef/basePartialRef; buildCheckpointRecord clips text to 120000 chars; beginRun resume uses selectedModel ?? cp.model (no setSelectedModel snap-back); renderFailed hides #rf-change-model when saveFailure && canSaveAgain. acp.rs: agent_ask sessions.retain closes expired/dead AskSession before dropping; complete_reading_run(state,text,model,usage) claims result/status Done under state lock inside reading_worker before returning Completed; finish_reading_run returns unless status Running; ReadingRunManager adds start_gate Mutex held across start() cancel-existing/pick-session/insert; prune_sessions closes dead reading sessions. vcs.rs cache key includes ctime + ctime_nsec on unix (MetadataExt) so same-size/chmod edits invalidate. AgentPanel: flush filters queued events by current sessionIdRef (drops if none); clearPendingEvents cancels timer/queue in init effect, startNewSession, clearSession. App.tsx: changeNarrateInFlightRef guards narrateChanges double-fire, reset in fingerprint effect success/catch and openRepository; dock prefs pagehide flush via dockPrefsRef. Tests: new reading-resilience check successful reading does not resurrect checkpoint on unmount -> 38/38; cache-smoke 12/12; perf-smoke 6/6; legacy reading-smoke fixed stale expectations by subagent (filter checkpoint-*.json in readingFiles, /Read/i, 5212 nonexistent binary) -> 174/174; tsc clean; Vitest 155/155; cargo 44 passed 2 ignored; build JS 725.47kB gzip 203.42, CSS 217.07 gzip 33.50; Tauri debug 42.05MiB release 16.19MiB; smoke 1094ms RSS 92.6MB. Legacy reading-smoke helper gotchas: run 5210 fake + 5212 nonexistent binary together after killing others (vite command-lock); readingFiles must exclude checkpoint-*.json; sentence-case Read.
