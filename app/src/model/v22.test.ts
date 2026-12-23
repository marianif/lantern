import { describe, expect, it } from 'vitest';
import type { ChangeSet, DecisionRecord, WiringGraph } from '../types';
import { deriveFlowProposals } from './flow';
import { deriveChangeEntry, parseUnifiedDiff } from './changes';
import { buildKnownPaths, commitsForPart, currentCheckForCommit, decisionsForPart, extractReferencedPaths, reasoningCheckForDecision } from './history';
import { buildScenarios, deriveBlastRadius, deriveLeaf, listLeafCandidates, pickDefaultBlastAnchor } from './blast';

function n(id: string, kind: string, path: string, span: string, extra: Record<string, unknown> = {}) {
  return { id, name: id.includes('#') ? id.split('#')[1] : id.split('/').pop() || id, kind, path, span, body_hash: 'hash-' + id, ...extra };
}

const graph: WiringGraph = {
  nodes: [
    n('apps/api/routes.py', 'file', 'apps/api/routes.py', 'L1-L60'),
    n('apps/api/routes.py#handler', 'function', 'apps/api/routes.py', 'L5-L20'),
    n('apps/api/routes.py#helper', 'function', 'apps/api/routes.py', 'L25-L35'),
    n('apps/api/main.py', 'file', 'apps/api/main.py', 'L1-L10'),
    n('apps/web/App.tsx', 'file', 'apps/web/App.tsx', 'L1-L20'),
    n('apps/web/App.tsx#App', 'function', 'apps/web/App.tsx', 'L3-L15'),
    n('apps/web/App.tsx#leaf', 'function', 'apps/web/App.tsx', 'L16-L18'),
    n('packages/binder/core.py', 'file', 'packages/binder/core.py', 'L1-L30'),
    n('packages/binder/core.py#validate', 'function', 'packages/binder/core.py', 'L4-L12'),
    n('packages/binder/core.py#ratio', 'function', 'packages/binder/core.py', 'L14-L20'),
    n('tests/test_api.py', 'file', 'tests/test_api.py', 'L1-L20'),
    n('tests/test_api.py#test_handler', 'function', 'tests/test_api.py', 'L4-L12'),
  ],
  edges: [
    { source: 'apps/api/routes.py#handler', target: 'packages/binder/core.py#validate', relation: 'calls' },
    { source: 'packages/binder/core.py#validate', target: 'packages/binder/core.py#ratio', relation: 'calls' },
    { source: 'tests/test_api.py#test_handler', target: 'apps/api/routes.py#handler', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'apps/api/routes.py#helper', relation: 'calls' },
    { source: 'apps/web/App.tsx#App', target: 'apps/api/routes.py#handler', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'missing.module', relation: 'imports' },
  ],
};

describe('change entry and diff proof', () => {
  const set: ChangeSet = {
    repoPath: '/repo',
    branch: 'main',
    fetchedAt: 1,
    stats: { files: 4, added: 12, removed: 3 },
    files: [
      { path: 'apps/api/routes.py', status: 'modified', added: 4, removed: 2, diff: 'diff --git a/apps/api/routes.py b/apps/api/routes.py\n@@ -5,2 +5,3 @@\n-old\n+new\n+extra\n context' },
      { path: 'apps/web/v22NewBoundary.tsx', status: 'untracked', added: 6, removed: 0, diff: '' },
      { path: 'tests/test_api.py', status: 'modified', added: 2, removed: 1, diff: '' },
      { path: 'docs/note.md', status: 'modified', added: 0, removed: 0, diff: '' },
    ],
  };

  it('groups mapped files into derived units and puts noise in safe-to-skim', () => {
    const model = deriveChangeEntry(set, graph);
    expect(model.units.map((unit) => unit.partId)).toEqual(['apps/web', 'apps/api']);
    expect(model.units[0].kind).toBe('new_boundary');
    expect(model.units[0].files[0].path).toBe('apps/web/v22NewBoundary.tsx');
    expect(model.units[0].files[0].mapped).toBe(true);
    expect(model.units[0].files[0].graphSpan).toBeNull();
    expect(model.units[1].kind).toBe('consumer');
    expect(model.units[1].anchors[0].path).toBe('apps/api/routes.py');
    expect(model.noiseFiles.map((file) => file.path)).toEqual(['docs/note.md', 'tests/test_api.py']);
    expect(model.noiseFiles.every((file) => file.noise && !file.mapped)).toBe(true);
    expect(model.stats.parts).toBe(2);
    expect(model.mappedFiles).toBe(2);
  });

  it('parses unified diff hunks and supports truncation', () => {
    const parsed = parseUnifiedDiff(set.files[0].diff);
    expect(parsed.additions).toBe(2);
    expect(parsed.deletions).toBe(1);
    expect(parsed.lines.map((line) => line.type)).toEqual(['hunk', 'remove', 'add', 'add', 'context']);
    expect(parsed.lines[1]).toMatchObject({ oldLine: 5, newLine: null, text: 'old' });
    expect(parsed.lines[2]).toMatchObject({ oldLine: null, newLine: 5, text: 'new' });
    expect(parseUnifiedDiff(set.files[0].diff, 2).truncated).toBe(true);
  });
});

describe('history and why', () => {
  const decisions: DecisionRecord[] = [
    {
      id: 'adr:0004',
      title: 'ADR 0004 — The agent is outside the product',
      date: '2026-12-13',
      status: 'accepted',
      source: 'adr',
      sourceRef: 'docs/adr/0004-agent.md',
      quote: 'The agent writes through the same door as the UI.',
      body: 'routes.py handler talks to store.py; docs/adr/0004-agent.md records the boundary.',
    },
  ];

  it('matches decisions to a part and runs a live path check', () => {
    const part = { id: 'apps/api', files: [{ path: 'apps/api/routes.py' }, { path: 'apps/api/main.py' }], languages: ['python'] } as never;
    expect(decisionsForPart(decisions, part)).toHaveLength(1);
    expect(extractReferencedPaths(decisions[0])).toContain('docs/adr/0004-agent.md');
    const ok = reasoningCheckForDecision(decisions[0], graph, ['apps/api/routes.py', 'docs/adr/0004-agent.md', 'store.py']);
    expect(ok.result).toBe('agrees');
    const missing = reasoningCheckForDecision(decisions[0], null, ['apps/api/routes.py']);
    expect(['contradicts', 'unknown']).toContain(missing.result);
    const none = reasoningCheckForDecision({ ...decisions[0], quote: 'No code path here.', body: 'No refs.' }, graph, null);
    expect(none.result).toBe('unknown');
    const frameworkOnly: DecisionRecord = { ...decisions[0], quote: 'Built with Next.js + React.', body: 'Node.js on the server.' };
    expect(extractReferencedPaths(frameworkOnly)).toEqual([]);
    expect(reasoningCheckForDecision(frameworkOnly, graph, ['apps/api/routes.py']).result).toBe('unknown');
    const known = buildKnownPaths(graph, ['apps/api/routes.py', 'docs/adr/0004-agent.md', 'store.py']);
    expect(known.has('apps/api/routes.py')).toBe(true);
    expect(reasoningCheckForDecision(decisions[0], graph, ['apps/api/routes.py', 'docs/adr/0004-agent.md', 'store.py'], known).result).toBe(ok.result);
  });

  it('checks commit files against the current repo and matches commits to parts', () => {
    const commit = { hash: 'a'.repeat(40), shortHash: 'aaaaaaa', author: 'A', date: '2026-12-19T00:00:00Z', subject: 'Change routes', body: '', parents: [], refs: [], files: ['apps/api/routes.py', 'docs/old.md'] };
    const partial = currentCheckForCommit(commit, graph, ['apps/api/routes.py']);
    expect(partial.status).toBe('partial');
    expect(partial.text).toContain('1 of 2 files');
    const part = { id: 'apps/api', files: [], languages: ['python'] } as never;
    expect(commitsForPart([commit], part)).toHaveLength(1);
  });
});

describe('blast radius, scenarios and leaf', () => {
  it('derives callers, callees, indirect callers, tests, flows and scenarios', () => {
    const flows = deriveFlowProposals(graph, 'stamp');
    const radius = deriveBlastRadius(graph, 'apps/api/routes.py#handler', flows, 'stamp')!;
    expect(radius.callers.map((caller) => caller.name)).toEqual(['App', 'test_handler']);
    expect(radius.indirectCallers).toEqual([]);
    expect(radius.callees.map((callee) => callee.name)).toEqual(['helper', 'validate']);
    expect(radius.tests.map((test) => [test.name, test.direct])).toEqual([['test_handler', true]]);
    expect(radius.unresolvedEdges).toBe(1);
    expect(radius.flows.length).toBeGreaterThan(0);
    const scenarios = buildScenarios(radius);
    expect(scenarios.map((scenario) => scenario.id)).toEqual(['return_shape', 'request_contract', 'remove']);
    expect(scenarios[0].rows[0].severity).toBe('breaks');
    expect(scenarios[0].rows.some((row) => row.role === 'callee' && row.severity === 'safe')).toBe(true);
    expect(deriveLeaf(radius).isLeaf).toBe(false);
  });

  it('reports indirect callers and leaves without a dead-code verdict', () => {
    const extraGraph: WiringGraph = {
      ...graph,
      nodes: [...graph.nodes, n('scripts/seed.py#run', 'function', 'scripts/seed.py', 'L1-L8')],
      edges: [...graph.edges, { source: 'scripts/seed.py#run', target: 'apps/web/App.tsx#App', relation: 'calls' }],
    };
    const radius = deriveBlastRadius(extraGraph, 'apps/api/routes.py#handler', [], 'stamp')!;
    expect(radius.indirectCallers.map((caller) => caller.name)).toContain('run');
    const leaf = deriveBlastRadius(graph, 'apps/web/App.tsx#leaf', [], 'stamp')!;
    const leafModel = deriveLeaf(leaf);
    expect(leafModel.isLeaf).toBe(true);
    expect(leafModel.noDeadCodeVerdict).toBe(true);
    expect(leafModel.meanings.join(' ')).toContain('not a conclusion');
    expect(deriveBlastRadius(graph, 'missing', [], 'stamp')).toBeNull();
  });

  it('picks a deterministic default blast anchor from resolved degree', () => {
    const first = pickDefaultBlastAnchor(graph);
    expect(first).toBe(pickDefaultBlastAnchor(graph));
    expect(first).toBe('apps/api/routes.py#handler');
    expect(pickDefaultBlastAnchor(null)).toBeNull();
  });

  it('lists zero-link leaf candidates without a dead-code verdict', () => {
    const candidates = listLeafCandidates(graph, 4);
    expect(candidates.total).toBe(1);
    expect(candidates.nodes.map((node) => node.name)).toEqual(['leaf']);
    expect(listLeafCandidates(null).total).toBe(0);
  });
});
