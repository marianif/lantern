import type {
  ReadingAnchor,
  ReadingSyllabusChapter,
  SyllabusChapterRecord,
  SyllabusProgressStore,
  SystemReading,
  WiringGraph,
  WiringNode,
} from '../types';
import type { SystemArea, SystemAreasModel } from './areas';
import type { TerritoryModel } from './territory';
import { parseSpan } from './support';

export type ChapterStatus = 'not_started' | 'in_progress' | 'read' | 'needs_look';
export type SyllabusProvenance = 'agent' | 'derived';
export type TourLens = 'point' | 'concept';

export const ORIENTATION_CHAPTER_ID = 'chapter:orientation';
export const CHAPTER_STATUS_LABEL: Record<ChapterStatus, string> = {
  not_started: 'Not started',
  in_progress: 'In progress',
  read: 'Read',
  needs_look: 'Needs another look',
};

export function statusLabel(status: ChapterStatus): string {
  return CHAPTER_STATUS_LABEL[status];
}

export function areaChapterId(areaId: string): string {
  return 'chapter:area:' + areaId;
}

export interface SyllabusRef {
  path: string;
  startLine: number;
  endLine: number;
  span: string;
}

export interface SyllabusStep {
  id: string;
  index: number;
  title: string;
  refs: SyllabusRef[];
  ess: string | null;
  deep: string | null;
  fact: string | null;
}

export interface SyllabusChapter {
  id: string;
  num: number;
  kind: 'orientation' | 'area';
  areaId: string | null;
  title: string;
  short: string;
  role: string;
  provenance: SyllabusProvenance;
  objective: string;
  intro: string | null;
  understand: string[] | null;
  steps: SyllabusStep[];
  /** Hash of the chapter's narrated programme: when it changes, previously seen steps start unseen. */
  key: string;
  /** Anchor hashes of every step ref in the current graph; recorded on read. */
  anchorHashes: string[];
  files: string[];
}

export interface SyllabusProgram {
  repoPath: string;
  graphStamp: string;
  chapters: SyllabusChapter[];
  hasReading: boolean;
  readingFresh: boolean;
  readingStale: boolean;
  derivedChapters: number;
  agentChapters: number;
  /** Every anchor hash that currently exists in the graph; a recorded anchor outside it changed. */
  anchorUniverse: Set<string>;
}

export interface SyllabusStepProgress {
  step: SyllabusStep;
  seen: boolean;
}

export interface SyllabusChapterProgress {
  chapter: SyllabusChapter;
  status: ChapterStatus;
  seenCount: number;
  total: number;
  steps: SyllabusStepProgress[];
}

export interface SyllabusOverview {
  repoPath: string;
  graphStamp: string;
  chapters: SyllabusChapterProgress[];
  read: number;
  inProgress: number;
  needsLook: number;
  notStarted: number;
  total: number;
  totalSteps: number;
  derivedChapters: number;
  agentChapters: number;
  nextChapter: SyllabusChapterProgress | null;
  byAreaId: Record<string, ChapterStatus>;
}

export interface SyllabusProgramInput {
  repoPath: string;
  graphStamp: string;
  repoFiles: string[];
  territory: TerritoryModel;
  graph: WiringGraph;
  areas: SystemAreasModel | null;
  reading: SystemReading | null;
  readingFresh: boolean;
  readingStale: boolean;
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

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function baseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

function dirOf(filePath: string): string {
  const parts = filePath.split('/');
  parts.pop();
  return parts.join('/');
}

function formatSpan(start: number, end: number): string {
  return start === end ? 'L' + start : 'L' + start + '-L' + end;
}

function refFromAnchor(anchor: ReadingAnchor): SyllabusRef {
  return { path: anchor.path, span: anchor.span, startLine: anchor.startLine, endLine: anchor.endLine };
}

function refFromNode(node: WiringNode): SyllabusRef | null {
  const range = parseSpan(node.span);
  if (!range) return null;
  return { path: node.path, span: formatSpan(range.start, range.end), startLine: range.start, endLine: range.end };
}

function rangesOverlap(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart <= bEnd && aEnd >= bStart;
}

interface HashIndex {
  byPath: Map<string, WiringNode[]>;
  universe: Set<string>;
}

function buildHashIndex(graph: WiringGraph, repoFiles: string[]): HashIndex {
  const byPath = new Map<string, WiringNode[]>();
  const universe = new Set<string>();
  for (const node of graph.nodes) {
    const list = byPath.get(node.path);
    if (list) list.push(node);
    else byPath.set(node.path, [node]);
    universe.add(anchorHashForNode(node));
  }
  for (const filePath of repoFiles) universe.add('file:' + stableHash(filePath));
  for (const filePath of byPath.keys()) universe.add('file:' + stableHash(filePath));
  return { byPath, universe };
}

function hashesForRef(ref: SyllabusRef, byPath: Map<string, WiringNode[]>): string[] {
  const nodes = byPath.get(ref.path) ?? [];
  if (nodes.length === 0) return ['file:' + stableHash(ref.path)];
  const overlapping = nodes.filter((node) => {
    if (node.kind === 'file') return false;
    const range = parseSpan(node.span);
    return range ? rangesOverlap(range.start, range.end, ref.startLine, ref.endLine) : false;
  });
  if (overlapping.length > 0) return overlapping.map(anchorHashForNode);
  const fileNode = nodes.find((node) => node.kind === 'file');
  if (fileNode) return [anchorHashForNode(fileNode)];
  return ['file:' + stableHash(ref.path)];
}

function fileNodeFor(byPath: Map<string, WiringNode[]>, filePath: string): WiringNode | null {
  return (byPath.get(filePath) ?? []).find((node) => node.kind === 'file') ?? null;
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

interface RawStep {
  title: string;
  refs: SyllabusRef[];
  ess: string | null;
  deep: string | null;
  fact: string | null;
}

function finalizeChapter(
  meta: Pick<SyllabusChapter, 'id' | 'kind' | 'areaId' | 'title' | 'short' | 'role' | 'provenance' | 'objective' | 'intro' | 'understand'>,
  rawSteps: RawStep[],
  byPath: Map<string, WiringNode[]>,
): SyllabusChapter | null {
  if (rawSteps.length === 0) return null;
  const anchorHashes = new Set<string>();
  const files = new Set<string>();
  const steps: SyllabusStep[] = rawSteps.map((raw, index) => {
    const refs = raw.refs.filter((ref) => ref.path && ref.startLine > 0 && ref.endLine >= ref.startLine);
    for (const ref of refs) {
      files.add(ref.path);
      for (const hash of hashesForRef(ref, byPath)) anchorHashes.add(hash);
    }
    return {
      id: meta.id + ':' + index,
      index,
      title: raw.title,
      refs,
      ess: raw.ess,
      deep: raw.deep,
      fact: raw.fact,
    };
  }).filter((step) => step.refs.length > 0);
  if (steps.length === 0) return null;
  const key = stableHash(JSON.stringify({
    provenance: meta.provenance,
    objective: meta.objective,
    intro: meta.intro,
    understand: meta.understand,
    steps: steps.map((step) => ({
      title: step.title,
      ess: step.ess,
      deep: step.deep,
      fact: step.fact,
      refs: step.refs.map((ref) => [ref.path, ref.startLine, ref.endLine]),
    })),
  }));
  return {
    ...meta,
    num: 0,
    steps,
    key,
    anchorHashes: [...anchorHashes].sort(),
    files: [...files],
  };
}

function derivedOrientation(territory: TerritoryModel, graph: WiringGraph, areas: SystemArea[], byPath: Map<string, WiringNode[]>): RawStep[] {
  const entrySet = new Set(territory.entryPoints.map((entry) => entry.path));
  const steps: RawStep[] = [];
  const mapRefs: SyllabusRef[] = [];
  for (const area of areas) {
    const preferred = area.files.find((filePath) => entrySet.has(filePath)) ?? area.files[0] ?? null;
    if (!preferred) continue;
    if (mapRefs.some((ref) => ref.path === preferred)) continue;
    const node = fileNodeFor(byPath, preferred);
    const ref = node ? refFromNode(node) : null;
    if (ref) mapRefs.push(ref);
    if (mapRefs.length >= 4) break;
  }
  if (mapRefs.length === 0) {
    for (const node of graph.nodes) {
      if (node.kind !== 'file' || mapRefs.some((ref) => ref.path === node.path)) continue;
      const ref = refFromNode(node);
      if (ref) mapRefs.push(ref);
      if (mapRefs.length >= 4) break;
    }
  }
  if (mapRefs.length > 0) {
    const entryNames = [...new Set(territory.entryPoints.map((entry) => baseName(entry.path)))].slice(0, 2);
    const fact = areas.length + ' ' + (areas.length === 1 ? 'area' : 'areas')
      + (entryNames.length > 0 ? ' · entry candidates include ' + entryNames.join(' and ') + '.' : ' · no filename-rule entry candidate.');
    steps.push({ title: 'Read the system map', refs: mapRefs, ess: null, deep: null, fact });
  }
  const entryRefs: SyllabusRef[] = [];
  const entryNames: string[] = [];
  for (const entry of territory.entryPoints) {
    const node = graph.nodes.find((candidate) => candidate.id === entry.nodeId) ?? fileNodeFor(byPath, entry.path);
    const ref = node ? refFromNode(node) : null;
    if (!ref) continue;
    if (entryRefs.some((item) => item.path === ref.path && item.startLine === ref.startLine && item.endLine === ref.endLine)) continue;
    entryRefs.push(ref);
    entryNames.push(baseName(entry.path));
    if (entryRefs.length >= 4) break;
  }
  if (entryRefs.length > 0) {
    steps.push({
      title: 'Locate entry points',
      refs: entryRefs,
      ess: null,
      deep: null,
      fact: 'Entry candidates follow the code map’s filename rules; ' + entryNames.length + ' shown.',
    });
  }
  return steps;
}

function derivedArea(area: SystemArea, graph: WiringGraph, territory: TerritoryModel, byPath: Map<string, WiringNode[]>, degree: Map<string, number>): RawStep[] {
  const entrySet = new Set(territory.entryPoints.map((entry) => entry.path));
  const steps: RawStep[] = [];
  const fileNodes = area.files
    .map((filePath) => fileNodeFor(byPath, filePath))
    .filter((node): node is WiringNode => Boolean(node));
  const orderedFiles = [...fileNodes.filter((node) => entrySet.has(node.path)), ...fileNodes.filter((node) => !entrySet.has(node.path))];
  const fileRefs = orderedFiles.slice(0, 4).map((node) => refFromNode(node)).filter((ref): ref is SyllabusRef => Boolean(ref));
  if (fileRefs.length > 0) {
    const entries = area.files.filter((filePath) => entrySet.has(filePath)).length;
    const directory = area.directories[0] ?? (area.files[0] ? dirOf(area.files[0]) : '');
    const fact = area.files.length + ' ' + (area.files.length === 1 ? 'file' : 'files')
      + (directory ? ' · ' + directory : '')
      + ' · ' + entries + ' entry ' + (entries === 1 ? 'candidate' : 'candidates') + '.';
    steps.push({ title: 'Files and entry points', refs: fileRefs, ess: null, deep: null, fact });
  }
  const symbols = graph.nodes
    .filter((node) => node.kind !== 'file' && area.files.includes(node.path))
    .sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    .slice(0, 4);
  const symbolRefs = symbols.map((node) => refFromNode(node)).filter((ref): ref is SyllabusRef => Boolean(ref));
  if (symbolRefs.length > 0) {
    const names = symbols.slice(0, 3).map((node) => node.name);
    steps.push({
      title: 'Key symbols',
      refs: symbolRefs,
      ess: null,
      deep: null,
      fact: 'Top symbols by resolved call degree: ' + names.join(', ') + '.',
    });
  }
  return steps;
}

/**
 * Build the deterministic programme: Orientation + one chapter per non-support area, in map order.
 * The agent narrates objective, intro, what you will understand and steps when a fresh reading carries them;
 * any chapter without valid narration falls back to code-map facts. There is no fixed step count.
 */
export function buildSyllabusProgram(input: SyllabusProgramInput): SyllabusProgram {
  const { repoPath, graphStamp, repoFiles, territory, graph, areas, reading, readingFresh, readingStale } = input;
  const hashIndex = buildHashIndex(graph, repoFiles);
  const byPath = hashIndex.byPath;
  const visibleAreas = (areas?.areas ?? []).filter((area) => area.kind !== 'support');
  const narratedByArea = new Map<string, ReadingSyllabusChapter>();
  if (readingFresh && reading) {
    for (const chapter of reading.syllabus ?? []) {
      if (!narratedByArea.has(chapter.areaId) && chapter.steps.length > 0) narratedByArea.set(chapter.areaId, chapter);
    }
  }
  const degree = incomingDegreeMap(graph);
  const chapters: SyllabusChapter[] = [];

  const agentSteps = (narration: ReadingSyllabusChapter): RawStep[] =>
    narration.steps.map((step) => ({
      title: step.title,
      refs: [refFromAnchor(step.point), ...(step.also ?? []).map(refFromAnchor)],
      ess: step.ess,
      deep: step.deep ?? null,
      fact: null,
    }));

  const orientationNarration = narratedByArea.get('orientation') ?? null;
  const orientation = finalizeChapter(
    {
      id: ORIENTATION_CHAPTER_ID,
      kind: 'orientation',
      areaId: null,
      title: 'Orientation — the whole system',
      short: 'Orientation',
      role: 'Orientation',
      provenance: orientationNarration ? 'agent' : 'derived',
      objective: orientationNarration?.objective ?? 'Read the system map and its entry points.',
      intro: orientationNarration?.intro ?? null,
      understand: orientationNarration?.understand ?? null,
    },
    orientationNarration ? agentSteps(orientationNarration) : derivedOrientation(territory, graph, visibleAreas, byPath),
    byPath,
  );
  if (orientation) chapters.push(orientation);

  for (const area of visibleAreas) {
    const narration = narratedByArea.get(area.id) ?? null;
    const chapter = finalizeChapter(
      {
        id: areaChapterId(area.id),
        kind: 'area',
        areaId: area.id,
        title: area.name,
        short: area.name,
        role: area.role,
        provenance: narration ? 'agent' : 'derived',
        objective: narration?.objective ?? 'Read the boundary, files and key symbols of ' + area.name + ' (' + area.role + ').',
        intro: narration?.intro ?? null,
        understand: narration?.understand ?? null,
      },
      narration ? agentSteps(narration) : derivedArea(area, graph, territory, byPath, degree),
      byPath,
    );
    if (chapter) chapters.push(chapter);
  }

  chapters.forEach((chapter, index) => { chapter.num = index + 1; });
  const agentChapters = chapters.filter((chapter) => chapter.provenance === 'agent').length;
  return {
    repoPath,
    graphStamp,
    chapters,
    hasReading: Boolean(reading),
    readingFresh,
    readingStale,
    derivedChapters: chapters.length - agentChapters,
    agentChapters,
    anchorUniverse: hashIndex.universe,
  };
}

export function chapterStatus(chapter: SyllabusChapter, record: SyllabusChapterRecord | null | undefined, anchorUniverse: Set<string>): ChapterStatus {
  const sameKey = Boolean(record && record.key === chapter.key);
  const seen = sameKey && record ? record.seen.filter((id) => chapter.steps.some((step) => step.id === id)) : [];
  if (chapter.steps.length > 0 && chapter.steps.every((step) => seen.includes(step.id))) return 'read';
  if (record && record.readAt !== undefined && Array.isArray(record.recordedAnchors)) {
    if (record.recordedAnchors.length === 0) return sameKey ? 'read' : 'not_started';
    return record.recordedAnchors.every((hash) => anchorUniverse.has(hash)) ? 'read' : 'needs_look';
  }
  if (seen.length > 0) return 'in_progress';
  return 'not_started';
}

export function deriveSyllabusOverview(program: SyllabusProgram, store: SyllabusProgressStore): SyllabusOverview {
  const repoStore = store[program.repoPath] ?? {};
  const chapters: SyllabusChapterProgress[] = program.chapters.map((chapter) => {
    const record = repoStore[chapter.id] ?? null;
    const status = chapterStatus(chapter, record, program.anchorUniverse);
    const sameKey = Boolean(record && record.key === chapter.key);
    const steps: SyllabusStepProgress[] = chapter.steps.map((step) => ({
      step,
      seen: sameKey && Boolean(record && record.seen.includes(step.id)),
    }));
    return {
      chapter,
      status,
      seenCount: steps.filter((item) => item.seen).length,
      total: chapter.steps.length,
      steps,
    };
  });
  const byAreaId: Record<string, ChapterStatus> = {};
  for (const item of chapters) {
    if (item.chapter.kind === 'area' && item.chapter.areaId) byAreaId[item.chapter.areaId] = item.status;
  }
  const read = chapters.filter((item) => item.status === 'read').length;
  const inProgress = chapters.filter((item) => item.status === 'in_progress').length;
  const needsLook = chapters.filter((item) => item.status === 'needs_look').length;
  const notStarted = chapters.filter((item) => item.status === 'not_started').length;
  const nextChapter = chapters.find((item) => item.status === 'in_progress')
    ?? chapters.find((item) => item.status === 'needs_look')
    ?? chapters.find((item) => item.status === 'not_started')
    ?? chapters[0]
    ?? null;
  return {
    repoPath: program.repoPath,
    graphStamp: program.graphStamp,
    chapters,
    read,
    inProgress,
    needsLook,
    notStarted,
    total: chapters.length,
    totalSteps: chapters.reduce((sum, item) => sum + item.total, 0),
    derivedChapters: program.derivedChapters,
    agentChapters: program.agentChapters,
    nextChapter,
    byAreaId,
  };
}

export function chapterProgressForId(overview: SyllabusOverview | null, chapterId: string | null | undefined): SyllabusChapterProgress | null {
  if (!overview || !chapterId) return null;
  return overview.chapters.find((item) => item.chapter.id === chapterId) ?? null;
}

export function continueChapterLabel(overview: SyllabusOverview): string {
  const next = overview.nextChapter;
  if (!next) return 'Open syllabus';
  const num = pad2(next.chapter.num);
  if (next.status === 'in_progress') return 'Continue chapter ' + num;
  if (next.status === 'needs_look') return 'Review chapter ' + num;
  if (next.status === 'not_started') return 'Start chapter ' + num;
  return 'Open chapter ' + num;
}

export function tourLabel(status: ChapterStatus): string {
  if (status === 'read') return 'Replay tour';
  if (status === 'in_progress') return 'Continue tour';
  if (status === 'needs_look') return 'Read it again';
  return 'Start tour';
}

/** Step a tour starts on: the first unseen step, or the first step when everything is already seen. */
export function tourStartStep(item: SyllabusChapterProgress): number {
  const index = item.steps.findIndex((entry) => !entry.seen);
  return index >= 0 ? index : 0;
}

function filterSeen(chapter: SyllabusChapter, record: SyllabusChapterRecord | null | undefined): string[] {
  if (!record || record.key !== chapter.key) return [];
  return record.seen.filter((id) => chapter.steps.some((step) => step.id === id));
}

export function markSyllabusStepSeen(
  store: SyllabusProgressStore,
  repoPath: string,
  chapter: SyllabusChapter,
  stepIndex: number,
  now = Date.now(),
): SyllabusProgressStore {
  const step = chapter.steps[stepIndex];
  if (!step) return store;
  const repo = store[repoPath] ?? {};
  const prev = repo[chapter.id] ?? null;
  const seen = filterSeen(chapter, prev);
  if (prev && prev.key === chapter.key && seen.includes(step.id)) return store;
  const nextSeen = seen.includes(step.id) ? seen : [...seen, step.id];
  const allSeen = chapter.steps.length > 0 && chapter.steps.every((item) => nextSeen.includes(item.id));
  const record: SyllabusChapterRecord = { key: chapter.key, seen: nextSeen };
  if (allSeen) {
    record.readAt = now;
    record.recordedAnchors = chapter.anchorHashes.slice();
  } else if (prev && prev.readAt !== undefined) {
    record.readAt = prev.readAt;
    if (prev.recordedAnchors) record.recordedAnchors = prev.recordedAnchors.slice();
  }
  return { ...store, [repoPath]: { ...repo, [chapter.id]: record } };
}

export function markSyllabusChapterRead(
  store: SyllabusProgressStore,
  repoPath: string,
  chapter: SyllabusChapter,
  now = Date.now(),
): SyllabusProgressStore {
  const repo = store[repoPath] ?? {};
  const prev = repo[chapter.id] ?? null;
  const record: SyllabusChapterRecord = {
    key: chapter.key,
    seen: filterSeen(chapter, prev),
    readAt: now,
    recordedAnchors: chapter.anchorHashes.slice(),
  };
  return { ...store, [repoPath]: { ...repo, [chapter.id]: record } };
}

/** Counts of the narrated syllabus inside a reading (used by the reading ready summary). */
export function narratedSyllabusStats(reading: SystemReading): { chapters: number; steps: number } | null {
  const list = reading.syllabus ?? [];
  if (list.length === 0) return null;
  return { chapters: list.length, steps: list.reduce((sum, chapter) => sum + chapter.steps.length, 0) };
}