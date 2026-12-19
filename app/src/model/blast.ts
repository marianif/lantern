import type { WiringGraph, WiringNode } from '../types';
import type { FlowProposal } from './flow';
import { partIdForPath } from './support';

const RELATIONS = new Set(['calls', 'references', 'extends']);

export interface RadiusNeighbor {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  partId: string;
  relation: string;
  depth: number;
}

export interface TestHit {
  nodeId: string;
  name: string;
  path: string;
  span: string;
  direct: boolean;
}

export interface FlowImpact {
  flowId: string;
  title: string;
  stepCount: number;
  throughAnchor: boolean;
}

export interface BlastAnchorInfo {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  signature: string | null;
  partId: string;
}

export interface BlastRadiusModel {
  anchor: BlastAnchorInfo;
  callers: RadiusNeighbor[];
  callees: RadiusNeighbor[];
  indirectCallers: RadiusNeighbor[];
  tests: TestHit[];
  flows: FlowImpact[];
  unresolvedEdges: number;
  otherNodes: number;
  graphStamp: string;
  rule: string;
}

export interface ScenarioRow {
  nodeId: string;
  name: string;
  path: string;
  span: string;
  role: 'caller' | 'indirect caller' | 'callee' | 'test';
  severity: 'breaks' | 'fails' | 'safe';
  reason: string;
}

export interface BlastScenario {
  id: 'return_shape' | 'request_contract' | 'remove';
  kind: 'Return shape' | 'Request & signature' | 'Remove';
  title: string;
  description: string;
  rows: ScenarioRow[];
  affectedFlowIds: string[];
}

export interface BlastLeafModel {
  isLeaf: boolean;
  meanings: string[];
  message: string;
  noDeadCodeVerdict: true;
  counts: { callers: number; callees: number; tests: number };
}

export const SCENARIO_META: Array<{ id: BlastScenario['id']; kind: BlastScenario['kind']; title: string; description: string }> = [
  {
    id: 'return_shape',
    kind: 'Return shape',
    title: 'If the return shape changes',
    description: 'What could break if this function returns different fields or a different type. Derived from resolved call edges and test references; no code is run.',
  },
  {
    id: 'request_contract',
    kind: 'Request & signature',
    title: 'If the request or signature changes',
    description: 'What could fail if parameters, payload shape or call contract change. Call sites come from resolved calls edges; no runtime simulation.',
  },
  {
    id: 'remove',
    kind: 'Remove',
    title: 'If the symbol is removed',
    description: 'Which resolved callers and tests lose their target. Dynamic calls and unresolved imports remain unknown; there is no dead-code verdict.',
  },
];

function safeNodeSort(a: RadiusNeighbor, b: RadiusNeighbor): number {
  if (a.depth !== b.depth) return a.depth - b.depth;
  return a.name.localeCompare(b.name) || a.path.localeCompare(b.path) || a.span.localeCompare(b.span);
}

function isTestPath(path: string): boolean {
  return path.startsWith('tests/') || /(^|\/)test_[^/]+\.py$/.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path);
}

export function deriveBlastRadius(
  graph: WiringGraph | null | undefined,
  anchorNodeId: string,
  flows: FlowProposal[],
  graphStamp: string,
): BlastRadiusModel | null {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const nodeById = new Map<string, WiringNode>();
  for (const node of graph.nodes) if (node && typeof node.id === 'string') nodeById.set(node.id, node);
  const anchorNode = nodeById.get(anchorNodeId);
  if (!anchorNode) return null;

  const callerById = new Map<string, RadiusNeighbor>();
  const calleeById = new Map<string, RadiusNeighbor>();
  const unresolvedEdges = graph.edges.filter((edge) => !nodeById.has(edge.source) || !nodeById.has(edge.target)).length;
  for (const edge of graph.edges) {
    if (!edge || !RELATIONS.has(edge.relation)) continue;
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    if (edge.target === anchorNodeId && edge.source !== anchorNodeId) {
      if (!callerById.has(edge.source)) {
        const source = nodeById.get(edge.source)!;
        callerById.set(edge.source, {
          nodeId: source.id,
          name: source.name,
          kind: source.kind,
          path: source.path,
          span: source.span || '',
          partId: partIdForPath(source.path),
          relation: edge.relation,
          depth: 1,
        });
      }
    }
    if (edge.source === anchorNodeId && edge.target !== anchorNodeId) {
      if (!calleeById.has(edge.target)) {
        const target = nodeById.get(edge.target)!;
        calleeById.set(edge.target, {
          nodeId: target.id,
          name: target.name,
          kind: target.kind,
          path: target.path,
          span: target.span || '',
          partId: partIdForPath(target.path),
          relation: edge.relation,
          depth: 1,
        });
      }
    }
  }
  const callers = [...callerById.values()].sort(safeNodeSort);
  const callees = [...calleeById.values()].sort(safeNodeSort);

  const indirectById = new Map<string, RadiusNeighbor>();
  for (const edge of graph.edges) {
    if (!edge || !RELATIONS.has(edge.relation)) continue;
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    if (!callerById.has(edge.target) || edge.target === anchorNodeId) continue;
    if (edge.source === anchorNodeId || callerById.has(edge.source) || calleeById.has(edge.source)) continue;
    if (indirectById.has(edge.source)) continue;
    const source = nodeById.get(edge.source)!;
    indirectById.set(edge.source, {
      nodeId: source.id,
      name: source.name,
      kind: source.kind,
      path: source.path,
      span: source.span || '',
      partId: partIdForPath(source.path),
      relation: edge.relation,
      depth: 2,
    });
  }
  const indirectCallers = [...indirectById.values()].sort(safeNodeSort);

  const tests: TestHit[] = [];
  for (const caller of callers) {
    if (isTestPath(caller.path)) tests.push({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, direct: true });
  }
  for (const caller of indirectCallers) {
    if (isTestPath(caller.path) && !tests.some((test) => test.nodeId === caller.nodeId)) {
      tests.push({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, direct: false });
    }
  }
  tests.sort((a, b) => Number(b.direct) - Number(a.direct) || a.name.localeCompare(b.name));

  const reachableIds = new Set<string>([anchorNodeId, ...callers.map((item) => item.nodeId), ...callees.map((item) => item.nodeId), ...indirectCallers.map((item) => item.nodeId)]);
  const flowImpact: FlowImpact[] = [];
  for (const flow of flows) {
    const relevant = flow.steps.some((step) => reachableIds.has(step.nodeId));
    if (!relevant) continue;
    flowImpact.push({
      flowId: flow.id,
      title: flow.title,
      stepCount: flow.steps.length,
      throughAnchor: flow.steps.some((step) => step.nodeId === anchorNodeId),
    });
  }

  return {
    anchor: {
      nodeId: anchorNode.id,
      name: anchorNode.name,
      kind: anchorNode.kind,
      path: anchorNode.path,
      span: anchorNode.span || '',
      signature: anchorNode.signature ?? null,
      partId: partIdForPath(anchorNode.path),
    },
    callers,
    callees,
    indirectCallers,
    tests,
    flows: flowImpact,
    unresolvedEdges,
    otherNodes: Math.max(0, graph.nodes.length - reachableIds.size),
    graphStamp,
    rule: 'incoming and outgoing resolved calls/references/extends edges at the anchor; indirect callers are one hop before a direct caller; tests are caller nodes in tests/ or *.test/*.spec files',
  };
}

export function buildScenarios(radius: BlastRadiusModel): BlastScenario[] {
  return SCENARIO_META.map((meta) => {
    const rows: ScenarioRow[] = [];
    const seen = new Set<string>();
    const add = (row: ScenarioRow) => {
      if (seen.has(row.nodeId)) return;
      seen.add(row.nodeId);
      rows.push(row);
    };
    if (meta.id === 'return_shape') {
      for (const caller of radius.callers) add({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, role: 'caller', severity: 'breaks', reason: 'direct resolved caller may consume the return value' });
      for (const caller of radius.indirectCallers) add({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, role: 'indirect caller', severity: 'fails', reason: 'reaches the anchor through a direct caller; may fail if the contract changes' });
      for (const test of radius.tests) add({ nodeId: test.nodeId, name: test.name, path: test.path, span: test.span, role: 'test', severity: 'fails', reason: 'test reaches this symbol and may fail' });
      for (const callee of radius.callees) add({ nodeId: callee.nodeId, name: callee.name, path: callee.path, span: callee.span, role: 'callee', severity: 'safe', reason: 'callee does not consume the anchor return contract' });
    } else if (meta.id === 'request_contract') {
      for (const caller of radius.callers) add({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, role: 'caller', severity: 'breaks', reason: 'call site arguments may not match the changed contract' });
      for (const caller of radius.indirectCallers) add({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, role: 'indirect caller', severity: 'fails', reason: 'path through a direct caller may fail on the new contract' });
      for (const callee of radius.callees) add({ nodeId: callee.nodeId, name: callee.name, path: callee.path, span: callee.span, role: 'callee', severity: 'safe', reason: 'callee contract is not changed by the anchor signature' });
      for (const test of radius.tests) add({ nodeId: test.nodeId, name: test.name, path: test.path, span: test.span, role: 'test', severity: 'fails', reason: 'test exercises the anchor and may fail' });
    } else {
      for (const caller of radius.callers) add({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, role: 'caller', severity: 'breaks', reason: 'resolved caller references a removed symbol' });
      for (const caller of radius.indirectCallers) add({ nodeId: caller.nodeId, name: caller.name, path: caller.path, span: caller.span, role: 'indirect caller', severity: 'breaks', reason: 'its path through a direct caller no longer reaches the symbol' });
      for (const callee of radius.callees) add({ nodeId: callee.nodeId, name: callee.name, path: callee.path, span: callee.span, role: 'callee', severity: 'safe', reason: 'callee itself is unchanged by removing the anchor' });
      for (const test of radius.tests) add({ nodeId: test.nodeId, name: test.name, path: test.path, span: test.span, role: 'test', severity: 'fails', reason: 'test references the removed symbol or path' });
    }
    const order = { breaks: 0, fails: 1, safe: 2 };
    rows.sort((a, b) => order[a.severity] - order[b.severity] || a.role.localeCompare(b.role) || a.name.localeCompare(b.name));
    return {
      ...meta,
      rows,
      affectedFlowIds: radius.flows.map((flow) => flow.flowId),
    };
  });
}

export interface LeafCandidate {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  partId: string;
}

export function listLeafCandidates(
  graph: WiringGraph | null | undefined,
  limit = 8,
): { total: number; nodes: LeafCandidate[] } {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return { total: 0, nodes: [] };
  const known = new Set<string>();
  for (const node of graph.nodes) if (node && typeof node.id === 'string') known.add(node.id);
  const linked = new Set<string>();
  for (const edge of graph.edges) {
    if (!edge || !RELATIONS.has(edge.relation)) continue;
    if (!known.has(edge.source) || !known.has(edge.target) || edge.source === edge.target) continue;
    linked.add(edge.source);
    linked.add(edge.target);
  }
  const leaves = graph.nodes
    .filter((node) => node && typeof node.id === 'string' && node.kind !== 'file' && !linked.has(node.id))
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name) ||
        a.path.localeCompare(b.path) ||
        a.span.localeCompare(b.span) ||
        a.id.localeCompare(b.id),
    );
  return {
    total: leaves.length,
    nodes: leaves.slice(0, Math.max(0, limit)).map((node) => ({
      nodeId: node.id,
      name: node.name,
      kind: node.kind,
      path: node.path,
      span: node.span || '',
      partId: partIdForPath(node.path),
    })),
  };
}

export function pickDefaultBlastAnchor(graph: WiringGraph | null | undefined): string | null {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const known = new Set<string>();
  for (const node of graph.nodes) if (node && typeof node.id === 'string') known.add(node.id);
  const incoming = new Map<string, number>();
  const outgoing = new Map<string, number>();
  for (const edge of graph.edges) {
    if (!edge || !RELATIONS.has(edge.relation)) continue;
    if (!known.has(edge.source) || !known.has(edge.target) || edge.source === edge.target) continue;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
    outgoing.set(edge.source, (outgoing.get(edge.source) ?? 0) + 1);
  }
  const candidates = graph.nodes
    .filter((node) => node && typeof node.id === 'string' && node.kind !== 'file')
    .sort((a, b) => {
      const incomingDiff = (incoming.get(b.id) ?? 0) - (incoming.get(a.id) ?? 0);
      if (incomingDiff !== 0) return incomingDiff;
      const outgoingDiff = (outgoing.get(b.id) ?? 0) - (outgoing.get(a.id) ?? 0);
      if (outgoingDiff !== 0) return outgoingDiff;
      return a.name.localeCompare(b.name) || a.path.localeCompare(b.path) || a.span.localeCompare(b.span) || a.id.localeCompare(b.id);
    });
  return candidates[0]?.id ?? graph.nodes.find((node) => node && typeof node.id === 'string')?.id ?? null;
}

export function deriveLeaf(radius: BlastRadiusModel): BlastLeafModel {
  const isLeaf = radius.callers.length === 0 && radius.callees.length === 0 && radius.tests.length === 0 && radius.indirectCallers.length === 0;
  if (!isLeaf) {
    return {
      isLeaf: false,
      meanings: [],
      message: radius.callers.length + ' caller(s) and ' + radius.callees.length + ' callee(s) resolve at this anchor; this is not a zero-dependent leaf.',
      noDeadCodeVerdict: true,
      counts: { callers: radius.callers.length, callees: radius.callees.length, tests: radius.tests.length },
    };
  }
  return {
    isLeaf: true,
    meanings: [
      'Leaf helper — callers may exist through dynamic dispatch or unresolved imports.',
      'New code — not referenced by the current Trail snapshot yet.',
      'Dead candidate — a candidate for reading, not a conclusion: the static graph cannot prove dead code.',
    ],
    message: 'Nothing resolves to or from this anchor in the current graph. Unresolved and dynamic references are unknown.',
    noDeadCodeVerdict: true,
    counts: { callers: 0, callees: 0, tests: 0 },
  };
}
