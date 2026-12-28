import { describe, expect, it } from 'vitest';
import type { ReadingDigestManifest, ReadingRecord, RepoSnapshot, WiringEdge, WiringGraph, WiringNode } from '../types';
import { deriveTerritory } from './territory';
import { buildSystemAreas } from './areas';
import { parseReadingResult } from './reading';
import {
  ORIENTATION_CHAPTER_ID,
  areaChapterId,
  buildSyllabusProgram,
  chapterStatus,
  continueChapterLabel,
  deriveSyllabusOverview,
  markSyllabusChapterRead,
  markSyllabusStepSeen,
  narratedSyllabusStats,
  tourLabel,
  tourStartStep,
  type SyllabusChapter,
} from './syllabus';

function node(id: string, kind: string, path: string, span: string, extra: Partial<WiringNode> = {}): WiringNode {
  const name = id.includes('#') ? id.split('#')[1] : (path.split('/').pop() ?? id);
  return { id, name, kind, path, span, body_hash: 'hash-' + id, ...extra };
}

const REPO_FILES = [
  'README.md',
  'apps/web/App.tsx',
  'apps/web/src/screens/FilmDesk.tsx',
  'apps/web/src/api/journey.ts',
  'apps/api/routes.py',
  'apps/api/store.py',
  'packages/binder/core.py',
];

const graph: WiringGraph = {
  nodes: [
    node('README.md', 'file', 'README.md', 'L1-L20'),
    node('apps/web/App.tsx', 'file', 'apps/web/App.tsx', 'L1-L40'),
    node('apps/web/App.tsx#App', 'function', 'apps/web/App.tsx', 'L3-L20'),
    node('apps/web/src/screens/FilmDesk.tsx', 'file', 'apps/web/src/screens/FilmDesk.tsx', 'L1-L50'),
    node('apps/web/src/screens/FilmDesk.tsx#desk', 'function', 'apps/web/src/screens/FilmDesk.tsx', 'L4-L30'),
    node('apps/web/src/api/journey.ts', 'file', 'apps/web/src/api/journey.ts', 'L1-L30'),
    node('apps/web/src/api/journey.ts#send', 'function', 'apps/web/src/api/journey.ts', 'L5-L20'),
    node('apps/api/routes.py', 'file', 'apps/api/routes.py', 'L1-L60'),
    node('apps/api/routes.py#handler', 'function', 'apps/api/routes.py', 'L5-L30'),
    node('apps/api/routes.py#helper', 'function', 'apps/api/routes.py', 'L35-L50'),
    node('apps/api/store.py', 'file', 'apps/api/store.py', 'L1-L40'),
    node('apps/api/store.py#save', 'function', 'apps/api/store.py', 'L5-L25'),
    node('packages/binder/core.py', 'file', 'packages/binder/core.py', 'L1-L50'),
    node('packages/binder/core.py#bind', 'function', 'packages/binder/core.py', 'L4-L22'),
  ] as WiringNode[],
  edges: [
    { source: 'apps/web/App.tsx#App', target: 'apps/web/src/api/journey.ts#send', relation: 'calls' },
    { source: 'apps/web/src/api/journey.ts#send', target: 'apps/api/routes.py#handler', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'apps/api/routes.py#helper', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'apps/api/store.py#save', relation: 'calls' },
    { source: 'apps/api/routes.py#helper', target: 'packages/binder/core.py#bind', relation: 'calls' },
  ] as WiringEdge[],
};

const manifest: ReadingDigestManifest = {
  files: REPO_FILES.length,
  parts: 4,
  dirs: 0,
  summaries: 0,
  docs: 0,
  learnings: 0,
  hotspots: 0,
  chars: 0,
  truncated: false,
  limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 },
};

function snapshot(graphValue: WiringGraph = graph): RepoSnapshot {
  return {
    repoPath: '/repo',
    repoName: 'repo',
    branch: 'main',
    repoFiles: REPO_FILES,
    workingTreeChanges: 0,
    codeMap: { status: 'in_sync', nodes: graphValue.nodes.length, edges: graphValue.edges.length, inSync: true, graphStamp: 'stamp', message: null, trailAvailable: true },
    graph: graphValue,
    fetchedAt: 1,
  };
}

function readingRecord(overrides: Record<string, unknown> = {}): ReadingRecord {
  const raw = {
    title: 'Repo at a glance',
    summary: 'A small web + API system with a binder.',
    areas: [
      {
        id: 'web', name: 'Web app', role: 'Experience', summary: 'UI shell.', description: 'React screens and the typed client.',
        anchors: [{ path: 'apps/web/App.tsx', span: 'L3-L20' }], directories: ['apps/web'],
      },
      {
        id: 'api', name: 'Journey API', role: 'Journey API', summary: 'HTTP edge.', description: 'Routes and store.',
        anchors: [{ path: 'apps/api/routes.py', span: 'L1-L60' }], directories: ['apps/api'],
      },
      {
        id: 'binder', name: 'Binder', role: 'Engine', summary: 'Validation core.', description: 'Fills preset compositions.',
        anchors: [{ path: 'packages/binder/core.py', span: 'L1-L50' }], directories: [],
      },
    ],
    links: [],
    orientation: [],
    syllabus: [
      {
        areaId: 'orientation', objective: 'See how one request travels.', intro: 'Start from the web screen.',
        understand: ['how a request crosses the API'], steps: [
          { title: 'One request, end to end', ess: 'The screen calls the API through the journey client.', point: { path: 'apps/web/App.tsx', span: 'L3-L20' }, also: [{ path: 'apps/api/routes.py', span: 'L5-L30' }] },
          { title: 'Where the work happens', ess: 'Routes hand the call to the store or the binder.', point: { path: 'apps/api/routes.py', span: 'L5-L30' }, also: [{ path: 'packages/binder/core.py', span: 'L4-L22' }] },
        ],
      },
      {
        areaId: 'web', objective: 'Read the web surface.', intro: 'The web area owns screens and the typed client.',
        understand: ['how the screen calls the API', 'where the desk lives'], steps: [
          { title: 'Start at the app shell', ess: 'App renders the active screen.', deep: 'The shell holds no story state.', point: { path: 'apps/web/App.tsx', span: 'L3-L20' }, also: [{ path: 'apps/web/src/api/journey.ts', span: 'L5-L20' }] },
          { title: 'Open the film desk', ess: 'FilmDesk shows one film and its sources.', point: { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L4-L30' }, also: [] },
        ],
      },
      {
        areaId: 'api', objective: 'Read the API edge.', intro: 'Routes and helpers for a story.',
        understand: ['which routes serve a story'], steps: [
          { title: 'Follow the route', ess: 'The handler calls the helper and the store.', point: { path: 'apps/api/routes.py', span: 'L5-L30' }, also: [{ path: 'apps/api/store.py', span: 'L5-L25' }] },
        ],
      },
    ],
    ...overrides,
  };
  const parsed = parseReadingResult(JSON.stringify(raw), {
    repoPath: '/repo', repoName: 'repo', graphStamp: 'stamp', repoFiles: REPO_FILES, graph, model: 'opencode-go/test', digest: manifest,
  });
  if (!parsed.record) throw new Error('fixture reading did not parse: ' + parsed.error);
  return parsed.record;
}

function programFor(record: ReadingRecord | null, options: { graph?: WiringGraph; readingFresh?: boolean; readingStale?: boolean; areasModel?: ReturnType<typeof buildSystemAreas> } = {}) {
  const graphValue = options.graph ?? graph;
  const territory = deriveTerritory(snapshot(graphValue))!;
  const areas = options.areasModel ?? buildSystemAreas(territory, record, graphValue, { stale: options.readingStale });
  return buildSyllabusProgram({
    repoPath: '/repo',
    graphStamp: 'stamp',
    repoFiles: REPO_FILES,
    territory,
    graph: graphValue,
    areas,
    reading: record?.reading ?? null,
    readingFresh: options.readingFresh ?? Boolean(record),
    readingStale: options.readingStale ?? false,
  });
}

function chapter(program: ReturnType<typeof buildSyllabusProgram>, id: string): SyllabusChapter {
  const found = program.chapters.find((item) => item.id === id);
  if (!found) throw new Error('missing chapter ' + id);
  return found;
}

describe('syllabus programme', () => {
  it('builds deterministic chapters in map order with agent narration and per-chapter derived fallback', () => {
    const record = readingRecord();
    const program = programFor(record);
    expect(program.chapters.map((item) => item.id)).toEqual([ORIENTATION_CHAPTER_ID, areaChapterId('web'), areaChapterId('api'), areaChapterId('binder')]);
    expect(program.chapters.map((item) => item.num)).toEqual([1, 2, 3, 4]);
    expect(program.agentChapters).toBe(3);
    expect(program.derivedChapters).toBe(1);
    const web = chapter(program, areaChapterId('web'));
    expect(web).toMatchObject({ kind: 'area', areaId: 'web', title: 'Web app', role: 'Experience', provenance: 'agent', objective: 'Read the web surface.', intro: 'The web area owns screens and the typed client.' });
    expect(web.understand).toEqual(['how the screen calls the API', 'where the desk lives']);
    expect(web.steps).toHaveLength(2);
    expect(web.steps[0]).toMatchObject({ id: 'chapter:area:web:0', index: 0, title: 'Start at the app shell', ess: 'App renders the active screen.', deep: 'The shell holds no story state.', fact: null });
    expect(web.steps[0].refs.map((ref) => ref.path)).toEqual(['apps/web/App.tsx', 'apps/web/src/api/journey.ts']);
    expect(web.anchorHashes.length).toBeGreaterThan(0);
    expect(web.files).toEqual(['apps/web/App.tsx', 'apps/web/src/api/journey.ts', 'apps/web/src/screens/FilmDesk.tsx']);
    // Binder has no narrated chapter: it falls back to code-map facts, step ids are stable and facts are deterministic.
    const binder = chapter(program, areaChapterId('binder'));
    expect(binder.provenance).toBe('derived');
    expect(binder.objective).toBe('Read the boundary, files and key symbols of Binder (Engine).');
    expect(binder.intro).toBeNull();
    expect(binder.understand).toBeNull();
    expect(binder.steps.map((step) => step.title)).toEqual(['Files and entry points', 'Key symbols']);
    expect(binder.steps[0].fact).toContain('1 file');
    expect(binder.steps[0].ess).toBeNull();
    expect(binder.steps[0].refs.every((ref) => ref.path === 'packages/binder/core.py')).toBe(true);
    expect(binder.steps[1].fact).toBe('Top symbols by resolved call degree: bind.');
    const orientation = chapter(program, ORIENTATION_CHAPTER_ID);
    expect(orientation).toMatchObject({ kind: 'orientation', areaId: null, title: 'Orientation — the whole system', short: 'Orientation', provenance: 'agent' });
    expect(orientation.steps).toHaveLength(2);
  });

  it('keeps every valid narrated step: there is no fixed count or quota', () => {
    const many = Array.from({ length: 9 }, (_, index) => ({
      title: 'Step ' + (index + 1),
      ess: 'Explanation for step ' + (index + 1) + '.',
      point: { path: 'apps/api/routes.py', span: 'L5-L30' },
      also: [{ path: 'apps/api/store.py', span: 'L5-L25' }],
    }));
    const record = readingRecord({
      syllabus: [
        { areaId: 'api', objective: 'Read the API edge, thoroughly.', intro: 'Nine honest steps.', understand: ['many routes'], steps: many },
      ],
    });
    const program = programFor(record);
    const api = chapter(program, areaChapterId('api'));
    expect(api.provenance).toBe('agent');
    expect(api.steps).toHaveLength(9);
    expect(api.steps[8].id).toBe('chapter:area:api:8');
    // Other areas still fall back to code-map facts.
    expect(chapter(program, areaChapterId('web')).provenance).toBe('derived');
    expect(chapter(program, ORIENTATION_CHAPTER_ID).provenance).toBe('derived');
  });

  it('builds an all-derived programme without a fresh reading or when the reading is stale', () => {
    const noReading = programFor(null, { readingFresh: false });
    expect(noReading.hasReading).toBe(false);
    expect(noReading.chapters.every((item) => item.provenance === 'derived')).toBe(true);
    // Without a reading the chapters follow the derived fallback areas, still orientation first and one per area.
    expect(noReading.chapters[0].id).toBe(ORIENTATION_CHAPTER_ID);
    expect(noReading.chapters.slice(1).every((item) => item.kind === 'area' && item.id.startsWith('chapter:area:'))).toBe(true);
    expect(noReading.chapters.length).toBeGreaterThanOrEqual(3);
    expect(noReading.chapters.map((item) => item.num)).toEqual(noReading.chapters.map((_, index) => index + 1));
    const orientation = chapter(noReading, ORIENTATION_CHAPTER_ID);
    expect(orientation.objective).toBe('Read the system map and its entry points.');
    expect(orientation.steps[0].title).toBe('Read the system map');
    expect(orientation.steps[0].refs.length).toBeGreaterThan(0);
    expect(orientation.steps.some((step) => step.title === 'Locate entry points')).toBe(true);
    const record = readingRecord();
    const stale = programFor(record, { readingStale: true, readingFresh: false });
    expect(stale.readingStale).toBe(true);
    expect(stale.chapters.every((item) => item.provenance === 'derived')).toBe(true);
    expect(stale.agentChapters).toBe(0);
    // No narrated prose survives in stale derived chapters.
    expect(stale.chapters.every((item) => item.intro === null && item.understand === null && item.steps.every((step) => step.ess === null && step.deep === null))).toBe(true);
  });

  it('derived area steps stay inside the area files and list key symbols by resolved call degree', () => {
    const program = programFor(null, { readingFresh: false });
    const api = program.chapters.find((item) => item.kind === 'area' && item.files.every((filePath) => filePath.startsWith('apps/api/')));
    if (!api) throw new Error('missing derived api area chapter');
    expect(api.steps[0].title).toBe('Files and entry points');
    expect(api.steps[0].refs.every((ref) => ref.path.startsWith('apps/api/'))).toBe(true);
    expect(api.steps[0].fact).toContain('files');
    expect(api.steps[0].fact).toContain('entry candidate');
    expect(api.steps[1].title).toBe('Key symbols');
    // handler has two incoming calls; helper and save have one each (aliases are not resolved as edges in this fixture).
    expect(api.steps[1].fact).toBe('Top symbols by resolved call degree: handler, helper, save.');
    expect(api.steps[1].refs.every((ref) => ref.path.startsWith('apps/api/'))).toBe(true);
  });
});

describe('syllabus progress and staleness', () => {
  it('marks a step seen, turns the chapter in progress, and auto-reads when every step is seen', () => {
    const record = readingRecord();
    const program = programFor(record);
    const web = chapter(program, areaChapterId('web'));
    let store = markSyllabusStepSeen({}, '/repo', web, 0, 100);
    expect(store['/repo'][web.id]).toEqual({ key: web.key, seen: ['chapter:area:web:0'] });
    let overview = deriveSyllabusOverview(program, store);
    expect(overview.byAreaId.web).toBe('in_progress');
    expect(overview.read).toBe(0);
    expect(overview.inProgress).toBe(1);
    expect(overview.nextChapter?.chapter.id).toBe(web.id);
    expect(continueChapterLabel(overview)).toBe('Continue chapter 02');
    expect(tourLabel(overview.chapters.find((item) => item.chapter.id === web.id)!.status)).toBe('Continue tour');
    // Seeing the same step again does not create a new store.
    expect(markSyllabusStepSeen(store, '/repo', web, 0, 200)).toBe(store);
    // Second step completes the chapter: read, recorded anchors and timestamp.
    store = markSyllabusStepSeen(store, '/repo', web, 1, 300);
    expect(store['/repo'][web.id]).toMatchObject({ key: web.key, seen: ['chapter:area:web:0', 'chapter:area:web:1'], readAt: 300, recordedAnchors: web.anchorHashes });
    overview = deriveSyllabusOverview(program, store);
    expect(overview.byAreaId.web).toBe('read');
    expect(overview.chapters.find((item) => item.chapter.id === web.id)).toMatchObject({ status: 'read', seenCount: 2, total: 2 });
    expect(overview.read).toBe(1);
    expect(overview.nextChapter?.chapter.id).toBe(ORIENTATION_CHAPTER_ID);
    expect(continueChapterLabel(overview)).toBe('Start chapter 01');
    expect(tourLabel('read')).toBe('Replay tour');
    expect(tourLabel('needs_look')).toBe('Read it again');
    expect(tourLabel('not_started')).toBe('Start tour');
    // Tours start on the first unseen step; a fully seen chapter replays from the first step.
    const webOverview = (storeArg: typeof store) =>
      deriveSyllabusOverview(program, storeArg).chapters.find((item) => item.chapter.id === web.id)!;
    expect(tourStartStep(webOverview({}))).toBe(0);
    expect(tourStartStep(webOverview(markSyllabusStepSeen({}, '/repo', web, 0, 10)))).toBe(1);
    expect(tourStartStep(webOverview(markSyllabusChapterRead({}, '/repo', web, 10)))).toBe(0);
  });

  it('marks a chapter read directly and keeps it read across a programme change only when anchors are unchanged', () => {
    const record = readingRecord();
    const program = programFor(record);
    const api = chapter(program, areaChapterId('api'));
    let store = markSyllabusChapterRead({}, '/repo', api, 500);
    expect(store['/repo'][api.id]).toEqual({ key: api.key, seen: [], readAt: 500, recordedAnchors: api.anchorHashes });
    let overview = deriveSyllabusOverview(program, store);
    expect(overview.byAreaId.api).toBe('read');
    expect(overview.chapters.find((item) => item.chapter.id === api.id)).toMatchObject({ status: 'read', seenCount: 0, total: 1 });

    // Code changes elsewhere: the chapter's recorded anchors still exist, so it stays read.
    const unrelated: WiringGraph = { ...graph, nodes: graph.nodes.map((item) => (item.id === 'packages/binder/core.py#bind' ? { ...item, body_hash: 'changed-binder' } : item)) };
    const unchangedProgram = programFor(record, { graph: unrelated });
    expect(deriveSyllabusOverview(unchangedProgram, store).byAreaId.api).toBe('read');

    // Code inside the chapter changes: its recorded anchor disappears -> needs another look.
    const changed: WiringGraph = { ...graph, nodes: graph.nodes.map((item) => (item.id === 'apps/api/routes.py#handler' ? { ...item, body_hash: 'changed-handler' } : item)) };
    const changedProgram = programFor(record, { graph: changed });
    const changedOverview = deriveSyllabusOverview(changedProgram, store);
    expect(changedOverview.byAreaId.api).toBe('needs_look');
    expect(changedOverview.needsLook).toBe(1);
    expect(changedOverview.nextChapter?.chapter.id).toBe(areaChapterId('api'));
    expect(continueChapterLabel(changedOverview)).toBe('Review chapter 03');
    // A stale (derived) programme keeps the same honest state: the recorded anchor no longer exists.
    const staleProgram = programFor(record, { graph: changed, readingStale: true, readingFresh: false });
    expect(deriveSyllabusOverview(staleProgram, store).byAreaId.api).toBe('needs_look');
    // Re-reading the current chapter refreshes the recorded anchors and clears needs another look.
    const target = chapter(changedProgram, areaChapterId('api'));
    const refreshed = markSyllabusChapterRead(store, '/repo', target, 600);
    expect(deriveSyllabusOverview(changedProgram, refreshed).byAreaId.api).toBe('read');
    expect(deriveSyllabusOverview(staleProgram, store).byAreaId.web).toBe('not_started');
  });

  it('resets seen steps when the narration changes, but keeps a read chapter if anchors did not change', () => {
    const first = readingRecord();
    const programA = programFor(first);
    const webA = chapter(programA, areaChapterId('web'));
    const store = markSyllabusChapterRead({}, '/repo', webA, 100);
    // Regenerate with different wording for the web chapter (same file spans).
    const second = readingRecord({
      syllabus: [
        {
          areaId: 'web', objective: 'Read the web surface, narrated again.', intro: 'New wording for the same code.',
          understand: ['how the screen calls the API'], steps: [
            { title: 'Begin at the shell', ess: 'The rewritten explanation of the same shell.', point: { path: 'apps/web/App.tsx', span: 'L3-L20' }, also: [{ path: 'apps/web/src/api/journey.ts', span: 'L5-L20' }] },
            { title: 'Visit the desk', ess: 'A new sentence about the desk.', point: { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L4-L30' }, also: [] },
          ],
        },
      ],
    });
    const programB = programFor(second);
    const webB = chapter(programB, areaChapterId('web'));
    expect(webB.key).not.toBe(webA.key);
    expect(webB.anchorHashes).toEqual(webA.anchorHashes);
    const overview = deriveSyllabusOverview(programB, store);
    const webStatus = overview.chapters.find((item) => item.chapter.id === webB.id)!;
    // The chapter stays read because its anchors are unchanged; the new steps start unseen.
    expect(webStatus.status).toBe('read');
    expect(webStatus.seenCount).toBe(0);
    expect(webStatus.steps.every((entry) => !entry.seen)).toBe(true);
    // Moving through the new programme works and keeps the chapter read.
    const afterStep = markSyllabusStepSeen(store, '/repo', webB, 0, 200);
    expect(afterStep['/repo'][webB.id].seen).toEqual(['chapter:area:web:0']);
    expect(afterStep['/repo'][webB.id].recordedAnchors).toEqual(webA.anchorHashes);
    expect(deriveSyllabusOverview(programB, afterStep).byAreaId.web).toBe('read');
    // Without a recorded read, changed narration starts not started because seen ids belong to the old key.
    const stepsOnly = { '/repo': { [webA.id]: { key: webA.key, seen: ['chapter:area:web:0', 'chapter:area:web:1'] } } };
    expect(deriveSyllabusOverview(programA, stepsOnly).byAreaId.web).toBe('read');
    expect(deriveSyllabusOverview(programB, stepsOnly).byAreaId.web).toBe('not_started');
  });

  it('handles an empty programme and chapter status helpers safely', () => {
    const empty = deriveSyllabusOverview({ repoPath: '/repo', graphStamp: 'stamp', chapters: [], hasReading: false, readingFresh: false, readingStale: false, derivedChapters: 0, agentChapters: 0, anchorUniverse: new Set() }, {});
    expect(empty).toMatchObject({ read: 0, inProgress: 0, needsLook: 0, notStarted: 0, total: 0, totalSteps: 0, nextChapter: null, byAreaId: {} });
    expect(continueChapterLabel(empty)).toBe('Open syllabus');
    const web = chapter(programFor(readingRecord()), areaChapterId('web'));
    expect(chapterStatus(web, null, new Set())).toBe('not_started');
    expect(chapterStatus(web, { key: web.key, seen: ['chapter:area:web:0'] }, new Set())).toBe('in_progress');
    expect(chapterStatus(web, { key: 'other', seen: ['chapter:area:web:0', 'chapter:area:web:1'] }, new Set())).toBe('not_started');
    expect(chapterStatus(web, { key: 'other', seen: [], readAt: 1, recordedAnchors: ['missing'] }, new Set())).toBe('needs_look');
  });

  it('counts narrated syllabus stats for the reading ready summary', () => {
    const record = readingRecord();
    expect(narratedSyllabusStats(record.reading)).toEqual({ chapters: 3, steps: 5 });
    expect(narratedSyllabusStats({ ...record.reading, syllabus: [] })).toBeNull();
  });
});