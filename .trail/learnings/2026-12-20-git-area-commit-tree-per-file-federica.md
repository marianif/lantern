---
title: "Git area: commit tree, per-file commit diffs and merge/rename git flags"
author: Federica
date: 2026-12-20
branch: main
id: l-90b5f308
scope: repo
status: active
src: agent
touches:
  - app/src-tauri/src/vcs.rs
  - app/scripts/dev-bridge.ts
---

Git area in the shell (spec 0033): commit history uses `git log --branches --tags HEAD --topo-order --diff-merges=first-parent -n40 --name-only` with `%P` parents and `%D` refs; `--diff-merges=first-parent` is the way to populate merge commit file lists without restricting traversal (do NOT pass --first-parent to log). Detail uses `git show --numstat/--name-status -M -m --first-parent -z`; the `-z` NUL format is required for rename paths. `git show --format= --no-color <merge>` returns a combined diff (empty when no conflict resolution), so per-file diffs pass `-m --first-parent`, and rename diffs need BOTH old and new paths as pathspecs for `-M` to emit the rename. `CommitDetail` no longer carries a combined diff; `read_commit_file_diff(repoPath, hash, path, oldPath)` fetches one file patch (cached in App up to 200 entries with sequence guards). Dev bridge and Tauri payloads use camelCase `repoPath`/`oldPath`. On the frontend, Git replaces Change entry in the rail: GitSidebar tabs Changes/Commits/Decisions; CommitView is a two-pane files+diff split using a stage container query (stacks below 560px); commit graph lanes live in model/commitGraph.ts (buildCommitGraph/describeCommitRef). History & why overview cards are retired; DecisionView/DecisionInspector remain in HistoryViews.tsx.
