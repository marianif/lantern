import { describe, expect, it } from 'vitest';
import type { ReadingRecord, RepoSnapshot, WiringGraph } from '../types';
import { deriveTerritory } from './territory';
import { buildSystemAreas, linksForArea, visibleAreas } from './areas';
import { buildSyllabusProgram, deriveSyllabusOverview, markSyllabusStepSeen } from './syllabus';
import { deriveFlowProposals } from './flow';
import { buildAreaGuideScope } from './guide';
import { parseReadingResult } from './reading';

function n(id: string, kind: string, path: string, span: string) {
  return { id, name: id.includes('#') ? id.split('#')[1] : id.split('/').pop() || id, kind, path, span, body_hash: 'hash-' + id };
}

const graph: WiringGraph = {
  nodes: [
    n('apps/api/routes.py', 'file', 'apps/api/routes.py', 'L1-L60'),
    n('apps/api/routes.py#handler', 'function', 'apps/api/routes.py', 'L5-L20'),
    n('apps/api/routes.py#helper', 'function', 'apps/api/routes.py', 'L25-L35'),
    n('apps/api/main.py', 'file', 'apps/api/main.py', 'L1-L10'),
    n('apps/web/App.tsx', 'file', 'apps/web/App.tsx', 'L1-L20'),
    n('apps/web/App.tsx#App', 'function', 'apps/web/App.tsx', 'L3-L15'),
    n('packages/binder/core.py', 'file', 'packages/binder/core.py', 'L1-L30'),
    n('packages/binder/core.py#validate', 'function', 'packages/binder/core.py', 'L4-L12'),
    n('packages/binder/core.py#ratio', 'function', 'packages/binder/core.py', 'L14-L20'),
    n('README.md', 'file', 'README.md', 'L1-L5'),
    n('tests/test_api.py', 'file', 'tests/test_api.py', 'L1-L20'),
    n('tests/test_api.py#test_handler', 'function', 'tests/test_api.py', 'L4-L12'),
  ],
  edges: [
    { source: 'apps/web/App.tsx#App', target: 'apps/api/routes.py#handler', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'apps/api/routes.py#helper', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'packages/binder/core.py#validate', relation: 'calls' },
    { source: 'packages/binder/core.py#validate', target: 'packages/binder/core.py#ratio', relation: 'calls' },
    { source: 'tests/test_api.py#test_handler', target: 'apps/api/routes.py#handler', relation: 'calls' },
  ],
};

function snapshot(graphValue: WiringGraph): RepoSnapshot {
  return {
    repoPath: '/repo',
    repoName: 'repo',
    branch: 'main',
    repoFiles: ['README.md', 'apps/api/routes.py', 'apps/api/main.py', 'apps/web/App.tsx', 'packages/binder/core.py', 'tests/test_api.py'],
    workingTreeChanges: 0,
    codeMap: { status: 'in_sync', nodes: graphValue.nodes.length, edges: graphValue.edges.length, inSync: true, graphStamp: 'stamp', message: null, trailAvailable: true },
    graph: graphValue,
    fetchedAt: 1,
  };
}

function readingRecord(): ReadingRecord {
  const context = {
    repoPath: '/repo',
    repoName: 'repo',
    graphStamp: 'stamp',
    repoFiles: snapshot(graph).repoFiles,
    graph,
    model: 'opencode-go/test',
    digest: { files: 6, parts: 4, dirs: 0, summaries: 0, docs: 0, learnings: 0, hotspots: 0, chars: 0, truncated: false, limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 } },
  };
  const parsed = parseReadingResult(JSON.stringify({
    title: 'Repo at a glance',
    summary: 'A small web + API system with a binder package.',
    areas: [
      { id: 'web', name: 'Web app', role: 'Experience', summary: 'UI shell.', description: 'The screen that calls the API.', anchors: [{ path: 'apps/web/App.tsx', span: 'L3-L15' }], directories: [] },
      { id: 'api', name: 'API', role: 'Journey API', summary: 'HTTP edge.', description: 'Handles requests through routes.py.', anchors: [{ path: 'apps/api/routes.py', span: 'L1-L60' }], directories: [] },
      { id: 'binder', name: 'Binder', role: 'Engine', summary: 'Validation core.', description: 'Validates and computes ratios.', anchors: [{ path: 'packages/binder/core.py', span: 'L1-L30' }], directories: [] },
    ],
    links: [
      { from: 'web', to: 'api', summary: 'Typed calls', anchors: [{ path: 'apps/web/App.tsx', span: 'L3-L15' }] },
      { from: 'api', to: 'web', summary: 'Reverse claim without a graph edge', anchors: [{ path: 'apps/api/routes.py', span: 'L5-L20' }] },
    ],
    orientation: [
      { title: 'Meet the API', summary: 'Start at the boundary.', target: { kind: 'area', id: 'api' } },
      { title: 'See coverage', summary: 'What is fresh.', target: { kind: 'coverage' } },
    ],
  }), context);
  if (!parsed.record) throw new Error('fixture reading did not parse');
  return parsed.record;
}

describe('system areas', () => {
  it('derives human-labelled fallback areas with no (root) or Other objects and graph links', () => {
    const territory = deriveTerritory(snapshot(graph))!;
    const model = buildSystemAreas(territory, null, graph);
    expect(model.source).toBe('derived');
    expect(model.status).toBe('none');
    const names = visibleAreas(model, true).map((area) => area.name);
    expect(names).toContain('Web app');
    expect(names).toContain('API app');
    expect(names).toContain('Binder');
    expect(names).toContain('Workspace files');
    expect(names).toContain('Tests & scripts');
    expect(names).not.toContain('(root)');
    expect(names).not.toContain('Other');
    expect(model.roles).toEqual(['Applications', 'Packages', 'Foundation', 'Support']);
    const apiArea = model.areas.find((area) => area.name === 'API app')!;
    expect(apiArea.stats.files).toBe(2);
    expect(apiArea.stats.nodes).toBeGreaterThan(0);
    expect(apiArea.primaryPartId).toBe('apps/api');
    expect(apiArea.anchors.length).toBeGreaterThan(0);
    const webToApi = model.links.find((link) => link.fromName === 'Web app' && link.toName === 'API app');
    expect(webToApi).toMatchObject({ graphVerified: true, source: 'graph' });
    expect(webToApi!.total).toBe(1);
    expect(model.coveredFiles + model.unassignedFiles.length).toBe(model.totalFiles);
    expect(visibleAreas(model, false).some((area) => area.kind === 'support')).toBe(false);
  });

  it('merges an agent reading with graph-checked links, stats, freshness and staleness', () => {
    const territory = deriveTerritory(snapshot(graph))!;
    const record = readingRecord();
    const model = buildSystemAreas(territory, record, graph);
    expect(model.source).toBe('agent');
    expect(model.status).toBe('fresh');
    expect(model.areas.map((area) => area.id)).toEqual(['web', 'api', 'binder']);
    expect(model.roles).toEqual(['Experience', 'Journey API', 'Engine']);
    const api = model.areas.find((area) => area.id === 'api')!;
    expect(api.kind).toBe('api');
    expect(api.stats).toMatchObject({ files: 1, nodes: 3, symbols: 2 });
    const webLink = model.links.find((link) => link.id === 'web->api')!;
    expect(webLink).toMatchObject({ source: 'agent', graphVerified: true, total: 1, summary: 'Typed calls' });
    expect(webLink.relations.calls).toBe(1);
    const unverified = model.links.find((link) => link.id === 'api->web')!;
    expect(unverified).toMatchObject({ source: 'agent', graphVerified: false, total: 0 });
    // Graph adds a resolved API -> Binder edge that the reading did not claim.
    const graphLink = model.links.find((link) => link.id === 'api->binder')!;
    expect(graphLink).toMatchObject({ source: 'graph', graphVerified: true, total: 1 });
    expect(linksForArea(model, 'api').outgoing.map((link) => link.id)).toEqual(['api->web', 'api->binder']);
    expect(linksForArea(model, 'api').incoming.map((link) => link.id)).toEqual(['web->api']);
    expect(buildSystemAreas(territory, record, graph, { stale: true }).status).toBe('stale');
  });

  it('builds syllabus chapters by area with real anchor hashes, progress and an anchored Ask scope', () => {
    const territory = deriveTerritory(snapshot(graph))!;
    const flowList = deriveFlowProposals(graph, 'stamp');
    const model = buildSystemAreas(territory, readingRecord(), graph);
    const record = readingRecord();
    const program = buildSyllabusProgram({
      repoPath: '/repo', graphStamp: 'stamp', repoFiles: snapshot(graph).repoFiles, territory, graph, areas: model,
      reading: record.reading, readingFresh: true, readingStale: false,
    });
    const areaChapters = program.chapters.filter((chapter) => chapter.kind === 'area');
    expect(areaChapters.map((chapter) => chapter.areaId)).toEqual(['web', 'api', 'binder']);
    expect(areaChapters[0]).toMatchObject({ id: 'chapter:area:web', title: 'Web app' });
    expect(program.chapters.every((chapter) => chapter.anchorHashes.length > 0)).toBe(true);
    expect(program.chapters[0].steps[0].title).toBe('Read the system map');
    const apiChapter = areaChapters.find((chapter) => chapter.areaId === 'api')!;
    const store = markSyllabusStepSeen({}, '/repo', apiChapter, 0, 100);
    const overview = deriveSyllabusOverview(program, store);
    expect(overview.byAreaId.api).toBe('in_progress');
    expect(overview.nextChapter?.chapter.id).toBe('chapter:area:api');
    expect(overview.read).toBe(0);
    expect(flowList.length).toBeGreaterThan(0);
    const apiArea = model.areas.find((area) => area.id === 'api')!;
    const scope = buildAreaGuideScope(apiArea);
    expect(scope.key).toBe('area:api');
    expect(scope.label).toBe('Ask about API');
    expect(scope.anchors[0]).toMatchObject({ path: 'apps/api/routes.py', startLine: 1, endLine: 60 });
    expect(scope.context).toContain('agent reading');
  });
});
