import type { WiringGraph, WiringNode } from '../types';
import { partIdForPath } from './support';

const BOUNDARY_RELATIONS = new Set(['calls', 'references', 'extends', 'imports']);

export interface ComponentEdgeExample {
  fromNodeId: string;
  fromName: string;
  fromPath: string;
  fromSpan: string;
  toNodeId: string;
  toName: string;
  toPath: string;
  toSpan: string;
  relation: string;
}

export interface ComponentLink {
  partId: string;
  total: number;
  relations: Record<string, number>;
  examples: ComponentEdgeExample[];
}

export interface ComponentSymbol {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  signature: string | null;
  incoming: number;
  outgoing: number;
  partId: string;
  provenance: 'graph';
}

export interface ComponentBoundary {
  partId: string;
  usedBy: ComponentLink[];
  dependsOn: ComponentLink[];
  symbols: ComponentSymbol[];
  internalCalls: number;
  note: string | null;
}

function nodeSortKey(node: WiringNode): string {
  return [node.kind, node.path, node.span, node.name, node.id].join('|');
}

export function deriveComponentBoundary(graph: WiringGraph | null | undefined, partId: string): ComponentBoundary | null {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const nodeById = new Map<string, WiringNode>();
  for (const node of graph.nodes) {
    if (node && typeof node.id === 'string') nodeById.set(node.id, node);
  }
  const partNodes = [...nodeById.values()].filter((node) => partIdForPath(node.path) === partId);
  if (partNodes.length === 0) return null;

  const incomingBuckets = new Map<string, ComponentLink>();
  const outgoingBuckets = new Map<string, ComponentLink>();
  const incomingCalls = new Map<string, number>();
  const outgoingCalls = new Map<string, number>();
  let internalCalls = 0;

  for (const edge of graph.edges) {
    if (!edge || typeof edge.source !== 'string' || typeof edge.target !== 'string') continue;
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) continue;
    const sourcePart = partIdForPath(source.path);
    const targetPart = partIdForPath(target.path);
    if (edge.relation === 'calls') {
      if (sourcePart === partId && targetPart === partId) internalCalls += 1;
      if (targetPart === partId) incomingCalls.set(target.id, (incomingCalls.get(target.id) ?? 0) + 1);
      if (sourcePart === partId) outgoingCalls.set(source.id, (outgoingCalls.get(source.id) ?? 0) + 1);
    }
    if (!BOUNDARY_RELATIONS.has(edge.relation)) continue;
    if (sourcePart === targetPart) continue;
    const externalPart = sourcePart === partId ? targetPart : targetPart === partId ? sourcePart : null;
    if (!externalPart) continue;
    const isOutgoing = sourcePart === partId;
    if (!isOutgoing && targetPart !== partId) continue;
    const buckets = isOutgoing ? outgoingBuckets : incomingBuckets;
    let bucket = buckets.get(externalPart);
    if (!bucket) {
      bucket = { partId: externalPart, total: 0, relations: {}, examples: [] };
      buckets.set(externalPart, bucket);
    }
    bucket.total += 1;
    bucket.relations[edge.relation] = (bucket.relations[edge.relation] ?? 0) + 1;
    if (bucket.examples.length < 3) {
      bucket.examples.push({
        fromNodeId: source.id,
        fromName: source.name,
        fromPath: source.path,
        fromSpan: source.span || '',
        toNodeId: target.id,
        toName: target.name,
        toPath: target.path,
        toSpan: target.span || '',
        relation: edge.relation,
      });
    }
  }

  const sortLinks = (links: ComponentLink[]): ComponentLink[] =>
    links.sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      return a.partId.localeCompare(b.partId);
    });

  const symbols: ComponentSymbol[] = partNodes
    .filter((node) => node.kind !== 'file')
    .map((node) => ({
      nodeId: node.id,
      name: node.name,
      kind: node.kind,
      path: node.path,
      span: node.span || '',
      signature: node.signature ?? null,
      incoming: incomingCalls.get(node.id) ?? 0,
      outgoing: outgoingCalls.get(node.id) ?? 0,
      partId,
      provenance: 'graph' as const,
    }))
    .sort((a, b) => {
      const scoreA = a.incoming + a.outgoing;
      const scoreB = b.incoming + b.outgoing;
      if (scoreB !== scoreA) return scoreB - scoreA;
      if (b.incoming !== a.incoming) return b.incoming - a.incoming;
      return nodeSortKey(nodeById.get(a.nodeId)!) .localeCompare(nodeSortKey(nodeById.get(b.nodeId)!));
    })
    .slice(0, 10);

  const usedBy = sortLinks([...incomingBuckets.values()]);
  const dependsOn = sortLinks([...outgoingBuckets.values()]);
  const note =
    usedBy.length === 0 && dependsOn.length === 0
      ? `No resolved cross-part calls touch ${partId} in this snapshot. HTTP boundaries and UI composition are not static call edges.`
      : null;

  return { partId, usedBy, dependsOn, symbols, internalCalls, note };
}

export interface NeighborSymbol {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  partId: string;
  relation: string;
}

export interface NodeConnections {
  callers: NeighborSymbol[];
  callees: NeighborSymbol[];
}

export function deriveNodeConnections(graph: WiringGraph | null | undefined, nodeId: string): NodeConnections {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return { callers: [], callees: [] };
  const nodeById = new Map<string, WiringNode>();
  for (const node of graph.nodes) {
    if (node && typeof node.id === 'string') nodeById.set(node.id, node);
  }
  const callers = new Map<string, NeighborSymbol>();
  const callees = new Map<string, NeighborSymbol>();
  for (const edge of graph.edges) {
    if (!edge || edge.relation !== 'calls') continue;
    if (edge.target === nodeId) {
      const source = nodeById.get(edge.source);
      if (source && !callers.has(source.id)) {
        callers.set(source.id, {
          nodeId: source.id,
          name: source.name,
          kind: source.kind,
          path: source.path,
          span: source.span || '',
          partId: partIdForPath(source.path),
          relation: edge.relation,
        });
      }
    }
    if (edge.source === nodeId) {
      const target = nodeById.get(edge.target);
      if (target && !callees.has(target.id)) {
        callees.set(target.id, {
          nodeId: target.id,
          name: target.name,
          kind: target.kind,
          path: target.path,
          span: target.span || '',
          partId: partIdForPath(target.path),
          relation: edge.relation,
        });
      }
    }
  }
  const byName = (a: NeighborSymbol, b: NeighborSymbol) =>
    a.name.localeCompare(b.name) || a.path.localeCompare(b.path) || a.span.localeCompare(b.span);
  return { callers: [...callers.values()].sort(byName), callees: [...callees.values()].sort(byName) };
}
