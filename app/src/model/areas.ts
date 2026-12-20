import type {
  ReadingAnchor,
  ReadingRecord,
  SystemReading,
  WiringEdge,
  WiringGraph,
  WiringNode,
} from '../types';
import type { PartNode, TerritoryModel } from './territory';
import { parseSpan, partIdForPath } from './support';

export type AreaSource = 'agent' | 'derived';
export type AreaKind = 'ui' | 'api' | 'state' | 'engine' | 'data' | 'support' | 'other';
export type AreaStatus = 'fresh' | 'stale' | 'none';

export interface SystemArea {
  id: string;
  name: string;
  role: string;
  summary: string;
  description: string;
  source: AreaSource;
  kind: AreaKind;
  anchors: ReadingAnchor[];
  directories: string[];
  files: string[];
  partIds: string[];
  primaryPartId: string | null;
  stats: { files: number; nodes: number; symbols: number; parts: number };
}

export interface AreaLink {
  id: string;
  from: string;
  to: string;
  fromName: string;
  toName: string;
  summary: string;
  source: 'agent' | 'graph';
  graphVerified: boolean;
  total: number;
  relations: Record<string, number>;
  evidence: ReadingAnchor[];
}

export interface SystemAreasModel {
  source: AreaSource;
  status: AreaStatus;
  areas: SystemArea[];
  roles: string[];
  links: AreaLink[];
  coveredFiles: number;
  totalFiles: number;
  unassignedFiles: string[];
}

const CROSS_RELATIONS = new Set(['calls', 'references', 'extends', 'imports']);
const ACRONYMS = new Set(['api', 'ui', 'cli', 'http', 'db', 'sql', 'css', 'html', 'id']);

function baseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

function humanize(segment: string): string {
  return segment
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((token) => (ACRONYMS.has(token.toLowerCase()) ? token.toUpperCase() : token.charAt(0).toUpperCase() + token.slice(1)))
    .join(' ');
}

function slug(input: string): string {
  const value = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return value || 'area';
}

function formattedSpan(start: number, end: number): string {
  return start === end ? 'L' + start : 'L' + start + '-L' + end;
}

function anchorForFile(path: string, spanText: string | null | undefined, label?: string): ReadingAnchor {
  const range = parseSpan(spanText) ?? { start: 1, end: 1 };
  const span = formattedSpan(range.start, range.end);
  return {
    path,
    span,
    startLine: range.start,
    endLine: range.end,
    label: label ?? `${baseName(path)} ${span}`,
    verified: true,
  };
}

function inferKind(files: string[], name: string): AreaKind {
  if (files.length === 0) return 'other';
  const joined = files.join(' ').toLowerCase();
  const lowerName = name.toLowerCase();
  if (/(^|\/)(routes\.py|main\.py|server|handlers?|endpoints?|api\/)/.test(joined) || lowerName.includes('api')) return 'api';
  if (/(^|\/)(store|stores|state|storage|model|models|persist|schema|database|db)(\/|\.|_)|store\b/.test(joined) || lowerName.includes('store')) return 'state';
  if (/\.(tsx|jsx)$/.test(joined) || /(^|\/)(screens|components|ui|pages|views)\//.test(joined) || lowerName.includes('screen') || lowerName.includes('ui')) return 'ui';
  if (/(^|\/)(operators|engine|render|pipeline|library|core|lut|effects)\//.test(joined) || lowerName.includes('operator') || lowerName.includes('engine') || lowerName.includes('binder')) return 'engine';
  if (/(^|\/)(data|out|fixtures|assets|samples)\//.test(joined) || joined.includes('.json')) return 'data';
  return 'other';
}

function computeStats(files: string[], graph: WiringGraph | null, territory: TerritoryModel): { files: number; nodes: number; symbols: number; parts: number } {
  const fileSet = new Set(files);
  const partIds = new Set(files.map((file) => partIdForPath(file)));
  if (graph) {
    let nodes = 0;
    let symbols = 0;
    for (const node of graph.nodes as WiringNode[]) {
      if (fileSet.has(node.path)) {
        nodes += 1;
        if (node.kind !== 'file') symbols += 1;
      }
    }
    return { files: files.length, nodes, symbols, parts: partIds.size };
  }
  let nodes = 0;
  let symbols = 0;
  for (const part of territory.parts) {
    const overlapping = part.files.filter((file) => fileSet.has(file.path));
    if (overlapping.length === 0) continue;
    if (overlapping.length === part.files.length) {
      nodes += part.nodeCount;
      symbols += part.symbolCount;
    } else {
      nodes += overlapping.reduce((sum, file) => sum + file.nodeCount, 0);
      symbols += overlapping.reduce((sum, file) => sum + file.symbolCount, 0);
    }
  }
  return { files: files.length, nodes, symbols, parts: partIds.size };
}

function primaryPartFor(files: string[], partIds: string[], territory: TerritoryModel): string | null {
  const fileSet = new Set(files);
  let best: { id: string; score: number } | null = null;
  for (const partId of partIds) {
    const part = territory.parts.find((item) => item.id === partId);
    const ownedFiles = part ? part.files.filter((file) => fileSet.has(file.path)) : [];
    const score = ownedFiles.length * 10000 + (part?.nodeCount ?? 0);
    if (!best || score > best.score) best = { id: partId, score };
  }
  return best?.id ?? null;
}

const DERIVED_ROLE_ORDER = ['Applications', 'Packages', 'Workspace', 'Foundation', 'Support'];
const DIR_NAMES: Record<string, string> = {
  docs: 'Docs',
  doc: 'Docs',
  data: 'Data',
  out: 'Output',
  fixtures: 'Fixtures',
  config: 'Config',
  assets: 'Assets',
  tests: 'Tests & scripts',
  test: 'Tests & scripts',
  scripts: 'Tests & scripts',
  '.github': 'Automation',
};

interface DerivedGroup {
  id: string;
  name: string;
  role: string;
  parts: PartNode[];
}

function derivedGroups(territory: TerritoryModel): DerivedGroup[] {
  const groups = new Map<string, DerivedGroup>();
  const add = (key: string, group: DerivedGroup, part: PartNode) => {
    const existing = groups.get(key);
    if (existing) {
      existing.parts.push(part);
      return;
    }
    groups.set(key, { ...group, parts: [part] });
  };
  for (const part of territory.parts) {
    if (part.kind === 'support') {
      add('support', { id: 'support', name: 'Tests & scripts', role: 'Support', parts: [] }, part);
      continue;
    }
    if (part.id === '(root)') {
      add('workspace-files', { id: 'workspace-files', name: 'Workspace files', role: 'Foundation', parts: [] }, part);
      continue;
    }
    if (part.id.startsWith('apps/')) {
      const segment = part.id.slice('apps/'.length);
      const name = `${humanize(segment)} app`;
      add('app:' + part.id, { id: slug('app-' + segment), name, role: 'Applications', parts: [] }, part);
      continue;
    }
    if (part.id.startsWith('packages/')) {
      const segment = part.id.slice('packages/'.length);
      add('pkg:' + part.id, { id: slug(segment), name: humanize(segment), role: 'Packages', parts: [] }, part);
      continue;
    }
    if (part.kind === 'package' && (part.id === 'apps' || part.id === 'packages')) {
      add('container:' + part.id, { id: slug(part.id + '-container'), name: humanize(part.id) + ' container', role: 'Workspace', parts: [] }, part);
      continue;
    }
    const name = DIR_NAMES[part.id] ?? humanize(part.id);
    add('dir:' + part.id, { id: slug('dir-' + part.id), name, role: 'Workspace', parts: [] }, part);
  }
  // Resolve id collisions between generated groups.
  const used = new Set<string>();
  const result = [...groups.values()].map((group) => {
    let id = group.id;
    let suffix = 2;
    while (used.has(id)) {
      id = `${group.id}-${suffix}`;
      suffix += 1;
    }
    used.add(id);
    return { ...group, id };
  });
  result.sort((a, b) => {
    const roleDiff = DERIVED_ROLE_ORDER.indexOf(a.role) - DERIVED_ROLE_ORDER.indexOf(b.role);
    if (roleDiff !== 0) return roleDiff;
    const sizeA = a.parts.reduce((sum, part) => sum + part.nodeCount, 0);
    const sizeB = b.parts.reduce((sum, part) => sum + part.nodeCount, 0);
    return sizeB - sizeA || a.name.localeCompare(b.name);
  });
  return result;
}

function deriveFallbackAreas(territory: TerritoryModel, graph: WiringGraph | null): SystemArea[] {
  return derivedGroups(territory).map((group) => {
    const files: string[] = [];
    const seen = new Set<string>();
    const fileMeta: Array<{ path: string; span: string; nodeCount: number }> = [];
    for (const part of group.parts) {
      for (const file of part.files) {
        if (seen.has(file.path)) continue;
        seen.add(file.path);
        files.push(file.path);
        fileMeta.push({ path: file.path, span: file.span, nodeCount: file.nodeCount });
      }
    }
    fileMeta.sort((a, b) => b.nodeCount - a.nodeCount || a.path.localeCompare(b.path));
    const anchors = fileMeta.slice(0, 6).map((file) => anchorForFile(file.path, file.span));
    const partIds = [...new Set(files.map((file) => partIdForPath(file)))];
    const stats = computeStats(files, graph, territory);
    const topNames = fileMeta.slice(0, 3).map((file) => baseName(file.path)).join(', ');
    const partIdText = group.parts.map((part) => part.id).join(', ');
    let summary: string;
    let description: string;
    if (group.role === 'Support') {
      summary = 'Tests, scripts and fixtures kept outside the main map.';
      description = `Derived support group: ${stats.files} files across ${partIdText}. Shown only when support folders are enabled.`;
    } else if (group.role === 'Foundation') {
      summary = 'Root-level project docs and configuration.';
      description = `Derived workspace files that do not belong to a folder group: ${topNames || 'no files'}. Counts come from the local Trail code map.`;
    } else {
      summary = topNames ? `Owns ${group.parts.length === 1 ? partIdText : group.parts.length + ' path groups'} — top files: ${topNames}.` : `Grouped from ${partIdText}.`;
      description = `Derived path group ${partIdText}: ${stats.files} files, ${stats.nodes} graph nodes, ${stats.symbols} symbols. Not narrated: no agent reading has been generated for this repository yet.`;
    }
    return {
      id: group.id,
      name: group.name,
      role: group.role,
      summary,
      description,
      source: 'derived' as const,
      kind: group.role === 'Support' ? 'support' : inferKind(files, group.name),
      anchors,
      directories: group.parts.map((part) => part.id).filter((id) => id !== '(root)'),
      files,
      partIds,
      primaryPartId: primaryPartFor(files, partIds, territory),
      stats,
    };
  });
}

function agentAreas(reading: SystemReading, territory: TerritoryModel, graph: WiringGraph | null): SystemArea[] {
  return reading.areas.map((area) => {
    const files = [...new Set(area.files)];
    const partIds = [...new Set(files.map((file) => partIdForPath(file)))];
    const stats = computeStats(files, graph, territory);
    return {
      id: area.id,
      name: area.name,
      role: area.role,
      summary: area.summary,
      description: area.description,
      source: 'agent' as const,
      kind: inferKind(files, area.name),
      anchors: area.anchors,
      directories: area.directories,
      files,
      partIds,
      primaryPartId: primaryPartFor(files, partIds, territory),
      stats,
    };
  });
}

function relationText(relations: Record<string, number>, total: number): string {
  const parts = Object.entries(relations)
    .sort((a, b) => b[1] - a[1])
    .map(([relation, count]) => `${count} ${relation}`);
  return parts.join(', ') || `${total} resolved edges`;
}

function buildAreaLinks(
  areas: SystemArea[],
  reading: SystemReading | null,
  graph: WiringGraph | null,
): AreaLink[] {
  const byId = new Map(areas.map((area) => [area.id, area]));
  const fileArea = new Map<string, string>();
  for (const area of areas) {
    if (area.kind === 'support') continue;
    for (const file of area.files) {
      if (!fileArea.has(file)) fileArea.set(file, area.id);
    }
  }
  const pairs = new Map<string, { from: string; to: string; total: number; relations: Record<string, number> }>();
  if (graph) {
    const nodePath = new Map<string, string>();
    for (const node of graph.nodes as WiringNode[]) nodePath.set(node.id, node.path);
    for (const edge of graph.edges as WiringEdge[]) {
      if (!CROSS_RELATIONS.has(edge.relation)) continue;
      const sourcePath = nodePath.get(edge.source) ?? edge.source;
      const targetPath = nodePath.get(edge.target) ?? edge.target;
      const from = fileArea.get(sourcePath);
      const to = fileArea.get(targetPath);
      if (!from || !to || from === to) continue;
      const key = from + '->' + to;
      const entry = pairs.get(key) ?? { from, to, total: 0, relations: {} };
      entry.total += 1;
      entry.relations[edge.relation] = (entry.relations[edge.relation] ?? 0) + 1;
      pairs.set(key, entry);
    }
  }
  const links: AreaLink[] = [];
  const claimed = new Set<string>();
  if (reading) {
    for (const link of reading.links) {
      const from = byId.get(link.from);
      const to = byId.get(link.to);
      if (!from || !to || from.id === to.id) continue;
      const key = from.id + '->' + to.id;
      if (claimed.has(key)) continue;
      claimed.add(key);
      const pair = pairs.get(key);
      links.push({
        id: key,
        from: from.id,
        to: to.id,
        fromName: from.name,
        toName: to.name,
        summary: link.summary,
        source: 'agent',
        graphVerified: Boolean(pair && pair.total > 0),
        total: pair?.total ?? 0,
        relations: pair?.relations ?? {},
        evidence: link.anchors,
      });
    }
  }
  const graphLinks: AreaLink[] = [];
  for (const [key, pair] of pairs) {
    if (claimed.has(key) || pair.total === 0) continue;
    const from = byId.get(pair.from);
    const to = byId.get(pair.to);
    if (!from || !to) continue;
    graphLinks.push({
      id: key,
      from: from.id,
      to: to.id,
      fromName: from.name,
      toName: to.name,
      summary: relationText(pair.relations, pair.total),
      source: 'graph',
      graphVerified: true,
      total: pair.total,
      relations: pair.relations,
      evidence: [],
    });
  }
  graphLinks.sort((a, b) => b.total - a.total || a.id.localeCompare(b.id));
  return [...links, ...graphLinks];
}

export function buildSystemAreas(
  territory: TerritoryModel,
  record: ReadingRecord | null,
  graph: WiringGraph | null,
  options: { stale?: boolean } = {},
): SystemAreasModel {
  const reading = record?.reading ?? null;
  const source: AreaSource = reading ? 'agent' : 'derived';
  const areas = reading ? agentAreas(reading, territory, graph) : deriveFallbackAreas(territory, graph);

  const roleOrder: string[] = [];
  if (reading) {
    for (const area of areas) if (!roleOrder.includes(area.role)) roleOrder.push(area.role);
  } else {
    for (const role of DERIVED_ROLE_ORDER) if (areas.some((area) => area.role === role)) roleOrder.push(role);
    for (const area of areas) if (!roleOrder.includes(area.role)) roleOrder.push(area.role);
  }

  const links = buildAreaLinks(areas, reading, graph);
  const graphFiles = new Set<string>();
  for (const part of territory.parts) {
    for (const file of part.files) graphFiles.add(file.path);
  }
  const covered = new Set<string>();
  for (const area of areas) {
    if (area.kind === 'support') continue;
    for (const file of area.files) if (graphFiles.has(file)) covered.add(file);
  }
  const unassignedFiles = [...graphFiles].filter((file) => !covered.has(file)).sort();

  return {
    source,
    status: reading ? (options.stale ? 'stale' : 'fresh') : 'none',
    areas,
    roles: roleOrder,
    links,
    coveredFiles: covered.size,
    totalFiles: graphFiles.size,
    unassignedFiles,
  };
}

export function visibleAreas(model: SystemAreasModel | null, showSupport: boolean): SystemArea[] {
  if (!model) return [];
  return model.areas.filter((area) => showSupport || area.kind !== 'support');
}

export function areaForPart(model: SystemAreasModel | null, partId: string): SystemArea | null {
  if (!model) return null;
  return model.areas.find((area) => area.partIds.includes(partId)) ?? null;
}

export function linksForArea(model: SystemAreasModel | null, areaId: string): { outgoing: AreaLink[]; incoming: AreaLink[] } {
  if (!model) return { outgoing: [], incoming: [] };
  return {
    outgoing: model.links.filter((link) => link.from === areaId),
    incoming: model.links.filter((link) => link.to === areaId),
  };
}

export function areaAnchorLabel(anchor: ReadingAnchor): string {
  return anchor.label || `${baseName(anchor.path)} ${anchor.span}`;
}
