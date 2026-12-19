import type { RepoSnapshot, WiringEdge, WiringGraph, WiringNode } from '../types';
import { languageForPath, partIdForPath, partKind, partLayer, type PartKind, type PartLayer } from './support';

export interface PartFile {
  path: string;
  span: string;
  nodeCount: number;
  symbolCount: number;
  isSupport: boolean;
}

export interface PartLink {
  partId: string;
  total: number;
  relations: Record<string, number>;
  example: {
    fromNodeId: string;
    fromName: string;
    fromPath: string;
    fromSpan: string;
    toNodeId: string;
    toName: string;
    toPath: string;
    toSpan: string;
    relation: string;
  } | null;
}

export interface PartNode {
  id: string;
  name: string;
  kind: PartKind;
  layer: PartLayer;
  derivedBy: string;
  provenance: 'derived';
  fileCount: number;
  nodeCount: number;
  symbolCount: number;
  languages: string[];
  files: PartFile[];
  dependsOn: PartLink[];
  usedBy: PartLink[];
}

export interface PartEdge {
  id: string;
  from: string;
  to: string;
  total: number;
  relations: Record<string, number>;
  provenance: 'derived';
  rule: string;
  examples: NonNullable<PartLink['example']>[];
}

export interface EntryPoint {
  id: string;
  nodeId: string;
  path: string;
  name: string;
  span: string;
  reason: string;
  rule: string;
  provenance: 'derived';
  partId: string;
}

export interface Hotspot {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  incoming: number;
  partId: string;
  provenance: 'derived';
}

export interface TerritoryModel {
  graphStamp: string;
  parts: PartNode[];
  edges: PartEdge[];
  entryPoints: EntryPoint[];
  hotspots: Hotspot[];
  fileCount: number;
  nodeCount: number;
  symbolCount: number;
  edgeCount: number;
  resolvedEdges: number;
  unresolvedEdges: number;
  crossPartEdgeCount: number;
  languages: string[];
}

const CROSS_PART_RELATIONS = new Set(['calls', 'references', 'extends', 'imports']);
const HOTSPOT_RELATIONS = new Set(['calls', 'references', 'extends']);

const LAYER_ORDER: Record<PartLayer, number> = {
  Applications: 0,
  Packages: 1,
  Other: 2,
  Support: 3,
};

export const PART_LAYER_ORDER: PartLayer[] = ['Applications', 'Packages', 'Other', 'Support'];

function derivedByFor(partId: string, kind: PartKind): string {
  if (kind === 'support') return 'support group by tests/ or scripts/ path prefix';
  if (kind === 'app') return 'directory grouping by apps/<name> path prefix';
  if (kind === 'package') return 'directory grouping by packages/<name> path prefix';
  if (partId === '(root)') return 'root files with no directory';
  return 'directory grouping by top-level path segment';
}

function partSort(a: PartNode, b: PartNode): number {
  const layerDiff = LAYER_ORDER[a.layer] - LAYER_ORDER[b.layer];
  if (layerDiff !== 0) return layerDiff;
  return a.id.localeCompare(b.id);
}

function linkFromEdge(edge: PartEdge, side: 'from' | 'to'): PartLink {
  return {
    partId: side === 'from' ? edge.to : edge.from,
    total: edge.total,
    relations: edge.relations,
    example: edge.examples[0] ?? null,
  };
}

function entryRule(node: WiringNode): { reason: string; rule: string; priority: number } | null {
  const name = node.name || node.path.split('/').pop() || '';
  if (name === 'main.py') return { reason: 'Python entry module', rule: 'basename main.py', priority: 1 };
  if (name === 'main.tsx' || name === 'main.ts') return { reason: 'UI bootstrap module', rule: 'basename main.tsx / main.ts', priority: 2 };
  if (name === 'App.tsx') return { reason: 'UI root component', rule: 'basename App.tsx', priority: 3 };
  if (name === 'routes.py') return { reason: 'HTTP route module', rule: 'basename routes.py', priority: 4 };
  if (name === '__main__.py') return { reason: 'CLI entry module', rule: 'basename __main__.py', priority: 5 };
  return null;
}

export function deriveTerritory(snapshot: RepoSnapshot): TerritoryModel | null {
  const graph: WiringGraph | null = snapshot.graph;
  if (!graph || snapshot.codeMap.status === 'unavailable') return null;
  if (!Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;

  const nodeById = new Map<string, WiringNode>();
  for (const node of graph.nodes) {
    if (node && typeof node.id === 'string') nodeById.set(node.id, node);
  }

  interface MutablePart {
    id: string;
    kind: PartKind;
    nodeCount: number;
    files: Map<string, PartFile>;
    languages: Set<string>;
  }

  const mutableParts = new Map<string, MutablePart>();
  let fileCount = 0;
  const fileSpans = new Map<string, string>();

  const ensurePart = (partId: string): MutablePart => {
    let part = mutableParts.get(partId);
    if (!part) {
      part = {
        id: partId,
        kind: partKind(partId),
        nodeCount: 0,
        files: new Map(),
        languages: new Set(),
      };
      mutableParts.set(partId, part);
    }
    return part;
  };

  for (const node of graph.nodes) {
    if (!node || typeof node.path !== 'string') continue;
    const partId = partIdForPath(node.path);
    const part = ensurePart(partId);
    part.nodeCount += 1;
    if (node.kind === 'file') {
      fileCount += 1;
      fileSpans.set(node.path, node.span || '');
      const extLang = languageForPath(node.path);
      if (extLang && extLang !== 'plaintext' && extLang !== 'markdown') part.languages.add(extLang);
    }
    let file = part.files.get(node.path);
    if (!file) {
      file = {
        path: node.path,
        span: node.span || '',
        nodeCount: 0,
        symbolCount: 0,
        isSupport: part.kind === 'support',
      };
      part.files.set(node.path, file);
    }
    file.nodeCount += 1;
    if (node.kind !== 'file') file.symbolCount += 1;
    if (!file.span && node.span) file.span = node.span;
  }

  for (const part of mutableParts.values()) {
    for (const file of part.files.values()) {
      const span = fileSpans.get(file.path);
      if (span) file.span = span;
    }
  }

  const edgeBuckets = new Map<string, PartEdge>();
  let unresolvedEdges = 0;
  let resolvedEdges = 0;

  for (const edge of graph.edges) {
    if (!edge || typeof edge.source !== 'string' || typeof edge.target !== 'string') {
      unresolvedEdges += 1;
      continue;
    }
    const source = nodeById.get(edge.source);
    const target = nodeById.get(edge.target);
    if (!source || !target) {
      unresolvedEdges += 1;
      continue;
    }
    resolvedEdges += 1;
    if (!CROSS_PART_RELATIONS.has(edge.relation)) continue;
    const from = partIdForPath(source.path);
    const to = partIdForPath(target.path);
    if (from === to) continue;
    const id = from + '->' + to;
    let bucket = edgeBuckets.get(id);
    if (!bucket) {
      bucket = {
        id,
        from,
        to,
        total: 0,
        relations: {},
        provenance: 'derived',
        rule: 'cross-part resolved graph edges (calls, references, extends, imports)',
        examples: [],
      };
      edgeBuckets.set(id, bucket);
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

  const edges = [...edgeBuckets.values()].sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    const fromDiff = a.from.localeCompare(b.from);
    return fromDiff !== 0 ? fromDiff : a.to.localeCompare(b.to);
  });

  const dependsOn = new Map<string, PartLink[]>();
  const usedBy = new Map<string, PartLink[]>();
  for (const edge of edges) {
    if (!dependsOn.has(edge.from)) dependsOn.set(edge.from, []);
    dependsOn.get(edge.from)!.push(linkFromEdge(edge, 'from'));
    if (!usedBy.has(edge.to)) usedBy.set(edge.to, []);
    usedBy.get(edge.to)!.push(linkFromEdge(edge, 'to'));
  }

  const parts: PartNode[] = [...mutableParts.values()].map((part) => {
    const files = [...part.files.values()].sort((a, b) => {
      if (b.nodeCount !== a.nodeCount) return b.nodeCount - a.nodeCount;
      return a.path.localeCompare(b.path);
    });
    return {
      id: part.id,
      name: part.id,
      kind: part.kind,
      layer: partLayer(part.kind),
      derivedBy: derivedByFor(part.id, part.kind),
      provenance: 'derived' as const,
      fileCount: files.length,
      nodeCount: part.nodeCount,
      symbolCount: part.nodeCount - files.length,
      languages: [...part.languages].sort(),
      files,
      dependsOn: (dependsOn.get(part.id) ?? []).sort((a, b) => b.total - a.total || a.partId.localeCompare(b.partId)),
      usedBy: (usedBy.get(part.id) ?? []).sort((a, b) => b.total - a.total || a.partId.localeCompare(b.partId)),
    };
  });
  parts.sort(partSort);

  const entryPoints: Array<EntryPoint & { priority: number }> = [];
  for (const node of graph.nodes) {
    if (node.kind !== 'file') continue;
    const rule = entryRule(node);
    if (!rule) continue;
    entryPoints.push({
      id: 'entry:' + node.id,
      nodeId: node.id,
      path: node.path,
      name: node.name,
      span: node.span || '',
      reason: rule.reason,
      rule: rule.rule,
      provenance: 'derived',
      partId: partIdForPath(node.path),
      priority: rule.priority,
    });
  }
  entryPoints.sort((a, b) => a.priority - b.priority || a.path.localeCompare(b.path));

  const incoming = new Map<string, number>();
  for (const edge of graph.edges) {
    if (!HOTSPOT_RELATIONS.has(edge.relation)) continue;
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  const hotspots: Hotspot[] = [...incoming.entries()]
    .map(([nodeId, count]) => {
      const node = nodeById.get(nodeId)!;
      return {
        nodeId,
        name: node.name,
        kind: node.kind,
        path: node.path,
        span: node.span || '',
        incoming: count,
        partId: partIdForPath(node.path),
        provenance: 'derived' as const,
      };
    })
    .sort((a, b) => b.incoming - a.incoming || a.name.localeCompare(b.name) || a.path.localeCompare(b.path))
    .slice(0, 8);

  const symbolCount = graph.nodes.length - fileCount;
  const languages = [...new Set([...mutableParts.values()].flatMap((part) => [...part.languages]))].sort();

  return {
    graphStamp: snapshot.codeMap.graphStamp ?? '',
    parts,
    edges,
    entryPoints: entryPoints.map(({ priority: _priority, ...entry }) => entry),
    hotspots,
    fileCount,
    nodeCount: graph.nodes.length,
    symbolCount,
    edgeCount: graph.edges.length,
    resolvedEdges,
    unresolvedEdges,
    crossPartEdgeCount: edges.reduce((sum, edge) => sum + edge.total, 0),
    languages,
  };
}

export function partsForLayer(model: TerritoryModel, layer: PartLayer): PartNode[] {
  return model.parts.filter((part) => part.layer === layer);
}

export function nonSupportParts(model: TerritoryModel): PartNode[] {
  return model.parts.filter((part) => part.kind !== 'support');
}

export function findPart(model: TerritoryModel | null, partId: string | null | undefined): PartNode | null {
  if (!model || !partId) return null;
  return model.parts.find((part) => part.id === partId) ?? null;
}

export function findFileInTerritory(
  model: TerritoryModel,
  filePath: string | null | undefined,
): { part: PartNode; file: PartFile; symbolCount: number } | null {
  if (!filePath) return null;
  for (const part of model.parts) {
    const file = part.files.find((candidate) => candidate.path === filePath);
    if (file) return { part, file, symbolCount: file.symbolCount };
  }
  return null;
}

export function relationSummary(relations: Record<string, number>): string {
  const order = ['calls', 'references', 'imports', 'extends'];
  return order
    .filter((relation) => (relations[relation] ?? 0) > 0)
    .map((relation) => `${relations[relation]} ${relation}`)
    .join(' · ');
}

export function isResolvedEdge(edge: WiringEdge, nodeIds: Set<string>): boolean {
  return nodeIds.has(edge.source) && nodeIds.has(edge.target);
}
