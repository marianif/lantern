import { useEffect, useRef, useState } from 'react';
import type { AgentConversationMeta, AgentHistoryIndex, RecentRepo } from '../types';
import {
  agentDeleteSession,
  agentHistoryDelete,
  agentHistoryGet,
  agentHistoryList,
  agentHistorySave,
  agentHistorySetActive,
  resolveAgentFolder,
} from '../api/bridge';
import { agentHistoryScope } from '../model/agent';
import { errorMessage } from '../model/state';
import {
  AGENT_WORKSPACE_LEGACY_KEY,
  AGENT_WORKSPACE_STORAGE_KEY,
  UNDO_DELETE_MS,
  buildWorkspaceFolders,
  emptyWorkspaceState,
  folderDisplayName,
  mergeVisibleOrder,
  migrateLegacyWorkspaceState,
  moveByOffset,
  moveInList,
  orderedActiveThreads,
  parseWorkspaceState,
  partitionWorkspaceThreads,
  pinnedThreads,
  recentThreads,
  renameThread,
  serializeWorkspaceState,
  setArchived,
  setPinned,
  threadDisplayTitle,
  toConversationMeta,
  workspaceStateKey,
  workspaceThreadKey,
  type AgentThreadSort,
  type AgentWorkspaceActive,
  type AgentWorkspaceApi,
  type AgentWorkspaceFilter,
  type AgentWorkspaceFolder,
  type AgentWorkspaceMeta,
  type AgentWorkspaceSnapshot,
  type AgentWorkspaceState,
  type AgentWorkspaceThread,
  type AgentWorkspaceTarget,
} from '../model/agentWorkspace';

export interface UseAgentWorkspaceOptions {
  enabled: boolean;
  workbenchRepo: { path: string; name: string; branch: string | null } | null;
  recentRepos: RecentRepo[];
  providerId: string | null;
  providerName: string;
  ready: boolean;
  panelSnapshot: AgentWorkspaceSnapshot | null;
  apiRef: { current: AgentWorkspaceApi | null };
}

export interface AgentWorkspaceSelection {
  /** Composite thread key, or null for a blank draft. */
  key: string | null;
  folder: string;
  /** Raw conversation id inside the folder history, or null for a blank draft. */
  conversationId: string | null;
  /** Bumped for every explicit target change; the panel re-initializes when it changes. */
  nonce: number;
}

export type AgentWorkspaceUndo =
  | {
      kind: 'delete';
      title: string;
      thread: AgentWorkspaceThread;
      raw: unknown;
      meta: AgentConversationMeta;
      wasActive: boolean;
      wasArchived: boolean;
      prevFilter: AgentWorkspaceFilter;
      activeBefore: string | null;
    }
  | { kind: 'archive'; title: string; thread: AgentWorkspaceThread; wasActive: boolean }
  | { kind: 'unarchive'; title: string; thread: AgentWorkspaceThread; prevFilter: AgentWorkspaceFilter };

export interface AgentWorkspaceView {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  providerId: string | null;
  providerName: string;
  ready: boolean;
  folders: AgentWorkspaceFolder[];
  threads: AgentWorkspaceThread[];
  archivedThreads: AgentWorkspaceThread[];
  meta: AgentWorkspaceMeta;
  sort: AgentThreadSort;
  filter: AgentWorkspaceFilter;
  /** Selected live or archived thread; null for a blank draft or when nothing is selected. */
  activeThread: AgentWorkspaceThread | null;
  /** Selected thread when it is archived (read-only view); null otherwise. */
  viewingArchived: AgentWorkspaceThread | null;
  /** Folder of the active draft; null when a thread is selected. */
  draftFolder: string | null;
  /** Folder shown in the working-folder selector (active thread folder or draft folder). */
  currentFolder: string;
  currentFolderName: string;
  workbenchPath: string | null;
  /** Workbench branch, only when the active folder is the workbench repository and the thread is live. */
  branch: string | null;
  running: boolean;
  busy: boolean;
  canSwitch: boolean;
  canNew: boolean;
  undo: AgentWorkspaceUndo | null;
  folderError: string | null;
}

export interface AgentWorkspaceController {
  view: AgentWorkspaceView;
  /** Live panel target; null while an archived thread is selected or no live thread is ready. */
  target: AgentWorkspaceTarget | null;
  /** Folder that owns the live panel target (same as selection folder). */
  sessionFolder: string | null;
  selectFilter(filter: AgentWorkspaceFilter): void;
  openThread(thread: AgentWorkspaceThread): void;
  openFolderAndThread(thread: AgentWorkspaceThread): void;
  startNewThread(): void;
  chooseFolder(folder: string): void;
  chooseFolderByPath(rawPath: string, reportError?: boolean): Promise<string | null>;
  pinThread(key: string, pinned: boolean): void;
  renameThread(key: string, title: string | null): void;
  moveThread(key: string, offset: number): void;
  reorderThread(fromKey: string, targetKey: string, before: boolean): void;
  setSort(sort: AgentThreadSort): void;
  archiveThread(thread: AgentWorkspaceThread): void;
  unarchiveThread(thread: AgentWorkspaceThread): void;
  deleteThread(thread: AgentWorkspaceThread): Promise<void>;
  undo(): Promise<void>;
  refresh(): Promise<void>;
}

function readPersistedState(): AgentWorkspaceState {
  try {
    const raw = window.localStorage.getItem(AGENT_WORKSPACE_STORAGE_KEY);
    if (raw) return parseWorkspaceState(raw);
  } catch {
    // localStorage may be unavailable; the workspace still works in memory.
  }
  return emptyWorkspaceState();
}

function persistState(next: AgentWorkspaceState): void {
  try {
    window.localStorage.setItem(AGENT_WORKSPACE_STORAGE_KEY, serializeWorkspaceState(next));
  } catch {
    // Persisting UI preferences is best-effort.
  }
}

export function useAgentWorkspaceController(options: UseAgentWorkspaceOptions): AgentWorkspaceController {
  const { enabled, workbenchRepo, recentRepos, providerId, providerName, ready, panelSnapshot, apiRef } = options;
  const [state, setState] = useState<AgentWorkspaceState>(readPersistedState);
  const [histories, setHistories] = useState<Record<string, AgentHistoryIndex>>({});
  const [validFolders, setValidFolders] = useState<AgentWorkspaceFolder[]>([]);
  const [filter, setFilterState] = useState<AgentWorkspaceFilter>({ mode: 'all' });
  const [selection, setSelection] = useState<AgentWorkspaceSelection | null>(null);
  const [undoEntry, setUndoEntry] = useState<AgentWorkspaceUndo | null>(null);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stateRef = useRef(state);
  const historiesRef = useRef(histories);
  const validFoldersRef = useRef(validFolders);
  const filterRef = useRef(filter);
  const selectionRef = useRef(selection);
  const undoRef = useRef(undoEntry);
  const undoTimerRef = useRef<number | null>(null);
  const requestSeqRef = useRef(0);
  const nonceRef = useRef(0);
  const workbenchRef = useRef(workbenchRepo);
  const recentRef = useRef(recentRepos);
  const enabledRef = useRef(enabled);
  const providerIdRef = useRef(providerId);
  const readyRef = useRef(ready);
  const panelSnapshotRef = useRef(panelSnapshot);
  const canSwitchRef = useRef(false);
  const runningRef = useRef(false);
  const busyRef = useRef(true);

  const effectiveProviderId = providerId ?? 'opencode';
  const historyScope = agentHistoryScope(null, effectiveProviderId);
  const historyScopeRef = useRef(historyScope);
  const extraKey = state.folders.map((folder) => folder.path + '\u0001' + folder.name).join('\u0002');
  const recentKey = recentRepos.map((repo) => repo.path + '\u0001' + repo.name).join('\u0002');

  stateRef.current = state;
  historiesRef.current = histories;
  validFoldersRef.current = validFolders;
  filterRef.current = filter;
  selectionRef.current = selection;
  undoRef.current = undoEntry;
  workbenchRef.current = workbenchRepo;
  recentRef.current = recentRepos;
  enabledRef.current = enabled;
  providerIdRef.current = providerId;
  readyRef.current = ready;
  panelSnapshotRef.current = panelSnapshot;
  historyScopeRef.current = historyScope;

  const commitState = (mutate: (previous: AgentWorkspaceState) => AgentWorkspaceState): AgentWorkspaceState => {
    const next = mutate(stateRef.current);
    stateRef.current = next;
    setState(next);
    persistState(next);
    return next;
  };

  const nextNonce = () => {
    nonceRef.current += 1;
    return nonceRef.current;
  };

  const applySelection = (next: AgentWorkspaceSelection | null) => {
    selectionRef.current = next;
    setSelection(next);
    if (!next) {
      if (stateRef.current.active !== null) commitState((previous) => ({ ...previous, active: null }));
      return;
    }
    const active: AgentWorkspaceActive = next.conversationId === null
      ? { kind: 'draft', folder: next.folder }
      : {
          kind: 'thread',
          key: next.key ?? workspaceThreadKey(next.folder, next.conversationId),
          folder: next.folder,
          conversationId: next.conversationId,
        };
    commitState((previous) => ({ ...previous, active }));
  };

  const applyFilter = (raw: AgentWorkspaceFilter): AgentWorkspaceFilter => {
    let next = raw;
    if (next.mode === 'folder') {
      const folderPath = next.folder;
      if (!validFoldersRef.current.some((folder) => folder.path === folderPath) && !stateRef.current.folders.some((folder) => folder.path === folderPath)) {
        next = { mode: 'all' };
      }
    }
    filterRef.current = next;
    setFilterState(next);
    return next;
  };

  const showUndo = (entry: AgentWorkspaceUndo) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoRef.current = entry;
    setUndoEntry(entry);
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null;
      undoRef.current = null;
      setUndoEntry(null);
    }, UNDO_DELETE_MS);
  };

  const clearUndo = () => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = null;
    undoRef.current = null;
    setUndoEntry(null);
  };

  useEffect(() => () => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    requestSeqRef.current += 1;
  }, []);

  // One-time lift of the single-folder B′ rail metadata into the multi-folder store.
  useEffect(() => {
    if (!workbenchRepo) return;
    try {
      if (window.localStorage.getItem(AGENT_WORKSPACE_STORAGE_KEY)) return;
      const legacy = window.localStorage.getItem(AGENT_WORKSPACE_LEGACY_KEY);
      if (!legacy) return;
      const migrated = migrateLegacyWorkspaceState(legacy, workspaceStateKey(workbenchRepo.path, historyScope), workbenchRepo.path);
      if (migrated) commitState(() => migrated);
    } catch {
      // Migration is best-effort.
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workbenchRepo?.path, historyScope]);

  const derivedFolders = (): AgentWorkspaceFolder[] => buildWorkspaceFolders(
    workbenchRef.current,
    stateRef.current.folders,
    recentRef.current.map((repo) => ({ path: repo.path, name: repo.name })),
  );

  const folderIsValid = (path: string): boolean => validFoldersRef.current.some((folder) => folder.path === path);

  const threadSelection = (thread: AgentWorkspaceThread): AgentWorkspaceSelection => ({
    key: thread.id,
    folder: thread.folder,
    conversationId: thread.conversationId,
    nonce: nextNonce(),
  });

  const draftSelection = (folder: string): AgentWorkspaceSelection => ({
    key: null,
    folder,
    conversationId: null,
    nonce: nextNonce(),
  });

  const resolveSelectionAfterLoad = (
    folders: AgentWorkspaceFolder[],
    nextHistories: Record<string, AgentHistoryIndex>,
    store: AgentWorkspaceState,
  ) => {
    const split = partitionWorkspaceThreads(folders, nextHistories, store.meta.archived);
    const byKey = new Map<string, AgentWorkspaceThread>([...split.active, ...split.archived].map((thread) => [thread.id, thread]));
    const current = selectionRef.current;
    if (current) {
      if (current.conversationId === null) {
        if (folders.some((folder) => folder.path === current.folder)) return;
      } else if (current.key && byKey.has(current.key)) {
        const thread = byKey.get(current.key)!;
        if (thread.folder !== current.folder || thread.conversationId !== current.conversationId) {
          applySelection({ ...current, key: thread.id, folder: thread.folder, conversationId: thread.conversationId });
        }
        return;
      }
    }
    let next: AgentWorkspaceSelection | null = null;
    const stored = store.active;
    if (stored?.kind === 'thread') {
      const key = stored.key || workspaceThreadKey(stored.folder, stored.conversationId);
      const found = byKey.get(key) ?? byKey.get(workspaceThreadKey(stored.folder, stored.conversationId));
      if (found) next = threadSelection(found);
    } else if (stored?.kind === 'draft' && folders.some((folder) => folder.path === stored.folder)) {
      next = draftSelection(stored.folder);
    }
    if (!next) {
      const workbench = folders.find((folder) => folder.workbench) ?? folders[0];
      if (workbench) {
        const index = nextHistories[workbench.path];
        const activeId = index?.activeId ?? null;
        const candidate = activeId ? byKey.get(workspaceThreadKey(workbench.path, activeId)) : undefined;
        if (candidate && split.active.some((thread) => thread.id === candidate.id)) {
          next = threadSelection(candidate);
        } else {
          next = draftSelection(workbench.path);
        }
      }
    }
    applySelection(next);
  };

  const loadFoldersNow = async () => {
    const workbench = workbenchRef.current;
    if (!enabledRef.current || !workbench) return;
    const scope = historyScopeRef.current;
    const seq = requestSeqRef.current + 1;
    requestSeqRef.current = seq;
    const folders = derivedFolders();
    setLoading(true);
    setError(null);
    const results = await Promise.all(folders.map(async (folder) => {
      try {
        return { folder, index: await agentHistoryList(folder.path, scope) } as const;
      } catch (caught) {
        return { folder, failure: errorMessage(caught) } as const;
      }
    }));
    if (seq !== requestSeqRef.current || historyScopeRef.current !== scope) return;
    const okFolders: AgentWorkspaceFolder[] = [];
    const nextHistories: Record<string, AgentHistoryIndex> = {};
    let firstError: string | null = null;
    for (const result of results) {
      if ('index' in result && result.index) {
        okFolders.push(result.folder);
        nextHistories[result.folder.path] = result.index;
      } else if (result.folder.workbench) {
        okFolders.unshift(result.folder);
        nextHistories[result.folder.path] = { version: 1, activeId: null, conversations: [] };
        firstError = result.failure;
      }
    }
    validFoldersRef.current = okFolders;
    historiesRef.current = nextHistories;
    setValidFolders(okFolders);
    setHistories(nextHistories);
    setError(firstError);
    setLoading(false);
    setLoaded(true);
    resolveSelectionAfterLoad(okFolders, nextHistories, stateRef.current);
  };

  useEffect(() => {
    if (!enabled || !workbenchRepo) return;
    void loadFoldersNow();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, workbenchRepo?.path, providerId, historyScope, recentKey, extraKey]);

  const refreshOne = async (folder: string, scope: string | null = historyScopeRef.current): Promise<AgentHistoryIndex | null> => {
    try {
      const index = await agentHistoryList(folder, scope);
      if (historyScopeRef.current !== scope) return null;
      const next = { ...historiesRef.current, [folder]: index };
      historiesRef.current = next;
      setHistories(next);
      return index;
    } catch (caught) {
      if (folder === workbenchRef.current?.path) setError(errorMessage(caught));
      return null;
    }
  };

  // Keep the active folder's list in sync with what the live panel saves (new conversations, turn saves).
  const panelRepoPath = panelSnapshot?.repoPath ?? null;
  const panelNonce = panelSnapshot?.workspaceNonce ?? 0;
  const panelConversationId = panelSnapshot?.conversationId ?? null;
  const panelHistory = panelSnapshot?.history ?? null;
  const panelScope = panelSnapshot?.scopeKey ?? null;
  useEffect(() => {
    if (!enabled || !panelRepoPath || !panelNonce || panelScope !== historyScope) return;
    void refreshOne(panelRepoPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, panelRepoPath, panelNonce, panelConversationId, panelHistory, panelScope, historyScope]);

  // Derived view (cheap; rebuilt every render from the merged histories).
  const split = partitionWorkspaceThreads(validFolders, histories, state.meta.archived);
  const archivedSet = new Set(state.meta.archived);
  const activeThread = selection?.key ? [...split.active, ...split.archived].find((thread) => thread.id === selection.key) ?? null : null;
  const viewingArchived = activeThread && archivedSet.has(activeThread.id) ? activeThread : null;
  const session = selection && !viewingArchived && (selection.conversationId === null || activeThread)
    ? { folder: selection.folder, conversationId: selection.conversationId, nonce: selection.nonce }
    : null;
  const panelMatched = Boolean(
    session
    && panelSnapshot
    && panelSnapshot.workspaceNonce === session.nonce
    && panelSnapshot.repoPath === session.folder
    && panelSnapshot.scopeKey === historyScope,
  );
  const running = Boolean(session && panelMatched && panelSnapshot?.running);
  const panelBusy = Boolean(session) && (!panelMatched || Boolean(panelSnapshot?.initializing) || Boolean(panelSnapshot?.switching));
  const busy = panelBusy;
  const canSwitch = Boolean(selection) && !running && !busy;
  const canNew = canSwitch;
  const currentFolder = activeThread?.folder ?? selection?.folder ?? workbenchRepo?.path ?? '';
  const currentFolderName = validFolders.find((folder) => folder.path === currentFolder)?.name
    ?? (currentFolder ? folderDisplayName(currentFolder) : '');
  const draftFolder = selection && selection.conversationId === null ? selection.folder : null;
  const branch = workbenchRepo && currentFolder === workbenchRepo.path && !viewingArchived ? workbenchRepo.branch : null;

  canSwitchRef.current = canSwitch;
  runningRef.current = running;
  busyRef.current = busy;

  // A blank draft becomes a real thread as soon as the panel saves its first turn. Adopt it without
  // touching the target nonce (the panel is already on it) once the transcript appears in history.
  useEffect(() => {
    const current = selectionRef.current;
    if (!current || current.conversationId !== null || !panelMatched || !panelSnapshot?.conversationId) return;
    if (panelSnapshot.initializing || panelSnapshot.switching) return;
    const id = panelSnapshot.conversationId;
    const index = historiesRef.current[current.folder];
    if (!index || !index.conversations.some((item) => item.id === id)) return;
    const next: AgentWorkspaceSelection = {
      key: workspaceThreadKey(current.folder, id),
      folder: current.folder,
      conversationId: id,
      nonce: current.nonce,
    };
    selectionRef.current = next;
    setSelection(next);
    commitState((previous) => ({
      ...previous,
      active: { kind: 'thread', key: next.key as string, folder: next.folder, conversationId: id },
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelMatched, panelSnapshot?.conversationId, histories, selection]);

  /* ---------- selection helpers ---------- */

  const selectAfterActiveHidden = (
    thread: AgentWorkspaceThread,
    filterNow: AgentWorkspaceFilter,
    metaBefore: AgentWorkspaceMeta,
    metaAfter: AgentWorkspaceMeta,
  ) => {
    const before = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, metaBefore.archived);
    const after = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, metaAfter.archived);
    const viewBefore = filterNow.mode === 'folder' ? before.active.filter((item) => item.folder === filterNow.folder) : before.active;
    const viewAfter = filterNow.mode === 'folder' ? after.active.filter((item) => item.folder === filterNow.folder) : after.active;
    const orderedBefore = orderedActiveThreads(viewBefore, { sort: stateRef.current.sort, meta: metaBefore });
    const index = orderedBefore.findIndex((item) => item.id === thread.id);
    const orderedAfter = orderedActiveThreads(viewAfter, { sort: stateRef.current.sort, meta: metaAfter });
    if (orderedAfter.length > 0) {
      applySelection(threadSelection(orderedAfter[index >= 0 ? Math.min(index, orderedAfter.length - 1) : 0]));
      return;
    }
    const fallbackFolder = filterNow.mode === 'folder' && folderIsValid(filterNow.folder)
      ? filterNow.folder
      : (folderIsValid(thread.folder) ? thread.folder : (validFoldersRef.current[0]?.path ?? ''));
    applySelection(fallbackFolder ? draftSelection(fallbackFolder) : null);
  };

  const selectAfterArchivedRemoval = (
    removed: AgentWorkspaceThread,
    prevFilter: AgentWorkspaceFilter,
    meta: AgentWorkspaceMeta,
    orderedArchivedBefore: AgentWorkspaceThread[],
  ) => {
    const splitNow = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, meta.archived);
    const remaining = splitNow.archived;
    if (prevFilter.mode === 'archived' && remaining.length > 0) {
      const index = orderedArchivedBefore.findIndex((item) => item.id === removed.id);
      applySelection(threadSelection(remaining[Math.max(0, Math.min(index < 0 ? 0 : index, remaining.length - 1))]));
      return;
    }
    if (prevFilter.mode === 'archived') applyFilter({ mode: 'all' });
    const after = splitNow.active;
    const viewAfter = prevFilter.mode === 'folder' ? after.filter((item) => item.folder === prevFilter.folder) : after;
    const ordered = orderedActiveThreads(viewAfter, { sort: stateRef.current.sort, meta });
    if (ordered.length > 0) {
      applySelection(threadSelection(ordered[0]));
      return;
    }
    const fallbackFolder = folderIsValid(removed.folder) ? removed.folder : (validFoldersRef.current[0]?.path ?? '');
    applySelection(fallbackFolder ? draftSelection(fallbackFolder) : null);
  };

  /* ---------- public actions ---------- */

  const selectFilter = (next: AgentWorkspaceFilter) => {
    const applied = applyFilter(next);
    const current = selectionRef.current;
    const meta = stateRef.current.meta;
    const splitNow = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, meta.archived);
    const ordered = orderedActiveThreads(splitNow.active, { sort: stateRef.current.sort, meta });
    const currentThread = current?.key ? [...splitNow.active, ...splitNow.archived].find((thread) => thread.id === current.key) ?? null : null;
    const currentArchived = Boolean(currentThread && !splitNow.active.some((thread) => thread.id === currentThread.id));
    if (applied.mode === 'archived') {
      if (current && currentArchived) return;
      if (canSwitchRef.current && splitNow.archived.length > 0) applySelection(threadSelection(splitNow.archived[0]));
      return;
    }
    if (applied.mode === 'folder') {
      if (current && current.conversationId === null && current.folder === applied.folder) return;
      if (currentThread && !currentArchived && currentThread.folder === applied.folder) return;
      if (canSwitchRef.current) {
        const first = ordered.find((thread) => thread.folder === applied.folder);
        if (first) applySelection(threadSelection(first));
      }
      return;
    }
    if (current && !currentArchived && (current.conversationId === null || currentThread)) return;
    if (canSwitchRef.current) {
      if (ordered.length > 0) {
        applySelection(threadSelection(ordered[0]));
      } else {
        const folder = current && folderIsValid(current.folder) ? current.folder : (validFoldersRef.current[0]?.path ?? '');
        if (folder) applySelection(draftSelection(folder));
      }
    }
  };

  const openThread = (thread: AgentWorkspaceThread) => {
    const current = selectionRef.current;
    if (current?.key === thread.id && current.folder === thread.folder) return;
    if (!canSwitchRef.current) return;
    applySelection(threadSelection(thread));
  };

  const openFolderAndThread = (thread: AgentWorkspaceThread) => {
    const current = selectionRef.current;
    if (archivedSetHas(stateRef.current.meta.archived, thread.id)) return;
    if (current?.key === thread.id && current.folder === thread.folder) {
      applyFilter({ mode: 'folder', folder: thread.folder });
      return;
    }
    if (!canSwitchRef.current) return;
    applyFilter({ mode: 'folder', folder: thread.folder });
    applySelection(threadSelection(thread));
  };

  const startNewThread = () => {
    if (!canSwitchRef.current) return;
    const current = selectionRef.current;
    const filterNow = filterRef.current;
    // Inside a folder filter, + starts the draft in that folder (even when the folder is still empty).
    const folder = filterNow.mode === 'folder' && folderIsValid(filterNow.folder)
      ? filterNow.folder
      : (current && folderIsValid(current.folder) ? current.folder : (validFoldersRef.current[0]?.path ?? ''));
    if (!folder) return;
    if (current && current.conversationId === null && current.folder === folder) {
      if (filterNow.mode === 'archived' || (filterNow.mode === 'folder' && filterNow.folder !== folder)) applyFilter({ mode: 'all' });
      return;
    }
    if (filterNow.mode === 'archived' || (filterNow.mode === 'folder' && filterNow.folder !== folder)) applyFilter({ mode: 'all' });
    applySelection(draftSelection(folder));
  };

  const chooseFolder = (folder: string) => {
    if (!folderIsValid(folder)) return;
    const current = selectionRef.current;
    const metaNow = stateRef.current.meta;
    if (current && current.conversationId === null && current.folder === folder) return;
    const currentLiveThread = current && current.conversationId !== null && current.key && !metaNow.archived.includes(current.key);
    if (currentLiveThread && current.folder === folder) return;
    if (current && current.conversationId !== null && current.key && !metaNow.archived.includes(current.key) && !canSwitchRef.current) return;
    setFolderError(null);
    const filterNow = filterRef.current;
    if (filterNow.mode === 'archived' || (filterNow.mode === 'folder' && filterNow.folder !== folder)) applyFilter({ mode: 'all' });
    applySelection(draftSelection(folder));
  };

  const chooseFolderByPath = async (rawPath: string, reportError = true): Promise<string | null> => {
    const trimmed = rawPath.trim();
    if (!trimmed) {
      if (reportError) setFolderError('Enter a folder path.');
      return 'Enter a folder path.';
    }
    try {
      const canonical = await resolveAgentFolder(trimmed);
      const current = selectionRef.current;
      const metaNow = stateRef.current.meta;
      const currentLiveThread = current && current.conversationId !== null && current.key && !metaNow.archived.includes(current.key);
      if (current && current.folder === canonical && (current.conversationId === null || !metaNow.archived.includes(current.key ?? ''))) {
        setFolderError(null);
        return null;
      }
      if (currentLiveThread && !canSwitchRef.current) return null;
      if (!folderIsValid(canonical)) {
        if (!stateRef.current.folders.some((folder) => folder.path === canonical)) {
          const name = folderDisplayName(canonical);
          commitState((previous) => ({ ...previous, folders: [...previous.folders, { path: canonical, name }] }));
        }
      }
      setFolderError(null);
      const filterNow = filterRef.current;
      if (filterNow.mode === 'archived' || (filterNow.mode === 'folder' && filterNow.folder !== canonical)) applyFilter({ mode: 'all' });
      applySelection(draftSelection(canonical));
      return null;
    } catch (caught) {
      const message = errorMessage(caught);
      if (reportError) setFolderError(message);
      return message;
    }
  };

  const pinThread = (key: string, pinned: boolean) => {
    const splitNow = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, stateRef.current.meta.archived);
    if (!splitNow.active.some((thread) => thread.id === key)) return;
    commitState((previous) => ({ ...previous, meta: setPinned(previous.meta, key, pinned) }));
  };

  const renameThreadAction = (key: string, title: string | null) => {
    commitState((previous) => ({ ...previous, meta: renameThread(previous.meta, key, title) }));
  };

  const applyVisibleReorder = (pinnedSection: boolean, visibleBefore: string[], visibleAfter: string[]) => {
    if (visibleBefore === visibleAfter) return;
    if (pinnedSection) {
      commitState((previous) => ({
        ...previous,
        meta: { ...previous.meta, pinned: mergeVisibleOrder(previous.meta.pinned, visibleBefore, visibleAfter) },
      }));
      return;
    }
    const meta = stateRef.current.meta;
    const splitNow = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, meta.archived);
    const fullRecent = recentThreads(splitNow.active, { sort: stateRef.current.sort, meta }).map((thread) => thread.id);
    const nextOrder = mergeVisibleOrder(fullRecent, visibleBefore, visibleAfter);
    commitState((previous) => ({
      ...previous,
      sort: 'custom',
      meta: { ...previous.meta, order: nextOrder },
    }));
  };

  const moveThread = (key: string, offset: number) => {
    const stateNow = stateRef.current;
    const meta = stateNow.meta;
    const filterNow = filterRef.current;
    if (filterNow.mode === 'archived') return;
    const splitNow = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, meta.archived);
    const thread = splitNow.active.find((item) => item.id === key);
    if (!thread) return;
    const visibleThreads = filterNow.mode === 'folder' ? splitNow.active.filter((item) => item.folder === filterNow.folder) : splitNow.active;
    if (!visibleThreads.some((item) => item.id === key)) return;
    if (meta.pinned.includes(key)) {
      const before = pinnedThreads(visibleThreads, meta).map((item) => item.id);
      applyVisibleReorder(true, before, moveByOffset(before, key, offset));
      return;
    }
    const before = recentThreads(visibleThreads, stateNow).map((item) => item.id);
    applyVisibleReorder(false, before, moveByOffset(before, key, offset));
  };

  const reorderThread = (fromKey: string, targetKey: string, beforeTarget: boolean) => {
    if (!fromKey || !targetKey || fromKey === targetKey) return;
    const stateNow = stateRef.current;
    const meta = stateNow.meta;
    const filterNow = filterRef.current;
    if (filterNow.mode === 'archived') return;
    const splitNow = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, meta.archived);
    const from = splitNow.active.find((item) => item.id === fromKey);
    const target = splitNow.active.find((item) => item.id === targetKey);
    if (!from || !target) return;
    const visibleThreads = filterNow.mode === 'folder' ? splitNow.active.filter((item) => item.folder === filterNow.folder) : splitNow.active;
    if (!visibleThreads.some((item) => item.id === fromKey) || !visibleThreads.some((item) => item.id === targetKey)) return;
    const fromPinned = meta.pinned.includes(fromKey);
    const targetPinned = meta.pinned.includes(targetKey);
    if (fromPinned !== targetPinned) return;
    if (fromPinned) {
      const before = pinnedThreads(visibleThreads, meta).map((item) => item.id);
      applyVisibleReorder(true, before, moveInList(before, fromKey, targetKey, beforeTarget));
      return;
    }
    const before = recentThreads(visibleThreads, stateNow).map((item) => item.id);
    applyVisibleReorder(false, before, moveInList(before, fromKey, targetKey, beforeTarget));
  };

  const setSort = (sort: AgentThreadSort) => {
    commitState((previous) => ({ ...previous, sort }));
  };

  const archiveThread = (thread: AgentWorkspaceThread) => {
    const stateNow = stateRef.current;
    if (stateNow.meta.archived.includes(thread.id)) return;
    const current = selectionRef.current;
    const wasActive = current?.key === thread.id;
    if (wasActive && busyRef.current) return;
    const filterNow = filterRef.current;
    if (filterNow.mode === 'archived') return;
    commitState((previous) => ({ ...previous, meta: setArchived(previous.meta, thread.id, true) }));
    const metaAfter = stateRef.current.meta;
    if (wasActive) selectAfterActiveHidden(thread, filterNow, stateNow.meta, metaAfter);
    showUndo({ kind: 'archive', title: threadDisplayTitle(thread, metaAfter.titles), thread, wasActive });
  };

  const unarchiveThread = (thread: AgentWorkspaceThread) => {
    const stateNow = stateRef.current;
    if (!stateNow.meta.archived.includes(thread.id)) return;
    if (busyRef.current || runningRef.current) return;
    const prevFilter = filterRef.current;
    commitState((previous) => ({ ...previous, meta: setArchived(previous.meta, thread.id, false) }));
    applyFilter({ mode: 'all' });
    applySelection(threadSelection(thread));
    showUndo({ kind: 'unarchive', title: threadDisplayTitle(thread, stateRef.current.meta.titles), thread, prevFilter });
  };

  const deleteThread = async (thread: AgentWorkspaceThread): Promise<void> => {
    if (!enabledRef.current) return;
    const stateNow = stateRef.current;
    const metaNow = stateNow.meta;
    const current = selectionRef.current;
    const wasActive = current?.key === thread.id;
    const wasArchived = metaNow.archived.includes(thread.id);
    const prevFilter = filterRef.current;
    if (wasActive && busyRef.current) return;
    const folder = thread.folder;
    const scope = historyScopeRef.current;
    const activeBefore = historiesRef.current[folder]?.activeId ?? null;
    const orderedArchivedBefore = partitionWorkspaceThreads(validFoldersRef.current, historiesRef.current, metaNow.archived).archived;
    let raw: unknown = null;
    try {
      raw = await agentHistoryGet(folder, scope, thread.conversationId);
    } catch {
      raw = null;
    }
    if (historyScopeRef.current !== scope) return;
    const snap = panelSnapshotRef.current;
    const livePanel = Boolean(snap && current && snap.ready && snap.workspaceNonce === current.nonce && snap.repoPath === folder);
    const api = apiRef.current;
    let usedApi = false;
    if (wasActive && !wasArchived && livePanel && api) {
      const deleted = await api.deleteConversation(thread.conversationId);
      if (!deleted) {
        setError('Could not delete this thread.');
        return;
      }
      raw = deleted.thread ?? raw;
      usedApi = true;
    } else {
      try {
        await agentHistoryDelete(folder, scope, thread.conversationId);
      } catch (caught) {
        setError(errorMessage(caught));
        return;
      }
      if (thread.sessionId) {
        await agentDeleteSession(folder, thread.sessionId, effectiveProviderId).catch(() => undefined);
      }
    }
    if (historyScopeRef.current !== scope) return;
    await refreshOne(folder, scope);
    const latestMeta = stateRef.current.meta;
    if (wasActive) {
      if (wasArchived) selectAfterArchivedRemoval(thread, prevFilter, latestMeta, orderedArchivedBefore);
      else selectAfterActiveHidden(thread, prevFilter, metaNow, latestMeta);
    }
    if (raw != null) {
      showUndo({
        kind: 'delete',
        title: threadDisplayTitle(thread, latestMeta.titles),
        thread,
        raw,
        meta: toConversationMeta(thread),
        wasActive,
        wasArchived,
        prevFilter,
        activeBefore,
      });
    } else {
      setError('The thread was deleted, but its transcript could not be captured for Undo.');
    }
    void usedApi;
  };

  const undoLast = async (): Promise<void> => {
    const entry = undoRef.current;
    if (!entry) return;
    clearUndo();
    if (entry.kind === 'archive') {
      commitState((previous) => ({ ...previous, meta: setArchived(previous.meta, entry.thread.id, false) }));
      if (entry.wasActive) applySelection(threadSelection(entry.thread));
      return;
    }
    if (entry.kind === 'unarchive') {
      const prevFilter = entry.prevFilter;
      const stateBefore = stateRef.current;
      commitState((previous) => ({ ...previous, meta: setArchived(previous.meta, entry.thread.id, true) }));
      const metaAfter = stateRef.current.meta;
      applyFilter(prevFilter);
      if (prevFilter.mode === 'archived') {
        applySelection({
          key: entry.thread.id,
          folder: entry.thread.folder,
          conversationId: entry.thread.conversationId,
          nonce: nextNonce(),
        });
        return;
      }
      const current = selectionRef.current;
      if (current?.key === entry.thread.id) {
        selectAfterActiveHidden(entry.thread, prevFilter, stateBefore.meta, metaAfter);
      }
      return;
    }
    // delete undo: put the raw history record back, then restore the folder's active pointer.
    const { thread, raw, meta, wasActive, prevFilter, activeBefore, wasArchived } = entry;
    const scope = historyScopeRef.current;
    try {
      await agentHistorySave(thread.folder, scope, thread.conversationId, raw, meta);
      await agentHistorySetActive(thread.folder, scope, activeBefore).catch(() => undefined);
    } catch (caught) {
      setError(errorMessage(caught));
      return;
    }
    if (historyScopeRef.current !== scope) return;
    await refreshOne(thread.folder, scope);
    if (wasActive) {
      applyFilter(prevFilter);
      applySelection({
        key: thread.id,
        folder: thread.folder,
        conversationId: thread.conversationId,
        nonce: nextNonce(),
      });
    }
    void wasArchived;
  };

  const refresh = async (): Promise<void> => {
    await loadFoldersNow();
  };

  const view: AgentWorkspaceView = {
    loaded,
    loading,
    error,
    providerId,
    providerName,
    ready,
    folders: validFolders,
    threads: split.active,
    archivedThreads: split.archived,
    meta: state.meta,
    sort: state.sort,
    filter,
    activeThread,
    viewingArchived,
    draftFolder,
    currentFolder,
    currentFolderName,
    workbenchPath: workbenchRepo?.path ?? null,
    branch,
    running,
    busy,
    canSwitch,
    canNew,
    undo: undoEntry,
    folderError,
  };

  return {
    view,
    target: session ? { conversationId: session.conversationId, nonce: session.nonce } : null,
    sessionFolder: session?.folder ?? null,
    selectFilter,
    openThread,
    openFolderAndThread,
    startNewThread,
    chooseFolder,
    chooseFolderByPath,
    pinThread,
    renameThread: renameThreadAction,
    moveThread,
    reorderThread,
    setSort,
    archiveThread,
    unarchiveThread,
    deleteThread,
    undo: undoLast,
    refresh,
  };
}

function archivedSetHas(keys: string[], key: string): boolean {
  return keys.includes(key);
}
