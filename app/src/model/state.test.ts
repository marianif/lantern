import { describe, expect, it } from 'vitest';
import type { RepoSnapshot } from '../types';
import { normalizeAppState } from '../types';
import {
  choosePartAfterSnapshot,
  filterPaletteItems,
  nextIndex,
  upsertRecent,
} from './state';
import { PALETTE_ENTRIES } from './palette';
import { formatRelativeTime, formatBytes, resolveTheme } from './format';
import { buildFileGroups, supportFileCount } from './files';

const snapshot: RepoSnapshot = {
  repoPath: '/tmp/storyroom',
  repoName: 'storyroom',
  branch: 'main',
  repoFiles: ['apps/api/main.py', 'apps/web/src/App.tsx', 'tests/test_api.py', 'README.md'],
  workingTreeChanges: 1,
  codeMap: { status: 'in_sync', nodes: 3, edges: 1, inSync: true, graphStamp: 'stamp', message: null, trailAvailable: true },
  graph: {
    nodes: [
      { id: 'tests/test_api.py', name: 'test_api.py', kind: 'file', path: 'tests/test_api.py', span: 'L1-L5' },
      { id: 'apps/web/src/App.tsx', name: 'App.tsx', kind: 'file', path: 'apps/web/src/App.tsx', span: 'L1-L10' },
      { id: 'apps/api/main.py', name: 'main.py', kind: 'file', path: 'apps/api/main.py', span: 'L1-L8' },
    ],
    edges: [],
  },
  fetchedAt: 1,
};

describe('app state helpers', () => {
  it('moves reopened repositories to the front and caps the list', () => {
    const base = [
      { path: '/a', name: 'a', lastOpenedAt: 1 },
      { path: '/b', name: 'b', lastOpenedAt: 2 },
    ];
    expect(upsertRecent(base, { path: '/a', name: 'a', lastOpenedAt: 3 }).map((r) => r.path)).toEqual(['/a', '/b']);
    const limited = upsertRecent(base, { path: '/c', name: 'c', lastOpenedAt: 4 }, 2);
    expect(limited.map((r) => r.path)).toEqual(['/c', '/a']);
  });

  it('chooses the first non-support part and keeps a valid previous selection', () => {
    expect(choosePartAfterSnapshot(snapshot, null)).toBe('apps/api');
    expect(choosePartAfterSnapshot(snapshot, 'apps/web')).toBe('apps/web');
    expect(choosePartAfterSnapshot(snapshot, 'gone')).toBe('apps/api');
  });

  it('normalizes older app state without syllabus progress, ignores old coverage marks and keeps valid records', () => {
    const legacy = normalizeAppState({
      theme: 'light',
      recentRepos: [],
      coverage: [{ repoPath: '/repo', targetId: 'orient:territory', chapterId: 'chapter:orientation', kind: 'concept', status: 'covered', visitedAt: 1, anchorHashes: ['abc'] }],
    });
    expect(legacy.theme).toBe('light');
    expect(legacy.syllabusProgress).toEqual({});
    var withProgress = normalizeAppState({
      theme: 'dark',
      syllabusProgress: {
        '/repo': {
          'chapter:area:api': { key: 'k1', seen: ['chapter:area:api:0', 7], readAt: 123, recordedAnchors: ['abc', null] },
          broken: { seen: ['x'] },
          'chapter:area:web': { key: 'k2', seen: 'nope', readAt: 'later', recordedAnchors: 'nope' },
        },
        bad: [],
      },
    });
    expect(Object.keys(withProgress.syllabusProgress)).toEqual(['/repo']);
    expect(withProgress.syllabusProgress['/repo']['chapter:area:api']).toEqual({ key: 'k1', seen: ['chapter:area:api:0'], readAt: 123, recordedAnchors: ['abc'] });
    expect(withProgress.syllabusProgress['/repo'].broken).toBeUndefined();
    expect(withProgress.syllabusProgress['/repo']['chapter:area:web']).toEqual({ key: 'k2', seen: [] });
  });

  it('exposes the V2.2 destinations as available palette items', () => {
    for (const id of ['coverage', 'changes', 'history', 'blast-radius']) {
      const entry = PALETTE_ENTRIES.find((item) => item.id === id);
      expect(entry?.available).toBe(true);
    }
    expect(filterPaletteItems(PALETTE_ENTRIES, 'syllabus').map((item) => item.id)).toContain('coverage');
    expect(filterPaletteItems(PALETTE_ENTRIES, 'adr').map((item) => item.id)).toContain('history');
  });

  it('filters palette items by tokens across label and keywords', () => {
    expect(filterPaletteItems(PALETTE_ENTRIES, '')).toHaveLength(PALETTE_ENTRIES.length);
    expect(filterPaletteItems(PALETTE_ENTRIES, 'trail').map((item) => item.id)).toEqual(['refresh-code-map']);
    expect(filterPaletteItems(PALETTE_ENTRIES, 'go files').map((item) => item.id)).toEqual(['files']);
    expect(filterPaletteItems(PALETTE_ENTRIES, 'dark').map((item) => item.id)).toContain('toggle-theme');
    expect(filterPaletteItems(PALETTE_ENTRIES, 'quick settings').map((item) => item.id)).toContain('settings');
    expect(filterPaletteItems(PALETTE_ENTRIES, 'settings page').map((item) => item.id)).toContain('settings-page');
    expect(filterPaletteItems(PALETTE_ENTRIES, 'zzzz')).toEqual([]);
    expect(nextIndex(0, 3, -1)).toBe(2);
    expect(nextIndex(2, 3, 1)).toBe(0);
    expect(nextIndex(0, 0, 1)).toBe(-1);
  });

  it('formats values and resolves themes deterministically', () => {
    expect(formatRelativeTime(1000, 1000 + 30_000)).toBe('just now');
    expect(formatRelativeTime(1000, 1000 + 3 * 60_000)).toBe('3m ago');
    expect(formatRelativeTime(1000, 1000 + 2 * 3600_000)).toBe('2h ago');
    expect(formatRelativeTime(1000, 1000 + 3 * 86400_000)).toBe('3d ago');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
  });

  it('builds files groups with support hidden or dimmed', () => {
    const visible = buildFileGroups(snapshot.repoFiles, true);
    expect(visible.map((group) => group.id)).toEqual(['apps/api', 'apps/web', '(root)', 'tests']);
    expect(visible.find((group) => group.id === 'apps/web')?.files[0]).toEqual({
      path: 'apps/web/src/App.tsx',
      name: 'App.tsx',
      relative: 'src',
    });
    const hidden = buildFileGroups(snapshot.repoFiles, false);
    expect(hidden.map((group) => group.id)).toEqual(['apps/api', 'apps/web', '(root)']);
    expect(supportFileCount(snapshot.repoFiles)).toBe(1);
  });
});
