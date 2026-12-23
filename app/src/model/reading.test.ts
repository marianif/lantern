import { describe, expect, it } from 'vitest';
import type { ReadingDigest, ReadingDigestManifest, WiringGraph } from '../types';
import {
  READING_PROMPT_VERSION,
  buildIncrementalReadingPrompt,
  buildReadingPrompt,
  buildReadingRepairPrompt,
  buildReadingResumePrompt,
  isCheckpointFresh,
  mergeIncrementalReading,
  planIncrementalReading,
  readingAreaFingerprint,
  readingDigestHash,
  isReadingStale,
  loadReadingCheckpoint,
  loadReadingRecord,
  parseReadingResult,
  type ReadingContext,
} from './reading';

const graph: WiringGraph = {
  nodes: [
    { id: 'apps/api/routes.py', name: 'routes.py', kind: 'file', path: 'apps/api/routes.py', span: 'L1-L60' },
    { id: 'apps/api/routes.py#handler', name: 'handler', kind: 'function', path: 'apps/api/routes.py', span: 'L5-L20' },
    { id: 'apps/web/src/screens/FilmDesk.tsx', name: 'FilmDesk.tsx', kind: 'file', path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' },
    { id: 'apps/web/src/screens/Home.tsx', name: 'Home.tsx', kind: 'file', path: 'apps/web/src/screens/Home.tsx', span: 'L1-L10' },
    { id: 'apps/web/src/api/journey.ts', name: 'journey.ts', kind: 'file', path: 'apps/web/src/api/journey.ts', span: 'L1-L30' },
  ],
  edges: [
    { source: 'apps/web/src/screens/FilmDesk.tsx#x', target: 'apps/web/src/api/journey.ts#y', relation: 'calls' },
  ],
};

const manifest: ReadingDigestManifest = {
  files: 5,
  parts: 2,
  dirs: 3,
  summaries: 2,
  docs: 2,
  learnings: 1,
  hotspots: 4,
  chars: 1234,
  truncated: false,
  limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 },
};

const context: ReadingContext = {
  repoPath: '/repo',
  repoName: 'repo',
  graphStamp: 'stamp1',
  repoFiles: [
    'apps/api/routes.py',
    'apps/api/main.py',
    'apps/web/src/screens/FilmDesk.tsx',
    'apps/web/src/screens/Home.tsx',
    'apps/web/src/api/journey.ts',
    'README.md',
  ],
  graph,
  model: 'opencode-go/test-model',
  digest: manifest,
};

describe('system reading contract', () => {
  it('builds a strict JSON prompt that embeds the bounded digest text', () => {
    const digest: ReadingDigest = {
      repoPath: '/repo',
      repoName: 'repo',
      graphStamp: 'stamp1',
      generatedAt: 1,
      engine: 'lantern-reading-digest/v1',
      totals: { files: 5, symbols: 10, edges: 3, languages: ['python'] },
      parts: [],
      scopes: [],
      mapDirs: 0,
      mapDropped: 0,
      summaries: [],
      docs: [],
      learnings: [],
      hotspots: [],
      entryPoints: [],
      files: [],
      manifest,
      text: '## Header\n# Trail digest — repo\n-DIGEST-MARKER-',
    };
    const prompt = buildReadingPrompt(digest);
    expect(prompt).toContain('-DIGEST-MARKER-');
    expect(prompt).toContain('JSON only');
    expect(prompt).toContain('"areas"');
    expect(prompt).toContain('"orientation"');
    expect(prompt).toContain('"startHere"');
    expect(prompt).toContain('"syllabus"');
    expect(prompt).toContain('guidance only, never a quota');
    expect(prompt).toContain('3–5 sentences');
    expect(prompt).toContain('Never invent files');
  });

  it('normalizes a fenced JSON reading, validates anchors and directories, and counts dropped evidence', () => {
    const raw = '```json\n' + JSON.stringify({
      title: 'Repo, at a glance',
      summary: 'A small system with a web screen and an API.',
      areas: [
        {
          id: 'Screens',
          name: 'Screens',
          role: 'Experience',
          summary: 'What people see.',
          description: 'Screen components and their client.',
          anchors: [
            { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L999', label: 'FilmDesk screen' },
            { path: 'missing/file.ts' },
          ],
          directories: ['apps/web/src/screens', 'not/real'],
        },
        {
          id: 'screens',
          name: 'API',
          role: 'Journey API',
          summary: 'HTTP surface.',
          description: 'Routes and handlers.',
          anchors: [{ path: './apps/api/routes.py', span: 'L5-L20' }],
        },
        {
          id: 'ghost',
          name: 'Ghost',
          role: 'Other',
          summary: 'No real files.',
          description: 'Should be dropped.',
          anchors: [{ path: 'invented.py' }],
        },
      ],
      links: [
        { from: 'Screens', to: 'api', summary: 'Calls the API', anchors: [{ path: 'apps/web/src/api/journey.ts', span: 'L1-L30' }] },
        { from: 'Screens', to: 'API', summary: 'No evidence', anchors: [{ path: 'nope.ts' }] },
        { from: 'Screens', to: 'Screens', summary: 'Self', anchors: [{ path: 'README.md' }] },
      ],
      orientation: [
        { title: 'Meet the screens', summary: 'Start here.', target: { kind: 'area', id: 'API' } },
        { title: 'Trace a flow', summary: 'Follow a path.', target: { kind: 'flow' } },
        { title: 'Broken', summary: 'Unknown area.', target: { kind: 'area', id: 'ghost' } },
      ],
    }) + '\n```';
    const result = parseReadingResult(raw, context);
    expect(result.ok).toBe(true);
    expect(result.record).not.toBeNull();
    const record = result.record!;
    expect(record.model).toBe('opencode-go/test-model');
    expect(record.graphStamp).toBe('stamp1');
    expect(record.digest).toEqual(manifest);
    expect(result.droppedAnchors).toBe(3);
    expect(result.droppedAreas).toBe(1);
    expect(result.droppedLinks).toBe(2);
    expect(result.droppedOrientation).toBe(1);
    expect(record.reading.title).toBe('Repo, at a glance');
    expect(record.reading.areas.map((area) => area.id)).toEqual(['screens', 'screens-2']);
    const screens = record.reading.areas[0];
    // A span outside the file node span falls back to the file's real span.
    expect(screens.anchors[0]).toMatchObject({ path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40', label: 'FilmDesk screen', verified: true });
    expect(screens.directories).toEqual(['apps/web/src/screens']);
    expect(screens.files).toEqual(['apps/web/src/screens/FilmDesk.tsx', 'apps/web/src/screens/Home.tsx']);
    expect(record.reading.areas[1].anchors[0]).toMatchObject({ path: 'apps/api/routes.py', span: 'L5-L20', startLine: 5, endLine: 20 });
    expect(record.reading.links).toHaveLength(1);
    expect(record.reading.links[0]).toMatchObject({ from: 'screens', to: 'screens-2', summary: 'Calls the API' });
    expect(record.reading.links[0].anchors[0].path).toBe('apps/web/src/api/journey.ts');
    expect(record.reading.orientation).toEqual([
      { title: 'Meet the screens', summary: 'Start here.', target: { kind: 'area', id: 'screens-2' } },
      { title: 'Trace a flow', summary: 'Follow a path.', target: { kind: 'flow' } },
    ]);
  });

  it('fails cleanly on invalid JSON, missing fields and unanchored readings', () => {
    expect(parseReadingResult('not json at all', context)).toMatchObject({ ok: false, error: 'Agent answer was not valid JSON.' });
    expect(parseReadingResult('{"summary":"x","areas":[]}', context)).toMatchObject({ ok: false, error: 'Agent reading is missing a title.' });
    expect(parseReadingResult('{"title":"x","summary":"y","areas":[]}', context)).toMatchObject({ ok: false, error: 'Agent reading has no areas.' });
    const unanchored = JSON.stringify({
      title: 'x',
      summary: 'y',
      areas: [{ id: 'a', name: 'A', role: 'R', summary: 's', description: 'd', anchors: [{ path: 'invented.py' }] }],
    });
    const failed = parseReadingResult(unanchored, context);
    expect(failed).toMatchObject({ ok: false, error: 'No area cited a real repository file.', droppedAreas: 1 });
    expect(failed.record).toBeNull();
  });

  it('validates startHere steps and optional goodToKnow, counting dropped steps', () => {
    const raw = JSON.stringify({
      title: 'Repo, at a glance',
      summary: 'A small system.',
      areas: [
        {
          id: 'api',
          name: 'API',
          role: 'Journey API',
          summary: 'HTTP edge.',
          description: 'A longer human paragraph. It owns routes. It does not render films. It hands state to the store.',
          goodToKnow: 'It owns the public /api route surface.',
          anchors: [{ path: 'apps/api/routes.py', span: 'L1-L60' }],
          startHere: [
            { title: 'Follow one request in', note: 'Watch a project being created.', target: 'file', path: 'apps/api/routes.py' },
            { title: 'Read the chapter', note: 'Boundary and symbols.', target: 'chapter' },
            { title: 'Trace a flow', target: 'flow', path: 'not/real.py' },
            { title: 'Broken file step', target: 'file', path: 'invented.py' },
            { title: 'Bad target', target: 'symbol', path: 'apps/api/routes.py' },
            { title: '  ', target: 'chapter' },
            'nope',
          ],
        },
      ],
    });
    const result = parseReadingResult(raw, context);
    expect(result.ok).toBe(true);
    expect(result.droppedSteps).toBe(4);
    const area = result.record!.reading.areas[0];
    expect(area.goodToKnow).toBe('It owns the public /api route surface.');
    expect(area.startHere).toEqual([
      { title: 'Follow one request in', note: 'Watch a project being created.', target: 'file', path: 'apps/api/routes.py' },
      { title: 'Read the chapter', note: 'Boundary and symbols.', target: 'chapter' },
      { title: 'Trace a flow', target: 'flow' },
    ]);
    // Legacy stored readings without startHere/goodToKnow still load and normalize to no steps.
    const legacy = parseReadingResult(JSON.stringify({
      title: 'x', summary: 'y',
      areas: [{ id: 'a', name: 'A', role: 'R', summary: 's', description: 'd', anchors: [{ path: 'README.md' }] }],
    }), context);
    expect(legacy.record!.reading.areas[0].startHere).toEqual([]);
    expect(loadReadingRecord(legacy.record)).not.toBeNull();
  });

  it('loads only well-formed stored records and detects staleness', () => {
    const base = parseReadingResult(JSON.stringify({
      title: 'x',
      summary: 'y',
      areas: [{ id: 'a', name: 'A', role: 'R', summary: 's', description: 'd', anchors: [{ path: 'README.md' }] }],
    }), context).record!;
    expect(loadReadingRecord(base)).not.toBeNull();
    expect(loadReadingRecord({ ...base, version: 2 })).toBeNull();
    expect(loadReadingRecord({ ...base, reading: { ...base.reading, areas: [] } })).toBeNull();
    expect(loadReadingRecord('nope')).toBeNull();
    expect(isReadingStale(base, '/repo', 'stamp1')).toBe(false);
    expect(isReadingStale(base, '/repo', 'stamp2')).toBe(true);
    expect(isReadingStale(base, '/other', 'stamp1')).toBe(true);
  });

  it('validates the narrated syllabus: chapter keys, area containment, refs and caps', () => {
    const raw = JSON.stringify({
      title: 'Repo, at a glance',
      summary: 'A small system.',
      areas: [
        {
          id: 'api', name: 'API', role: 'Journey API', summary: 'HTTP edge.', description: 'Routes and handlers.',
          anchors: [{ path: 'apps/api/routes.py', span: 'L1-L60' }], directories: ['apps/api'],
        },
        {
          id: 'web', name: 'Screens', role: 'Experience', summary: 'What people see.', description: 'Screens.',
          anchors: [{ path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' }], directories: ['apps/web/src/screens'],
        },
      ],
      syllabus: [
        {
          areaId: 'orientation', objective: 'See how one request travels.', intro: 'Start at the screen.',
          understand: ['one idea'], steps: [
            { title: 'One request, end to end', ess: 'Screen calls API.', point: { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' }, also: [{ path: 'apps/web/src/api/journey.ts', span: 'L1-L30' }, { path: 'invented.ts' }] },
            { title: 'Broken point', ess: 'Missing file.', point: { path: 'invented.py' } },
            { title: 'Runs through the API', ess: 'The route handles the request.', point: { path: 'apps/api/routes.py', span: 'L5-L20' }, also: [] },
          ],
        },
        {
          areaId: 'api', objective: 'Read the API edge.', intro: 'Two routes.',
          understand: ['a', 'b', 'c', 'd', 'e', 'f'], steps: [
            { title: 'Follow the route', ess: 'Routes call the handler.', deep: 'More detail.', point: { path: 'apps/api/routes.py', span: 'L5-L20' }, also: [{ path: 'apps/web/src/api/journey.ts', span: 'L1-L30' }, { path: 'apps/api/routes.py', span: 'L5-L20' }, { path: 'nope.ts' }, { path: 'apps/api/main.py', span: 'L1-L10' }] },
            { title: 'Out of area', ess: 'A web file is not part of the API area.', point: { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' }, also: [] },
            { title: '', ess: 'No title.', point: { path: 'apps/api/routes.py', span: 'L1-L5' } },
            { title: 'No ess', ess: '', point: { path: 'apps/api/routes.py', span: 'L1-L5' } },
          ],
        },
        { areaId: 'web', objective: 'Empty chapter.', steps: [{ title: 'Bad point', ess: 'Missing.', point: { path: 'invented.py' } }] },
        { areaId: 'ghost', objective: 'Unknown area.', steps: [{ title: 'x', ess: 'y', point: { path: 'README.md' } }] },
        { areaId: 'api', objective: 'Duplicate chapter.', steps: [{ title: 'Dup', ess: 'Dup.', point: { path: 'apps/api/routes.py', span: 'L1-L10' } }] },
        { areaId: 'orientation', objective: '', steps: [{ title: 'No objective', ess: 'x', point: { path: 'README.md' } }] },
      ],
    });
    const result = parseReadingResult(raw, context);
    expect(result.ok).toBe(true);
    const syllabus = result.record!.reading.syllabus;
    expect(syllabus.map((chapter) => chapter.areaId)).toEqual(['orientation', 'api']);
    expect(syllabus[0].steps).toHaveLength(2);
    expect(syllabus[0].steps[0].title).toBe('One request, end to end');
    expect(syllabus[0].steps[0].also.map((ref) => ref.path)).toEqual(['apps/web/src/api/journey.ts']);
    expect(syllabus[0].intro).toBe('Start at the screen.');
    expect(syllabus[1].steps).toHaveLength(1);
    expect(syllabus[1].steps[0].deep).toBe('More detail.');
    expect(syllabus[1].steps[0].also.map((ref) => ref.path)).toEqual(['apps/web/src/api/journey.ts', 'apps/api/main.py']);
    expect(syllabus[1].understand).toEqual(['a', 'b', 'c', 'd']);
    expect(result.droppedChapters).toBe(4);
    expect(result.droppedSyllabusSteps).toBe(5);
    // Legacy stored readings without a syllabus block normalize to an empty list.
    const legacyRecord = { ...result.record!, reading: { ...result.record!.reading, syllabus: undefined } };
    expect(loadReadingRecord(JSON.parse(JSON.stringify(legacyRecord)))!.reading.syllabus).toEqual([]);
  });
});

describe('reading repair, resume and checkpoint', () => {
  const digest: ReadingDigest = {
    repoPath: '/repo',
    repoName: 'repo',
    graphStamp: 'abc123',
    generatedAt: 1,
    engine: 'lantern-reading-digest/v1',
    totals: { files: 1, symbols: 0, edges: 0, languages: [] },
    parts: [],
    scopes: [],
    mapDirs: 0,
    mapDropped: 0,
    summaries: [],
    docs: [],
    learnings: [],
    hotspots: [],
    entryPoints: [],
    files: ['README.md'],
    manifest: {
      files: 1, parts: 0, dirs: 0, summaries: 0, docs: 0, learnings: 0, hotspots: 0, chars: 20, truncated: false,
      limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 },
    },
    text: '# Trail digest hello world',
  };

  it('repair prompt keeps the digest and rules, names the issue and clips the previous output', () => {
    const prompt = buildReadingRepairPrompt(digest, 'x'.repeat(15000), 'Agent answer was not valid JSON.');
    expect(prompt).toContain('# Trail digest hello world');
    expect(prompt).toContain('--- REPAIR REQUEST ---');
    expect(prompt).toContain('Agent answer was not valid JSON.');
    expect(prompt).toContain('[clipped]');
    expect(prompt).not.toContain('x'.repeat(13000));
  });

  it('resume prompt is the normal prompt for empty partials and asks for the complete object otherwise', () => {
    expect(buildReadingResumePrompt(digest, '   ')).toBe(buildReadingPrompt(digest));
    const resumed = buildReadingResumePrompt(digest, '{"title":"Half');
    expect(resumed).toContain('--- RESUME REQUEST ---');
    expect(resumed).toContain('{"title":"Half');
    expect(resumed).toContain('# Trail digest hello world');
  });

  it('loads only well-formed checkpoints and checks freshness against repo and graph stamp', () => {
    const raw = {
      version: 1,
      repoPath: '/repo',
      graphStamp: 'abc123',
      model: 'opencode-go/fake',
      digest,
      text: '{"title":"Half',
      elapsedMs: 4200.7,
      repairAttempted: false,
      updatedAt: 99,
    };
    const checkpoint = loadReadingCheckpoint(raw);
    expect(checkpoint).not.toBeNull();
    expect(checkpoint!.elapsedMs).toBe(4200);
    expect(isCheckpointFresh(checkpoint!, '/repo', 'abc123')).toBe(true);
    expect(isCheckpointFresh(checkpoint!, '/repo', 'other')).toBe(false);
    expect(isCheckpointFresh(checkpoint!, '/other', 'abc123')).toBe(false);
    expect(loadReadingCheckpoint({ ...raw, version: 2 })).toBeNull();
    expect(loadReadingCheckpoint({ ...raw, digest: { ...digest, text: '' } })).toBeNull();
    expect(loadReadingCheckpoint({ ...raw, repairAttempted: 'yes' })).toBeNull();
    expect(loadReadingCheckpoint(null)).toBeNull();
  });
});

describe('reading generation metadata', () => {
  it('hashes digest text deterministically and stamps prompt version, digest hash and usage', () => {
    expect(readingDigestHash('abc')).toBe(readingDigestHash('abc'));
    expect(readingDigestHash('abc')).toHaveLength(8);
    expect(readingDigestHash('abc')).not.toBe(readingDigestHash('abd'));
    const manifest: ReadingDigestManifest = {
      files: 1, parts: 0, dirs: 0, summaries: 0, docs: 0, learnings: 0, hotspots: 0, chars: 20, truncated: false,
      limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 },
    };
    const base = {
      version: 1,
      promptVersion: READING_PROMPT_VERSION,
      digestHash: 'deadbeef',
      repoPath: '/repo',
      repoName: 'repo',
      graphStamp: 'abc',
      provider: 'opencode',
      model: 'opencode-go/fake',
      generatedAt: 1,
      digest: manifest,
      reading: {
        title: 't',
        summary: 's',
        areas: [{ id: 'a', name: 'A', role: 'R', summary: 's', description: 'd', anchors: [], files: [], directories: [] }],
        links: [],
        orientation: [],
        syllabus: [],
      },
    };
    const loaded = loadReadingRecord({ ...base, usage: { inputTokens: 10, outputTokens: 5, cachedTokens: 2 } });
    expect(loaded?.promptVersion).toBe(READING_PROMPT_VERSION);
    expect(loaded?.digestHash).toBe('deadbeef');
    expect(loaded?.usage).toEqual({ inputTokens: 10, outputTokens: 5, cachedTokens: 2 });
    expect(loadReadingRecord(base)?.usage).toBeNull();
    expect(loadReadingRecord({ ...base, promptVersion: 0 })).toBeNull();
    expect(loadReadingRecord({ ...base, promptVersion: undefined })).toBeNull();
    expect(loadReadingRecord({ ...base, digestHash: undefined })).toBeNull();
  });
});

describe('incremental reading refresh', () => {
  const graph: WiringGraph = {
    nodes: [
      { id: 'apps/api/routes.py', name: 'routes.py', kind: 'file', path: 'apps/api/routes.py', span: 'L1-L60', body_hash: 'api-file-v1' },
      { id: 'apps/api/routes.py#handler', name: 'handler', kind: 'function', path: 'apps/api/routes.py', span: 'L5-L20', body_hash: 'api-fn-v1' },
      { id: 'apps/web/src/screens/FilmDesk.tsx', name: 'FilmDesk.tsx', kind: 'file', path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40', body_hash: 'web-file-v1' },
      { id: 'apps/web/src/screens/Home.tsx', name: 'Home.tsx', kind: 'file', path: 'apps/web/src/screens/Home.tsx', span: 'L1-L10', body_hash: 'home-file-v1' },
    ],
    edges: [],
  };
  const ctx: ReadingContext = {
    repoPath: '/repo',
    repoName: 'repo',
    graphStamp: 'stamp1',
    repoFiles: ['apps/api/routes.py', 'apps/web/src/screens/FilmDesk.tsx', 'apps/web/src/screens/Home.tsx'],
    graph,
    model: 'opencode-go/test-model',
    digest: {
      files: 3, parts: 2, dirs: 2, summaries: 0, docs: 0, learnings: 0, hotspots: 0, chars: 40, truncated: false,
      limits: { maxChars: 28000, maxCacheFiles: 24, maxCacheExcerptLines: 14, maxDocs: 4, maxLearnings: 6, maxFileIndex: 300 },
    },
  };
  const rawReading = {
    title: 'Repo V1',
    summary: 'Two areas.',
    areas: [
      { id: 'api', name: 'API', role: 'Backend', summary: 'Routes.', description: 'The API area handles requests.', anchors: [{ path: 'apps/api/routes.py', span: 'L1-L60' }], directories: [], startHere: [{ title: 'Open routes', note: 'Start here', target: 'file', path: 'apps/api/routes.py' }] },
      { id: 'web', name: 'Web', role: 'Frontend', summary: 'Screens.', description: 'The web area renders screens.', anchors: [{ path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' }], directories: ['apps/web/src/screens'] },
    ],
    links: [{ from: 'web', to: 'api', summary: 'calls the API', anchors: [{ path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' }] }],
    orientation: [{ title: 'Meet the API', summary: 'Start at routes.', target: { kind: 'area', id: 'api' } }],
    syllabus: [
      { areaId: 'orientation', objective: 'See the system.', steps: [{ title: 'One flow', ess: 'Web calls API.', point: { path: 'apps/api/routes.py', span: 'L1-L20' } }] },
      { areaId: 'api', objective: 'Read the API.', steps: [{ title: 'Routes', ess: 'Routes call handlers.', point: { path: 'apps/api/routes.py', span: 'L5-L20' } }] },
      { areaId: 'web', objective: 'Read the web.', steps: [{ title: 'Screens', ess: 'Screens render state.', point: { path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' } }] },
    ],
  };

  it('stores area fingerprints in the record and detects only the changed area', () => {
    const parsed = parseReadingResult(JSON.stringify(rawReading), ctx);
    expect(parsed.ok).toBe(true);
    const record = parsed.record!;
    expect(record.areaFingerprints?.api).toBeTruthy();
    expect(record.areaFingerprints?.web).toBeTruthy();
    expect(readingAreaFingerprint(record.reading.areas[0], graph)).toBe(record.areaFingerprints!.api);
    expect(planIncrementalReading(record, graph)).toBeNull();

    const changedGraph: WiringGraph = {
      ...graph,
      nodes: graph.nodes.map((node) => node.path === 'apps/api/routes.py' && node.kind === 'function' ? { ...node, body_hash: 'api-fn-v2' } : node),
    };
    const plan = planIncrementalReading(record, changedGraph);
    expect(plan).toEqual({ unchangedIds: ['web'], changedIds: ['api'] });
    expect(buildIncrementalReadingPrompt({
      repoPath: '/repo', repoName: 'repo', graphStamp: 'stamp2', generatedAt: 2, engine: 'e', totals: { files: 1, symbols: 0, edges: 0, languages: [] },
      parts: [], scopes: [], mapDirs: 0, mapDropped: 0, summaries: [], docs: [], learnings: [], hotspots: [], entryPoints: [], files: [],
      manifest: ctx.digest, text: '# Trail digest new',
    }, record.reading, plan!)).toContain('--- INCREMENTAL UPDATE ---');

    // Every area changed -> no partial refresh.
    const allChanged: WiringGraph = {
      ...graph,
      nodes: graph.nodes.map((node) => ({ ...node, body_hash: (node.body_hash ?? '') + '-x' })),
    };
    expect(planIncrementalReading(record, allChanged)).toBeNull();
    expect(planIncrementalReading(record, null)).toBeNull();
  });

  it('merges a partial update with unchanged areas and syllabus, and requires every rewritten area', () => {
    const parsed = parseReadingResult(JSON.stringify(rawReading), ctx);
    const previous = parsed.record!;
    const plan = { unchangedIds: ['web'], changedIds: ['api'] };
    const delta = {
      title: 'Repo V2',
      summary: 'Two areas, refreshed.',
      areas: [{ id: 'api', name: 'API', role: 'Backend', summary: 'Routes, refreshed.', description: 'The API area now handles requests with a new handler.', anchors: [{ path: 'apps/api/routes.py', span: 'L1-L60' }], directories: [] }],
      links: [{ from: 'web', to: 'api', summary: 'calls the refreshed API', anchors: [{ path: 'apps/web/src/screens/FilmDesk.tsx', span: 'L1-L40' }] }],
      orientation: [{ title: 'Meet the API', summary: 'Start at routes.', target: { kind: 'area', id: 'api' } }],
      syllabus: [
        { areaId: 'orientation', objective: 'See the refreshed system.', steps: [{ title: 'One flow', ess: 'Web calls the refreshed API.', point: { path: 'apps/api/routes.py', span: 'L1-L20' } }] },
        { areaId: 'api', objective: 'Read the refreshed API.', steps: [{ title: 'Routes', ess: 'Routes call the new handler.', point: { path: 'apps/api/routes.py', span: 'L5-L20' } }] },
      ],
    };
    const merged = mergeIncrementalReading(previous.reading, JSON.stringify(delta), plan, { ...ctx, graphStamp: 'stamp2' });
    expect(merged.ok).toBe(true);
    const next = merged.record!;
    expect(next.reading.title).toBe('Repo V2');
    expect(next.reading.areas.map((area) => area.id)).toEqual(['web', 'api']);
    expect(next.reading.areas.find((area) => area.id === 'api')!.summary).toBe('Routes, refreshed.');
    expect(next.reading.areas.find((area) => area.id === 'web')!.summary).toBe('Screens.');
    expect(next.reading.syllabus.map((chapter) => chapter.areaId).sort()).toEqual(['api', 'orientation', 'web']);
    expect(next.reading.syllabus.find((chapter) => chapter.areaId === 'web')!.objective).toBe('Read the web.');
    expect(next.reading.syllabus.find((chapter) => chapter.areaId === 'orientation')!.objective).toBe('See the refreshed system.');
    expect(next.graphStamp).toBe('stamp2');

    const incomplete = { ...delta, areas: [] };
    const failed = mergeIncrementalReading(previous.reading, JSON.stringify(incomplete), plan, ctx);
    expect(failed.ok).toBe(false);
    expect(failed.error).toContain('did not cover');
  });

  it('accepts a checkpoint carrying incremental context and rejects malformed context', () => {
    const digest = {
      repoPath: '/repo', repoName: 'repo', graphStamp: 'stamp2', generatedAt: 2, engine: 'e', totals: { files: 0, symbols: 0, edges: 0, languages: [] },
      parts: [], scopes: [], mapDirs: 0, mapDropped: 0, summaries: [], docs: [], learnings: [], hotspots: [], entryPoints: [], files: [], manifest: ctx.digest, text: '# Trail digest',
    };
    const base = { version: 1, repoPath: '/repo', graphStamp: 'stamp2', model: null, digest, text: '{"title":', elapsedMs: 10, repairAttempted: false, updatedAt: 1 };
    const withIncremental = loadReadingCheckpoint({ ...base, incremental: { previous: rawReading, unchangedIds: ['web'], changedIds: ['api'] } });
    expect(withIncremental?.incremental?.changedIds).toEqual(['api']);
    expect(loadReadingCheckpoint({ ...base, incremental: { previous: rawReading, unchangedIds: [1], changedIds: ['api'] } })).toBeNull();
    expect(loadReadingCheckpoint(base)?.incremental).toBeNull();
  });
});
