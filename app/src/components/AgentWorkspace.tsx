import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Icon, type IconName } from './Icon';
import {
  filterThreads,
  folderDisplayName,
  pinnedThreads,
  recentThreads,
  threadDisplayTitle,
  threadStamp,
  type AgentContextTab,
  type AgentThreadSort,
  type AgentWorkspaceFilter,
  type AgentWorkspaceFolder,
  type AgentWorkspaceThread,
} from '../model/agentWorkspace';
import type { AgentWorkspaceController } from './useAgentWorkspace';

/* ------------------------------------------------------------------ */
/* Thread rail (multi-folder, filter, archive, undo)                   */
/* ------------------------------------------------------------------ */

const SORT_LABELS: Record<AgentThreadSort, string> = { recent: 'Recent', custom: 'Custom', az: 'A–Z' };
const SORT_OPTIONS: AgentThreadSort[] = ['recent', 'custom', 'az'];
const THREAD_MENU_WIDTH = 208;
const SORT_MENU_WIDTH = 156;
const FILTER_MENU_WIDTH = 280;

type RailMenu =
  | { kind: 'thread'; id: string; x: number; y: number; confirm?: 'archive' | 'delete' }
  | { kind: 'sort'; x: number; y: number }
  | { kind: 'filter'; x: number; y: number };

function menuPosition(rect: DOMRect, width: number, estimatedHeight: number, align: 'left' | 'right' = 'left'): { x: number; y: number } {
  const rawX = align === 'right' ? rect.right - width : rect.left;
  const x = Math.max(8, Math.min(rawX, window.innerWidth - width - 8));
  let y = rect.bottom + 5;
  if (y + estimatedHeight > window.innerHeight - 38) y = rect.top - estimatedHeight - 5;
  return { x: Math.round(x), y: Math.max(8, Math.round(y)) };
}

export function AgentThreadRail({ controller }: { controller: AgentWorkspaceController }) {
  const { view } = controller;
  const { meta, filter, sort } = view;
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState('');
  const [menu, setMenu] = useState<RailMenu | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; before: boolean } | null>(null);
  const editingRef = useRef<string | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const renameRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (searchOpen) searchRef.current?.focus();
  }, [searchOpen]);

  useEffect(() => {
    if (editingId) {
      renameRef.current?.focus();
      renameRef.current?.select();
    }
  }, [editingId]);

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

  // Keep filter state sane if folders disappear (e.g. provider switch) and close transient edits/menus.
  useEffect(() => {
    if (filter.mode === 'folder' && view.loaded && !view.folders.some((folder) => folder.path === filter.folder)) {
      controller.selectFilter({ mode: 'all' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, view.loaded, view.folders]);

  const running = view.running;
  const busyOpening = view.busy;
  const canSwitch = view.canSwitch;
  const activeKey = view.activeThread?.id ?? null;
  const draftFolder = view.draftFolder;
  const draftInFilter = draftFolder !== null && (filter.mode === 'all' || (filter.mode === 'folder' && filter.folder === draftFolder));
  const folderName = (path: string): string => view.folders.find((folder) => folder.path === path)?.name ?? folderDisplayName(path);

  const activeBase = useMemo(() => {
    if (filter.mode === 'folder') return view.threads.filter((thread) => thread.folder === filter.folder);
    return view.threads;
  }, [filter, view.threads]);
  const queryTrim = query.trim();
  const archivedMatched = useMemo(() => filterThreads(view.archivedThreads, query, meta.titles), [view.archivedThreads, query, meta.titles]);
  const activeMatched = useMemo(() => filterThreads(activeBase, query, meta.titles), [activeBase, query, meta.titles]);
  const matchedPinned = useMemo(() => pinnedThreads(activeMatched, meta), [activeMatched, meta]);
  const recent = useMemo(() => recentThreads(activeMatched, { sort, meta }), [activeMatched, sort, meta]);
  const archivedView = filter.mode === 'archived';
  const showDraft = !archivedView && draftInFilter && !queryTrim;
  const totalActiveInView = activeBase.length + (draftInFilter ? 1 : 0);
  const baseCount = archivedView ? view.archivedThreads.length : totalActiveInView;
  const matchedCount = archivedView ? archivedMatched.length : activeMatched.length;
  const countLabel = queryTrim ? matchedCount + '/' + baseCount : String(baseCount);
  const loading = Boolean(view.loading);
  const ready = view.ready;

  const closeMenu = () => setMenu(null);

  const startNewThread = () => {
    if (!view.canNew) return;
    setQuery('');
    setSearchOpen(false);
    closeMenu();
    setEditingId(null);
    editingRef.current = null;
    controller.startNewThread();
  };

  const openThread = (thread: AgentWorkspaceThread) => {
    if (!canSwitch || activeKey === thread.id) return;
    closeMenu();
    controller.openThread(thread);
  };

  const openFolderAndThread = (thread: AgentWorkspaceThread) => {
    closeMenu();
    controller.openFolderAndThread(thread);
  };

  const startRename = (item: AgentWorkspaceThread) => {
    closeMenu();
    setEditingId(item.id);
    editingRef.current = item.id;
    setDraftTitle(threadDisplayTitle(item, meta.titles));
  };

  const finishRename = (save: boolean, value: string) => {
    const id = editingRef.current;
    if (!id) return;
    editingRef.current = null;
    setEditingId(null);
    if (!save) return;
    const clean = value.trim();
    const item = [...view.threads, ...view.archivedThreads].find((entry) => entry.id === id);
    if (!item) return;
    const original = item.title?.trim() ?? '';
    controller.renameThread(id, !clean || clean === original ? null : clean);
  };

  const togglePin = (id: string, pinnedNext: boolean) => {
    closeMenu();
    controller.pinThread(id, pinnedNext);
  };

  const moveThread = (id: string, offset: number) => {
    closeMenu();
    controller.moveThread(id, offset);
  };

  const visibleListFor = (item: AgentWorkspaceThread, archived: boolean): AgentWorkspaceThread[] => {
    if (archived) return [...view.archivedThreads].sort((a, b) => b.updatedAt - a.updatedAt);
    const base = filter.mode === 'folder' ? view.threads.filter((thread) => thread.folder === filter.folder) : view.threads;
    return meta.pinned.includes(item.id) ? pinnedThreads(base, meta) : recentThreads(base, { sort, meta });
  };

  const openThreadMenu = (event: React.MouseEvent<HTMLButtonElement>, item: AgentWorkspaceThread) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    const archived = view.meta.archived.includes(item.id);
    const currentFilter = filter;
    const list = currentFilter.mode === 'archived' || archived
      ? [...view.archivedThreads].sort((a, b) => b.updatedAt - a.updatedAt)
      : (() => {
          const base = currentFilter.mode === 'folder' ? view.threads.filter((thread) => thread.folder === currentFilter.folder) : view.threads;
          return meta.pinned.includes(item.id) ? pinnedThreads(base, meta) : recentThreads(base, { sort, meta });
        })();
    void list;
    const height = archived ? 118 : 206;
    setMenu({ kind: 'thread', id: item.id, ...menuPosition(rect, THREAD_MENU_WIDTH, height, 'right') });
  };

  const openSortMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const rect = event.currentTarget.getBoundingClientRect();
    setMenu({ kind: 'sort', ...menuPosition(rect, SORT_MENU_WIDTH, 142, 'right') });
  };

  const openFilterMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (menu?.kind === 'filter') {
      closeMenu();
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const height = Math.min(520, 116 + (view.folders.length + 2) * 46);
    setMenu({ kind: 'filter', ...menuPosition(rect, FILTER_MENU_WIDTH, height, 'left') });
  };

  const onRowDragStart = (event: DragEvent<HTMLDivElement>, item: AgentWorkspaceThread) => {
    if (queryTrim || editingId || !canSwitch || archivedView) {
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

  const onRowDragOver = (event: DragEvent<HTMLDivElement>, item: AgentWorkspaceThread, archived: boolean) => {
    if (!dragId || dragId === item.id || archived) return;
    const from = view.threads.find((entry) => entry.id === dragId);
    if (!from) return;
    const fromPinned = meta.pinned.includes(from.id);
    const toPinned = meta.pinned.includes(item.id);
    if (fromPinned !== toPinned) return;
    if (!view.threads.some((entry) => entry.id === item.id)) return;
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

  const onRowDrop = (event: DragEvent<HTMLDivElement>, item: AgentWorkspaceThread, archived: boolean) => {
    if (archived) return;
    event.preventDefault();
    const from = dragId;
    const before = dropTarget?.id === item.id ? dropTarget.before : true;
    setDragId(null);
    setDropTarget(null);
    if (!from || from === item.id) return;
    controller.reorderThread(from, item.id, before);
  };

  const renderRow = (item: AgentWorkspaceThread, archived: boolean) => {
    const active = view.activeThread?.id === item.id;
    const editing = editingId === item.id;
    const pinned = meta.pinned.includes(item.id);
    const state = archived ? 'Archived' : active && running ? 'Working' : active && busyOpening ? 'Opening…' : 'Idle';
    const stateKind = archived ? 'archived' : active && running ? 'working' : 'idle';
    const time = threadStamp(item.updatedAt);
    const dragClass = dragId === item.id ? ' dragging' : '';
    const overClass = dropTarget && dropTarget.id === item.id && dragId !== item.id ? (dropTarget.before ? ' drop-before' : ' drop-after') : '';
    const locked = !active && !canSwitch;
    const submode = filter.mode === 'folder' && item.folder === filter.folder;
    const folderLabel = view.workbenchPath === item.folder ? item.folderName : item.folderName || folderName(item.folder);
    const draggable = !archived && !queryTrim && !editing && canSwitch;
    return (
      <div
        key={item.id}
        data-id={item.id}
        data-thread-key={item.id}
        data-folder={item.folder}
        className={'agent-rail-item' + (active ? ' active' : '') + (editing ? ' editing' : '') + (locked ? ' locked' : '') + (archived ? ' archived' : '') + (submode ? ' in-folder' : '') + dragClass + overClass}
        role="button"
        tabIndex={0}
        aria-current={active ? 'true' : undefined}
        aria-disabled={locked ? 'true' : undefined}
        draggable={draggable}
        onClick={() => openThread(item)}
        onKeyDown={(event) => {
          if (editing) return;
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            openThread(item);
          }
        }}
        onDragStart={(event) => onRowDragStart(event, item)}
        onDragOver={(event) => onRowDragOver(event, item, archived)}
        onDrop={(event) => onRowDrop(event, item, archived)}
        onDragEnd={() => { setDragId(null); setDropTarget(null); }}
        title={locked ? (running ? 'Stop the running turn before switching threads' : 'Wait for the current thread action to finish') : undefined}
      >
        <span className="agent-rail-grip" aria-hidden="true"><Icon name={archived ? 'archive' : 'more'} size={12} /></span>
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
              <span className="agent-rail-title" title={threadDisplayTitle(item, meta.titles)}>{threadDisplayTitle(item, meta.titles)}</span>
            )}
            {!editing && <span className="agent-rail-time">{time}</span>}
          </span>
          <span className="agent-rail-meta">
            <span className={'agent-rail-state ' + stateKind}>
              {stateKind === 'working' ? <span className="spinner small" aria-hidden="true" /> : stateKind === 'archived' ? <Icon name="archive" size={11} /> : <span className={'dot ' + (active ? 'blue' : 'gray')} />}
              {state}
            </span>
            <span className="agent-rail-sep">·</span>
            {archived || editing ? (
              <span className="agent-rail-folder" title={item.folder}>{folderLabel}</span>
            ) : (
              <button
                type="button"
                className="agent-rail-folder-link"
                data-filter-folder={item.folder}
                title={'Filter threads by ' + folderLabel}
                disabled={!active && !canSwitch}
                onClick={(event) => {
                  event.stopPropagation();
                  openFolderAndThread(item);
                }}
              >
                {folderLabel}
              </button>
            )}
            {!archived && item.folder === view.workbenchPath && view.branch && (
              <>
                <span className="agent-rail-sep">/</span>
                <span className="agent-rail-branch" title={view.branch}>{view.branch}</span>
              </>
            )}
          </span>
        </span>
        {!archived && (
          <span className="agent-rail-actions">
            <button
              type="button"
              className={'agent-rail-icon-btn' + (pinned ? ' pinned' : '')}
              aria-label={pinned ? 'Unpin thread' : 'Pin thread'}
              title={pinned ? 'Unpin' : 'Pin to top'}
              onClick={(event) => {
                event.stopPropagation();
                togglePin(item.id, !pinned);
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
        )}
        {archived && (
          <span className="agent-rail-actions">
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
        )}
      </div>
    );
  };

  const renderDraftRow = () => {
    if (!draftFolder) return null;
    return (
      <div className="agent-rail-item active agent-rail-draft" aria-current="true" data-draft="true" data-folder={draftFolder}>
        <span className="agent-rail-grip" aria-hidden="true" />
        <span className="agent-rail-row-main">
          <span className="agent-rail-row-top">
            <span className="agent-rail-title">New thread</span>
            <span className="agent-rail-time">now</span>
          </span>
          <span className="agent-rail-meta">
            <span className="agent-rail-state idle">
              {busyOpening ? <span className="spinner small" aria-hidden="true" /> : <span className="dot amber" />}
              {busyOpening ? 'Starting…' : 'Draft'}
            </span>
            <span className="agent-rail-sep">·</span>
            <span className="agent-rail-folder" title={draftFolder}>{folderName(draftFolder)}</span>
          </span>
        </span>
      </div>
    );
  };

  const menuItem = menu && menu.kind === 'thread'
    ? [...view.threads, ...view.archivedThreads].find((item) => item.id === menu.id) ?? null
    : null;
  const menuItemArchived = Boolean(menuItem && view.meta.archived.includes(menuItem.id));
  const menuActive = Boolean(menuItem && activeKey === menuItem.id);
  const menuRunning = Boolean(menuItem && menuActive && running && !menuItemArchived);
  const menuBusy = Boolean(menuItem && menuActive && view.busy);
  const menuPinned = Boolean(menuItem && meta.pinned.includes(menuItem.id));
  const menuList = menuItem ? visibleListFor(menuItem, menuItemArchived) : [];
  const menuIndex = menuItem ? menuList.findIndex((item) => item.id === menuItem.id) : -1;

  const filterLabel = filter.mode === 'archived' ? 'Archived' : filter.mode === 'folder' ? folderName(filter.folder) : 'All folders';
  const filterIcon: IconName = filter.mode === 'archived' ? 'archive' : 'folder';
  const filterRow = (value: AgentWorkspaceFilter, icon: IconName, name: string, path: string, count: number, checked: boolean, tag?: string) => (
    <button
      key={name + path}
      type="button"
      role="menuitemradio"
      aria-checked={checked}
      className="agent-rail-pick-row"
      data-filter-value={value.mode === 'folder' ? 'folder:' + value.folder : value.mode}
      onClick={() => {
        closeMenu();
        controller.selectFilter(value);
      }}
    >
      <span className="agent-rail-pick-icon"><Icon name={icon} size={14} /></span>
      <span className="agent-rail-pick-main">
        <span className="agent-rail-pick-name">
          {name}
          {tag && <span className="agent-rail-tag">{tag}</span>}
        </span>
        {path && <span className="agent-rail-pick-path">{path}</span>}
      </span>
      <span className="agent-rail-pick-count">{count}</span>
      {checked && <span className="agent-rail-menu-check"><Icon name="check" size={13} /></span>}
    </button>
  );

  const undoIcon: IconName = view.undo?.kind === 'delete' ? 'trash' : view.undo?.kind === 'archive' ? 'archive' : 'archiveRestore';
  const undoVerb = view.undo?.kind === 'delete' ? 'Deleted' : view.undo?.kind === 'archive' ? 'Archived' : 'Restored';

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
            disabled={!view.canNew}
            onClick={startNewThread}
          >
            <Icon name="plus" size={15} />
          </button>
        </div>
        <div className="agent-rail-filter-row">
          <button
            type="button"
            className={'agent-rail-filter-btn' + (filter.mode !== 'all' ? ' active' : '')}
            id="agent-folder-filter"
            aria-haspopup="menu"
            aria-expanded={menu?.kind === 'filter'}
            title="Filter threads by folder"
            onClick={openFilterMenu}
          >
            <Icon name={filterIcon} size={13} />
            <span className="agent-rail-filter-label">{filterLabel}</span>
            <Icon name="chevronDown" size={10} />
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
        {view.providerId === null && (
          <div className="agent-rail-note">
            <Icon name="info" size={13} />
            <span>Choose an agent provider to use threads with a live session.</span>
          </div>
        )}
        {view.providerId !== null && !ready && (
          <div className="agent-rail-note">
            <Icon name="info" size={13} />
            <span>{view.providerName} ACP is off. Open Workbench to check the provider.</span>
          </div>
        )}
        {view.error && (
          <div className="agent-rail-note error" role="alert">
            <Icon name="alert" size={13} />
            <span>{view.error}</span>
            <button type="button" className="agent-rail-note-action" onClick={() => void controller.refresh()} disabled={loading}>Retry</button>
          </div>
        )}
        {!view.loaded && (
          <div className="agent-rail-state"><span className="spinner small" aria-hidden="true" /> Loading threads…</div>
        )}
        {view.loaded && view.loading && view.threads.length === 0 && view.archivedThreads.length === 0 && (
          <div className="agent-rail-state"><span className="spinner small" aria-hidden="true" /> Loading threads…</div>
        )}
        {view.loaded && matchedCount === 0 && !showDraft && (
          <div className="agent-rail-empty">
            <span className="agent-rail-empty-icon"><Icon name={queryTrim ? 'search' : archivedView ? 'archive' : filter.mode === 'folder' ? 'folder' : 'history'} size={16} /></span>
            <b>
              {queryTrim
                ? 'No threads match'
                : archivedView
                  ? 'No archived threads'
                  : filter.mode === 'folder'
                    ? 'No threads in ' + folderName(filter.folder)
                    : 'No threads yet'}
            </b>
            <span>
              {queryTrim
                ? 'Try a title, a folder, a model or a word from the preview.'
                : archivedView
                  ? 'Threads you archive land here — restore them or delete them permanently.'
                  : filter.mode === 'folder'
                    ? 'Start a thread in this folder, or clear the filter.'
                    : 'Start a thread and it stays in this list, saved locally.'}
            </span>
            {queryTrim ? (
              <button type="button" className="btn small secondary" onClick={() => setQuery('')}>Clear search</button>
            ) : archivedView || filter.mode === 'folder' ? (
              <button type="button" className="btn small secondary" onClick={() => controller.selectFilter({ mode: 'all' })}>Show all folders</button>
            ) : (
              <button type="button" className="btn small secondary" disabled={!view.canNew} onClick={startNewThread}><Icon name="plus" size={12} /> New thread</button>
            )}
          </div>
        )}

        {!archivedView && matchedPinned.length > 0 && (
          <section className="agent-rail-section" aria-label="Pinned threads">
            <div className="agent-rail-section-head">
              <span>Pinned</span>
              <span className="agent-rail-section-count">{matchedPinned.length}</span>
            </div>
            {matchedPinned.map((item) => renderRow(item, false))}
          </section>
        )}

        {!archivedView && (recent.length > 0 || showDraft) && (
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
                <span>{SORT_LABELS[sort]}</span>
                <Icon name="chevronDown" size={10} />
              </button>
            </div>
            {showDraft && renderDraftRow()}
            {recent.map((item) => renderRow(item, false))}
          </section>
        )}

        {archivedView && archivedMatched.length > 0 && (
          <section className="agent-rail-section" aria-label="Archived threads">
            <div className="agent-rail-section-head">
              <span>Archived</span>
              <span className="agent-rail-section-count">{archivedMatched.length}</span>
            </div>
            {archivedMatched.map((item) => renderRow(item, true))}
          </section>
        )}
      </div>

      {view.undo && (
        <div className="agent-rail-undo" role="status" aria-live="polite">
          <Icon name={undoIcon} size={13} />
          <span className="agent-rail-undo-text">{undoVerb} “{view.undo.title}”</span>
          <button type="button" onClick={() => void controller.undo()}>Undo</button>
        </div>
      )}

      {menu && (
        <>
          <div className="agent-rail-scrim" onPointerDown={() => setMenu(null)} />
          <div
            className="agent-rail-menu"
            role="menu"
            style={{ left: menu.x, top: menu.y, width: menu.kind === 'sort' ? SORT_MENU_WIDTH : menu.kind === 'filter' ? FILTER_MENU_WIDTH : THREAD_MENU_WIDTH }}
          >
            {menu.kind === 'sort' && SORT_OPTIONS.map((option) => {
              const on = sort === option;
              return (
                <button
                  key={option}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  className="agent-rail-menu-item"
                  onClick={() => {
                    closeMenu();
                    controller.setSort(option);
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

            {menu.kind === 'filter' && (
              <>
                <div className="agent-rail-pick-head">Filter threads</div>
                {filterRow({ mode: 'all' }, 'layers', 'All folders', '', view.threads.length, filter.mode === 'all')}
                {view.folders.map((folder: AgentWorkspaceFolder) => {
                  const count = view.threads.filter((thread) => thread.folder === folder.path).length;
                  return filterRow(
                    { mode: 'folder', folder: folder.path },
                    'folder',
                    folder.name,
                    folder.path,
                    count,
                    filter.mode === 'folder' && filter.folder === folder.path,
                    folder.workbench ? 'workbench' : undefined,
                  );
                })}
                <div className="agent-rail-menu-sep" />
                {filterRow({ mode: 'archived' }, 'archive', 'Archived', 'Hidden from the active list', view.archivedThreads.length, filter.mode === 'archived')}
              </>
            )}

            {menu.kind === 'thread' && menuItem && menu.confirm && (
              <>
                <p className="agent-rail-menu-note">Stop the running turn and {menu.confirm} this thread?</p>
                <div className="agent-rail-menu-confirm">
                  <button type="button" className="btn small secondary" onClick={() => setMenu(null)}>Cancel</button>
                  <button
                    type="button"
                    className="btn small danger"
                    onClick={() => {
                      const target = menuItem;
                      setMenu(null);
                      if (menu.confirm === 'archive') controller.archiveThread(target);
                      else void controller.deleteThread(target);
                    }}
                  >
                    Stop &amp; {menu.confirm}
                  </button>
                </div>
              </>
            )}

            {menu.kind === 'thread' && menuItem && !menu.confirm && menuItemArchived && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  disabled={view.busy || running}
                  onClick={() => {
                    closeMenu();
                    controller.unarchiveThread(menuItem);
                  }}
                >
                  <Icon name="archiveRestore" size={13} /><span>Restore to active</span>
                </button>
                <button type="button" role="menuitem" className="agent-rail-menu-item" onClick={() => startRename(menuItem)}>
                  <Icon name="edit" size={13} /><span>Rename</span>
                </button>
                <div className="agent-rail-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item danger"
                  disabled={view.busy}
                  onClick={() => {
                    closeMenu();
                    void controller.deleteThread(menuItem);
                  }}
                >
                  <Icon name="trash" size={13} /><span>Delete permanently</span>
                </button>
              </>
            )}

            {menu.kind === 'thread' && menuItem && !menu.confirm && !menuItemArchived && (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  onClick={() => togglePin(menuItem.id, !menuPinned)}
                >
                  <Icon name="pin" size={13} /><span>{menuPinned ? 'Unpin' : 'Pin to top'}</span>
                </button>
                <button type="button" role="menuitem" className="agent-rail-menu-item" onClick={() => startRename(menuItem)}>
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
                  disabled={menuIndex < 0 || menuIndex >= menuList.length - 1}
                  onClick={() => moveThread(menuItem.id, 1)}
                >
                  <Icon name="arrowDown" size={13} /><span>Move down</span>
                </button>
                <div className="agent-rail-menu-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item"
                  disabled={menuBusy && !menuRunning}
                  onClick={() => {
                    if (menuRunning) setMenu({ ...menu, confirm: 'archive' });
                    else {
                      closeMenu();
                      controller.archiveThread(menuItem);
                    }
                  }}
                >
                  <Icon name="archive" size={13} /><span>{menuRunning ? 'Stop & archive…' : 'Archive'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="agent-rail-menu-item danger"
                  disabled={menuBusy && !menuRunning}
                  onClick={() => {
                    if (menuRunning) setMenu({ ...menu, confirm: 'delete' });
                    else {
                      closeMenu();
                      void controller.deleteThread(menuItem);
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
  controller: AgentWorkspaceController;
  contextOpen: boolean;
  contextAvailable: boolean;
  contextTitle?: string;
  onToggleContext: () => void;
  onOpenInWorkbench: () => void;
}

export function AgentThreadHeader({
  controller,
  contextOpen,
  contextAvailable,
  contextTitle,
  onToggleContext,
  onOpenInWorkbench,
}: AgentThreadHeaderProps) {
  const { view } = controller;
  const active = view.activeThread;
  const title = active ? threadDisplayTitle(active, view.meta.titles) : 'New thread';
  const providerOff = view.providerId === null || !view.ready;
  const stateLabel = providerOff
    ? 'Provider off'
    : view.running
      ? 'Working'
      : view.busy
        ? 'Opening…'
        : active
          ? 'Idle'
          : 'Draft';
  const stateClass = providerOff ? 'off' : view.running ? 'working' : 'idle';
  const folderName = view.currentFolderName || folderDisplayName(view.currentFolder);
  return (
    <header className="agent-thread-head">
      <div className="agent-thread-head-main">
        <h1 title={title}>{title}</h1>
        <div className="agent-thread-sub">
          <span className="agent-thread-folder"><Icon name="folder" size={11} /> {folderName}</span>
          {view.branch && (
            <>
              <span className="sep">/</span>
              <span className="mono">{view.branch}</span>
            </>
          )}
          <span className="sep">/</span>
          <span className={'agent-thread-state ' + stateClass}>
            {stateClass === 'working' ? <span className="spinner small" aria-hidden="true" /> : <span className={'dot ' + (providerOff ? 'gray' : active ? 'blue' : 'amber')} />}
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
          disabled={!contextAvailable || !view.ready}
          title={!contextAvailable ? (contextTitle ?? 'Context is available for threads in the open workbench repository') : (contextOpen ? 'Close reference context' : 'Open reference context')}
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
/* Working folder selector (under the composer)                        */
/* ------------------------------------------------------------------ */

export interface AgentFolderSelectorProps {
  controller: AgentWorkspaceController;
  onChooseFolder: () => void;
}

export function AgentFolderSelector({ controller, onChooseFolder }: AgentFolderSelectorProps) {
  const { view } = controller;
  const [open, setOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ left: number; bottom: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const currentFolder = view.currentFolder;
  const currentName = view.currentFolderName || folderDisplayName(currentFolder);
  const canChoose = view.canSwitch;

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node | null;
      if (target && (menuRef.current?.contains(target) || buttonRef.current?.contains(target))) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const toggleMenu = () => {
    if (open) {
      setOpen(false);
      return;
    }
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 320;
    const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
    const bottom = Math.max(8, window.innerHeight - rect.top + 6);
    setMenuPos({ left, bottom });
    setOpen(true);
  };

  const pickFolder = (folder: AgentWorkspaceFolder) => {
    setOpen(false);
    controller.chooseFolder(folder.path);
  };

  return (
    <div className="agent-folder-row">
      <button
        ref={buttonRef}
        type="button"
        className="agent-folder-btn"
        id="agent-folder-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        title="Working folder for new threads"
        onClick={toggleMenu}
      >
        <span className="agent-folder-ico"><Icon name="folder" size={12} /></span>
        <span className="agent-folder-name">{currentName}</span>
        <Icon name="chevronDown" size={10} className="agent-folder-caret" />
        <span className="agent-folder-path">{currentFolder}</span>
      </button>
      {view.folderError && <div className="agent-folder-error" role="alert">{view.folderError}</div>}
      {open && menuPos && (
        <>
          <div className="agent-folder-scrim" onPointerDown={() => setOpen(false)} />
          <div
            ref={menuRef}
            className="agent-folder-menu"
            role="menu"
            aria-label="Working folder"
            style={{ left: menuPos.left, bottom: menuPos.bottom }}
          >
            <div className="agent-rail-pick-head">Working folder</div>
            <div className="agent-folder-menu-sub">New threads run here. Build edits stay inside this folder; the workbench repo stays unchanged.</div>
            {view.folders.map((folder) => {
              const on = folder.path === currentFolder;
              const count = view.threads.filter((thread) => thread.folder === folder.path).length;
              return (
                <button
                  key={folder.path}
                  type="button"
                  role="menuitemradio"
                  aria-checked={on}
                  className="agent-rail-pick-row"
                  data-folder-path={folder.path}
                  disabled={!canChoose}
                  onClick={() => pickFolder(folder)}
                >
                  <span className="agent-rail-pick-icon"><Icon name="folder" size={14} /></span>
                  <span className="agent-rail-pick-main">
                    <span className="agent-rail-pick-name">
                      {folder.name}
                      {folder.workbench && <span className="agent-rail-tag">workbench</span>}
                    </span>
                    <span className="agent-rail-pick-path">{folder.path}</span>
                  </span>
                  {count > 0 && <span className="agent-rail-pick-count">{count}</span>}
                  {on && <span className="agent-rail-menu-check"><Icon name="check" size={13} /></span>}
                </button>
              );
            })}
            <div className="agent-rail-menu-sep" />
            <button
              type="button"
              role="menuitem"
              className="agent-rail-menu-item"
              data-folder-action="choose"
              disabled={!canChoose}
              onClick={() => {
                setOpen(false);
                onChooseFolder();
              }}
            >
              <Icon name="folderPlus" size={13} />
              <span>Choose folder…</span>
              <span className="agent-rail-menu-note-end">picker</span>
            </button>
          </div>
        </>
      )}
    </div>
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

