import { describe, expect, it } from 'vitest';
import type { AgentConversationMeta, AgentHistoryIndex } from '../types';
import {
  AGENT_WORKSPACE_LEGACY_KEY,
  AGENT_WORKSPACE_STORAGE_KEY,
  buildWorkspaceFolders,
  contextThreadKey,
  emptyWorkspaceMeta,
  emptyWorkspaceState,
  filterThreads,
  folderDisplayName,
  mergeVisibleOrder,
  migrateLegacyWorkspaceState,
  moveByOffset,
  moveInList,
  orderedActiveThreads,
  parseContextStore,
  parseShellMode,
  parseWorkspaceState,
  partitionWorkspaceThreads,
  pinnedThreads,
  recentThreads,
  renameThread,
  serializeContextStore,
  serializeWorkspaceState,
  setArchived,
  setCustomOrder,
  setPinned,
  setPinnedOrder,
  threadDisplayTitle,
  threadModelLabel,
  toConversationMeta,
  toWorkspaceThread,
  workspaceStateKey,
  workspaceThreadKey,
} from './agentWorkspace';

function meta(id: string, title: string, updatedAt: number, extra: Partial<AgentConversationMeta> = {}): AgentConversationMeta {
  return {
    id,
    title,
    createdAt: updatedAt,
    updatedAt,
    model: null,
    sessionId: 's-' + id,
    turns: 1,
    preview: title.toLowerCase(),
    ...extra,
  };
}

const A = meta('a', 'Workbench mode', 100);
const B = meta('b', 'Thread rail', 300);
const C = meta('c', 'Context pane', 200);
const D = meta('d', 'Notes', 50);

const LANTERN = { path: '/Users/marianif/Developer/lantern', name: 'lantern' };
const STORYROOM = { path: '/Users/marianif/Developer/storyroom', name: 'storyroom' };
const DESKTOP = { path: '/Users/marianif/Desktop', name: 'Desktop' };

function thread(folder: typeof LANTERN, item: AgentConversationMeta) {
  return toWorkspaceThread(folder, item);
}

describe('agent workspace model', () => {
  it('parses the shell mode defensively', () => {
    expect(parseShellMode('agent')).toBe('agent');
    expect(parseShellMode('workbench')).toBe('workbench');
    expect(parseShellMode('nope')).toBe('workbench');
    expect(parseShellMode(null)).toBe('workbench');
  });

  it('parses the multi-folder workspace state defensively and round-trips it', () => {
    expect(parseWorkspaceState(null)).toEqual(emptyWorkspaceState());
    expect(parseWorkspaceState('not json')).toEqual(emptyWorkspaceState());
    const parsed = parseWorkspaceState({
      sort: 'bogus',
      folders: [{ path: ' /Users/marianif/Desktop ', name: ' Desktop ' }, { path: '/Users/marianif/Desktop', name: 'Duplicate' }, { path: '  ' }, null],
      meta: { pinned: ['a', 'a', 3, ''], order: 'x', titles: { a: '  Renamed  ', b: '   ', c: 42 }, archived: ['c', 'c', ''] },
      active: { kind: 'thread', folder: '/repo', conversationId: 'c1', key: 'ignored' },
    });
    expect(parsed).toEqual({
      sort: 'recent',
      folders: [{ path: '/Users/marianif/Desktop', name: 'Desktop' }],
      meta: { pinned: ['a'], order: [], titles: { a: 'Renamed' }, archived: ['c'] },
      active: { kind: 'thread', key: '/repo::c1', folder: '/repo', conversationId: 'c1' },
    });
    const draft = parseWorkspaceState({ active: { kind: 'draft', folder: '/repo' }, sort: 'az' });
    expect(draft.active).toEqual({ kind: 'draft', folder: '/repo' });
    expect(draft.sort).toBe('az');
    expect(parseWorkspaceState({ active: { kind: 'thread', folder: '/repo' } }).active).toBeNull();
    expect(parseWorkspaceState({ active: { kind: 'draft', folder: ' ' } }).active).toBeNull();
    const state = {
      sort: 'custom' as const,
      folders: [{ path: DESKTOP.path, name: DESKTOP.name }],
      meta: { pinned: ['p'], order: ['o'], titles: { t: 'Title' }, archived: ['x'] },
      active: { kind: 'draft' as const, folder: '/repo' },
    };
    expect(parseWorkspaceState(serializeWorkspaceState(state))).toEqual(state);
  });

  it('lifts legacy single-folder metadata into composite keys', () => {
    const legacy = {
      [workspaceStateKey(LANTERN.path, null)]: {
        sort: 'custom',
        meta: { pinned: ['a'], order: ['b', 'c'], titles: { a: 'Mine' } },
      },
    };
    const migrated = migrateLegacyWorkspaceState(JSON.stringify(legacy), workspaceStateKey(LANTERN.path, null), LANTERN.path);
    expect(migrated).toEqual({
      sort: 'custom',
      folders: [],
      meta: {
        pinned: [workspaceThreadKey(LANTERN.path, 'a')],
        order: [workspaceThreadKey(LANTERN.path, 'b'), workspaceThreadKey(LANTERN.path, 'c')],
        titles: { [workspaceThreadKey(LANTERN.path, 'a')]: 'Mine' },
        archived: [],
      },
      active: null,
    });
    expect(migrateLegacyWorkspaceState(legacy, 'other::', LANTERN.path)).toBeNull();
    expect(migrateLegacyWorkspaceState('bad', workspaceStateKey(LANTERN.path, null), LANTERN.path)).toBeNull();
    expect(AGENT_WORKSPACE_STORAGE_KEY).not.toBe(AGENT_WORKSPACE_LEGACY_KEY);
  });

  it('builds deduplicated folders: workbench first, then extras, then recent repositories', () => {
    const folders = buildWorkspaceFolders(
      { path: LANTERN.path, name: 'lantern' },
      [{ path: DESKTOP.path, name: 'Desktop' }, { path: STORYROOM.path, name: 'storyroom' }],
      [{ path: LANTERN.path, name: 'lantern' }, { path: STORYROOM.path, name: 'storyroom' }],
    );
    expect(folders).toEqual([
      { path: LANTERN.path, name: 'lantern', workbench: true },
      { path: DESKTOP.path, name: 'Desktop' },
      { path: STORYROOM.path, name: 'storyroom' },
    ]);
    expect(buildWorkspaceFolders(null, [], [])).toEqual([]);
    expect(folderDisplayName('/Users/marianif/Notes/agent-demo/')).toBe('agent-demo');
    expect(folderDisplayName('/')).toBe('/');
  });

  it('tags threads with composite keys and splits active from archived histories', () => {
    const lanternThread = thread(LANTERN, A);
    expect(lanternThread.id).toBe(workspaceThreadKey(LANTERN.path, 'a'));
    expect(lanternThread.conversationId).toBe('a');
    expect(lanternThread.folderName).toBe('lantern');
    expect(toConversationMeta(lanternThread)).toEqual(A);

    const histories: Record<string, AgentHistoryIndex> = {
      [LANTERN.path]: { version: 1, activeId: 'a', conversations: [A, B] },
      [STORYROOM.path]: { version: 1, activeId: null, conversations: [C] },
      [DESKTOP.path]: { version: 1, activeId: null, conversations: [] },
    };
    const folders = buildWorkspaceFolders({ path: LANTERN.path, name: 'lantern' }, [{ path: DESKTOP.path, name: 'Desktop' }], [{ path: STORYROOM.path, name: 'storyroom' }]);
    const archivedKey = workspaceThreadKey(STORYROOM.path, 'c');
    const split = partitionWorkspaceThreads(folders, histories, [archivedKey]);
    expect(split.active.map((item) => item.id)).toEqual([workspaceThreadKey(LANTERN.path, 'a'), workspaceThreadKey(LANTERN.path, 'b')]);
    expect(split.archived.map((item) => item.id)).toEqual([archivedKey]);
    expect(split.archived[0].folder).toBe(STORYROOM.path);
    // Unknown archived keys and missing folder histories are ignored.
    expect(partitionWorkspaceThreads(folders, { [LANTERN.path]: histories[LANTERN.path] }, ['missing']).archived).toEqual([]);
  });

  it('pins to the end, keeps hidden pinned ids and unpins', () => {
    let m = emptyWorkspaceMeta();
    m = setPinned(m, 'a', true);
    m = setPinned(m, 'b', true);
    expect(m.pinned).toEqual(['a', 'b']);
    m = setPinned(m, 'c', true, ['a', 'b']);
    expect(m.pinned).toEqual(['a', 'b', 'c']);
    // Reorder only visible pinned ids; hidden ones keep their place after the visible list.
    expect(setPinnedOrder(m, ['c', 'a']).pinned).toEqual(['c', 'a', 'b']);
    expect(setPinned(m, 'b', false).pinned).toEqual(['a', 'c']);
  });

  it('orders pinned and recent lists by sort mode, including composite threads', () => {
    const state = { ...emptyWorkspaceState(), meta: { ...emptyWorkspaceMeta(), pinned: ['c'], order: [], titles: { a: 'Zulu' } } };
    expect(pinnedThreads([A, B, C], state.meta).map((x) => x.id)).toEqual(['c']);
    // Recent drops pinned conversations; default is updatedAt desc.
    expect(recentThreads([A, B, C, D], state).map((x) => x.id)).toEqual(['b', 'a', 'd']);
    // A-Z uses the custom title when present.
    expect(recentThreads([A, B, C, D], { ...state, sort: 'az' }).map((x) => x.id)).toEqual(['d', 'b', 'a']);
    // Custom order puts listed ids first and newer unlisted ids in front by updatedAt.
    const custom = { ...state, sort: 'custom' as const, meta: { ...state.meta, order: ['d', 'a'] } };
    expect(recentThreads([A, B, C, D], custom).map((x) => x.id)).toEqual(['b', 'd', 'a']);
    const full = { ...custom, meta: setCustomOrder(custom.meta, ['d', 'a', 'b']) };
    expect(recentThreads([A, B, C, D], full).map((x) => x.id)).toEqual(['d', 'a', 'b']);
    expect(orderedActiveThreads([A, B, C, D], full).map((x) => x.id)).toEqual(['c', 'd', 'a', 'b']);

    // Generic ordering works on folder-tagged threads with composite keys.
    const t1 = thread(LANTERN, meta('one', 'One', 10));
    const t2 = thread(STORYROOM, meta('two', 'Two', 20));
    const g = { sort: 'recent' as const, meta: { ...emptyWorkspaceMeta(), pinned: [t1.id] } };
    expect(orderedActiveThreads([t1, t2], g).map((item) => item.id)).toEqual([t1.id, t2.id]);
  });

  it('merges a reordered visible subset without moving hidden rows', () => {
    const full = ['a', 'b', 'c', 'd', 'e'];
    const visible = ['b', 'd'];
    expect(mergeVisibleOrder(full, visible, ['d', 'b'])).toEqual(['a', 'd', 'c', 'b', 'e']);
    expect(mergeVisibleOrder(full, visible, visible)).toEqual(full);
    expect(mergeVisibleOrder(['x', 'y'], ['x'], ['y', 'x'])).toEqual(['y', 'x']);
    expect(mergeVisibleOrder(full, ['a', 'e'], ['e', 'a'])).toEqual(['e', 'b', 'c', 'd', 'a']);
  });

  it('moves items in a list and by offset', () => {
    expect(moveInList(['a', 'b', 'c', 'd'], 'd', 'b', true)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveInList(['a', 'b', 'c', 'd'], 'a', 'c', false)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveInList(['a', 'b'], 'a', 'a', true)).toEqual(['a', 'b']);
    expect(moveByOffset(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveByOffset(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveByOffset(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
  });

  it('archives and restores keys without touching pins, order or titles', () => {
    let m = setPinned(emptyWorkspaceMeta(), 'a', true);
    m = setCustomOrder(m, ['b', 'a']);
    m = renameThread(m, 'a', 'Mine');
    m = setArchived(m, 'a', true);
    m = setArchived(m, 'a', true);
    expect(m.archived).toEqual(['a']);
    expect(m.pinned).toEqual(['a']);
    expect(m.order).toEqual(['b', 'a']);
    expect(m.titles).toEqual({ a: 'Mine' });
    m = setArchived(m, 'a', false);
    expect(m.archived).toEqual([]);
  });

  it('renames and clears custom titles without touching stored history metadata', () => {
    let m = emptyWorkspaceMeta();
    m = renameThread(m, 'a', '  My thread  ');
    m = renameThread(m, 'b', '   ');
    expect(m.titles).toEqual({ a: 'My thread' });
    expect(threadDisplayTitle(A, m.titles)).toBe('My thread');
    expect(threadDisplayTitle(B, m.titles)).toBe('Thread rail');
    m = renameThread(m, 'a', '');
    expect(m.titles).toEqual({});
  });

  it('filters by custom title, title, preview, model and folder', () => {
    const items = [A, B, { ...C, model: 'deepseek/v4-flash', preview: 'special preview' }];
    expect(filterThreads(items, '  ', {}).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(filterThreads(items, 'rail', {}).map((x) => x.id)).toEqual(['b']);
    expect(filterThreads(items, 'flash', {}).map((x) => x.id)).toEqual(['c']);
    expect(filterThreads(items, 'my custom', { a: 'My custom title' }).map((x) => x.id)).toEqual(['a']);
    expect(filterThreads(items, 'missing', {})).toEqual([]);

    const tagged = [thread(LANTERN, A), thread(STORYROOM, B), thread(DESKTOP, C)];
    expect(filterThreads(tagged, 'storyroom', {}).map((x) => x.id)).toEqual([thread(STORYROOM, B).id]);
    expect(filterThreads(tagged, 'Desktop', {}).map((x) => x.id)).toEqual([thread(DESKTOP, C).id]);
    expect(filterThreads(tagged, '/Users/marianif/Desktop', {}).map((x) => x.id)).toEqual([thread(DESKTOP, C).id]);
  });

  it('shortens model labels and parses context preferences per thread', () => {
    expect(threadModelLabel('provider/deepseek-v4-flash', 'OpenCode')).toBe('deepseek v4 flash');
    expect(threadModelLabel(null, 'OpenCode')).toBe('OpenCode');
    expect(threadModelLabel('opencode', 'OpenCode')).toBe('opencode');
    expect(contextThreadKey('/repo', null, null)).toBe('/repo::::blank');
    expect(contextThreadKey('/repo', null, 'c1')).toBe('/repo::::c1');
    expect(contextThreadKey('/repo', 'scope', 'c1')).toBe('/repo::scope::c1');
    const contextStore = parseContextStore(JSON.stringify({
      [contextThreadKey('/repo', null, 'c1')]: { open: true, tab: 'flow' },
      bad: { open: 'yes', tab: 'flow' },
      other: { open: false, tab: 'nope' },
      [contextThreadKey('/repo', null, 'c2')]: { open: false, tab: 'system' },
    }));
    expect(contextStore).toEqual({ '/repo::::c1': { open: true, tab: 'flow' }, '/repo::::c2': { open: false, tab: 'system' } });
    expect(parseContextStore(serializeContextStore(contextStore))).toEqual(contextStore);
  });
});
