import { describe, expect, it } from 'vitest';
import type { ReadingDigest, ReadingDigestManifest, WiringGraph } from '../types';
import {
  buildReadingPrompt,
  isReadingStale,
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
});
