import { describe, expect, it } from 'vitest';
import type { AgentConversationMeta } from '../types';
import {
  contextThreadKey,
  emptyWorkspaceState,
  emptyWorkspaceMeta,
  filterThreads,
  moveByOffset,
  moveInList,
  parseContextStore,
  parseShellMode,
  parseWorkspaceState,
  parseWorkspaceStore,
  pinnedThreads,
  recentThreads,
  renameThread,
  serializeContextStore,
  serializeWorkspaceState,
  setCustomOrder,
  setPinned,
  setPinnedOrder,
  threadDisplayTitle,
  threadModelLabel,
  workspaceStateKey,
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

describe('agent workspace model', () => {
  it('parses the shell mode defensively', () => {
    expect(parseShellMode('agent')).toBe('agent');
    expect(parseShellMode('workbench')).toBe('workbench');
    expect(parseShellMode('nope')).toBe('workbench');
    expect(parseShellMode(null)).toBe('workbench');
  });

  it('parses stored workspace state defensively and round-trips it', () => {
    expect(parseWorkspaceState(null)).toEqual(emptyWorkspaceState());
    expect(parseWorkspaceState('not json')).toEqual(emptyWorkspaceState());
    expect(parseWorkspaceState({ sort: 'bogus', meta: { pinned: ['a', 'a', 3, ''], order: 'x', titles: { a: '  Renamed  ', b: '   ', c: 42 } } }))
      .toEqual({ sort: 'recent', meta: { pinned: ['a'], order: [], titles: { a: 'Renamed' } } });
    const state = { sort: 'custom' as const, meta: { pinned: ['b'], order: ['c', 'a'], titles: { a: 'Alpha' } } };
    const raw = serializeWorkspaceState(state);
    expect(parseWorkspaceState(raw)).toEqual(state);
    expect(parseWorkspaceStore(JSON.stringify({ [workspaceStateKey('/repo', null)]: state, bad: { sort: 'az' } })))
      .toEqual({ '/repo::': state, bad: { sort: 'az', meta: emptyWorkspaceMeta() } });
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

  it('orders pinned and recent lists by sort mode', () => {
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
  });

  it('moves items in a list and by offset', () => {
    expect(moveInList(['a', 'b', 'c', 'd'], 'd', 'b', true)).toEqual(['a', 'd', 'b', 'c']);
    expect(moveInList(['a', 'b', 'c', 'd'], 'a', 'c', false)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveInList(['a', 'b'], 'a', 'a', true)).toEqual(['a', 'b']);
    expect(moveByOffset(['a', 'b', 'c'], 'c', -1)).toEqual(['a', 'c', 'b']);
    expect(moveByOffset(['a', 'b', 'c'], 'a', -1)).toEqual(['a', 'b', 'c']);
    expect(moveByOffset(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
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

  it('filters by custom title, title, preview and model', () => {
    const items = [A, B, { ...C, model: 'deepseek/v4-flash', preview: 'special preview' }];
    expect(filterThreads(items, '  ', {}).map((x) => x.id)).toEqual(['a', 'b', 'c']);
    expect(filterThreads(items, 'rail', {}).map((x) => x.id)).toEqual(['b']);
    expect(filterThreads(items, 'flash', {}).map((x) => x.id)).toEqual(['c']);
    expect(filterThreads(items, 'my custom', { a: 'My custom title' }).map((x) => x.id)).toEqual(['a']);
    expect(filterThreads(items, 'missing', {})).toEqual([]);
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
