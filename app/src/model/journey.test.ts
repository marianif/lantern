import { describe, expect, it } from 'vitest';
import type { ReadingDigestManifest, ReadingRecord, RepoSnapshot, WiringEdge, WiringGraph, WiringNode } from '../types';
import { buildSystemAreas, type AreaLink, type SystemArea, type SystemAreasModel } from './areas';
import { areaChapterId, buildSyllabusProgram, deriveSyllabusOverview, markSyllabusStepSeen, type SyllabusOverview } from './syllabus';
import { deriveFlowProposals, type FlowProposal } from './flow';
import { deriveTerritory } from './territory';
import { parseReadingResult } from './reading';
import {
  MAX_AREA_FILES,
  MAX_JOURNEY_STEPS,
  areaConnectsSentence,
  areaLanguages,
  buildAreaCardModel,
  buildAreaJourney,
  buildSystemJourney,
  flowsThroughArea,
  isEntryPath,
} from './journey';

function node(id: string, kind: string, path: string, span: string): WiringNode {
  const name = id.includes('#') ? id.split('#')[1] : (path.split('/').pop() ?? id);
  return { id, name, kind, path, span, body_hash: 'hash-' + id };
}

const REPO_FILES = [
  'README.md',
  'apps/web/App.tsx',
  'apps/web/src/api/journey.ts',
  'apps/web/src/screens/FilmDesk.tsx',
  'apps/web/src/screens/ReviewPanel.tsx',
  'apps/web/src/screens/SourcesPanel.tsx',
  'apps/web/theme.css',
  'apps/api/main.py',
  'apps/api/routes.py',
  'packages/binder/core.py',
  'packages/operators/lut.py',
  'packages/operators/tint.py',
  'tests/test_api.py',
];

const graph: WiringGraph = {
  nodes: [
    node('README.md', 'file', 'README.md', 'L1-L20'),
    node('apps/web/App.tsx', 'file', 'apps/web/App.tsx', 'L1-L80'),
    node('apps/web/App.tsx#App', 'function', 'apps/web/App.tsx', 'L3-L20'),
    node('apps/web/src/api/journey.ts', 'file', 'apps/web/src/api/journey.ts', 'L1-L40'),
    node('apps/web/src/api/journey.ts#send', 'function', 'apps/web/src/api/journey.ts', 'L5-L20'),
    node('apps/web/src/screens/FilmDesk.tsx', 'file', 'apps/web/src/screens/FilmDesk.tsx', 'L1-L80'),
    node('apps/web/src/screens/FilmDesk.tsx#desk', 'function', 'apps/web/src/screens/FilmDesk.tsx', 'L4-L30'),
    node('apps/web/src/screens/ReviewPanel.tsx', 'file', 'apps/web/src/screens/ReviewPanel.tsx', 'L1-L50'),
    node('apps/web/src/screens/SourcesPanel.tsx', 'file', 'apps/web/src/screens/SourcesPanel.tsx', 'L1-L50'),
    node('apps/web/theme.css', 'file', 'apps/web/theme.css', 'L1-L30'),
    node('apps/api/main.py', 'file', 'apps/api/main.py', 'L1-L40'),
    node('apps/api/main.py#boot', 'function', 'apps/api/main.py', 'L3-L20'),
    node('apps/api/routes.py', 'file', 'apps/api/routes.py', 'L1-L90'),
    node('apps/api/routes.py#handler', 'function', 'apps/api/routes.py', 'L5-L30'),
    node('apps/api/routes.py#helper', 'function', 'apps/api/routes.py', 'L35-L50'),
    node('packages/binder/core.py', 'file', 'packages/binder/core.py', 'L1-L80'),
    node('packages/binder/core.py#validate', 'function', 'packages/binder/core.py', 'L4-L30'),
    node('packages/binder/core.py#ratio', 'function', 'packages/binder/core.py', 'L34-L50'),
    node('packages/operators/lut.py', 'file', 'packages/operators/lut.py', 'L1-L60'),
    node('packages/operators/lut.py#apply', 'function', 'packages/operators/lut.py', 'L5-L25'),
    node('packages/operators/tint.py', 'file', 'packages/operators/tint.py', 'L1-L40'),
    node('packages/operators/tint.py#tint', 'function', 'packages/operators/tint.py', 'L3-L18'),
    node('tests/test_api.py', 'file', 'tests/test_api.py', 'L1-L50'),
    node('tests/test_api.py#test_handler', 'function', 'tests/test_api.py', 'L4-L20'),
  ] as WiringNode[],
  edges: [
    { source: 'apps/web/App.tsx#App', target: 'apps/web/src/screens/FilmDesk.tsx#desk', relation: 'calls' },
    { source: 'apps/web/src/screens/FilmDesk.tsx#desk', target: 'apps/api/routes.py#handler', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'packages/binder/core.py#validate', relation: 'calls' },
    { source: 'packages/binder/core.py#validate', target: 'packages/binder/core.py#ratio', relation: 'calls' },
    { source: 'packages/binder/core.py#ratio', target: 'packages/operators/lut.py#apply', relation: 'calls' },
    { source: 'apps/api/routes.py#handler', target: 'apps/api/routes.py#helper', relation: 'calls' },
    { source: 'apps/api/routes.py#helper', target: 'packages/operators/lut.py#apply', relation: 'calls' },
    { source: 'apps/api/main.py#boot', target: 'apps/api/routes.py#handler', relation: 'calls' },
    { source: 'packages/operators/tint.py#tint', target: 'packages/operators/lut.py#apply', relation: 'calls' },
    { source: 'tests/test_api.py#test_handler', target: 'apps/api/routes.py#handler', relation: 'calls' },
  ] as WiringEdge[],
};

const manifest: ReadingDigestManifest = {
  files: 13,
  parts: 6,
  dirs: 0,
  summaries: 0,
  docs: 0,
  learnings: 0,
  hotspots: 0,
  chars: 0,
  truncated: false,
  limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 },
};

function snapshot(): RepoSnapshot {
  return {
    repoPath: '/repo',
    repoName: 'repo',
    branch: 'main',
    repoFiles: REPO_FILES,
    workingTreeChanges: 0,
    codeMap: {
      status: 'in_sync',
      nodes: graph.nodes.length,
      edges: graph.edges.length,
      inSync: true,
      graphStamp: 'stamp',
      message: null,
      trailAvailable: true,
    },
    graph,
    fetchedAt: 1,
  };
}

function readingRecord(): ReadingRecord {
  const raw = {
    title: 'Repo at a glance',
    summary: 'A small web + API system with a binder and image operators.',
    areas: [
      {
        id: 'web',
        name: 'Web app',
        role: 'Experience',
        summary: 'UI shell.',
        description: 'The React screen that calls the API through a small journey client.',
        goodToKnow: 'No film is rendered here.',
        anchors: [{ path: 'apps/web/App.tsx', span: 'L3-L20' }],
        directories: ['apps/web'],
        startHere: [
          { title: 'Start at the studio home', note: 'Where the workbench loads.', target: 'file', path: 'apps/web/App.tsx' },
          { title: 'Open the film desk', target: 'file', path: 'apps/web/src/screens/FilmDesk.tsx' },
          { title: 'Trace a request into the API', note: 'It crosses the journey client and routes.py.', target: 'flow' },
          { title: 'Read the Web app chapter', note: 'Boundary and top symbols in one place.', target: 'chapter' },
          { title: 'Open the shared validator', note: 'A file outside the area on purpose.', target: 'file', path: 'packages/binder/core.py' },
        ],
      },
      {
        id: 'api',
        name: 'Journey API',
        role: 'API & State',
        summary: 'HTTP edge.',
        description: 'Routes, handlers and the store for the single studio journey.',
        anchors: [{ path: 'apps/api/routes.py', span: 'L1-L90' }],
        directories: ['apps/api'],
        startHere: [
          { title: 'Follow a resolved call', note: 'From the route handler into the binder.', target: 'flow' },
          { title: 'Trace another call', note: 'Duplicate flow pointer.', target: 'flow' },
          { title: 'Read the API chapter', target: 'chapter' },
        ],
      },
      {
        id: 'binder',
        name: 'Composition binder',
        role: 'Engine',
        summary: 'Validation core.',
        description: 'Validates slots and computes ratios for a preset.',
        anchors: [{ path: 'packages/binder/core.py', span: 'L1-L80' }],
        directories: [],
        startHere: [
          { title: 'Start with the contract', note: 'How a preset declares its slots.', target: 'file', path: 'packages/binder/core.py' },
          { title: 'Read the binder chapter', target: 'chapter' },
        ],
      },
      {
        id: 'operators',
        name: 'Image looks',
        role: 'Engine',
        summary: 'Pixel operators.',
        description: 'Deterministic pixel operators used by finished compositions.',
        anchors: [
          { path: 'packages/operators/lut.py', span: 'L1-L60' },
          { path: 'packages/operators/tint.py', span: 'L1-L40' },
        ],
        directories: ['packages/operators'],
        startHere: [{ title: 'Trace the operator call', note: 'It ends at lut.py.', target: 'flow' }],
      },
    ],
    links: [
      { from: 'web', to: 'api', summary: 'Typed calls', anchors: [{ path: 'apps/web/App.tsx', span: 'L3-L20' }] },
      { from: 'api', to: 'web', summary: 'Reverse claim without a graph edge', anchors: [{ path: 'apps/api/routes.py', span: 'L5-L30' }] },
    ],
    orientation: [
      { title: 'Meet the API', summary: 'Start at the boundary.', target: { kind: 'area', id: 'api' } },
      { title: 'Follow a resolved call', summary: 'From the web screen to the operators.', target: { kind: 'flow' } },
      { title: 'See coverage', summary: 'What is fresh.', target: { kind: 'coverage' } },
      { title: 'Open the syllabus', summary: 'Chapters by area.', target: { kind: 'syllabus' } },
    ],
    syllabus: [
      { areaId: 'orientation', objective: 'See one request from screen to operator.', intro: 'Start from the web screen.', understand: ['how a story crosses the API'], steps: [{ title: 'Follow a request across the system', ess: 'The screen calls the API through the journey client.', point: { path: 'apps/web/App.tsx', span: 'L3-L20' }, also: [{ path: 'apps/api/routes.py', span: 'L5-L30' }] }] },
      { areaId: 'web', objective: 'Read the web app surface.', intro: 'The screen shells the workbench.', understand: ['how the screen calls the API'], steps: [{ title: 'Start at the studio home', ess: 'The app shell loads the workbench.', point: { path: 'apps/web/App.tsx', span: 'L3-L20' }, also: [{ path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L4-L30' }] }, { title: 'Open the film desk', ess: 'FilmDesk shows the active film.', point: { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L4-L30' }, also: [] }] },
      { areaId: 'api', objective: 'Read the API edge.', intro: 'Routes and handlers for one story.', understand: ['which routes serve a story'], steps: [{ title: 'Two routes for one story', ess: 'Routes load and save the studio journey.', point: { path: 'apps/api/routes.py', span: 'L5-L30' }, also: [] }] },
      { areaId: 'binder', objective: 'Read the validation core.', intro: 'Ratios and slots.', understand: ['how ratios are computed'], steps: [{ title: 'Start with the contract', ess: 'The validator reads the preset slots.', point: { path: 'packages/binder/core.py', span: 'L4-L30' }, also: [{ path: 'packages/operators/lut.py', span: 'L5-L25' }] }] },
      { areaId: 'operators', objective: 'Meet the pixel operators.', intro: 'Deterministic pixel work.', understand: ['why operators are pure'], steps: [{ title: 'Trace the operator call', ess: 'Lut apply maps one frame deterministically.', point: { path: 'packages/operators/lut.py', span: 'L5-L25' }, also: [{ path: 'packages/operators/tint.py', span: 'L3-L18' }] }] },
    ],
  };
  const parsed = parseReadingResult(JSON.stringify(raw), {
    repoPath: '/repo',
    repoName: 'repo',
    graphStamp: 'stamp',
    repoFiles: REPO_FILES,
    graph,
    model: 'opencode-go/test',
    digest: manifest,
  });
  if (!parsed.record) throw new Error('fixture reading did not parse: ' + parsed.error);
  return parsed.record;
}

interface Fixture {
  territory: NonNullable<ReturnType<typeof deriveTerritory>>;
  record: ReadingRecord;
  model: SystemAreasModel;
  proposals: FlowProposal[];
  syllabus: SyllabusOverview;
  area: (id: string) => SystemArea;
}

function fixture(): Fixture {
  const territory = deriveTerritory(snapshot())!;
  const record = readingRecord();
  const model = buildSystemAreas(territory, record, graph);
  const proposals = deriveFlowProposals(graph, 'stamp');
  const program = buildSyllabusProgram({ repoPath: '/repo', graphStamp: 'stamp', repoFiles: REPO_FILES, territory, graph, areas: model, reading: record.reading, readingFresh: true, readingStale: false });
  const overview = deriveSyllabusOverview(program, {});
  return {
    territory,
    record,
    model,
    proposals,
    syllabus: overview,
    area: (id: string) => model.areas.find((item) => item.id === id)!,
  };
}

describe('journey helpers', () => {
  it('detects entry basenames and folds languages with tsx before typescript', () => {
    expect(isEntryPath('apps/web/App.tsx')).toBe(true);
    expect(isEntryPath('apps/api/routes.py')).toBe(true);
    expect(isEntryPath('apps/web/src/screens/FilmDesk.tsx')).toBe(false);
    const langs = areaLanguages(['a/App.tsx', 'a/Desk.tsx', 'a/client.ts', 'a/theme.css', 'a/notes.txt']);
    expect(langs.slice(0, 3)).toEqual([
      { language: 'tsx', count: 2 },
      { language: 'css', count: 1 },
      { language: 'typescript', count: 1 },
    ]);
    expect(langs.some((item) => item.language === 'plaintext')).toBe(false);
  });

  it('builds the connects sentence from validated links, dropping unverified claims contradicted by a verified link', () => {
    const base = fixture();
    const area = { ...base.area('web') };
    const link = (id: string, from: string, to: string, fromName: string, toName: string, graphVerified: boolean): AreaLink => ({
      id,
      from,
      to,
      fromName,
      toName,
      summary: '',
      source: graphVerified ? 'graph' : 'agent',
      graphVerified,
      total: graphVerified ? 1 : 0,
      relations: {},
      evidence: [],
    });
    const modelWith = (links: AreaLink[]): SystemAreasModel => ({ ...base.model, links });
    expect(areaConnectsSentence(area, modelWith([]))).toBeNull();
    expect(areaConnectsSentence(area, modelWith([link('a->w', 'api', 'web', 'Journey API', 'Web app', false)]))).toBe('Journey API builds on it.');
    // A verified link in one direction wins over an unverified reverse claim.
    expect(
      areaConnectsSentence(
        area,
        modelWith([
          link('w->a', 'web', 'api', 'Web app', 'Journey API', true),
          link('a->w', 'api', 'web', 'Journey API', 'Web app', false),
        ]),
      ),
    ).toBe('It builds on Journey API.');
    expect(areaConnectsSentence(area, modelWith([link('w->a', 'web', 'api', 'Web app', 'Journey API', true)]))).toBe('It builds on Journey API.');
    expect(
      areaConnectsSentence(
        area,
        modelWith([
          link('w->a', 'web', 'api', 'Web app', 'Journey API', true),
          link('w->b', 'web', 'binder', 'Web app', 'Composition binder', true),
        ]),
      ),
    ).toBe('It builds on Journey API and Composition binder.');
    expect(areaConnectsSentence(area, modelWith([link('a->w', 'api', 'web', 'Journey API', 'Web app', true)]))).toBe('Journey API builds on it.');
    expect(
      areaConnectsSentence(
        area,
        modelWith([
          link('a->w', 'api', 'web', 'Journey API', 'Web app', true),
          link('b->w', 'binder', 'web', 'Composition binder', 'Web app', true),
        ]),
      ),
    ).toBe('Journey API and Composition binder build on it.');
    expect(
      areaConnectsSentence(
        area,
        modelWith([
          link('a->w', 'api', 'web', 'Journey API', 'Web app', true),
          link('w->b', 'web', 'binder', 'Web app', 'Composition binder', true),
        ]),
      ),
    ).toBe('It connects Journey API with Composition binder.');
  });
});

describe('system journey compass', () => {
  it('uses fresh reading orientation for area and flow steps and ignores coverage targets', () => {
    const base = fixture();
    const journey = buildSystemJourney({
      model: base.model,
      readingRecord: base.record,
      readingFresh: true,
      syllabus: base.syllabus,
      proposals: base.proposals,
      showSupport: false,
    });
    expect(journey.source).toBe('reading');
    expect(journey.areaId).toBeNull();
    expect(journey.steps.map((step) => step.kind)).toEqual(['area', 'flow']);
    expect(journey.steps[0]).toMatchObject({ title: 'Meet the API', why: 'Start at the boundary.', actionLabel: 'Open area', areaId: 'api' });
    expect(journey.steps[1]).toMatchObject({ title: 'Follow a resolved call', why: 'From the web screen to the operators.', actionLabel: 'Open flow', flowId: base.proposals[0].id });
    expect(journey.steps.length).toBeLessThanOrEqual(MAX_JOURNEY_STEPS);
  });

  it('falls back to code-map facts when the reading is absent, stale or not usable for stepping', () => {
    const base = fixture();
    const derivedProgram = buildSyllabusProgram({ repoPath: '/repo', graphStamp: 'stamp', repoFiles: REPO_FILES, territory: base.territory, graph, areas: base.model, reading: null, readingFresh: false, readingStale: false });
    const derivedSyllabus = deriveSyllabusOverview(derivedProgram, {});
    const derived = buildSystemJourney({
      model: base.model,
      readingRecord: base.record,
      readingFresh: false,
      syllabus: derivedSyllabus,
      proposals: base.proposals,
      showSupport: false,
    });
    expect(derived.source).toBe('derived');
    // Human-readable first: orientation chapter, then an area, then a flow.
    expect(derived.steps.map((step) => step.kind)).toEqual(['concept', 'area', 'flow']);
    expect(derived.steps[0]).toMatchObject({ title: 'Read the system map', actionLabel: 'Open chapter 01', chapterId: 'chapter:orientation' });
    expect(derived.steps[1]).toMatchObject({ title: 'Meet Web app', areaId: 'web' });
    expect(derived.steps[2]).toMatchObject({ flowId: base.proposals[0].id, actionLabel: 'Open flow' });
    // A reading whose orientation only points at coverage produces no reading steps and falls back.
    const noStepRecord: ReadingRecord = {
      ...base.record,
      reading: {
        ...base.record.reading,
        orientation: [{ title: 'See coverage', summary: 'Progress only.', target: { kind: 'coverage' } }],
      },
    };
    const fallback = buildSystemJourney({
      model: base.model,
      readingRecord: noStepRecord,
      readingFresh: true,
      syllabus: base.syllabus,
      proposals: base.proposals,
      showSupport: false,
    });
    expect(fallback.source).toBe('derived');
    expect(fallback.steps.map((step) => step.kind)).toEqual(['concept', 'area', 'flow']);
  });

  it('stays honest and short when there is nothing to derive', () => {
    const empty = buildSystemJourney({
      model: null,
      readingRecord: null,
      readingFresh: false,
      syllabus: null,
      proposals: [],
      showSupport: false,
    });
    expect(empty).toEqual({ areaId: null, source: 'derived', steps: [] });
    const base = fixture();
    const derivedModel = buildSystemAreas(base.territory, null, graph);
    const onlyAreas = buildSystemJourney({
      model: derivedModel,
      readingRecord: null,
      readingFresh: false,
      syllabus: null,
      proposals: [],
      showSupport: false,
    });
    expect(onlyAreas.steps.map((step) => step.kind)).toEqual(['area']);
  });
});

describe('area journey compass', () => {
  it('uses fresh reading startHere: file steps fold into the card, flow and chapter steps stay', () => {
    const base = fixture();
    const web = base.area('web');
    const journey = buildAreaJourney({
      area: web,
      model: base.model,
      readingRecord: base.record,
      readingFresh: true,
      syllabus: base.syllabus,
      proposals: base.proposals,
    });
    expect(journey.areaId).toBe('web');
    expect(journey.source).toBe('reading');
    // Human-readable first: the chapter step leads even when the reading listed the flow first.
    expect(journey.steps.map((step) => step.kind)).toEqual(['concept', 'flow']);
    expect(journey.steps[0]).toMatchObject({
      title: 'Read the Web app chapter',
      why: 'Boundary and top symbols in one place.',
      actionLabel: 'Open chapter 02',
      chapterId: 'chapter:area:web',
    });
    expect(journey.steps[1]).toMatchObject({
      title: 'Trace a request into the API',
      why: 'It crosses the journey client and routes.py.',
      actionLabel: 'Open flow',
      flowId: base.proposals[0].id,
    });
    expect(journey.steps.some((step) => step.kind === 'area')).toBe(false);

    const api = buildAreaJourney({
      area: base.area('api'),
      model: base.model,
      readingRecord: base.record,
      readingFresh: true,
      syllabus: base.syllabus,
      proposals: base.proposals,
    });
    // Two flow pointers collapse into the one resolved flow this area can anchor; chapter note is absent.
    expect(api.source).toBe('reading');
    expect(api.steps.map((step) => step.kind)).toEqual(['concept', 'flow']);
    expect(api.steps[0]).toMatchObject({ title: 'Read the API chapter', why: null, actionLabel: 'Open chapter 03' });
  });

  it('falls back to code-map facts when startHere only points at files or the reading is stale', () => {
    const base = fixture();
    const binder = base.area('binder');
    const fresh = buildAreaJourney({
      area: binder,
      model: base.model,
      readingRecord: base.record,
      readingFresh: true,
      syllabus: base.syllabus,
      proposals: base.proposals,
    });
    expect(fresh.source).toBe('reading');
    expect(fresh.steps.map((step) => step.kind)).toEqual(['concept']);
    expect(fresh.steps[0]).toMatchObject({ title: 'Read the binder chapter', actionLabel: 'Open chapter 04' });

    const staleProgram = buildSyllabusProgram({ repoPath: '/repo', graphStamp: 'stamp', repoFiles: REPO_FILES, territory: base.territory, graph, areas: base.model, reading: null, readingFresh: false, readingStale: false });
    const staleChapter = deriveSyllabusOverview(staleProgram, {});
    const stale = buildAreaJourney({
      area: binder,
      model: base.model,
      readingRecord: base.record,
      readingFresh: false,
      syllabus: staleChapter,
      proposals: base.proposals,
    });
    expect(stale.source).toBe('derived');
    expect(stale.steps.map((step) => step.kind)).toEqual(['concept', 'flow', 'area']);
    expect(stale.steps[0]).toMatchObject({ kind: 'concept', title: 'Files and entry points', actionLabel: 'Open chapter 04' });
    expect(stale.steps[1]).toMatchObject({ kind: 'flow', flowId: base.proposals[0].id });
    expect(stale.steps[2]).toMatchObject({
      kind: 'area',
      title: 'Meet Image looks',
      why: 'Composition binder builds on Image looks.',
      areaId: 'operators',
    });
  });

  it('derives one real move per kind first, then fills in priority order, capped at three', () => {
    const base = fixture();
    const web = base.area('web');
    const derived = buildAreaJourney({
      area: web,
      model: base.model,
      readingRecord: null,
      readingFresh: false,
      syllabus: base.syllabus,
      proposals: base.proposals,
    });
    expect(derived.steps.map((step) => step.kind)).toEqual(['concept', 'flow', 'area']);
    expect(derived.steps[2]).toMatchObject({
      title: 'Meet Journey API',
      why: 'Web app builds on Journey API.',
      areaId: 'api',
    });
    // The reversed unverified agent link (api -> web) never becomes a step.
    expect(derived.steps.some((step) => step.areaId === 'api' && step.why?.includes('Journey API builds on it'))).toBe(false);

    const operators = base.area('operators');
    expect(flowsThroughArea(operators, base.proposals).length).toBe(3);
    const opJourney = buildAreaJourney({
      area: operators,
      model: base.model,
      readingRecord: null,
      readingFresh: false,
      syllabus: base.syllabus,
      proposals: base.proposals,
    });
    expect(opJourney.steps.length).toBe(MAX_JOURNEY_STEPS);
    expect(opJourney.steps.map((step) => step.kind)).toEqual(['concept', 'flow', 'area']);
    expect(opJourney.steps[1].flowId).toBe(base.proposals[0].id);

    // With no flows, concepts, or linked areas the compass stays empty instead of inventing steps.
    const bare: SystemArea = { ...web, id: 'bare', name: 'Bare area', files: ['bare/index.py'], partIds: ['bare'], anchors: [] };
    const bareModel: SystemAreasModel = { ...base.model, areas: [{ ...bare, source: 'agent' }], links: [] };
    const empty = buildAreaJourney({
      area: bareModel.areas[0],
      model: bareModel,
      readingRecord: null,
      readingFresh: false,
      syllabus: null,
      proposals: [],
    });
    expect(empty.steps).toEqual([]);
  });

  it('hides support-folder neighbours unless support is shown', () => {
    const base = fixture();
    const api = base.area('api');
    const tests: SystemArea = {
      ...api,
      id: 'tests',
      name: 'Tests',
      role: 'Support',
      kind: 'support',
      files: ['tests/test_api.py'],
      partIds: ['tests'],
    };
    const supportLink: AreaLink = {
      id: 'tests->api',
      from: 'tests',
      to: 'api',
      fromName: 'Tests',
      toName: 'Journey API',
      summary: 'Tests call the API.',
      source: 'graph',
      graphVerified: true,
      total: 1,
      relations: { calls: 1 },
      evidence: [],
    };
    const modelWith: SystemAreasModel = { ...base.model, areas: [...base.model.areas, tests], links: [supportLink] };
    const hidden = buildAreaJourney({
      area: api,
      model: modelWith,
      readingRecord: null,
      readingFresh: false,
      syllabus: null,
      proposals: [],
      showSupport: false,
    });
    expect(hidden.steps).toEqual([]);
    const shown = buildAreaJourney({
      area: api,
      model: modelWith,
      readingRecord: null,
      readingFresh: false,
      syllabus: null,
      proposals: [],
      showSupport: true,
    });
    expect(shown.steps).toEqual([
      { id: 'area:tests', kind: 'area', title: 'Meet Tests', why: 'Tests builds on Journey API.', actionLabel: 'Open area', areaId: 'tests' },
    ]);
  });
});

describe('area card model', () => {
  it('builds the fresh-reading card: brief, languages, reading file steps first, entry points, flows and concepts', () => {
    const base = fixture();
    const web = base.area('web');
    const card = buildAreaCardModel({
      area: web,
      model: base.model,
      readingRecord: base.record,
      readingFresh: true,
      proposals: base.proposals,
      syllabus: base.syllabus,
    });
    expect(card.provenance).toBe('agent');
    expect(card.brief).toContain('The React screen that calls the API');
    expect(card.goodToKnow).toBe('No film is rendered here.');
    expect(card.connects).toBe('It builds on Journey API.');
    expect(card.languages).toEqual([
      { language: 'tsx', count: 4 },
      { language: 'css', count: 1 },
      { language: 'typescript', count: 1 },
    ]);
    // Reading file steps come first with their reason; then remaining area files; shared file counts in the total.
    expect(card.files.map((file) => file.name)).toEqual(['App.tsx', 'FilmDesk.tsx', 'core.py', 'journey.ts', 'ReviewPanel.tsx', 'SourcesPanel.tsx']);
    expect(card.files[0]).toMatchObject({ entry: true, note: 'Where the workbench loads.' });
    expect(card.files[1]).toMatchObject({ entry: false, note: 'Open the film desk' });
    expect(card.files[2]).toMatchObject({ entry: false, note: 'A file outside the area on purpose.' });
    expect(card.files[3].note).toBeNull();
    expect(card.files.length).toBe(MAX_AREA_FILES);
    expect(card.filesTotal).toBe(7);
    expect(card.moreFiles).toBe(1);
    expect(card.moreFilesTarget).toBe('apps/web/theme.css');
    expect(card.flows.length).toBe(1);
    expect(card.flows[0]).toMatchObject({ id: base.proposals[0].id, title: base.proposals[0].title, steps: base.proposals[0].steps.length, parts: base.proposals[0].partIds.length });
    expect(card.flowsTotal).toBe(1);
    expect(card.chapter).toMatchObject({ id: 'chapter:area:web', num: 2, order: '02', status: 'not_started', seenCount: 0, total: 2 });
    expect(card.chapter?.objective.length).toBeGreaterThan(0);
    expect(card.concepts.map((concept) => concept.title)).toEqual(['Start at the studio home', 'Open the film desk']);
    expect(card.concepts[0]).toMatchObject({ chapterId: 'chapter:area:web', chapterOrder: '02', stepIndex: 0, position: 1, total: 2, seen: false });
    expect(card.chapter?.derived).toBe(false);
    expect(card.conceptsTotal).toBe(2);
  });

  it('reflects the real chapter status and per-step seen flags in the area card', () => {
    const base = fixture();
    const web = base.area('web');
    const program = buildSyllabusProgram({ repoPath: '/repo', graphStamp: 'stamp', repoFiles: REPO_FILES, territory: base.territory, graph, areas: base.model, reading: base.record.reading, readingFresh: true, readingStale: false });
    const chapter = program.chapters.find((item) => item.id === areaChapterId('web'))!;
    const store = markSyllabusStepSeen({}, '/repo', chapter, 0, 100);
    const overview = deriveSyllabusOverview(program, store);
    const card = buildAreaCardModel({
      area: web,
      model: base.model,
      readingRecord: base.record,
      readingFresh: true,
      proposals: base.proposals,
      syllabus: overview,
    });
    expect(card.chapter).toMatchObject({ status: 'in_progress', seenCount: 1, total: 2 });
    expect(card.concepts.map((concept) => concept.seen)).toEqual([true, false]);
    expect(card.concepts.map((concept) => concept.stepIndex)).toEqual([0, 1]);
    // Derived programmes report it on the chapter too.
    const derivedProgram = buildSyllabusProgram({ repoPath: '/repo', graphStamp: 'stamp', repoFiles: REPO_FILES, territory: base.territory, graph, areas: base.model, reading: null, readingFresh: false, readingStale: false });
    const derivedCard = buildAreaCardModel({
      area: web,
      model: base.model,
      readingRecord: null,
      readingFresh: false,
      proposals: base.proposals,
      syllabus: deriveSyllabusOverview(derivedProgram, {}),
    });
    expect(derivedCard.chapter?.derived).toBe(true);
    expect(derivedCard.concepts.every((concept) => !concept.seen)).toBe(true);
    expect(derivedCard.concepts.length).toBe(derivedCard.chapter?.total);
  });

  it('derived areas have no invented brief and put entry files first without reading notes', () => {
    const base = fixture();
    const derivedModel = buildSystemAreas(base.territory, null, graph);
    const derivedProgram = buildSyllabusProgram({ repoPath: '/repo', graphStamp: 'stamp', repoFiles: REPO_FILES, territory: base.territory, graph, areas: derivedModel, reading: null, readingFresh: false, readingStale: false });
    const derivedSyllabus = deriveSyllabusOverview(derivedProgram, {});
    const area = derivedModel.areas.find((item) => item.files.includes('apps/api/routes.py')) ?? derivedModel.areas.find((item) => item.kind !== 'support')!;
    const card = buildAreaCardModel({
      area,
      model: derivedModel,
      readingRecord: null,
      readingFresh: false,
      proposals: base.proposals,
      syllabus: derivedSyllabus,
    });
    expect(card.provenance).toBe('derived');
    expect(card.brief).toBeNull();
    expect(card.goodToKnow).toBeNull();
    expect(card.connects).not.toBeNull();
    expect(card.files.every((file) => file.note === null)).toBe(true);
    expect(card.files.length).toBeGreaterThan(0);
    expect(card.files.length).toBeLessThanOrEqual(MAX_AREA_FILES);
    const firstNonEntry = card.files.findIndex((file) => !file.entry);
    if (firstNonEntry >= 0) {
      expect(card.files.slice(firstNonEntry).every((file) => !file.entry)).toBe(true);
    }
    expect(card.concepts.length).toBeGreaterThan(0);
    expect(card.flows.length).toBeGreaterThan(0);
  });

  it('stale reading yields facts only and a stale provenance label', () => {
    const base = fixture();
    const api = base.area('api');
    const card = buildAreaCardModel({
      area: api,
      model: base.model,
      readingRecord: base.record,
      readingFresh: false,
      proposals: base.proposals,
      syllabus: base.syllabus,
    });
    expect(card.provenance).toBe('stale');
    expect(card.brief).toBeNull();
    expect(card.goodToKnow).toBeNull();
    // Deterministic files: entry points first (routes.py, main.py), no reading notes.
    expect(card.files.map((file) => file.name)).toEqual(['routes.py', 'main.py']);
    expect(card.files.every((file) => file.note === null)).toBe(true);
    expect(card.files[0].entry).toBe(true);
    expect(card.connects).toBe('It connects Web app with Composition binder and Image looks.');
  });

  it('caps flows at four and reports totals; the chapter steps stay complete on the area card', () => {
    const base = fixture();
    const api = base.area('api');
    const template = base.proposals[0];
    const flows: FlowProposal[] = Array.from({ length: 6 }, (_, index) => ({ ...template, id: 'flow:extra:' + index, title: 'Call path from extra' + index }));
    const card = buildAreaCardModel({
      area: api,
      model: base.model,
      readingRecord: null,
      readingFresh: false,
      proposals: flows,
      syllabus: base.syllabus,
    });
    expect(card.flows.length).toBe(4);
    expect(card.flowsTotal).toBe(6);
    expect(card.flows.map((flow) => flow.id)).toEqual(['flow:extra:0', 'flow:extra:1', 'flow:extra:2', 'flow:extra:3']);
  });
});
