import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import type { AgentConversationMeta } from '../types';
import { Icon, type IconName } from './Icon';
import {
  AGENT_WORKSPACE_STORAGE_KEY,
  UNDO_DELETE_MS,
  emptyWorkspaceState,
  filterThreads,
  moveByOffset,
  moveInList,
  parseWorkspaceStore,
  pinnedThreads,
  recentThreads,
  renameThread,
  serializeWorkspaceStore,
  setCustomOrder,
  setPinned,
  setPinnedOrder,
  threadDisplayTitle,
  threadModelLabel,
  threadStamp,
  type AgentContextTab,
  type AgentThreadSort,
  type AgentWorkspaceApi,
  type AgentWorkspaceMeta,
  type AgentWorkspaceSnapshot,
  type AgentWorkspaceState,
  type DeletedAgentConversation,
} from '../model/agentWorkspace';

/* ------------------------------------------------------------------ */
/* localStorage-backed UI metadata (pins, order, custom titles, sort)  */
/* ------------------------------------------------------------------ */

function loadWorkspaceStore(): Record<string, AgentWorkspaceState> {
  try {
    return parseWorkspaceStore(window.localStorage.getItem(AGENT_WORKSPACE_STORAGE_KEY));
  } catch {
    return {};
  }
}

function readWorkspaceState(metaKey: string | null): AgentWorkspaceState {
  if (!metaKey) return emptyWorkspaceState();
  return loadWorkspaceStore()[metaKey] ?? emptyWorkspaceState();
}

function persistWorkspaceState(metaKey: string | null, state: AgentWorkspaceState): void {
  if (!metaKey) return;
  try {
    const store = loadWorkspaceStore();
    store[metaKey] = state;
    window.localStorage.setItem(AGENT_WORKSPACE_STORAGE_KEY, serializeWorkspaceStore(store));
  } catch {
    // localStorage may be unavailable (private mode / quota); the UI still works in memory.
  }
}

export function useAgentWorkspaceState(metaKey: string | null): {
  state: AgentWorkspaceState;
  setSort: (sort: AgentThreadSort) => void;
  setMeta: (meta: AgentWorkspaceMeta) => void;
} {
  const [slot, setSlot] = useState<{ key: string | null; state: AgentWorkspaceState }>(() => ({ key: metaKey, state: readWorkspaceState(metaKey) }));
  const state = slot.key === metaKey ? slot.state : readWorkspaceState(metaKey);

  useEffect(() => {
    if (slot.key !== metaKey) {
      setSlot({ key: metaKey, state: readWorkspaceState(metaKey) });
    }
  }, [metaKey, slot.key]);

  const commit = (mutate: (previous: AgentWorkspaceState) => AgentWorkspaceState) => {
    // Functional update so two metadata changes made in the same event (reorder + sort) merge instead of overwriting.
    setSlot((previousSlot) => {
      const base = previousSlot.key === metaKey ? previousSlot.state : readWorkspaceState(metaKey);
      const next = mutate(base);
      persistWorkspaceState(metaKey, next);
      return { key: metaKey, state: next };
    });
  };

  return {
    state,
    setSort: (sort) => commit((previous) => ({ ...previous, sort })),
    setMeta: (meta) => commit((previous) => ({ ...previous, meta })),
  };
}

/* ------------------------------------------------------------------ */
/* Thread rail                                                         */
/* ------------------------------------------------------------------ */

const SORT_LABELS: Record<AgentThreadSort, string> = { recent: 'Recent', custom: 'Custom', az: 'A–Z' };
const SORT_OPTIONS: AgentThreadSort[] = ['recent', 'custom', 'az'];
const THREAD_MENU_WIDTH = 198;
const SORT_MENU_WIDTH = 156;

type RailMenu =
  | { kind: 'thread'; id: string; x: number; y: number; confirm?: boolean }
  | { kind: 'sort'; x: number; y: number };

function menuPosition(rect: DOMRect, width: number, estimatedHeight: number): { x: number; y: number } {
  const x = Math.max(8, Math.min(rect.right - width, window.innerWidth - width - 8));
  let y = rect.bottom + 5;
  if (y + estimatedHeight > window.innerHeight - 38) y = rect.top - estimatedHeight - 5;
  return { x, y: Math.max(8, y) };
}

export interface AgentThreadRailProps {
  workspace: AgentWorkspaceSnapshot | null;
  ui: AgentWorkspaceState;
  apiRef: { current: AgentWorkspaceApi | null };
  onSortChange: (sort: AgentThreadSort) => void;
  onMetaChange: (meta: AgentWorkspaceMeta) => void;
}

export function AgentThreadRail({ workspace, ui, apiRef, onSortChange, onMetaChange }: AgentThreadRailProps) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [menu, setMenu] = useState<RailMenu | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; before: boolean } | null>(null);
  const [undo, setUndo] = useState<DeletedAgentConversation | null>(null);
  const editingRef = useRef<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const renameRef = useRef<HTMLInputElement | null>(null);
  const undoTimerRef = useRef<number | null>(null);
  const api = apiRef.current;

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (editingId) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [editingId]);

  useEffect(() => () => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
  }, []);

  useEffect(() => {
    if (!menu) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setMenu(null);
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [menu]);

  const ready = Boolean(workspace?.ready);
  const conversations = workspace?.history.conversations ?? [];
  const matched = useMemo(() => filterThreads(conversations, query, ui.meta.titles), [conversations, query, ui.meta.titles]);
  const matchedPinned = useMemo(() => pinnedThreads(matched, ui.meta), [matched, ui.meta]);
  const recent = useMemo(() => recentThreads(matched, ui), [matched, ui]);
  const busyOpening = Boolean(workspace?.initializing || workspace?.switching);
  const running = Boolean(workspace?.running);
  const canSwitch = ready && !busyOpening && !running && Boolean(api);
  const canNew = canSwitch;
  const hasDraft = ready && workspace?.conversationId === null;
  const showDraft = hasDraft && !query.trim();
  const hasPinned = matchedPinned.length > 0;
  const totalThreads = conversations.length + (hasDraft ? 1 : 0);
  const countLabel = query.trim() ? matched.length + '/' + conversations.length : String(totalThreads);
  const loading = Boolean(workspace?.historyLoading);

  const closeMenu = () => setMenu(null);

  const startNewThread = () => {
    if (!canNew || !api) return;
    setQuery('');
    setSearchOpen(false);
    closeMenu();
    setEditingId(null);
    editingRef.current = null;
    void api.startNewSession();
  };

  const openThread = (id: string) => {
    if (!canSwitch || !api || id === workspace?.conversationId) return;
    closeMenu();
    void api.openConversation(id);
  };

  const startRename = (item: AgentConversationMeta) => {
    closeMenu();
    setEditingId(item.id);
    editingRef.current = item.id;
    setDraftTitle(threadDisplayTitle(item, ui.meta.titles));
  };

  const finishRename = (save: boolean, value: string) => {
    const id = editingRef.current;
    if (!id) return;
    editingRef.current = null;
    setEditingId(null);
    if (!save) return;
    const clean = value.trim();
    const item = conversations.find((entry) => entry.id === id);
    if (!item) return;
    const original = item.title?.trim() ?? '';
    // Empty or unchanged text clears the custom override instead of storing a redundant title.
    onMetaChange(renameThread(ui.meta, id, !clean || clean === original ? null : clean));
  };

  const deleteThread = async (id: string) => {
    closeMenu();
    if (!api) return;
    const deleted = await api.deleteConversation(id);
    if (!deleted) return;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    setUndo(deleted);
    undoTimerRef.current = window.setTimeout(() => {
      setUndo(null);
      undoTimerRef.current = null;
    }, UNDO_DELETE_MS);
  };

  const undoDelete = async () => {
    if (!undo || !api) return;
    const deleted = undo;
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current);
    undoTimerRef.current = null;
    setUndo(null);
    await api.restoreConversation(deleted);
  };

  const togglePin = (id: string, pinnedNext: boolean) => {
    closeMenu();
    onMetaChange(setPinned(ui.meta, id, pinnedNext));
  };

  const moveThread = (id: string, offset: number) => {
    closeMenu();
    const isPinned = ui.meta.pinned.includes(id);
    if (isPinned) {
      const ids = pinnedThreads(conversations, ui.meta).map((item) => item.id);
      const next = moveByOffset(ids, id, offset);
      if (next !== ids) onMetaChange(setPinnedOrder(ui.meta, next));
      return;
    }
    const ids = recentThreads(conversations, ui).map((item) => item.id);
    const next = moveByOffset(ids, id, offset);
    if (next !== ids) {
      onMetaChange(setCustomOrder(ui.meta, next));
      onSortChange('custom');
    }
  };

  const openThreadMenu = (event: React.MouseEvent<HTMLButtonElement>, item: AgentConversationMeta) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setMenu({ kind: 'thread', id: item.id, ...menuPosition(rect, THREAD_MENU_WIDTH, 212), confirm: false });
  };

  const openSortMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setMenu({ kind: 'sort', ...menuPosition(rect, SORT_MENU_WIDTH, 142) });
  };

  const onRowDragStart = (event: DragEvent<HTMLDivElement>, item: AgentConversationMeta) => {
    if (query.trim() || editingId) {
      event.preventDefault();
      return;
    }
    setDragId(item.id);
    try {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', item.id);
    } catch {
      // Some environments restrict dataTransfer writes; dragging still works via state.
    }
  };

  const onRowDragOver = (event: DragEvent<HTMLDivElement>, item: AgentConversationMeta) => {
    if (!dragId || dragId === item.id) return;
    const from = conversations.find((entry) => entry.id === dragId);
    if (!from) return;
    const fromPinned = ui.meta.pinned.includes(from.id);
    const toPinned = ui.meta.pinned.includes(item.id);
    if (fromPinned !== toPinned) return;
    event.preventDefault();
    try {
      event.dataTransfer.dropEffect = 'move';
    } catch {
      // Ignore restricted dataTransfer.
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const before = event.clientY < rect.top + rect.height / 2;
    setDropTarget({ id: item.id, before });
  };

  const onRowDrop = (event: DragEvent<HTMLDivElement>, item: AgentConversationMeta) => {
    event.preventDefault();
    const from = dragId;
    const before = dropTarget?.id === item.id ? dropTarget.before : true;
    setDragId(null);
    setDropTarget(null);
    if (!from || from === item.id) return;
    const fromPinned = ui.meta.pinned.includes(from);
    const toPinned = ui.meta.pinned.includes(item.id);
    if (fromPinned !== toPinned) return;
    if (fromPinned) {
      const ids = pinnedThreads(conversations, ui.meta).map((entry) => entry.id);
      onMetaChange(setPinnedOrder(ui.meta, moveInList(ids, from, item.id, before)));
      return;
    }
    const ids = recentThreads(conversations, ui).map((entry) => entry.id);
    onMetaChange(setCustomOrder(ui.meta, moveInList(ids, from, item.id, before)));
    onSortChange('custom');
  };

  const renderRow = (item: AgentConversationMeta, isPinned: boolean) => {
    const active = workspace?.conversationId === item.id;
    const editing = editingId === item.id;
    const state = active && running ? 'Working' : active && busyOpening ? 'Opening…' : 'Idle';
    const time = threadStamp(item.updatedAt);
    const kind = active && running ? 'working' : 'idle';
    const dragClass = dragId === item.id ? ' dragging' : '';
    const overClass = dropTarget && dropTarget.id === item.id && dragId !== item.id ? (dropTarget.before ? ' drop-before' : ' drop-after') : '';
    const locked = !active && !canSwitch;
    return (
      <div
        key={item.id}
        data-id={item.id}
        className={'agent-rail-item' + (active ? ' active' : '') + (editing ? ' editing' : '') + (locked ? ' locked' : '') + dragClass + overClass}
        role="button"
        tabIndex={0}
        aria-current={active ? 'true' : undefined}
        aria-disabled={locked ? 'true' : undefined}
        draggable={!query.trim() && !editing}
        onClick={() => openThread(item.id)}
        onKeyDown={(event) => {
          if (editing) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openThread(item.id);
          }
        }}
        onDragStart={(event) => onRowDragStart(event, item)}
        onDragOver={(event) => onRowDragOver(event, item)}
        onDrop={(event) => onRowDrop(event, item)}
        onDragEnd={() => { setDragId(null); setDropTarget(null); }}
        title={locked ? (running ? 'Stop the running turn before switching threads' : 'Wait for the current thread action to finish') : undefined}
      >
        <span className="agent-rail-grip" aria-hidden="true"><Icon name="more" size={12} /></span>
        <span className="agent-rail-row-main">
          <span className="agent-rail-row-top">
            {editing ? (
              <input
                ref={renameRef}
                className="agent-rail-rename"
                value={draftTitle}
                aria-label="Thread name"
                onChange={(event) => setDraftTitle(event.target.value)}
                onClick={(event) => event.stopPropagation()}
                onBlur={(event) => finishRename(true, event.currentTarget.value)}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    finishRename(true, event.currentTarget.value);
                  } else if (event.key === 'Escape') {
                    event.preventDefault();
                    finishRename(false, '');
                  }
                }}
              />
            ) : (
              <span className="agent-rail-title" title={threadDisplayTitle(item, ui.meta.titles)}>{threadDisplayTitle(item, ui.meta.titles)}</span>
            )}
            <span className="agent-rail-time">{time}</span>
          </span>
          <span className="agent-rail-meta">
            <span className={'agent-rail-state ' + kind}>
              {kind === 'working' ? <span className="spinner small" aria-hidden="true" /> : <span className={'dot ' + (active ? 'blue' : 'gray')} />}
              {state}
            </span>
            <span className="agent-rail-sep">·</span>
            <span className="agent-rail-model" title={item.model ?? undefined}>{threadModelLabel(item.model, workspace?.providerName ?? 'Agent')}</span>
          </span>
        </span>
        <span className="agent-rail-actions">
          <button
            type="button"
            className={'agent-rail-icon-btn' + (isPinned ? ' pinned' : '')}
            aria-label={isPinned ? 'Unpin thread' : 'Pin thread'}
            title={isPinned ? 'Unpin' : 'Pin to top'}
            onClick={(event) => {
              event.stopPropagation();
              togglePin(item.id, !isPinned);
            }}
          >
            <Icon name="pin" size={13} />
          </button>
          <button
            type="button"
            className="agent-rail-icon-btn"
            aria-label="Thread actions"
            aria-haspopup="menu"
            title="Thread actions"
            onClick={(event) => openThreadMenu(event, item)}
          >
            <Icon name="more" size={14} />
          </button>
        </span>
      </div>
    );
  };

  const menuItem = menu && menu.kind === 'thread' ? conversations.find((item) => item.id === menu.id) ?? null : null;
  const menuPinned = menuItem ? ui.meta.pinned.includes(menuItem.id) : false;
  const menuListIds = menuItem
    ? (menuPinned ? pinnedThreads(conversations, ui.meta) : recentThreads(conversations, ui)).map((item) => item.id)
    : [];
  const menuIndex = menuItem ? menuListIds.indexOf(menuItem.id) : -1;
  const menuRunning = Boolean(menuItem && running && workspace?.conversationId === menuItem.id);

  return (
    <aside className="agent-thread-rail" aria-label="Threads">
      <div className="agent-rail-head">
        <div className="agent-rail-head-row">
          <h2 className="agent-rail-heading">Threads</h2>
          <span className="agent-rail-count" aria-label="Thread count">{countLabel}</span>
          <span className="agent-rail-head-spacer" />
          <button
            type="button"
            className="agent-rail-head-btn"
            aria-label="Search threads"
            title="Search threads"
            aria-expanded={searchOpen}
            onClick={() => {
              if (searchOpen) {
                setSearchOpen(false);
                setQuery('');
              } else {
                setSearchOpen(true);
              }
            }}
          >
            <Icon name="search" size={14} />
          </button>
          <button
            type="button"
            className="agent-rail-head-btn add"
            aria-label="New thread"
            title={running || busyOpening ? 'Finish the current thread action first' : 'New thread'}
            disabled={!canNew}
            onClick={startNewThread}
          >
            <Icon name="plus" size={15} />
          </button>
        </div>
        {searchOpen && (
          <div className="agent-rail-search">
            <Icon name="search" size={12} />
            <input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search threads…"
              aria-label="Search threads"
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(event) => {
                if (event.key === 'Escape') {
                  event.stopPropagation();
                  setQuery('');
                  setSearchOpen(false);
                }
              }}
            />
            <button
              type="button"
              aria-label="Clear search"
              title="Clear search"
              onClick={() => {
                setQuery('');
                setSearchOpen(false);
              }}
            >
              <Icon name="x" size={12} />
            </button>
          </div>
        )}
      </div>

      <div className="agent-rail-scroll scroll">
        {!ready && (
          <div className="agent-rail-note">
            <Icon name="info" size={13} />
            <span>{workspace?.providerName ?? 'Agent'} ACP is off. Open Workbench to check the provider.</span>
          </div>
        )}
        {workspace?.historyError && (
          <div className="agent-rail-note error" role="alert">
            <Icon name="alert" size={13} />
            <span>{workspace.historyError}</span>
            <button type="button" className="agent-rail-note-action" onClick={() => void api?.refreshHistory()} disabled={!api || busyOpening}>Retry</button>
          </div>
        )}
        {loading && conversations.length === 0 && (
          <div className="agent-rail-state"><span className="spinner small" aria-hidden="true" /> Loading threads…</div>
        )}
        {!loading && !ready && conversations.length === 0 && (
          <div className="agent-rail-state">No threads are loaded while the provider is off.</div>
        )}
        {!loading && (ready || conversations.length > 0) && matched.length === 0 && !showDraft && (
          <div className="agent-rail-empty">
            <span className="agent-rail-empty-icon"><Icon name={query.trim() ? 'search' : 'history'} size={16} /></span>
            <b>{query.trim() ? 'No threads match' : 'No threads yet'}</b>
            <span>{query.trim() ? 'Try a title, a model or a word from the preview.' : 'Start a thread and it stays in this list, saved locally.'}</span>
            {query.trim() ? (
              <button type="button" className="btn small secondary" onClick={() => setQuery('')}>Clear search</button>
            ) : (
              <button type="button" className="btn small secondary" disabled={!canNew} onClick={startNewThread}><Icon name="plus" size={12} /> New thread</button>
            )}
          </div>
        )}

        {hasPinned && (
          <section className="agent-rail-section" aria-label="Pinned threads">
            <div className="agent-rail-section-head">
              <span>Pinned</span>
              <span className="agent-rail-section-count">{matchedPinned.length}</span>
            </div>
            {matchedPinned.map((item) => renderRow(item, true))}
          </section>
        )}

        {(recent.length > 0 || showDraft) && (
          <section className="agent-rail-section" aria-label="Recent threads">
            <div className="agent-rail-section-head with-sort">
              <span>Recent</span>
              <span className="agent-rail-section-count">{recent.length + (showDraft ? 1 : 0)}</span>
              <button
                type="button"
                className="agent-rail-sort"
                aria-haspopup="menu"
                aria-expanded={menu?.kind === 'sort'}
                title="Sort threads"
                onClick={openSortMenu}
              >
                <Icon name="sort" size={12} />
                <span>{SORT_LABELS[ui.sort]}</span>
                <Icon name="chevronDown" size={10} />
              </button>
            </div>
            {showDraft && (
              <div className="agent-rail-item active agent-rail-draft" aria-current="true">
                <span className="agent-rail-grip" aria-hidden="true" />
                <span className="agent-rail-row-main">
                  <span className="agent-rail-row-top">
                    <span className="agent-rail-title">New thread</span>
                    <span className="agent-rail-time">now</span>
                  </span>
                  <span className="agent-rail-meta">
                    <span className="agent-rail-state idle">
                      {workspace?.initializing ? <span className="spinner small" aria-hidden="true" /> : <span className="dot amber" />}
                      {workspace?.initializing ? 'Starting…' : 'Draft'}
                    </span>
                    <span className="agent-rail-sep">·</span>
                    <span className="agent-rail-model">{workspace?.providerName ?? 'Agent'}</span>
                  </span>
                </span>
              </div>
            )}
            {recent.map((item) => renderRow(item, false))}
          </section>
        )}
      </div>

      {undo && (
        <div className="agent-rail-undo" role="status" aria-live="polite">
          <Icon name="trash" size={13} />
          <span className="agent-rail-undo-text">Deleted “{threadDisplayTitle(undo.meta, ui.meta.titles)}”</span>
          <button type="button" onClick={() => void undoDelete()}>Undo</button>
        </div>
      )}

      {menu && (
        <>
          <div className="agent-rail-scrim" onPointerDown={() => setMenu(null)} />
          <div className="agent-rail-menu" role="menu" style={{ left: menu.x, top: menu.y, minWidth: menu.kind === 'sort' ? SORT_MENU_WIDTH : THREAD_MENU_WIDTH }}>
            {menu.kind === 'sort' && SORT_OPTIONS.map((option) => {
              const on = ui.sort === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  className="agent-rail-menu-item"
                  onClick={() => {
                    onSortChange(option);
                    setMenu(null);
                  }}
                >
                  <span>{SORT_LABELS[option]}</span>
                  {on && <Icon name="check" size={13} className="agent-rail-menu-check" />}
                </button>
              );
            })}
            {menu.kind === 'sort' && (
              <>
                <div className="agent-rail-menu-sep" />
                <p className="agent-rail-menu-note">Pinned threads keep their own order.</p>
              </>
            )}
            {menu.kind === 'thread' && menuItem && menu.confirm && (
              <>
                <p className="agent-rail-menu-note">Stop the running turn and delete this thread?</p>
                <div className="agent-rail-menu-confirm">
                  <button type="button" className="btn small secondary" onClick={() => setMenu(null)}>Cancel</button>
                  <button type="button" className="btn small danger" onClick={() => void deleteThread(menuItem.id)}>Stop &amp; delete</button>
                </div>
              </>
            )}
            {menu.kind === 'thread' && menuItem && !menu.confirm && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  onClick={() => togglePin(menuItem.id, !menuPinned)}
                >
                  <Icon name="pin" size={13} /><span>{menuPinned ? 'Unpin' : 'Pin to top'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  onClick={() => startRename(menuItem)}
                >
                  <Icon name="edit" size={13} /><span>Rename</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  disabled={menuIndex <= 0}
                  onClick={() => moveThread(menuItem.id, -1)}
                >
                  <Icon name="arrowUp" size={13} /><span>Move up</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  disabled={menuIndex < 0 || menuIndex >= menuListIds.length - 1}
                  onClick={() => moveThread(menuItem.id, 1)}
                >
                  <Icon name="arrowDown" size={13} /><span>Move down</span>
                </button>
                <div className="agent-rail-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item danger"
                  onClick={() => {
                    if (menuRunning) {
                      setMenu({ ...menu, confirm: true });
                    } else {
                      void deleteThread(menuItem.id);
                    }
                  }}
                >
                  <Icon name="trash" size={13} /><span>{menuRunning ? 'Stop & delete…' : 'Delete thread'}</span>
                </button>
              </>
            )}
          </div>
        </>
      )}
    </aside>
  );
}

/* ------------------------------------------------------------------ */
/* Thread header (inside the central workspace column)                 */
/* ------------------------------------------------------------------ */

export interface AgentThreadHeaderProps {
  workspace: AgentWorkspaceSnapshot | null;
  ui: AgentWorkspaceState;
  repoName: string;
  branch: string | null;
  contextOpen: boolean;
  contextAvailable: boolean;
  onToggleContext: () => void;
  onOpenInWorkbench: () => void;
}

export function AgentThreadHeader({
  workspace,
  ui,
  repoName,
  branch,
  contextOpen,
  contextAvailable,
  onToggleContext,
  onOpenInWorkbench,
}: AgentThreadHeaderProps) {
  const activeMeta = workspace?.conversationId
    ? workspace.history.conversations.find((item) => item.id === workspace.conversationId) ?? null
    : null;
  const title = activeMeta ? threadDisplayTitle(activeMeta, ui.meta.titles) : 'New thread';
  const ready = Boolean(workspace?.ready);
  const stateLabel = !ready
    ? 'Provider off'
    : workspace?.running
      ? 'Working'
      : workspace?.initializing || workspace?.switching
        ? 'Opening…'
        : activeMeta
          ? 'Idle'
          : 'Draft';
  const stateClass = workspace?.running ? 'working' : !ready ? 'off' : 'idle';
  return (
    <header className="agent-thread-head">
      <div className="agent-thread-head-main">
        <h1 title={title}>{title}</h1>
        <div className="agent-thread-sub">
          <span>{repoName}</span>
          <span className="sep">/</span>
          <span className="mono">{branch ?? 'main'}</span>
          <span className="sep">/</span>
          <span className={'agent-thread-state ' + stateClass}>
            {stateClass === 'working' ? <span className="spinner small" aria-hidden="true" /> : <span className={'dot ' + (ready ? (activeMeta ? 'blue' : 'amber') : 'gray')} />}
            {stateLabel}
          </span>
        </div>
      </div>
      <div className="agent-thread-head-actions">
        <button
          type="button"
          className={'btn small agent-context-toggle' + (contextOpen ? ' active' : '')}
          aria-pressed={contextOpen}
          aria-controls="agent-context-pane"
          disabled={!contextAvailable || !ready}
          title={contextOpen ? 'Close reference context' : 'Open reference context'}
          onClick={onToggleContext}
        >
          <Icon name="panelRight" size={13} /> Context
        </button>
        <button
          type="button"
          className="btn small secondary agent-open-workbench"
          title="Open this surface in Workbench mode"
          onClick={onOpenInWorkbench}
        >
          <Icon name="panelLeft" size={13} /> <span className="agent-open-workbench-label">Open in workbench</span>
        </button>
      </div>
    </header>
  );
}

/* ------------------------------------------------------------------ */
/* Context tab bar (top of the right-hand stage in Agent mode)         */
/* ------------------------------------------------------------------ */

export interface AgentContextTabDef {
  id: AgentContextTab;
  label: string;
  icon: IconName;
}

export interface AgentContextBarProps {
  tabs: AgentContextTabDef[];
  active: AgentContextTab | null;
  onSelect: (tab: AgentContextTab) => void;
  onClose: () => void;
}

export function AgentContextBar({ tabs, active, onSelect, onClose }: AgentContextBarProps) {
  return (
    <div className="agent-context-head" id="agent-context-pane">
      <div className="agent-context-tabs" role="tablist" aria-label="Reference context">
        {tabs.map((tab) => {
          const on = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={on}
              className={'agent-context-tab' + (on ? ' active' : '')}
              onClick={() => onSelect(tab.id)}
            >
              <Icon name={tab.icon} size={13} /> {tab.label}
            </button>
          );
        })}
      </div>
      <button type="button" className="agent-context-close" aria-label="Close reference context" title="Close context" onClick={onClose}>
        <Icon name="x" size={14} />
      </button>
    </div>
  );
}
