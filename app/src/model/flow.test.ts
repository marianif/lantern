import { describe, expect, it } from 'vitest';
import type { WiringGraph, WiringNode } from '../types';
import {
  buildNarrative,
  buildSequenceModel,
  deriveFlowFromNode,
  deriveFlowProposals,
  formatLineRange,
  pickFlowStartForFile,
  resolveHighlight,
} from './flow';
import { deriveComponentBoundary, deriveNodeConnections } from './component';

function node(id: string, kind: string, path: string, span: string, extra: Partial<WiringNode> = {}): WiringNode {
  return {
    id,
    name: id.includes('#') ? id.split('#')[1] : id.split('/').pop() || id,
    kind,
    path,
    span,
    signature: extra.signature ?? null,
    ...extra,
  };
}

const graph: WiringGraph = {
  nodes: [
    node('apps/api/routes.py', 'file', 'apps/api/routes.py', 'L1-L80'),
    node('apps/api/routes.py#root', 'function', 'apps/api/routes.py', 'L10-L20', { signature: 'def root() -> None' }),
    node('apps/api/routes.py#helper', 'function', 'apps/api/routes.py', 'L25-L40'),
    node('packages/binder/core.py', 'file', 'packages/binder/core.py', 'L1-L60'),
    node('packages/binder/core.py#validate', 'function', 'packages/binder/core.py', 'L5-L20', { signature: 'def validate(x: int) -> bool' }),
    node('packages/binder/core.py#ratio', 'function', 'packages/binder/core.py', 'L25-L35'),
    node('packages/binder/core.py#other', 'function', 'packages/binder/core.py', 'L40-L45'),
    node('apps/web/src/App.tsx', 'file', 'apps/web/src/App.tsx', 'L1-L30'),
    node('apps/web/src/App.tsx#App', 'function', 'apps/web/src/App.tsx', 'L5-L20'),
    node('apps/web/src/Desk.tsx', 'file', 'apps/web/src/Desk.tsx', 'L1-L20'),
    node('apps/web/src/Desk.tsx#Desk', 'function', 'apps/web/src/Desk.tsx', 'L3-L15'),
    node('tests/test_api.py', 'file', 'tests/test_api.py', 'L1-L30'),
    node('tests/test_api.py#test_root', 'function', 'tests/test_api.py', 'L5-L12'),
    node('apps/api/routes.py#cycle_a', 'function', 'apps/api/routes.py', 'L50-L55'),
    node('apps/api/routes.py#cycle_b', 'function', 'apps/api/routes.py', 'L57-L62'),
    node('apps/api/routes.py#bad_span', 'function', 'apps/api/routes.py', 'not-a-span'),
    node('apps/api/routes.py#starts_bad', 'function', 'apps/api/routes.py', 'L70-L75'),
  ],
  edges: [
    { source: 'apps/api/routes.py#root', target: 'apps/api/routes.py#helper', relation: 'calls' },
    { source: 'apps/api/routes.py#helper', target: 'packages/binder/core.py#validate', relation: 'calls' },
    { source: 'packages/binder/core.py#validate', target: 'packages/binder/core.py#ratio', relation: 'calls' },
    { source: 'packages/binder/core.py#validate', target: 'packages/binder/core.py#other', relation: 'calls' },
    { source: 'apps/web/src/App.tsx#App', target: 'apps/web/src/Desk.tsx#Desk', relation: 'calls' },
    { source: 'tests/test_api.py#test_root', target: 'apps/api/routes.py#root', relation: 'calls' },
    { source: 'apps/api/routes.py#cycle_a', target: 'apps/api/routes.py#cycle_b', relation: 'calls' },
    { source: 'apps/api/routes.py#cycle_b', target: 'apps/api/routes.py#cycle_a', relation: 'calls' },
    { source: 'apps/api/routes.py#starts_bad', target: 'apps/api/routes.py#bad_span', relation: 'calls' },
    { source: 'apps/api/routes.py', target: 'apps/api/routes.py#root', relation: 'contains' },
  ],
};

describe('flow proposals and user flows', () => {
  it('derives deterministic longest simple calls paths from non-support roots', () => {
    const proposals = deriveFlowProposals(graph, 'stamp', 8, 4);
    expect(proposals.map((flow) => flow.startNodeId)).toEqual([
      'apps/api/routes.py#root',
      'apps/web/src/App.tsx#App',
      'apps/api/routes.py#starts_bad',
    ]);
    const rootFlow = proposals.find((flow) => flow.startNodeId === 'apps/api/routes.py#root')!;
    expect(rootFlow.source).toBe('proposal');
    expect(rootFlow.graphStamp).toBe('stamp');
    expect(rootFlow.steps.map((step) => step.name)).toEqual(['root', 'helper', 'validate', 'other']);
    expect(rootFlow.steps.map((step) => step.order)).toEqual([1, 2, 3, 4]);
    expect(rootFlow.steps[0].relationFromPrevious).toBeNull();
    expect(rootFlow.steps[2].relationFromPrevious).toBe('calls');
    expect(rootFlow.steps[3].isLeaf).toBe(true);
    expect(rootFlow.partIds).toEqual(['apps/api', 'packages/binder']);
    expect(rootFlow.provenance).toBe('derived');
    // Incoming calls from Support (tests/scripts) do not disqualify a root callable.
  });

  it('handles cycles and one-step leaf user flows', () => {
    const cycle = deriveFlowFromNode(graph, 'apps/api/routes.py#cycle_a', 'stamp')!;
    expect(cycle.steps.map((step) => step.name)).toEqual(['cycle_a', 'cycle_b']);
    expect(cycle.steps[1].isLeaf).toBe(false);
    expect(cycle.steps[1].truncated).toBe(true);

    const leaf = deriveFlowFromNode(graph, 'packages/binder/core.py#ratio', 'stamp')!;
    expect(leaf.id).toBe('flow:user:packages/binder/core.py#ratio');
    expect(leaf.source).toBe('user');
    expect(leaf.steps).toHaveLength(1);
    expect(leaf.steps[0].isLeaf).toBe(true);
    expect(deriveFlowFromNode(graph, 'missing', 'stamp')).toBeNull();
  });

  it('picks the best callable start for a file, preferring longer paths', () => {
    expect(pickFlowStartForFile(graph, 'apps/api/routes.py')).toBe('apps/api/routes.py#root');
    expect(pickFlowStartForFile(graph, 'apps/web/src/App.tsx')).toBe('apps/web/src/App.tsx#App');
    expect(pickFlowStartForFile(graph, 'apps/web/src/Desk.tsx#missing')).toBeNull();
    expect(pickFlowStartForFile(graph, 'README.md')).toBeNull();
  });

  it('marks depth-limited paths as truncated', () => {
    const short = deriveFlowFromNode(graph, 'apps/api/routes.py#root', 'stamp', 2)!;
    expect(short.steps).toHaveLength(2);
    expect(short.steps[1].truncated).toBe(true);
    expect(short.steps[1].isLeaf).toBe(false);
  });
});

describe('flow representations', () => {
  const flow = deriveFlowProposals(graph, 'stamp').find((item) => item.startNodeId === 'apps/api/routes.py#root')!;

  it('derives sequence lifelines from files or parts with the same messages', () => {
    const files = buildSequenceModel(flow);
    expect(files.lifelineKind).toBe('file');
    expect(files.lifelines.map((lifeline) => lifeline.label)).toEqual(['routes.py', 'core.py']);
    expect(files.messages.map((message) => message.direction)).toEqual(['self', 'right', 'self']);
    expect(files.messages[1].label).toBe('3. validate() · calls');

    const parts = buildSequenceModel(flow, 1);
    expect(parts.lifelineKind).toBe('part');
    expect(parts.lifelines.map((lifeline) => lifeline.id)).toEqual(['apps/api', 'packages/binder']);
    expect(parts.messages.map((message) => [message.fromIndex, message.toIndex])).toEqual([
      [0, 0],
      [0, 1],
      [1, 1],
    ]);
  });

  it('builds anchored narrative and hides prose for unresolved spans', () => {
    const paragraphs = buildNarrative(flow);
    expect(paragraphs).toHaveLength(4);
    expect(paragraphs[0].anchors[0].label).toBe('routes.py L10–L20');
    expect(paragraphs[0].sentences[0]).toContain('root is a function in apps/api/routes.py at L10–L20.');
    expect(paragraphs[0].sentences[1]).toContain('resolved path continues to helper');
    expect(paragraphs[3].sentences.some((sentence) => sentence.includes('No resolved outgoing call is recorded'))).toBe(true);

    const badFlow = deriveFlowFromNode(graph, 'apps/api/routes.py#starts_bad', 'stamp')!;
    const badParagraphs = buildNarrative(badFlow);
    expect(badParagraphs[0].stale).toBe(false);
    expect(badParagraphs[0].sentences.length).toBeGreaterThan(0);
    expect(badParagraphs[1].stale).toBe(true);
    expect(badParagraphs[1].sentences).toEqual([]);
  });

  it('normalizes line highlight ranges and rejects out-of-file anchors', () => {
    expect(formatLineRange({ start: 10, end: 20 })).toBe('L10–L20');
    expect(formatLineRange({ start: 10, end: 10 })).toBe('L10');
    expect(resolveHighlight({ start: 10, end: 20 }, 100)).toEqual({ startLine: 10, endLine: 20, clamped: false });
    expect(resolveHighlight({ start: 10, end: 101 }, 100)).toEqual({ startLine: 10, endLine: 100, clamped: true });
    expect(resolveHighlight({ start: 101, end: 102 }, 100)).toBeNull();
    expect(resolveHighlight({ start: 10, end: 200 }, 100)).toBeNull();
    expect(resolveHighlight(null, 100)).toBeNull();
    expect(resolveHighlight({ start: 1, end: 1 }, 0)).toBeNull();
  });
});

describe('component boundary and node connections', () => {
  it('derives used-by, depends-on, internal calls and top symbols', () => {
    const boundary = deriveComponentBoundary(graph, 'apps/api')!;
    expect(boundary).not.toBeNull();
    expect(boundary.usedBy.map((link) => [link.partId, link.total])).toEqual([['tests', 1]]);
    expect(boundary.dependsOn.map((link) => [link.partId, link.total])).toEqual([['packages/binder', 1]]);
    expect(boundary.internalCalls).toBe(4);
    expect(boundary.note).toBeNull();
    expect(boundary.symbols.map((symbol) => symbol.name)).toContain('root');
    expect(boundary.symbols.find((symbol) => symbol.name === 'root')?.outgoing).toBe(1);

    const web = deriveComponentBoundary(graph, 'apps/web')!;
    expect(web.usedBy).toEqual([]);
    expect(web.dependsOn).toEqual([]);
    expect(web.note).toContain('No resolved cross-part calls touch apps/web');
    expect(deriveComponentBoundary(graph, 'missing')).toBeNull();
  });

  it('lists resolved callers and callees for a stop', () => {
    const connections = deriveNodeConnections(graph, 'packages/binder/core.py#validate');
    expect(connections.callers.map((nodeInfo) => nodeInfo.name)).toEqual(['helper']);
    expect(connections.callees.map((nodeInfo) => nodeInfo.name)).toEqual(['other', 'ratio']);
    const root = deriveNodeConnections(graph, 'apps/api/routes.py#root');
    expect(root.callers.map((nodeInfo) => nodeInfo.name)).toEqual(['test_root']);
    expect(root.callees.map((nodeInfo) => nodeInfo.name)).toEqual(['helper']);
  });
});
