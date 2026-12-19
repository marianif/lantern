import { describe, expect, it } from 'vitest';
import type { RepoSnapshot, WiringGraph } from '../types';
import { deriveTerritory, findFileInTerritory, relationSummary } from './territory';
import { isSupportPath, parseSpan, partIdForPath, partKind } from './support';

function snapshotWith(graph: WiringGraph | null, status: 'in_sync' | 'behind' | 'unavailable' = 'in_sync'): RepoSnapshot {
  return {
    repoPath: '/tmp/storyroom',
    repoName: 'storyroom',
    branch: 'main',
    repoFiles: [],
    workingTreeChanges: 0,
    codeMap: {
      status,
      nodes: graph?.nodes.length ?? 0,
      edges: graph?.edges.length ?? 0,
      inSync: status === 'in_sync',
      graphStamp: 'abc123',
      message: null,
      trailAvailable: true,
    },
    graph,
    fetchedAt: 1,
  };
}

const graph: WiringGraph = {
  nodes: [
    { id: 'apps/api/main.py', name: 'main.py', kind: 'file', path: 'apps/api/main.py', span: 'L1-L20' },
    { id: 'apps/api/routes.py', name: 'routes.py', kind: 'file', path: 'apps/api/routes.py', span: 'L1-L80' },
    { id: 'apps/api/routes.py#handler', name: 'handler', kind: 'function', path: 'apps/api/routes.py', span: 'L10-L18' },
    { id: 'apps/web/src/main.tsx', name: 'main.tsx', kind: 'file', path: 'apps/web/src/main.tsx', span: 'L1-L12' },
    { id: 'apps/web/src/App.tsx', name: 'App.tsx', kind: 'file', path: 'apps/web/src/App.tsx', span: 'L1-L30' },
    { id: 'packages/binder/core.py', name: 'core.py', kind: 'file', path: 'packages/binder/core.py', span: 'L1-L50' },
    { id: 'packages/binder/core.py#Binder', name: 'Binder', kind: 'class', path: 'packages/binder/core.py', span: 'L5-L22' },
    { id: 'packages/operators/image.py', name: 'image.py', kind: 'file', path: 'packages/operators/image.py', span: 'L1-L30' },
    { id: 'packages/operators/image.py#Image', name: 'Image', kind: 'class', path: 'packages/operators/image.py', span: 'L3-L12' },
    { id: 'tests/test_api.py', name: 'test_api.py', kind: 'file', path: 'tests/test_api.py', span: 'L1-L40' },
    { id: 'tests/test_api.py#test_route', name: 'test_route', kind: 'function', path: 'tests/test_api.py', span: 'L8-L15' },
    { id: 'scripts/seed.py', name: 'seed.py', kind: 'file', path: 'scripts/seed.py', span: 'L1-L9' },
    { id: 'README.md', name: 'README.md', kind: 'file', path: 'README.md', span: 'L1-L5' },
  ],
  edges: [
    { source: 'apps/api/routes.py', target: 'apps/api/routes.py#handler', relation: 'contains' },
    { source: 'packages/binder/core.py', target: 'packages/binder/core.py#Binder', relation: 'contains' },
    { source: 'packages/operators/image.py', target: 'packages/operators/image.py#Image', relation: 'contains' },
    { source: 'tests/test_api.py', target: 'tests/test_api.py#test_route', relation: 'contains' },
    { source: 'apps/api/routes.py#handler', target: 'packages/binder/core.py#Binder', relation: 'calls' },
    { source: 'tests/test_api.py#test_route', target: 'packages/operators/image.py#Image', relation: 'calls' },
    { source: 'tests/test_api.py#test_route', target: 'apps/api/routes.py#handler', relation: 'references' },
    { source: 'apps/api/routes.py', target: 'fastapi', relation: 'imports' },
    { source: 'apps/web/src/main.tsx', target: './App', relation: 'imports' },
  ],
};

describe('path helpers', () => {
  it('parses line spans', () => {
    expect(parseSpan('L135-L141')).toEqual({ start: 135, end: 141 });
    expect(parseSpan('L12')).toEqual({ start: 12, end: 12 });
    expect(parseSpan('garbage')).toBeNull();
    expect(parseSpan('L9-L2')).toBeNull();
  });

  it('groups paths into stable parts and detects support', () => {
    expect(partIdForPath('apps/api/storyroom_api/journey/routes.py')).toBe('apps/api');
    expect(partIdForPath('apps/web/src/App.tsx')).toBe('apps/web');
    expect(partIdForPath('packages/binder/core.py')).toBe('packages/binder');
    expect(partIdForPath('packages/__init__.py')).toBe('packages');
    expect(partIdForPath('tests/test_api.py')).toBe('tests');
    expect(partIdForPath('scripts/seed.py')).toBe('scripts');
    expect(partIdForPath('README.md')).toBe('(root)');
    expect(isSupportPath('tests/test_api.py')).toBe(true);
    expect(isSupportPath('scripts/seed.py')).toBe(true);
    expect(isSupportPath('apps/web/src/App.test.tsx')).toBe(true);
    expect(isSupportPath('apps/web/src/App.tsx')).toBe(false);
    expect(partKind('apps/api')).toBe('app');
    expect(partKind('packages/binder')).toBe('package');
    expect(partKind('tests')).toBe('support');
  });
});

describe('deriveTerritory', () => {
  it('derives parts, cross-part edges, entry candidates, hotspots and unknowns from a graph', () => {
    const model = deriveTerritory(snapshotWith(graph))!;
    expect(model).not.toBeNull();
    expect(model.parts.map((part) => part.id)).toEqual([
      'apps/api',
      'apps/web',
      'packages/binder',
      'packages/operators',
      '(root)',
      'scripts',
      'tests',
    ]);
    expect(model.fileCount).toBe(9);
    expect(model.symbolCount).toBe(4);
    expect(model.nodeCount).toBe(13);
    expect(model.edgeCount).toBe(9);
    expect(model.unresolvedEdges).toBe(2);
    expect(model.resolvedEdges).toBe(7);
    expect(model.crossPartEdgeCount).toBe(3);

    expect(model.edges.map((edge) => edge.id)).toEqual([
      'apps/api->packages/binder',
      'tests->apps/api',
      'tests->packages/operators',
    ]);
    const api = model.parts.find((part) => part.id === 'apps/api')!;
    expect(api.fileCount).toBe(2);
    expect(api.nodeCount).toBe(3);
    expect(api.symbolCount).toBe(1);
    expect(api.languages).toEqual(['python']);
    expect(api.dependsOn[0].partId).toBe('packages/binder');
    expect(api.usedBy[0].partId).toBe('tests');
    expect(relationSummary(model.edges[0].relations)).toBe('1 calls');

    expect(model.entryPoints.map((entry) => entry.path)).toEqual([
      'apps/api/main.py',
      'apps/web/src/main.tsx',
      'apps/web/src/App.tsx',
      'apps/api/routes.py',
    ]);
    expect(model.entryPoints[0].reason).toBe('Python entry module');

    expect(model.hotspots).toHaveLength(3);
    expect(model.hotspots.map((spot) => spot.name).sort()).toEqual(['Binder', 'Image', 'handler']);
    expect(model.hotspots.every((spot) => spot.incoming === 1)).toBe(true);

    expect(model.languages).toEqual(['python', 'typescript']);
    expect(findFileInTerritory(model, 'apps/api/routes.py')?.part.id).toBe('apps/api');
    expect(findFileInTerritory(model, 'not/here.py')).toBeNull();
  });

  it('returns a model for a behind code map and null when unavailable', () => {
    expect(deriveTerritory(snapshotWith(graph, 'behind'))?.parts.length).toBeGreaterThan(0);
    expect(deriveTerritory(snapshotWith(graph, 'unavailable'))).toBeNull();
    expect(deriveTerritory(snapshotWith(null))).toBeNull();
  });
});
