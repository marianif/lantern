import type { CoverageEntry, WiringGraph, WiringNode } from '../types';
import { deriveComponentBoundary } from './component';
import type { FlowProposal } from './flow';
import { formatLineRange } from './flow';
import { parseSpan, partIdForPath } from './support';
import type { EntryPoint, PartNode, TerritoryModel } from './territory';
import type { SystemArea, SystemAreasModel } from './areas';

export interface CoverageAnchor {
  nodeId: string;
  path: string;
  span: string;
  label: string;
  hash: string;
}

export interface SyllabusConcept {
  id: string;
  order: number;
  title: string;
  kind: 'orientation' | 'boundary' | 'flow';
  description: string;
  anchors: CoverageAnchor[];
  anchorHashes: string[];
}

export interface SyllabusChapter {
  id: string;
  order: number;
  title: string;
  goal: string;
  kind: 'orientation' | 'part' | 'area' | 'flow';
  partId?: string;
  areaId?: string;
  areaPartIds?: string[];
  concepts: SyllabusConcept[];
  anchorHashes: string[];
  prerequisites: string[];
  unlocks: string[];
  staleIf: string[];
}

export interface SyllabusModel {
  repoPath: string;
  graphStamp: string;
  chapters: SyllabusChapter[];
  rule: string;
}

export type ChapterStatus = 'not_started' | 'in_progress' | 'covered' | 'stale';
export type ConceptStatus = 'not_started' | 'covered' | 'stale';

export interface ConceptProgress {
  concept: SyllabusConcept;
  status: ConceptStatus;
  entry: CoverageEntry | null;
}

export interface ChapterProgress {
  chapter: SyllabusChapter;
  status: ChapterStatus;
  concepts: ConceptProgress[];
  coveredCount: number;
  staleCount: number;
  progressCount: number;
}

export interface CoverageOverview {
  chapters: ChapterProgress[];
  coveredChapters: number;
  staleChapters: number;
  inProgressChapters: number;
  notStartedChapters: number;
  coveredConcepts: number;
  staleConcepts: number;
  totalConcepts: number;
  nextChapter: ChapterProgress | null;
  byPartId: Record<string, ChapterStatus>;
  byAreaId: Record<string, ChapterStatus>;
}

export function stableHash(input: string): string {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function anchorHashForNode(node: WiringNode): string {
  return stableHash([node.id, node.span, node.body_hash ?? '', node.name, node.path].join('|'));
}

function anchorForNode(node: WiringNode): CoverageAnchor {
  const range = parseSpan(node.span);
  return {
    nodeId: node.id,
    path: node.path,
    span: node.span,
    label: (node.path.split('/').pop() ?? node.path) + ' ' + (range ? formatLineRange(range) : node.span),
    hash: anchorHashForNode(node),
  };
}

function makeConcept(
  id: string,
  order: number,
  title: string,
  kind: SyllabusConcept['kind'],
  description: string,
  nodeIds: string[],
  nodeById: Map<string, WiringNode>,
): SyllabusConcept | null {
  const seen = new Set<string>();
  const anchors: CoverageAnchor[] = [];
  for (const nodeId of nodeIds) {
    if (seen.has(nodeId)) continue;
    const node = nodeById.get(nodeId);
    if (!node) continue;
    seen.add(nodeId);
    anchors.push(anchorForNode(node));
    if (anchors.length >= 6) break;
  }
  if (anchors.length === 0) return null;
  return {
    id,
    order,
    title,
    kind,
    description,
    anchors,
    anchorHashes: anchors.map((anchor) => anchor.hash).sort(),
  };
}

function fileNodeIdForPath(graph: WiringGraph, filePath: string): string | null {
  const fileNode = graph.nodes.find((node) => node.kind === 'file' && node.path === filePath);
  return fileNode?.id ?? null;
}

function partLabel(part: PartNode): string {
  if (part.kind === 'app') return 'application part';
  if (part.kind === 'package') return 'package';
  return 'part';
}

function incomingDegreeMap(graph: WiringGraph): Map<string, number> {
  const degree = new Map<string, number>();
  for (const edge of graph.edges) {
    if (edge.relation === 'calls' || edge.relation === 'references' || edge.relation === 'extends') {
      degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
    }
  }
  return degree;
}

function areaChapterFor(
  area: SystemArea,
  order: number,
  graph: WiringGraph,
  nodeById: Map<string, WiringNode>,
  degree: Map<string, number>,
): SyllabusChapter | null {
  const fileSet = new Set(area.files);
  const fileIds = area.files
    .map((file) => fileNodeIdForPath(graph, file))
    .filter((id): id is string => Boolean(id));
  const symbolIds = graph.nodes
    .filter((node) => node.kind !== 'file' && fileSet.has(node.path))
    .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.name.localeCompare(b.name))
    .slice(0, 4)
    .map((node) => node.id);
  const concepts: SyllabusConcept[] = [];
  const filesConcept = makeConcept(
    'area:' + area.id + ':files',
    1,
    'Files and outline',
    'boundary',
    area.files.length + ' files in ' + area.name + '; ' + area.stats.nodes + ' graph nodes, ' + area.stats.symbols + ' symbols.',
    fileIds.slice(0, 3),
    nodeById,
  );
  if (filesConcept) concepts.push(filesConcept);
  const symbolsConcept = makeConcept(
    'area:' + area.id + ':symbols',
    2,
    'Symbols and call degree',
    'boundary',
    'Top non-file symbols by resolved call degree in ' + area.name + '.',
    symbolIds.length > 0 ? symbolIds : fileIds.slice(1, 4),
    nodeById,
  );
  if (symbolsConcept) concepts.push(symbolsConcept);
  if (concepts.length === 0) return null;
  return {
    id: 'chapter:area:' + area.id,
    order,
    title: area.name + ' — system area',
    goal: 'Read the boundary, files and top symbols of ' + area.name + ' (' + area.role + ').',
    kind: 'area',
    areaId: area.id,
    areaPartIds: area.partIds,
    concepts,
    anchorHashes: [...new Set(concepts.flatMap((concept) => concept.anchorHashes))].sort(),
    prerequisites: [],
    unlocks: [],
    staleIf: [
      'A covered file node or symbol span/body hash in ' + area.name + ' changes',
      'A covered file leaves the ' + area.name + ' anchors',
    ],
  };
}

export function buildSyllabus(
  territory: TerritoryModel,
  graph: WiringGraph,
  repoPath: string,
  graphStamp: string,
  flows: FlowProposal[],
  areas?: SystemAreasModel | null,
): SyllabusModel {
  const nodeById = new Map<string, WiringNode>();
  for (const node of graph.nodes) nodeById.set(node.id, node);
  const chapters: SyllabusChapter[] = [];

  const orientationConcepts: SyllabusConcept[] = [];
  const territoryAnchors: string[] = [];
  const areaList = areas?.areas.filter((area) => area.kind !== 'support') ?? [];
  for (const area of areaList.slice(0, 7)) {
    const file = area.files[0] ?? area.anchors[0]?.path ?? null;
    const id = file ? fileNodeIdForPath(graph, file) : null;
    if (id) territoryAnchors.push(id);
  }
  if (territoryAnchors.length === 0) {
    for (const part of territory.parts.filter((part) => part.kind !== 'support').slice(0, 7)) {
      const id = part.files.length > 0 ? fileNodeIdForPath(graph, part.files[0].path) : null;
      if (id) territoryAnchors.push(id);
    }
  }
  const c1 = makeConcept(
    'orient:territory',
    1,
    areaList.length > 0 ? 'Read the system map' : 'Read the territory',
    'orientation',
    areaList.length > 0
      ? 'Human areas, their roles and verified links on the Overview system map.'
      : 'Parts, their layer and their resolved cross-part links on the Overview map.',
    territoryAnchors,
    nodeById,
  );
  if (c1) orientationConcepts.push(c1);
  const c2 = makeConcept(
    'orient:entry',
    2,
    'Locate entry candidates',
    'orientation',
    'Files matched by the entry filename rules in the code map.',
    territory.entryPoints.map((entry: EntryPoint) => entry.nodeId),
    nodeById,
  );
  if (c2) orientationConcepts.push(c2);
  const c3 = makeConcept(
    'orient:hubs',
    3,
    'Find hubs and unknowns',
    'orientation',
    'Top nodes by incoming resolved calls and references; unresolved edges stay unknown.',
    territory.hotspots.slice(0, 4).map((spot) => spot.nodeId),
    nodeById,
  );
  if (c3) orientationConcepts.push(c3);
  if (orientationConcepts.length > 0) {
    chapters.push({
      id: 'chapter:orientation',
      order: 1,
      title: 'Orientation — the whole system',
      goal: areaList.length > 0
        ? 'Read the system map, entry candidates and hubs before zooming into an area.'
        : 'Read the territory map, entry candidates and hubs before zooming into a part.',
      kind: 'orientation',
      concepts: orientationConcepts,
      anchorHashes: [...new Set(orientationConcepts.flatMap((concept) => concept.anchorHashes))].sort(),
      prerequisites: [],
      unlocks: [],
      staleIf: ['An anchor file or node in the orientation set changes its span or body hash'],
    });
  }

  const partChapters: SyllabusChapter[] = [];
  if (areaList.length > 0) {
    const degree = incomingDegreeMap(graph);
    for (const area of areaList) {
      if (area.files.length === 0) continue;
      const chapter = areaChapterFor(area, chapters.length + 1, graph, nodeById, degree);
      if (chapter) partChapters.push(chapter);
    }
    chapters.push(...partChapters);
  } else {
  for (const part of territory.parts) {
    if (part.kind === 'support') continue;
    if (part.fileCount < 2 && part.symbolCount === 0) continue;
    const fileIds = part.files
      .map((file) => fileNodeIdForPath(graph, file.path))
      .filter((id): id is string => Boolean(id));
    const boundary = deriveComponentBoundary(graph, part.id);
    const symbolIds = (boundary?.symbols ?? []).slice(0, 4).map((symbol) => symbol.nodeId);
    const concepts: SyllabusConcept[] = [];
    const filesConcept = makeConcept(
      'part:' + part.id + ':files',
      1,
      'Files and outline',
      'boundary',
      part.fileCount + ' files in ' + part.id + '; ' + part.nodeCount + ' graph nodes, ' + part.symbolCount + ' symbols.',
      fileIds.slice(0, 3),
      nodeById,
    );
    if (filesConcept) concepts.push(filesConcept);
    const symbolsConcept = makeConcept(
      'part:' + part.id + ':symbols',
      2,
      'Symbols and call degree',
      'boundary',
      'Top non-file symbols by resolved call degree in ' + part.id + '.',
      symbolIds.length > 0 ? symbolIds : fileIds.slice(1, 4),
      nodeById,
    );
    if (symbolsConcept) concepts.push(symbolsConcept);
    if (concepts.length === 0) continue;
    const order = chapters.length + 1;
    partChapters.push({
      id: 'chapter:part:' + part.id,
      order,
      title: part.id + ' — ' + partLabel(part),
      goal: 'Read the boundary, files and top symbols of ' + part.id + '.',
      kind: 'part',
      partId: part.id,
      concepts,
      anchorHashes: [...new Set(concepts.flatMap((concept) => concept.anchorHashes))].sort(),
      prerequisites: [],
      unlocks: [],
      staleIf: ['A covered file node or symbol span/body hash in ' + part.id + ' changes', 'A covered file moves out of ' + part.id],
    });
  }
  chapters.push(...partChapters);
  }

  const topFlow = flows[0] ?? null;
  if (topFlow) {
    const stepIds = topFlow.steps.map((step) => step.nodeId);
    const concepts: SyllabusConcept[] = [];
    const pathConcept = makeConcept(
      'flow:' + topFlow.id + ':path',
      1,
      'Trace the resolved call path',
      'flow',
      topFlow.goal,
      stepIds,
      nodeById,
    );
    if (pathConcept) concepts.push(pathConcept);
    const proofConcept = makeConcept(
      'flow:' + topFlow.id + ':proof',
      2,
      'Read proof at the stops',
      'flow',
      'First and last anchors of the active proposal; open Stop/Proof for real code and stale checks.',
      [stepIds[0], stepIds[stepIds.length - 1]].filter(Boolean) as string[],
      nodeById,
    );
    if (proofConcept) concepts.push(proofConcept);
    if (concepts.length > 0) {
      chapters.push({
        id: 'chapter:flow:' + topFlow.id,
        order: chapters.length + 1,
        title: 'Follow a resolved path — ' + topFlow.title.replace(/^Call path from /, 'from '),
        goal: topFlow.goal,
        kind: 'flow',
        concepts,
        anchorHashes: [...new Set(concepts.flatMap((concept) => concept.anchorHashes))].sort(),
        prerequisites: chapters[0] ? [chapters[0].id] : [],
        unlocks: [],
        staleIf: ['A step node anchor in the flow changes its span or body hash'],
      });
    }
  }

  chapters.sort((a, b) => a.order - b.order);
  chapters.forEach((chapter, index) => {
    chapter.order = index + 1;
    if (chapter.kind !== 'orientation') {
      chapter.prerequisites = chapters[0] && chapters[0].id !== chapter.id ? [chapters[0].id] : [];
    }
    chapter.unlocks = chapters[index + 1] ? [chapters[index + 1].id] : [];
  });

  return {
    repoPath,
    graphStamp,
    chapters,
    rule: areaList.length > 0
      ? 'syllabus derived from human areas (agent reading or derived fallback), entry candidates, hotspots and the top resolved flow; every concept lists graph anchors with body hashes'
      : 'syllabus derived from parts, entry candidates, hotspots and the top resolved flow; every concept lists graph anchors with body hashes',
  };
}

function arraysEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function deriveCoverage(syllabus: SyllabusModel | null, entries: CoverageEntry[]): CoverageOverview {
  const empty: CoverageOverview = {
    chapters: [],
    coveredChapters: 0,
    staleChapters: 0,
    inProgressChapters: 0,
    notStartedChapters: 0,
    coveredConcepts: 0,
    staleConcepts: 0,
    totalConcepts: 0,
    nextChapter: null,
    byPartId: {},
    byAreaId: {},
  };
  if (!syllabus) return empty;
  const byTarget = new Map<string, CoverageEntry>();
  for (const entry of entries) {
    if (entry.repoPath === syllabus.repoPath && entry.status === 'covered') byTarget.set(entry.targetId, entry);
  }
  const chapterProgress: ChapterProgress[] = syllabus.chapters.map((chapter) => {
    const concepts: ConceptProgress[] = chapter.concepts.map((concept) => {
      const entry = byTarget.get(concept.id) ?? null;
      if (!entry) return { concept, status: 'not_started', entry: null };
      const fresh = arraysEqual(entry.anchorHashes, concept.anchorHashes);
      return { concept, status: fresh ? 'covered' : 'stale', entry };
    });
    const coveredCount = concepts.filter((item) => item.status === 'covered').length;
    const staleCount = concepts.filter((item) => item.status === 'stale').length;
    let status: ChapterStatus;
    if (staleCount > 0) status = 'stale';
    else if (coveredCount === concepts.length && concepts.length > 0) status = 'covered';
    else if (coveredCount > 0) status = 'in_progress';
    else status = 'not_started';
    return {
      chapter,
      status,
      concepts,
      coveredCount,
      staleCount,
      progressCount: coveredCount + staleCount,
    };
  });
  const coveredChapters = chapterProgress.filter((item) => item.status === 'covered').length;
  const staleChapters = chapterProgress.filter((item) => item.status === 'stale').length;
  const inProgressChapters = chapterProgress.filter((item) => item.status === 'in_progress').length;
  const notStartedChapters = chapterProgress.filter((item) => item.status === 'not_started').length;
  const nextChapter =
    chapterProgress.find((item) => item.status === 'stale') ??
    chapterProgress.find((item) => item.status === 'in_progress') ??
    chapterProgress.find((item) => item.status === 'not_started') ??
    null;
  const byPartId: Record<string, ChapterStatus> = {};
  const byAreaId: Record<string, ChapterStatus> = {};
  for (const item of chapterProgress) {
    if (item.chapter.areaId) byAreaId[item.chapter.areaId] = item.status;
    if (item.chapter.areaPartIds) {
      for (const partId of item.chapter.areaPartIds) byPartId[partId] = item.status;
    }
    if (item.chapter.partId) byPartId[item.chapter.partId] = item.status;
  }
  return {
    chapters: chapterProgress,
    coveredChapters,
    staleChapters,
    inProgressChapters,
    notStartedChapters,
    coveredConcepts: chapterProgress.reduce((sum, item) => sum + item.coveredCount, 0),
    staleConcepts: chapterProgress.reduce((sum, item) => sum + item.staleCount, 0),
    totalConcepts: chapterProgress.reduce((sum, item) => sum + item.concepts.length, 0),
    nextChapter,
    byPartId,
    byAreaId,
  };
}

export function upsertCoverageEntry(
  entries: CoverageEntry[],
  repoPath: string,
  chapter: SyllabusChapter,
  concept: SyllabusConcept,
  visitedAt: number,
): CoverageEntry[] {
  const rest = entries.filter((entry) => !(entry.repoPath === repoPath && entry.targetId === concept.id));
  return [
    ...rest,
    {
      repoPath,
      targetId: concept.id,
      chapterId: chapter.id,
      kind: 'concept',
      status: 'covered',
      visitedAt,
      anchorHashes: [...concept.anchorHashes],
    },
  ];
}

export function markConceptCovered(
  entries: CoverageEntry[],
  repoPath: string,
  chapter: SyllabusChapter,
  concept: SyllabusConcept,
  visitedAt: number = Date.now(),
): CoverageEntry[] {
  return upsertCoverageEntry(entries, repoPath, chapter, concept, visitedAt);
}

export function markChapterCovered(
  entries: CoverageEntry[],
  repoPath: string,
  progress: ChapterProgress,
  visitedAt: number = Date.now(),
): CoverageEntry[] {
  let next = entries;
  for (const item of progress.concepts) {
    next = upsertCoverageEntry(next, repoPath, progress.chapter, item.concept, visitedAt);
  }
  return next;
}

export function statusLabel(status: ChapterStatus): string {
  if (status === 'covered') return 'Covered';
  if (status === 'stale') return 'Stale';
  if (status === 'in_progress') return 'In progress';
  return 'Not started';
}

export function chapterForId(overview: CoverageOverview, chapterId: string | null | undefined): ChapterProgress | null {
  if (!chapterId) return null;
  return overview.chapters.find((item) => item.chapter.id === chapterId) ?? null;
}

export function partForPath(partId: string): string {
  return partIdForPath(partId);
}
