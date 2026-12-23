import type {
  ReadingAnchor,
  ReadingArea,
  ReadingCheckpoint,
  ReadingDigest,
  ReadingDigestManifest,
  ReadingLink,
  ReadingOrientation,
  ReadingRecord,
  ReadingStartStep,
  ReadingUsage,
  ReadingSyllabusChapter,
  ReadingSyllabusStep,
  SystemReading,
  WiringGraph,
  WiringNode,
} from '../types';
import { parseSpan } from './support';
import { anchorHashForNode, stableHash } from './syllabus';

export const READING_VERSION = 1;
export const READING_PROMPT_VERSION = 1;
export const READING_CHECKPOINT_VERSION = 1;
export const READING_REPAIR_OUTPUT_CHARS = 12_000;
export const MAX_READING_AREAS = 12;
export const MAX_READING_ORIENTATION = 5;
export const MAX_START_STEPS = 8;
/** Technical ceiling only (output budget + UI sanity); the prompt offers a suggested range, never a quota. */
export const MAX_SYLLABUS_STEPS = 16;
export const MAX_SYLLABUS_ALSO = 4;
export const MAX_SYLLABUS_UNDERSTAND = 4;

export interface IncrementalReadingPlan {
  unchangedIds: string[];
  changedIds: string[];
}

export interface ReadingContext {
  repoPath: string;
  repoName: string;
  graphStamp: string;
  repoFiles: string[];
  graph: WiringGraph | null;
  model: string;
  provider?: string;
  digest: ReadingDigestManifest;
  generatedAt?: number;
  promptVersion?: number;
  digestHash?: string;
  usage?: ReadingUsage | null;
}

export interface ReadingParseResult {
  ok: boolean;
  record: ReadingRecord | null;
  droppedAnchors: number;
  droppedAreas: number;
  droppedLinks: number;
  droppedOrientation: number;
  droppedSteps: number;
  droppedChapters: number;
  droppedSyllabusSteps: number;
  error: string | null;
}

interface RawAnchor {
  path?: unknown;
  span?: unknown;
  label?: unknown;
}

function cleanPath(input: string): string {
  return input.trim().replace(/^\.\//, '').replace(/^\/+/, '').replace(/\\/g, '/');
}

function baseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'area';
}

function formatSpan(start: number, end: number): string {
  return start === end ? 'L' + start : 'L' + start + '-L' + end;
}

function createAnchorResolver(context: ReadingContext) {
  const fileSet = new Set(context.repoFiles.map(cleanPath));
  const fileSpans = new Map<string, { start: number; end: number }>();
  if (context.graph) {
    for (const node of context.graph.nodes as WiringNode[]) {
      if (node.kind !== 'file') continue;
      const range = parseSpan(node.span);
      if (range) fileSpans.set(cleanPath(node.path), range);
    }
  }
  return {
    fileSet,
    resolve(raw: unknown): ReadingAnchor | null {
      let path = '';
      let spanValue: unknown = null;
      let labelValue: unknown = null;
      if (typeof raw === 'string') {
        path = raw;
      } else if (raw && typeof raw === 'object') {
        const anchor = raw as RawAnchor;
        if (typeof anchor.path === 'string') path = anchor.path;
        spanValue = anchor.span;
        labelValue = anchor.label;
      }
      const cleaned = cleanPath(path);
      if (!cleaned || !fileSet.has(cleaned)) return null;
      const fileRange = fileSpans.get(cleaned) ?? null;
      const requested = typeof spanValue === 'string' ? parseSpan(spanValue) : null;
      let range = requested;
      if (range && fileRange && (range.start < fileRange.start || range.end > fileRange.end)) {
        range = fileRange;
      }
      if (!range) {
        range = fileRange ?? { start: 1, end: 1 };
      }
      const span = formatSpan(range.start, range.end);
      const rawLabel = typeof labelValue === 'string' ? labelValue.trim() : '';
      const label = rawLabel ? rawLabel.slice(0, 70) : `${baseName(cleaned)} ${span}`;
      return {
        path: cleaned,
        span,
        startLine: range.start,
        endLine: range.end,
        label,
        verified: true,
      };
    },
  };
}

export function parseJsonLoose(raw: string): { value: unknown; error: string | null } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null, error: 'Agent answer was empty.' };
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
  const candidates = [unfenced];
  const first = unfenced.indexOf('{');
  const last = unfenced.lastIndexOf('}');
  if (first >= 0 && last > first) candidates.push(unfenced.slice(first, last + 1));
  for (const candidate of candidates) {
    try {
      return { value: JSON.parse(candidate), error: null };
    } catch {
      // try the next candidate
    }
  }
  return { value: null, error: 'Agent answer was not valid JSON.' };
}

function asString(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function parseReadingResult(raw: string, context: ReadingContext): ReadingParseResult {
  const base = { droppedAnchors: 0, droppedAreas: 0, droppedLinks: 0, droppedOrientation: 0, droppedSteps: 0, droppedChapters: 0, droppedSyllabusSteps: 0 };
  const parsed = parseJsonLoose(raw);
  if (parsed.error) return { ok: false, record: null, ...base, error: parsed.error };
  const root = parsed.value;
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    return { ok: false, record: null, ...base, error: 'Agent reading must be a JSON object.' };
  }
  const object = root as Record<string, unknown>;
  const title = asString(object.title, 120);
  const summary = asString(object.summary, 600);
  if (!title) return { ok: false, record: null, ...base, error: 'Agent reading is missing a title.' };
  if (!summary) return { ok: false, record: null, ...base, error: 'Agent reading is missing a summary.' };
  if (!Array.isArray(object.areas) || object.areas.length === 0) {
    return { ok: false, record: null, ...base, error: 'Agent reading has no areas.' };
  }

  const resolver = createAnchorResolver(context);
  const repoFiles = context.repoFiles.map(cleanPath);
  const usedIds = new Set<string>();
  const areas: ReadingArea[] = [];
  let droppedAnchors = 0;
  let droppedSteps = 0;

  for (const rawArea of object.areas.slice(0, MAX_READING_AREAS)) {
    if (!rawArea || typeof rawArea !== 'object' || Array.isArray(rawArea)) {
      base.droppedAreas += 1;
      continue;
    }
    const area = rawArea as Record<string, unknown>;
    const name = asString(area.name, 80);
    if (!name) {
      base.droppedAreas += 1;
      continue;
    }
    const summaryText = asString(area.summary, 300);
    const description = asString(area.description, 900) || summaryText;
    if (!summaryText && !description) {
      base.droppedAreas += 1;
      continue;
    }
    const role = asString(area.role, 40) || 'System';
    const anchors: ReadingAnchor[] = [];
    const anchorPaths = new Set<string>();
    if (Array.isArray(area.anchors)) {
      for (const rawAnchor of area.anchors) {
        const anchor = resolver.resolve(rawAnchor);
        if (!anchor) {
          droppedAnchors += 1;
          continue;
        }
        if (anchorPaths.has(anchor.path) && anchors.some((item) => item.path === anchor.path && item.span === anchor.span)) {
          continue;
        }
        anchorPaths.add(anchor.path);
        anchors.push(anchor);
      }
    }
    const directories: string[] = [];
    if (Array.isArray(area.directories)) {
      for (const rawDirectory of area.directories.slice(0, 8)) {
        if (typeof rawDirectory !== 'string') continue;
        const directory = cleanPath(rawDirectory).replace(/\/+$/, '');
        if (!directory) continue;
        const prefix = directory + '/';
        if (repoFiles.some((file) => file === directory || file.startsWith(prefix))) {
          if (!directories.includes(directory)) directories.push(directory);
        }
      }
    }
    const files: string[] = [];
    const seenFiles = new Set<string>();
    for (const anchor of anchors) {
      if (!seenFiles.has(anchor.path)) {
        seenFiles.add(anchor.path);
        files.push(anchor.path);
      }
    }
    for (const directory of directories) {
      const prefix = directory + '/';
      for (const file of repoFiles) {
        if ((file === directory || file.startsWith(prefix)) && !seenFiles.has(file)) {
          seenFiles.add(file);
          files.push(file);
        }
      }
    }
    if (files.length === 0) {
      base.droppedAreas += 1;
      continue;
    }
    const requestedId = asString(area.id, 48);
    let id = slugify(requestedId || name);
    let suffix = 2;
    while (usedIds.has(id)) {
      id = `${slugify(requestedId || name)}-${suffix}`;
      suffix += 1;
    }
    usedIds.add(id);
    const startHere: ReadingStartStep[] = [];
    if (Array.isArray(area.startHere)) {
      for (const rawStep of area.startHere.slice(0, MAX_START_STEPS + 4)) {
        if (startHere.length >= MAX_START_STEPS) {
          droppedSteps += 1;
          continue;
        }
        if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) {
          droppedSteps += 1;
          continue;
        }
        const step = rawStep as Record<string, unknown>;
        const stepTitle = asString(step.title, 110);
        if (!stepTitle) {
          droppedSteps += 1;
          continue;
        }
        const rawTarget = asString(step.target, 12).toLowerCase();
        const target: ReadingStartStep['target'] | null =
          rawTarget === 'file' || rawTarget === 'chapter' || rawTarget === 'flow' ? rawTarget : null;
        if (!target) {
          droppedSteps += 1;
          continue;
        }
        const rawPath = typeof step.path === 'string' ? cleanPath(step.path) : '';
        const pathValid = Boolean(rawPath && repoFiles.includes(rawPath));
        if (target === 'file' && !pathValid) {
          droppedSteps += 1;
          continue;
        }
        const note = asString(step.note, 240);
        const normalizedStep: ReadingStartStep = { title: stepTitle, target };
        if (note) normalizedStep.note = note;
        if (pathValid) normalizedStep.path = rawPath;
        startHere.push(normalizedStep);
      }
    }
    const goodToKnow = asString(area.goodToKnow, 280);
    const normalizedArea: ReadingArea = {
      id,
      name,
      role,
      summary: summaryText || description.slice(0, 300),
      description: description || summaryText,
      anchors,
      directories,
      files,
      startHere,
    };
    if (goodToKnow) normalizedArea.goodToKnow = goodToKnow;
    areas.push(normalizedArea);
  }
  base.droppedAnchors = droppedAnchors;
  if (areas.length === 0) {
    return {
      ok: false,
      record: null,
      ...base,
      error: 'No area cited a real repository file.',
    };
  }

  const areaById = new Map(areas.map((area) => [area.id, area]));
  const areaLookup = new Map<string, ReadingArea>();
  for (const area of areas) {
    areaLookup.set(area.id.toLowerCase(), area);
    if (!areaLookup.has(area.name.toLowerCase())) areaLookup.set(area.name.toLowerCase(), area);
  }
  const resolveArea = (value: unknown): ReadingArea | null => {
    if (typeof value !== 'string') return null;
    const key = value.trim().toLowerCase();
    return areaLookup.get(key) ?? areaById.get(value.trim()) ?? null;
  };

  const links: ReadingLink[] = [];
  const seenLinks = new Set<string>();
  if (Array.isArray(object.links)) {
    for (const rawLink of object.links.slice(0, 24)) {
      if (!rawLink || typeof rawLink !== 'object' || Array.isArray(rawLink)) {
        base.droppedLinks += 1;
        continue;
      }
      const link = rawLink as Record<string, unknown>;
      const from = resolveArea(link.from);
      const to = resolveArea(link.to);
      if (!from || !to || from.id === to.id) {
        base.droppedLinks += 1;
        continue;
      }
      const evidence: ReadingAnchor[] = [];
      if (Array.isArray(link.anchors)) {
        for (const rawAnchor of link.anchors.slice(0, 6)) {
          const anchor = resolver.resolve(rawAnchor);
          if (anchor) evidence.push(anchor);
          else droppedAnchors += 1;
        }
      }
      if (evidence.length === 0) {
        base.droppedLinks += 1;
        continue;
      }
      const key = from.id + '->' + to.id;
      if (seenLinks.has(key)) continue;
      seenLinks.add(key);
      links.push({
        from: from.id,
        to: to.id,
        summary: asString(link.summary, 240) || `${from.name} → ${to.name}`,
        anchors: evidence,
      });
    }
  }

  const orientation: ReadingOrientation[] = [];
  if (Array.isArray(object.orientation)) {
    for (const rawItem of object.orientation.slice(0, MAX_READING_ORIENTATION + 2)) {
      if (orientation.length >= MAX_READING_ORIENTATION) {
        base.droppedOrientation += 1;
        continue;
      }
      if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem)) {
        base.droppedOrientation += 1;
        continue;
      }
      const item = rawItem as Record<string, unknown>;
      const itemTitle = asString(item.title, 80);
      if (!itemTitle) {
        base.droppedOrientation += 1;
        continue;
      }
      const rawTarget = item.target;
      if (!rawTarget || typeof rawTarget !== 'object' || Array.isArray(rawTarget)) {
        base.droppedOrientation += 1;
        continue;
      }
      const target = rawTarget as Record<string, unknown>;
      const kind = asString(target.kind, 16).toLowerCase();
      let normalized: ReadingOrientation['target'] | null = null;
      if (kind === 'area') {
        const area = resolveArea(target.id);
        if (area) normalized = { kind: 'area', id: area.id };
      } else if (kind === 'flow' || kind === 'coverage' || kind === 'syllabus') {
        normalized = { kind };
      }
      if (!normalized) {
        base.droppedOrientation += 1;
        continue;
      }
      orientation.push({
        title: itemTitle,
        summary: asString(item.summary, 240),
        target: normalized,
      });
    }
  }

  const syllabus: ReadingSyllabusChapter[] = [];
  const seenChapterAreas = new Set<string>();
  let droppedChapters = 0;
  let droppedSyllabusSteps = 0;
  if (Array.isArray(object.syllabus)) {
    for (const rawChapter of object.syllabus.slice(0, areas.length + 7)) {
      if (!rawChapter || typeof rawChapter !== 'object' || Array.isArray(rawChapter)) {
        droppedChapters += 1;
        continue;
      }
      const chapter = rawChapter as Record<string, unknown>;
      const rawAreaId = asString(chapter.areaId, 64);
      let areaKey: string | null = null;
      let targetArea: ReadingArea | null = null;
      if (rawAreaId.toLowerCase() === 'orientation') {
        areaKey = 'orientation';
      } else {
        targetArea = resolveArea(rawAreaId);
        areaKey = targetArea ? targetArea.id : null;
      }
      if (!areaKey || seenChapterAreas.has(areaKey)) {
        droppedChapters += 1;
        continue;
      }
      const objective = asString(chapter.objective, 220);
      if (!objective) {
        droppedChapters += 1;
        continue;
      }
      const intro = asString(chapter.intro, 700);
      const understand: string[] = [];
      if (Array.isArray(chapter.understand)) {
        for (const rawItem of chapter.understand.slice(0, MAX_SYLLABUS_UNDERSTAND + 2)) {
          const item = asString(rawItem, 140);
          if (!item || understand.includes(item)) continue;
          if (understand.length >= MAX_SYLLABUS_UNDERSTAND) break;
          understand.push(item);
        }
      }
      const steps: ReadingSyllabusStep[] = [];
      if (Array.isArray(chapter.steps)) {
        for (const rawStep of chapter.steps.slice(0, MAX_SYLLABUS_STEPS + 8)) {
          if (!rawStep || typeof rawStep !== 'object' || Array.isArray(rawStep)) {
            droppedSyllabusSteps += 1;
            continue;
          }
          if (steps.length >= MAX_SYLLABUS_STEPS) {
            droppedSyllabusSteps += 1;
            continue;
          }
          const step = rawStep as Record<string, unknown>;
          const stepTitle = asString(step.title, 100);
          const ess = asString(step.ess, 700);
          if (!stepTitle || !ess) {
            droppedSyllabusSteps += 1;
            continue;
          }
          const point = resolver.resolve(step.point);
          if (!point) {
            droppedSyllabusSteps += 1;
            continue;
          }
          // The primary point must live inside the chapter's own area; the orientation chapter may cite any real file.
          if (targetArea && !targetArea.files.includes(point.path)) {
            droppedSyllabusSteps += 1;
            continue;
          }
          const also: ReadingAnchor[] = [];
          if (Array.isArray(step.also)) {
            for (const rawRef of step.also.slice(0, MAX_SYLLABUS_ALSO + 2)) {
              if (also.length >= MAX_SYLLABUS_ALSO) break;
              const anchor = resolver.resolve(rawRef);
              if (!anchor) continue;
              if (anchor.path === point.path && anchor.span === point.span) continue;
              if (also.some((item) => item.path === anchor.path && item.span === anchor.span)) continue;
              also.push(anchor);
            }
          }
          const deep = asString(step.deep, 700);
          const normalizedStep: ReadingSyllabusStep = { title: stepTitle, ess, point, also };
          if (deep) normalizedStep.deep = deep;
          steps.push(normalizedStep);
        }
      }
      if (steps.length === 0) {
        droppedChapters += 1;
        continue;
      }
      seenChapterAreas.add(areaKey);
      const normalizedChapter: ReadingSyllabusChapter = { areaId: areaKey, objective, steps };
      if (intro) normalizedChapter.intro = intro;
      if (understand.length > 0) normalizedChapter.understand = understand;
      syllabus.push(normalizedChapter);
    }
  }
  base.droppedAnchors = droppedAnchors;
  base.droppedSteps = droppedSteps;
  base.droppedChapters = droppedChapters;
  base.droppedSyllabusSteps = droppedSyllabusSteps;
  const reading: SystemReading = {
    title,
    summary,
    areas,
    links,
    orientation,
    syllabus,
  };
  const areaFingerprints: Record<string, string> = {};
  if (context.graph) {
    for (const area of areas) areaFingerprints[area.id] = readingAreaFingerprint(area, context.graph);
  }
  const record: ReadingRecord = {
    version: READING_VERSION,
    promptVersion: context.promptVersion ?? READING_PROMPT_VERSION,
    digestHash: context.digestHash ?? '',
    repoPath: context.repoPath,
    repoName: context.repoName,
    graphStamp: context.graphStamp,
    provider: context.provider ?? 'opencode',
    model: context.model,
    generatedAt: context.generatedAt ?? Date.now(),
    digest: context.digest,
    usage: context.usage ?? null,
    ...(Object.keys(areaFingerprints).length ? { areaFingerprints } : {}),
    reading,
  };
  return { ok: true, record, ...base, error: null };
}

export { parseReadingResult };

/** Fingerprint of the current graph facts behind one area: its files (+ directory matches) and their node hashes. */
export function readingAreaFingerprint(area: Pick<ReadingArea, 'files' | 'directories'>, graph: WiringGraph | null): string {
  if (!graph) return '';
  const files = new Set(area.files ?? []);
  for (const directory of area.directories ?? []) {
    const prefix = directory.replace(/\/+$/, '') + '/';
    for (const node of graph.nodes) {
      if (node && typeof node.path === 'string' && node.path.startsWith(prefix)) files.add(node.path);
    }
  }
  const byFile = new Map<string, string[]>();
  for (const file of files) byFile.set(file, []);
  for (const node of graph.nodes) {
    if (!node || typeof node.path !== 'string') continue;
    const bucket = byFile.get(node.path);
    if (bucket) bucket.push(anchorHashForNode(node));
  }
  const parts = [...byFile.keys()]
    .sort()
    .map((file) => file + ':' + byFile.get(file)!.slice().sort().join(','));
  return stableHash(parts.join(';'));
}

/** Returns which areas of a stored reading are still backed by the same graph facts, or null when no partial update makes sense. */
export function planIncrementalReading(previous: ReadingRecord, graph: WiringGraph | null): IncrementalReadingPlan | null {
  if (!graph || !previous.areaFingerprints) return null;
  const stored = previous.areaFingerprints;
  if (Object.keys(stored).length === 0) return null;
  const unchangedIds: string[] = [];
  const changedIds: string[] = [];
  for (const area of previous.reading.areas) {
    const expected = stored[area.id];
    const current = readingAreaFingerprint(area, graph);
    if (expected && current && expected === current) unchangedIds.push(area.id);
    else changedIds.push(area.id);
  }
  if (unchangedIds.length === 0 || changedIds.length === 0) return null;
  return { unchangedIds, changedIds };
}

export const INCREMENTAL_UPDATE_MARKER = '--- INCREMENTAL UPDATE ---';

function incrementalInstructionLines(previous: SystemReading, plan: IncrementalReadingPlan): string[] {
  const unchanged = new Set(plan.unchangedIds);
  const lines: string[] = [
    '',
    INCREMENTAL_UPDATE_MARKER,
    'The code map changed since the previous reading. Keep the unchanged areas exactly as they are and rewrite only what is listed below.',
    '',
    'Unchanged areas (do NOT return them in "areas" or "syllabus"; you may reference their ids in links and orientation):',
  ];
  for (const area of previous.areas) {
    if (unchanged.has(area.id)) lines.push('- ' + area.id + ': ' + area.name + ' (' + area.role + ') — ' + area.summary);
  }
  lines.push(
    '',
    'Rewrite these areas: ' + plan.changedIds.join(', ') + '.',
    'Return one JSON object with:',
    '- title and summary for the whole system (update them if needed),',
    '- areas: ONLY the rewritten areas listed above, same shape and rules as above,',
    '- links: the complete area link list, referencing unchanged and rewritten area ids,',
    '- orientation: fresh suggested starting steps referencing real area ids,',
    '- syllabus: ONLY the orientation chapter and the chapters for the rewritten areas, same shape and rules.',
    'Do not return areas or syllabus chapters for unchanged ids; they are copied from the previous reading.',
  );
  return lines;
}

export function buildIncrementalReadingPrompt(digest: ReadingDigest, previous: SystemReading, plan: IncrementalReadingPlan): string {
  return [buildReadingPrompt(digest), ...incrementalInstructionLines(previous, plan)].join('\n');
}

export function buildIncrementalRepairPrompt(
  digest: ReadingDigest,
  previous: SystemReading,
  plan: IncrementalReadingPlan,
  previousOutput: string,
  issue: string,
): string {
  return [
    buildIncrementalReadingPrompt(digest, previous, plan),
    '',
    '--- REPAIR REQUEST ---',
    'Your previous answer did not pass validation: ' + (issue.trim() || 'the output did not match the required JSON shape') + '.',
    'Fix that and return the complete corrected JSON object only, following the same incremental rules above. No markdown fences, no prose before or after.',
    'Previous answer (clipped to ' + READING_REPAIR_OUTPUT_CHARS + ' characters):',
    clipForFollowUp(previousOutput),
  ].join('\n');
}

export function buildIncrementalResumePrompt(
  digest: ReadingDigest,
  previous: SystemReading,
  plan: IncrementalReadingPlan,
  partialText: string,
): string {
  const partial = partialText.trim();
  if (!partial) return buildIncrementalReadingPrompt(digest, previous, plan);
  return [
    buildIncrementalReadingPrompt(digest, previous, plan),
    '',
    '--- RESUME REQUEST ---',
    'You were writing the incremental update and the run was interrupted before it finished. Continue from the partial answer below and return ONE complete corrected JSON object that follows the incremental rules above (only rewritten areas and their chapters).',
    'Partial answer so far (clipped to ' + READING_REPAIR_OUTPUT_CHARS + ' characters):',
    clipForFollowUp(partial),
  ].join('\n');
}

const EMPTY_PARSE_COUNTS = { droppedAnchors: 0, droppedAreas: 0, droppedLinks: 0, droppedOrientation: 0, droppedSteps: 0, droppedChapters: 0, droppedSyllabusSteps: 0 };

export function mergeIncrementalReading(
  previous: SystemReading,
  raw: string,
  plan: IncrementalReadingPlan,
  context: ReadingContext,
): ReadingParseResult {
  const parsed = parseJsonLoose(raw);
  if (parsed.error) return { ok: false, record: null, ...EMPTY_PARSE_COUNTS, error: parsed.error };
  const root = parsed.value;
  if (!root || typeof root !== 'object' || Array.isArray(root)) {
    return { ok: false, record: null, ...EMPTY_PARSE_COUNTS, error: 'Agent reading must be a JSON object.' };
  }
  const object = root as Record<string, unknown>;
  const unchanged = new Set(plan.unchangedIds);
  const covered = new Set<string>();
  const newAreas: unknown[] = [];
  for (const item of Array.isArray(object.areas) ? object.areas : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const area = item as Record<string, unknown>;
    const id = slugify(asString(area.id, 48) || asString(area.name, 80));
    if (!id) continue;
    if (unchanged.has(id)) continue;
    covered.add(id);
    newAreas.push(item);
  }
  const missing = plan.changedIds.filter((id) => !covered.has(id));
  if (missing.length > 0) {
    return { ok: false, record: null, ...EMPTY_PARSE_COUNTS, error: 'Agent update did not cover the rewritten areas: ' + missing.join(', ') + '.' };
  }
  const previousAreas = previous.areas.filter((area) => unchanged.has(area.id));
  const previousChapters = (previous.syllabus ?? []).filter((chapter) => unchanged.has(chapter.areaId));
  const newChapters = (Array.isArray(object.syllabus) ? object.syllabus : []).filter((item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return true;
    const areaId = (item as Record<string, unknown>).areaId;
    return !(typeof areaId === 'string' && unchanged.has(areaId.trim()));
  });
  const merged = {
    title: typeof object.title === 'string' && object.title.trim() ? object.title : previous.title,
    summary: typeof object.summary === 'string' && object.summary.trim() ? object.summary : previous.summary,
    areas: [...previousAreas, ...newAreas],
    links: Array.isArray(object.links) ? object.links : [],
    orientation: Array.isArray(object.orientation) ? object.orientation : [],
    syllabus: [...previousChapters, ...newChapters],
  };
  return parseReadingResult(JSON.stringify(merged), context);
}

/** 32-bit FNV-1a hex over the digest text: traceability of which digest produced a reading. */
export function readingDigestHash(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildReadingPrompt(digest: ReadingDigest): string {
  return [
    'You are reading a local software repository for Lantern, a read-only code-map workbench.',
    'Below is the bounded Trail digest: graph facts, Trail map directory clusters, derived path groups, repository docs, learnings, entry candidates, hotspots, ranked Trail cache outlines and a real file index.',
    'Return one JSON object that gives a human reading of the system. Do not edit anything; answer with JSON only, no markdown fences, no prose before or after.',
    '',
    'Rules:',
    '- title: short, human title for the whole system (at most 120 characters).',
    '- summary: 1–2 sentences describing what the system is and does, in plain language (at most 600 characters).',
    '- areas: 2–8 primary human areas of the system (never folders like "(root)" or "Other"). Each area:',
    '  - id: lowercase kebab-case slug, unique.',
    '  - name: short human area name (for example "Screens", "Journey API", "Journey store", "Operators").',
    '  - role: short map-column label grouping areas by layer or responsibility (2–4 distinct role labels, for example "Experience", "Journey API", "Engine & data").',
    '  - summary: one line describing the responsibility (the area pitch).',
    '  - description: 3–5 sentences in plain language on what this area owns, what it does not do, and how it fits the rest of the system (at most 900 characters).',
    '  - goodToKnow: optional one-sentence caveat that prevents a common misunderstanding (at most 280 characters).',
    '  - startHere: 2–5 natural-language starting steps for someone opening this area (flexible: more allowed up to 8 if truly needed). Each step: { "title": "imperative sentence in plain language, not a file or symbol name", "note": "what to look for or notice", "target": "file" | "chapter" | "flow", "path": "<exact real file path when target is file>" }. Use target "chapter" for reading this area\'s syllabus chapter and "flow" for a resolved flow through this area.',
    '  - anchors: at least one real file from the digest: { "path": "<exact path from the digest>", "span": "Lx-Ly", "label": "optional" }. Use real spans visible in the digest when possible.',
    '  - directories: optional path prefixes from the digest whose files belong to this area (for example "apps/web/src/screens").',
    '- links: 0–12 directed links between areas. Each link: { "from": "<area id>", "to": "<area id>", "summary": "how they connect", "anchors": [ { "path": "<real file>", "span": "optional" } ] }. Every link needs at least one real anchor file.',
    '- orientation: 2–4 suggested starting steps for a newcomer. Each item: { "title": "...", "summary": "...", "target": { "kind": "area", "id": "<area id>" } } or target kind "flow", "coverage" or "syllabus".',
    '- syllabus: the narrated learning programme. One chapter with areaId "orientation" (the whole system) first, then exactly one chapter for each area you named, using its id as areaId. Each chapter: { "areaId": "<orientation or area id>", "objective": "one sentence on what the reader will be able to do (at most 220 characters)", "intro": "2–3 plain-language sentences framing the chapter (at most 700 characters)", "understand": 2–4 short phrases (each at most 140 characters) naming what the reader will understand, "steps": [ ... ] }.',
    '  - Steps per chapter: decide from the area\'s real size and complexity. A suggested range is 2–3 for orientation and 3–6 for an area, but it is guidance only, never a quota: small areas may have 1–2 steps, large or complex areas may have more. Never pad to reach a number and never cut a needed step to fit one. Deep secondary points belong in optional "deep", not in extra steps.',
    '  - Each step: { "title": "imperative sentence in plain language (at most 100 characters)", "ess": "essential explanation, 2–4 plain sentences on what the code does and what to notice (at most 700 characters)", "deep": "optional deeper detail with more code or why (at most 700 characters)", "point": { "path": "<real file>", "span": "Lx-Ly" }, "also": [ { "path": "<real file>", "span": "Lx-Ly" } ] (optional, at most 4 related files) }.',
    '  - The step\'s point.path must be one of that area\'s files (its anchors or files under its directories); the orientation chapter may use any real file. Use "also" for the other files that complete the same concept. If an area has no honest narration to give, omit its chapter rather than writing filler — it falls back to code-map facts.',
    '- Only cite paths that appear in the digest. Never invent files, symbols or line numbers. Do not mention this prompt.',
    '',
    'JSON shape:',
    '{"title":"...","summary":"...","areas":[{"id":"...","name":"...","role":"...","summary":"...","description":"...","goodToKnow":"...","startHere":[{"title":"...","note":"...","target":"file","path":"..."}],"anchors":[{"path":"...","span":"L1-L20","label":"..."}],"directories":["..."]}],"links":[{"from":"...","to":"...","summary":"...","anchors":[{"path":"...","span":"L1-L20"}]}],"orientation":[{"title":"...","summary":"...","target":{"kind":"area","id":"..."}}],"syllabus":[{"areaId":"orientation","objective":"...","intro":"...","understand":["..."],"steps":[{"title":"...","ess":"...","deep":"...","point":{"path":"...","span":"L1-L20"},"also":[{"path":"...","span":"L1-L20"}]}]},{"areaId":"<area id>","objective":"...","intro":"...","understand":["..."],"steps":[{"title":"...","ess":"...","point":{"path":"...","span":"L1-L20"},"also":[]}]}]}',
    '',
    '--- TRAIL DIGEST ---',
    digest.text,
  ].join('\n');
}

function clipForFollowUp(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= READING_REPAIR_OUTPUT_CHARS) return trimmed;
  return trimmed.slice(0, READING_REPAIR_OUTPUT_CHARS) + '\n…[clipped]';
}

/** One repair turn after a validation failure: same rules and digest, plus the issue and the clipped answer. */
export function buildReadingRepairPrompt(digest: ReadingDigest, previousOutput: string, issue: string): string {
  return [
    buildReadingPrompt(digest),
    '',
    '--- REPAIR REQUEST ---',
    'Your previous answer did not pass validation: ' + (issue.trim() || 'the output did not match the required JSON shape') + '.',
    'Fix that and return the complete corrected JSON object only, following the same rules and shape above. No markdown fences, no prose before or after.',
    'Previous answer (clipped to ' + READING_REPAIR_OUTPUT_CHARS + ' characters):',
    clipForFollowUp(previousOutput),
  ].join('\n');
}

/** A resumed run with partial output asks for the complete object; an empty partial is a normal reading prompt. */
export function buildReadingResumePrompt(digest: ReadingDigest, partialText: string): string {
  const partial = partialText.trim();
  if (!partial) return buildReadingPrompt(digest);
  return [
    buildReadingPrompt(digest),
    '',
    '--- RESUME REQUEST ---',
    'You were writing the reading and the run was interrupted before it finished. Continue from the partial answer below and return ONE complete corrected JSON object that follows the rules and shape above (not a diff, not a continuation fragment). If the partial answer is incomplete, complete it; if any part is wrong, fix it.',
    'Partial answer so far (clipped to ' + READING_REPAIR_OUTPUT_CHARS + ' characters):',
    clipForFollowUp(partial),
  ].join('\n');
}

function isValidManifest(value: unknown): value is ReadingDigestManifest {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as Record<string, unknown>;
  return typeof manifest.files === 'number' && typeof manifest.chars === 'number' && Boolean(manifest.limits);
}

export function loadReadingRecord(raw: unknown): ReadingRecord | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== READING_VERSION) return null;
  if (record.promptVersion !== READING_PROMPT_VERSION) return null;
  if (typeof record.digestHash !== 'string') return null;
  if (typeof record.repoPath !== 'string' || typeof record.graphStamp !== 'string') return null;
  if (typeof record.model !== 'string' || typeof record.generatedAt !== 'number') return null;
  if (!isValidManifest(record.digest)) return null;
  let areaFingerprints: Record<string, string> | undefined;
  if (record.areaFingerprints !== undefined) {
    if (!record.areaFingerprints || typeof record.areaFingerprints !== 'object' || Array.isArray(record.areaFingerprints)) return null;
    areaFingerprints = {};
    for (const [key, value] of Object.entries(record.areaFingerprints as Record<string, unknown>)) {
      if (typeof value !== 'string') return null;
      areaFingerprints[key] = value;
    }
  }
  let usage: ReadingUsage | null = null;
  if (record.usage && typeof record.usage === 'object' && !Array.isArray(record.usage)) {
    const u = record.usage as Record<string, unknown>;
    const candidate: ReadingUsage = {};
    if (typeof u.inputTokens === 'number') candidate.inputTokens = u.inputTokens;
    if (typeof u.outputTokens === 'number') candidate.outputTokens = u.outputTokens;
    if (typeof u.cachedTokens === 'number') candidate.cachedTokens = u.cachedTokens;
    usage = Object.keys(candidate).length ? candidate : null;
  }
  const reading = record.reading;
  if (!reading || typeof reading !== 'object' || Array.isArray(reading)) return null;
  const r = reading as Record<string, unknown>;
  if (typeof r.title !== 'string' || typeof r.summary !== 'string') return null;
  if (!Array.isArray(r.areas) || r.areas.length === 0) return null;
  for (const item of r.areas) {
    if (!item || typeof item !== 'object') return null;
    const area = item as Record<string, unknown>;
    if (typeof area.id !== 'string' || typeof area.name !== 'string' || typeof area.role !== 'string') return null;
    if (typeof area.summary !== 'string' || typeof area.description !== 'string') return null;
    if (!Array.isArray(area.anchors) || !Array.isArray(area.files) || !Array.isArray(area.directories)) return null;
  }
  // Stored legacy readings (pre-0037) carry no syllabus block; normalize it to an empty list.
  const rawSyllabus = (r as { syllabus?: unknown }).syllabus;
  const syllabus: ReadingSyllabusChapter[] = Array.isArray(rawSyllabus)
    ? (rawSyllabus as unknown[]).filter((item): item is ReadingSyllabusChapter => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
        const chapter = item as Record<string, unknown>;
        if (typeof chapter.areaId !== 'string' || typeof chapter.objective !== 'string') return false;
        if (!Array.isArray(chapter.steps) || chapter.steps.length === 0) return false;
        return chapter.steps.every((step) => {
          if (!step || typeof step !== 'object' || Array.isArray(step)) return false;
          const candidate = step as Record<string, unknown>;
          const point = candidate.point as Record<string, unknown> | null;
          return typeof candidate.title === 'string' && typeof candidate.ess === 'string' && !!point && typeof point.path === 'string' && typeof point.span === 'string';
        });
      })
    : [];
  const normalized: ReadingRecord = {
    ...(record as unknown as ReadingRecord),
    usage,
    ...(areaFingerprints ? { areaFingerprints } : {}),
    reading: { ...(reading as unknown as SystemReading), syllabus },
  };
  return normalized;
}

export function isReadingStale(record: ReadingRecord, repoPath: string, graphStamp: string): boolean {
  return record.repoPath !== repoPath || record.graphStamp !== graphStamp;
}

export function loadReadingCheckpoint(raw: unknown): ReadingCheckpoint | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (record.version !== READING_CHECKPOINT_VERSION) return null;
  if (typeof record.repoPath !== 'string' || typeof record.graphStamp !== 'string') return null;
  if (record.model !== null && typeof record.model !== 'string') return null;
  if (typeof record.text !== 'string' || typeof record.elapsedMs !== 'number' || typeof record.updatedAt !== 'number') return null;
  if (typeof record.repairAttempted !== 'boolean') return null;
  const digest = record.digest;
  if (!digest || typeof digest !== 'object' || Array.isArray(digest)) return null;
  const d = digest as Record<string, unknown>;
  if (typeof d.repoPath !== 'string' || typeof d.graphStamp !== 'string' || typeof d.text !== 'string' || !d.text.trim()) return null;
  if (!isValidManifest(d.manifest)) return null;
  let incremental: ReadingCheckpoint['incremental'] = null;
  if (record.incremental !== undefined && record.incremental !== null) {
    if (typeof record.incremental !== 'object' || Array.isArray(record.incremental)) return null;
    const inc = record.incremental as Record<string, unknown>;
    const prev = inc.previous;
    if (!prev || typeof prev !== 'object' || Array.isArray(prev)) return null;
    const prevReading = prev as Record<string, unknown>;
    if (typeof prevReading.title !== 'string' || typeof prevReading.summary !== 'string' || !Array.isArray(prevReading.areas)) return null;
    if (!Array.isArray(inc.unchangedIds) || !Array.isArray(inc.changedIds)) return null;
    const unchangedIds = inc.unchangedIds.filter((value): value is string => typeof value === 'string');
    const changedIds = inc.changedIds.filter((value): value is string => typeof value === 'string');
    if (unchangedIds.length !== inc.unchangedIds.length || changedIds.length !== inc.changedIds.length) return null;
    incremental = { previous: prev as unknown as SystemReading, unchangedIds, changedIds };
  }
  return {
    version: READING_CHECKPOINT_VERSION,
    repoPath: record.repoPath,
    graphStamp: record.graphStamp,
    model: record.model,
    digest: digest as ReadingDigest,
    text: record.text,
    elapsedMs: Math.max(0, Math.floor(record.elapsedMs)),
    repairAttempted: record.repairAttempted,
    updatedAt: record.updatedAt,
    incremental,
  };
}

export function isCheckpointFresh(checkpoint: ReadingCheckpoint, repoPath: string, graphStamp: string): boolean {
  return checkpoint.repoPath === repoPath && checkpoint.graphStamp === graphStamp;
}
