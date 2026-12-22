import { describe, expect, it } from 'vitest';
import {
  buildComponentGuideScope,
  buildFileGuideScope,
  buildFlowGuideScope,
  buildStopGuideScope,
} from './guide';
import type { FlowProposal, FlowStep } from './flow';
import type { PartNode } from './territory';
import type { RepoFile } from '../types';

describe('guide scopes for agent attachments', () => {
  const part: PartNode = {
    id: 'apps/api',
    name: 'apps/api',
    kind: 'app',
    layer: 'Applications',
    derivedBy: 'directory grouping by apps/<name> path prefix',
    provenance: 'derived',
    fileCount: 2,
    nodeCount: 5,
    symbolCount: 3,
    languages: ['python'],
    files: [
      { path: 'apps/api/routes.py', span: 'L1-L80', nodeCount: 4, symbolCount: 3, isSupport: false },
      { path: 'apps/api/main.py', span: 'L1-L20', nodeCount: 1, symbolCount: 0, isSupport: false },
    ],
    dependsOn: [],
    usedBy: [],
  };

  const step = (overrides: Partial<FlowStep>): FlowStep => ({
    index: 0,
    order: 1,
    nodeId: 'apps/api/routes.py#handler',
    name: 'handler',
    kind: 'function',
    path: 'apps/api/routes.py',
    span: 'L5-L20',
    range: { start: 5, end: 20 },
    signature: 'def handler(request) -> dict',
    partId: 'apps/api',
    fileBase: 'routes.py',
    relationFromPrevious: null,
    isLeaf: false,
    truncated: false,
    ...overrides,
  });
  const steps = [
    step({}),
    step({
      index: 1,
      order: 2,
      nodeId: 'apps/api/store.py#save',
      name: 'save',
      path: 'apps/api/store.py',
      span: 'L10-L20',
      range: { start: 10, end: 20 },
      fileBase: 'store.py',
      relationFromPrevious: 'calls',
      isLeaf: true,
    }),
  ];
  const flow: FlowProposal = {
    id: 'flow:user:x',
    title: 'Call path from handler',
    goal: 'Resolved calls path from routes.py to save.',
    source: 'user',
    startNodeId: 'apps/api/routes.py#handler',
    steps,
    partIds: ['apps/api'],
    graphStamp: 'stamp',
    provenance: 'derived',
    rule: 'longest simple resolved calls path (max 8 steps)',
  };
  const file: RepoFile = {
    path: 'apps/api/routes.py',
    text: 'line1\nline2\nline3\nline4\nline5\nline6\nline7\nline8\nline9\nline10\nline11\nline12\nline13\nline14\nline15\nline16\nline17\nline18\nline19\nline20\nline21\nline22',
    lineCount: 22,
    bytes: 140,
    language: 'python',
  };

  it('builds component anchors, bounded context and a strict anchored prompt', () => {
    const scope = buildComponentGuideScope(part, null, []);
    expect(scope.key).toBe('component:apps/api');
    expect(scope.anchors).toEqual([
      { path: 'apps/api/routes.py', startLine: 1, endLine: 80 },
      { path: 'apps/api/main.py', startLine: 1, endLine: 20 },
    ]);
    expect(scope.context).toContain('Derived by: directory grouping');
  });

  it('builds flow, stop and file scopes with only resolvable anchors', () => {
    const flowScope = buildFlowGuideScope(flow, 'map', 0);
    expect(flowScope.key).toBe('flow:flow:user:x');
    expect(flowScope.anchors).toHaveLength(2);
    expect(flowScope.context).toContain('[selected step]');
    expect(flowScope.context).toContain('leaf (no resolved outgoing calls)');

    const connections = {
      callers: [{ nodeId: 'c', name: 'caller', kind: 'function', path: 'apps/api/store.py', span: 'L1-L4', partId: 'apps/api', relation: 'calls' }],
      callees: [],
    };
    const stopScope = buildStopGuideScope(flow, 0, steps[0], file, connections);
    expect(stopScope.key).toBe('stop:flow:user:x:apps/api/routes.py#handler');
    expect(stopScope.anchors).toEqual([
      { path: 'apps/api/routes.py', startLine: 5, endLine: 20 },
      { path: 'apps/api/store.py', startLine: 10, endLine: 20 },
      { path: 'apps/api/store.py', startLine: 1, endLine: 4 },
    ]);
    expect(stopScope.context).toContain('Code excerpt (real lines 3–22');
    expect(stopScope.context).toContain(' 5 | line5');
    const noFile = buildStopGuideScope(flow, 0, steps[0], null, connections);
    expect(noFile.context).toContain('Code excerpt unavailable');

    const fileScope = buildFileGuideScope('apps/api/routes.py', file, { partId: 'apps/api', span: 'L1-L80' });
    expect(fileScope.anchors).toEqual([
      { path: 'apps/api/routes.py', startLine: 1, endLine: 22 },
      { path: 'apps/api/routes.py', startLine: 1, endLine: 80 },
    ]);
    expect(fileScope.context).toContain('Code excerpt (lines 1–22');
  });
});
