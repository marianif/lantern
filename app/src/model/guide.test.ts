import { describe, expect, it } from 'vitest';
import {
  buildComponentGuideScope,
  buildFileGuideScope,
  buildFlowGuideScope,
  buildGuidePrompt,
  buildStopGuideScope,
  toGuideAskState,
  validateGuideOutput,
  type GuideAnchor,
} from './guide';
import type { FlowProposal, FlowStep } from './flow';
import type { PartNode } from './territory';
import type { RepoFile } from '../types';

const allowed: GuideAnchor[] = [
  { path: 'apps/api/routes.py', startLine: 5, endLine: 20 },
  { path: 'apps/api/store.py', startLine: 1, endLine: 40 },
];

describe('guide claim validation', () => {
  it('accepts a fenced JSON answer and drops claims with invalid or out-of-range anchors', () => {
    const raw = [
      '```json',
      JSON.stringify({
        claims: [
          {
            text: 'The handler validates the payload at the route edge.',
            anchors: [
              { path: 'apps/api/routes.py', startLine: 6, endLine: 8 },
              { path: 'not/allowed.py', startLine: 1, endLine: 2 },
            ],
          },
          { text: 'Invalid path claim', anchors: [{ path: 'missing.py', startLine: 1, endLine: 2 }] },
          { text: 'Outside allowed span', anchors: [{ path: 'apps/api/routes.py', startLine: 1, endLine: 4 }] },
        ],
      }),
      '```',
    ].join('\n');
    const result = validateGuideOutput(raw, allowed);
    expect(result.ok).toBe(true);
    expect(result.claims).toHaveLength(1);
    expect(result.claims[0].anchors).toEqual([{ path: 'apps/api/routes.py', startLine: 6, endLine: 8 }]);
    expect(result.dropped).toBe(2);
    expect(result.error).toBeNull();
  });

  it('tolerates leading prose and drops duplicate, empty, non-integer and excess claims', () => {
    const claims = [
      { text: 'First valid claim.', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 40 }] },
      { text: 'first valid claim.', anchors: [{ path: 'apps/api/store.py', startLine: 2, endLine: 3 }] },
      { text: 'Bad anchor types', anchors: [{ path: 'apps/api/store.py', startLine: '1', endLine: 2 }] },
      { text: '', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 2 }] },
      { text: 'Second', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 2 }] },
      { text: 'Third', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 2 }] },
      { text: 'Fourth', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 2 }] },
      { text: 'Fifth', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 2 }] },
      { text: 'Sixth over cap', anchors: [{ path: 'apps/api/store.py', startLine: 1, endLine: 2 }] },
    ];
    const raw = 'Here is my answer: ' + JSON.stringify({ claims }) + ' — done.';
    const result = validateGuideOutput(raw, allowed);
    expect(result.ok).toBe(true);
    expect(result.claims.map((claim) => claim.text)).toEqual(['First valid claim.', 'Second', 'Third', 'Fourth', 'Fifth']);
    expect(result.dropped).toBe(4);
  });

  it('fails honestly on invalid JSON, missing claims, empty answers or zero surviving claims', () => {
    expect(validateGuideOutput('', allowed).ok).toBe(false);
    expect(validateGuideOutput('not json at all', allowed).error).toContain('not valid JSON');
    expect(validateGuideOutput('{"claims": "nope"}', allowed).error).toContain('claims list');
    const zero = validateGuideOutput(JSON.stringify({ claims: [{ text: 'Unanchored', anchors: [] }] }), allowed);
    expect(zero.ok).toBe(false);
    expect(zero.dropped).toBe(1);
    expect(zero.error).toContain('No anchored claims survived validation');
  });

  it('maps raw output into scoped answer and failure states', () => {
    const scope = { key: 'stop:a', label: 'Stop a', context: 'ctx', anchors: allowed };
    const answer = toGuideAskState(
      JSON.stringify({ claims: [{ text: 'Anchored.', anchors: [{ path: 'apps/api/store.py', startLine: 2, endLine: 4 }] }] }),
      scope,
      'Why?',
    );
    expect(answer?.status).toBe('answer');
    if (answer?.status === 'answer') {
      expect(answer.question).toBe('Why?');
      expect(answer.claims).toHaveLength(1);
    }
    const failed = toGuideAskState('{"claims":[]}', scope, 'Why?');
    expect(failed?.status).toBe('failed');
    if (failed?.status === 'failed') expect(failed.error).toContain('no claims');
  });
});

describe('guide scopes and prompt', () => {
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
    const prompt = buildGuidePrompt(scope, 'What does this part own?');
    expect(prompt).toContain('ALLOWED ANCHORS:');
    expect(prompt).toContain('1. apps/api/routes.py L1–L80');
    expect(prompt).toContain('Do not invent components, edges, decisions');
    expect(prompt).toContain('QUESTION: What does this part own?');
    expect(prompt).toContain('Derived by: directory grouping');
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
    const prompt = buildGuidePrompt(fileScope, 'Explain the handler.');
    expect(prompt).toContain('apps/api/routes.py L1–L22');
    expect(prompt).toContain('QUESTION: Explain the handler.');
  });
});
