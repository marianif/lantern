import type { ReadingArea, ReadingRecord } from '../types';
import type { AreaLink, SystemArea, SystemAreasModel } from './areas';
import { linksForArea, visibleAreas } from './areas';
import type { ChapterStatus, SyllabusChapterProgress, SyllabusOverview } from './syllabus';
import type { FlowProposal } from './flow';
import { languageForPath } from './support';

export const MAX_JOURNEY_STEPS = 3;
export const MAX_AREA_FILES = 6;
export const MAX_AREA_FLOWS = 4;

export type JourneyStepKind = 'area' | 'flow' | 'concept';
export type JourneySource = 'reading' | 'derived';
export type AreaProvenance = 'agent' | 'stale' | 'derived';

export interface JourneyStep {
  id: string;
  kind: JourneyStepKind;
  title: string;
  why: string | null;
  actionLabel: string;
  areaId?: string;
  flowId?: string;
  chapterId?: string;
}

export interface JourneyModel {
  areaId: string | null;
  source: JourneySource;
  steps: JourneyStep[];
}

export interface AreaLanguage {
  language: string;
  count: number;
}

export interface AreaCardFile {
  path: string;
  name: string;
  entry: boolean;
  note: string | null;
}

export interface AreaCardFlow {
  id: string;
  title: string;
  goal: string | null;
  steps: number;
  parts: number;
}

export interface AreaCardConcept {
  id: string;
  title: string;
  description: string | null;
  chapterId: string;
  chapterOrder: string;
  /** Zero-based index of this step inside its chapter; pass it to open the tour at that step. */
  stepIndex: number;
  position: number;
  total: number;
  seen: boolean;
}

export interface AreaCardChapter {
  id: string;
  num: number;
  order: string;
  title: string;
  objective: string;
  status: ChapterStatus;
  seenCount: number;
  total: number;
  derived: boolean;
}

export interface AreaCardModel {
  areaId: string;
  name: string;
  role: string;
  provenance: AreaProvenance;
  brief: string | null;
  goodToKnow: string | null;
  connects: string | null;
  languages: AreaLanguage[];
  chapter: AreaCardChapter | null;
  files: AreaCardFile[];
  filesTotal: number;
  moreFiles: number;
  moreFilesTarget: string | null;
  flows: AreaCardFlow[];
  flowsTotal: number;
  concepts: AreaCardConcept[];
  conceptsTotal: number;
}

export interface AreaJourneyInput {
  area: SystemArea | null;
  model: SystemAreasModel | null;
  readingRecord: ReadingRecord | null;
  readingFresh: boolean;
  syllabus: SyllabusOverview | null;
  proposals: FlowProposal[];
  showSupport?: boolean;
}

export interface SystemJourneyInput {
  model: SystemAreasModel | null;
  readingRecord: ReadingRecord | null;
  readingFresh: boolean;
  syllabus: SyllabusOverview | null;
  proposals: FlowProposal[];
  showSupport: boolean;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function baseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

const ENTRY_NAMES = new Set(['main.py', 'main.tsx', 'main.ts', 'App.tsx', 'routes.py', '__main__.py']);

export function isEntryPath(filePath: string): boolean {
  return ENTRY_NAMES.has(baseName(filePath));
}

function languageKey(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript';
  return languageForPath(filePath);
}

export function areaLanguages(files: string[]): AreaLanguage[] {
  const counts = new Map<string, number>();
  for (const file of files) {
    const key = languageKey(file);
    if (key === 'plaintext') continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language))
    .slice(0, 3);
}

function joinNames(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return names[0] + ' and ' + names[1];
  return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
}

/**
 * One readable sentence built from validated area links. Unverified agent claims are kept
 * unless a graph-verified link exists in the opposite direction (that safer link wins).
 */
export function areaConnectsSentence(area: SystemArea, model: SystemAreasModel | null): string | null {
  const all = model?.links ?? [];
  const verified = new Set(all.filter((link) => link.graphVerified).map((link) => link.from + '->' + link.to));
  const links = all.filter((link) => link.graphVerified || !verified.has(link.to + '->' + link.from));
  const incoming = [...new Set(links.filter((link) => link.to === area.id).map((link) => link.fromName))];
  const outgoing = [...new Set(links.filter((link) => link.from === area.id).map((link) => link.toName))];
  if (incoming.length === 0 && outgoing.length === 0) return null;
  if (incoming.length > 0 && outgoing.length > 0) {
    return 'It connects ' + joinNames(incoming) + ' with ' + joinNames(outgoing) + '.';
  }
  if (incoming.length > 0) {
    return joinNames(incoming) + ' ' + (incoming.length === 1 ? 'builds' : 'build') + ' on it.';
  }
  return 'It builds on ' + joinNames(outgoing) + '.';
}

export function flowsThroughArea(area: SystemArea, proposals: FlowProposal[]): FlowProposal[] {
  const partIds = new Set(area.partIds);
  const files = new Set(area.files);
  return proposals.filter((flow) => flow.steps.some((step) => partIds.has(step.partId) || files.has(step.path)));
}

function areaSyllabusChapterProgress(area: SystemArea, syllabus: SyllabusOverview | null): SyllabusChapterProgress | null {
  if (!syllabus) return null;
  return syllabus.chapters.find((item) => item.chapter.kind === 'area' && item.chapter.areaId === area.id) ?? null;
}

function readingAreaFor(area: SystemArea, readingRecord: ReadingRecord | null, readingFresh: boolean): ReadingArea | null {
  if (!readingFresh || !readingRecord) return null;
  return readingRecord.reading.areas.find((entry) => entry.id === area.id) ?? null;
}

function neighborSteps(area: SystemArea, model: SystemAreasModel | null, showSupport: boolean): JourneyStep[] {
  const { outgoing, incoming } = linksForArea(model, area.id);
  const steps: JourneyStep[] = [];
  const seen = new Set<string>([area.id]);
  const add = (link: AreaLink, direction: 'out' | 'in'): void => {
    if (steps.length >= 2 || !link.graphVerified) return;
    const otherId = direction === 'out' ? link.to : link.from;
    const other = model?.areas.find((candidate) => candidate.id === otherId) ?? null;
    if (!other || seen.has(other.id)) return;
    if (other.kind === 'support' && !showSupport) return;
    seen.add(other.id);
    steps.push({
      id: 'area:' + other.id,
      kind: 'area',
      title: 'Meet ' + other.name,
      why: direction === 'out'
        ? area.name + ' builds on ' + other.name + '.'
        : other.name + ' builds on ' + area.name + '.',
      actionLabel: 'Open area',
      areaId: other.id,
    });
  };
  for (const link of outgoing) add(link, 'out');
  for (const link of incoming) add(link, 'in');
  return steps;
}

function derivedAreaSteps(
  area: SystemArea,
  model: SystemAreasModel | null,
  syllabus: SyllabusOverview | null,
  proposals: FlowProposal[],
  showSupport: boolean,
): JourneyStep[] {
  const flowSteps: JourneyStep[] = flowsThroughArea(area, proposals).slice(0, MAX_JOURNEY_STEPS).map((flow) => ({
    id: 'flow:' + flow.id,
    kind: 'flow',
    title: flow.title,
    why: flow.goal || null,
    actionLabel: 'Open flow',
    flowId: flow.id,
  }));

  const conceptSteps: JourneyStep[] = [];
  const chapter = areaSyllabusChapterProgress(area, syllabus);
  if (chapter) {
    const order = pad2(chapter.chapter.num);
    for (const item of chapter.steps) {
      if (conceptSteps.length >= 2) break;
      conceptSteps.push({
        id: 'concept:' + item.step.id,
        kind: 'concept',
        title: item.step.title,
        why: item.step.ess || item.step.fact || null,
        actionLabel: 'Open chapter ' + order,
        chapterId: chapter.chapter.id,
      });
    }
  }

  const areaSteps = neighborSteps(area, model, showSupport);
  // Human-readable first: the chapter comes first, then a flow, then a neighbour area.
  const groups = [conceptSteps, flowSteps, areaSteps];
  const take = [0, 0, 0];
  let total = 0;
  for (let index = 0; index < groups.length && total < MAX_JOURNEY_STEPS; index += 1) {
    if (groups[index].length > 0) {
      take[index] = 1;
      total += 1;
    }
  }
  for (let index = 0; index < groups.length && total < MAX_JOURNEY_STEPS; index += 1) {
    while (take[index] < groups[index].length && total < MAX_JOURNEY_STEPS) {
      take[index] += 1;
      total += 1;
    }
  }
  return [
    ...conceptSteps.slice(0, take[0]),
    ...flowSteps.slice(0, take[1]),
    ...areaSteps.slice(0, take[2]),
  ];
}

/** Compass for a selected or opened area. Fresh agent reading first, code-map facts otherwise. */
export function buildAreaJourney(input: AreaJourneyInput): JourneyModel {
  const { area, model, readingRecord, readingFresh, syllabus, proposals, showSupport = false } = input;
  if (!area) return { areaId: null, source: 'derived', steps: [] };
  const readingArea = readingAreaFor(area, readingRecord, readingFresh);
  if (readingArea) {
    const chapter = areaSyllabusChapterProgress(area, syllabus);
    const flow = flowsThroughArea(area, proposals)[0] ?? null;
    const conceptSteps: JourneyStep[] = [];
    const flowSteps: JourneyStep[] = [];
    const seen = new Set<string>();
    for (const raw of readingArea.startHere ?? []) {
      if (conceptSteps.length + flowSteps.length >= MAX_JOURNEY_STEPS) break;
      // File steps fold into the area card's entry points and files.
      if (raw.target === 'file') continue;
      if (raw.target === 'chapter') {
        if (!chapter) continue;
        const key = 'chapter:' + chapter.chapter.id;
        if (seen.has(key)) continue;
        seen.add(key);
        conceptSteps.push({
          id: key,
          kind: 'concept',
          title: raw.title,
          why: raw.note?.trim() || null,
          actionLabel: 'Open chapter ' + pad2(chapter.chapter.num),
          chapterId: chapter.chapter.id,
        });
      } else if (raw.target === 'flow') {
        if (!flow) continue;
        const key = 'flow:' + flow.id;
        if (seen.has(key)) continue;
        seen.add(key);
        flowSteps.push({
          id: key,
          kind: 'flow',
          title: raw.title,
          why: raw.note?.trim() || null,
          actionLabel: 'Open flow',
          flowId: flow.id,
        });
      }
    }
    // Human-readable first: chapter before flow, whatever order the reading listed them in.
    const steps = [...conceptSteps, ...flowSteps].slice(0, MAX_JOURNEY_STEPS);
    if (steps.length > 0) return { areaId: area.id, source: 'reading', steps };
  }
  return { areaId: area.id, source: 'derived', steps: derivedAreaSteps(area, model, syllabus, proposals, showSupport) };
}

function derivedSystemSteps(
  model: SystemAreasModel | null,
  syllabus: SyllabusOverview | null,
  proposals: FlowProposal[],
  showSupport: boolean,
): JourneyStep[] {
  const steps: JourneyStep[] = [];
  const orientation = syllabus?.chapters.find((item) => item.chapter.kind === 'orientation') ?? null;
  const first = orientation?.steps[0] ?? null;
  if (orientation && first) {
    steps.push({
      id: 'concept:' + orientation.chapter.id,
      kind: 'concept',
      title: first.step.title,
      why: first.step.ess || first.step.fact || null,
      actionLabel: 'Open chapter ' + pad2(orientation.chapter.num),
      chapterId: orientation.chapter.id,
    });
  }
  const visible = visibleAreas(model, showSupport);
  const firstArea = visible.find((area) => area.kind !== 'support') ?? visible[0] ?? null;
  if (firstArea && steps.length < MAX_JOURNEY_STEPS) {
    steps.push({
      id: 'area:' + firstArea.id,
      kind: 'area',
      title: 'Meet ' + firstArea.name,
      why: firstArea.summary || null,
      actionLabel: 'Open area',
      areaId: firstArea.id,
    });
  }
  const topFlow = proposals[0] ?? null;
  if (topFlow && steps.length < MAX_JOURNEY_STEPS) {
    steps.push({
      id: 'flow:' + topFlow.id,
      kind: 'flow',
      title: topFlow.title,
      why: topFlow.goal || null,
      actionLabel: 'Open flow',
      flowId: topFlow.id,
    });
  }
  return steps.slice(0, MAX_JOURNEY_STEPS);
}

/** Compass when no area is selected: a fresh reading's orientation (area/flow targets only), else code-map facts. */
export function buildSystemJourney(input: SystemJourneyInput): JourneyModel {
  const { model, readingRecord, readingFresh, syllabus, proposals, showSupport } = input;
  if (model && model.source === 'agent' && readingFresh && readingRecord) {
    const visibleIds = new Set(visibleAreas(model, showSupport).map((area) => area.id));
    const steps: JourneyStep[] = [];
    const seen = new Set<string>();
    for (const item of readingRecord.reading.orientation) {
      if (steps.length >= MAX_JOURNEY_STEPS) break;
      const target = item.target;
      if (target.kind === 'area') {
        if (!target.id || !visibleIds.has(target.id)) continue;
        const key = 'area:' + target.id;
        if (seen.has(key)) continue;
        seen.add(key);
        steps.push({
          id: key,
          kind: 'area',
          title: item.title,
          why: item.summary || null,
          actionLabel: 'Open area',
          areaId: target.id,
        });
      } else if (target.kind === 'flow') {
        const flow = proposals[0] ?? null;
        if (!flow) continue;
        const key = 'flow:' + flow.id;
        if (seen.has(key)) continue;
        seen.add(key);
        steps.push({
          id: key,
          kind: 'flow',
          title: item.title,
          why: item.summary || null,
          actionLabel: 'Open flow',
          flowId: flow.id,
        });
      }
      // Coverage / syllabus orientation targets are not part of this compass: no syllabus marks.
    }
    if (steps.length > 0) return { areaId: null, source: 'reading', steps };
  }
  return { areaId: null, source: 'derived', steps: derivedSystemSteps(model, syllabus, proposals, showSupport) };
}

export interface AreaCardInput {
  area: SystemArea;
  model: SystemAreasModel | null;
  readingRecord: ReadingRecord | null;
  readingFresh: boolean;
  proposals: FlowProposal[];
  syllabus: SyllabusOverview | null;
}

/** Everything the stage area card shows, derived from the reading (when fresh) and code-map facts. */
export function buildAreaCardModel(input: AreaCardInput): AreaCardModel {
  const { area, model, readingRecord, readingFresh, proposals, syllabus } = input;
  const readingArea = readingAreaFor(area, readingRecord, readingFresh);
  let provenance: AreaProvenance;
  if (area.source !== 'agent') provenance = 'derived';
  else if (readingArea) provenance = 'agent';
  else if (!readingFresh) provenance = 'stale';
  else provenance = 'derived';

  const agentContent = provenance === 'agent' ? readingArea : null;
  const brief = agentContent ? (agentContent.description || area.description || '').trim() || null : null;
  const goodToKnow = agentContent?.goodToKnow?.trim() || null;

  const filesTotalSet = new Set<string>(area.files);
  const files: AreaCardFile[] = [];
  const seen = new Set<string>();
  if (agentContent) {
    for (const step of agentContent.startHere ?? []) {
      if (files.length >= MAX_AREA_FILES) break;
      if (step.target !== 'file' || !step.path || seen.has(step.path)) continue;
      seen.add(step.path);
      filesTotalSet.add(step.path);
      files.push({
        path: step.path,
        name: baseName(step.path),
        entry: isEntryPath(step.path),
        note: (step.note || step.title || '').trim() || null,
      });
    }
  }
  if (files.length < MAX_AREA_FILES) {
    const remaining = area.files.filter((filePath) => !seen.has(filePath));
    const ordered = [...remaining.filter(isEntryPath), ...remaining.filter((filePath) => !isEntryPath(filePath))];
    for (const filePath of ordered) {
      if (files.length >= MAX_AREA_FILES) break;
      seen.add(filePath);
      files.push({ path: filePath, name: baseName(filePath), entry: isEntryPath(filePath), note: null });
    }
  }
  const filesTotal = filesTotalSet.size;
  const moreFiles = Math.max(0, filesTotal - files.length);
  const shown = new Set(files.map((item) => item.path));
  const moreFilesTarget = area.files.find((filePath) => !shown.has(filePath)) ?? null;

  const areaFlows = flowsThroughArea(area, proposals);
  const flows: AreaCardFlow[] = areaFlows.slice(0, MAX_AREA_FLOWS).map((flow) => ({
    id: flow.id,
    title: flow.title,
    goal: flow.goal || null,
    steps: flow.steps.length,
    parts: flow.partIds.length,
  }));

  const chapter = areaSyllabusChapterProgress(area, syllabus);
  const chapterOrder = chapter ? pad2(chapter.chapter.num) : '';
  const chapterModel: AreaCardChapter | null = chapter
    ? {
        id: chapter.chapter.id,
        num: chapter.chapter.num,
        order: chapterOrder,
        title: chapter.chapter.title,
        objective: chapter.chapter.objective,
        status: chapter.status,
        seenCount: chapter.seenCount,
        total: chapter.total,
        derived: chapter.chapter.provenance === 'derived',
      }
    : null;
  const concepts: AreaCardConcept[] = chapter
    ? chapter.steps.map((item, index) => ({
        id: item.step.id,
        title: item.step.title,
        description: item.step.ess || item.step.fact || null,
        chapterId: chapter.chapter.id,
        chapterOrder,
        stepIndex: index,
        position: index + 1,
        total: chapter.steps.length,
        seen: item.seen,
      }))
    : [];

  return {
    areaId: area.id,
    name: area.name,
    role: area.role,
    provenance,
    brief,
    goodToKnow,
    connects: areaConnectsSentence(area, model),
    languages: areaLanguages(area.files),
    chapter: chapterModel,
    files,
    filesTotal,
    moreFiles,
    moreFilesTarget,
    flows,
    flowsTotal: areaFlows.length,
    concepts,
    conceptsTotal: chapter ? chapter.steps.length : 0,
  };
}
