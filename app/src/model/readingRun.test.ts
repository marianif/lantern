import { describe, expect, it } from 'vitest';
import type { AgentConfigOption, ReadingDigest, ReadingDigestManifest, ReadingRecord, ReadingRunEvent, SystemReading } from '../types';
import {
  buildReadingPhases,
  buildReadingTimeline,
  compactCount,
  digestSummaryLine,
  displayReadingPath,
  formatElapsed,
  readingModelChoices,
  readingModelDisplay,
  readingModelLabel,
  readingOrientationMoves,
  readingResultFacts,
  readingToolAction,
} from './readingRun';

const MANIFEST: ReadingDigestManifest = {
  files: 2104,
  parts: 8,
  dirs: 10,
  summaries: 62,
  docs: 6,
  learnings: 6,
  hotspots: 12,
  chars: 182400,
  truncated: false,
  limits: { maxChars: 240000, maxCacheFiles: 40, maxCacheExcerptLines: 20, maxDocs: 6, maxLearnings: 6, maxFileIndex: 400 },
};

const DIGEST = { manifest: MANIFEST } as ReadingDigest;

function recordWith(reading: Partial<SystemReading>): ReadingRecord {
  return {
    version: 1,
    repoPath: '/repo',
    repoName: 'storyroom',
    graphStamp: 'stamp',
    provider: 'opencode',
    model: 'opencode-go/deepseek-v4.1-flash',
    generatedAt: 1,
    digest: MANIFEST,
    reading: {
      title: 'Storyroom, at a glance',
      summary: 'A local-first film desk.',
      areas: [],
      links: [],
      orientation: [],
      syllabus: [],
      ...reading,
    },
  };
}

function area(id: string) {
  return { id, name: id, role: 'Experience', summary: 's', description: 'd', anchors: [], directories: [], files: [] };
}

const MODEL_OPTIONS: AgentConfigOption[] = [
  {
    id: 'model',
    currentValue: 'opencode-go/model-a',
    options: [
      { value: 'opencode-go/model-a', name: 'OpenCode Go / Model A' },
      { value: 'opencode-go/model-b', name: 'OpenCode Go / Model B' },
      { value: 'opencode/free-x', name: 'OpenCode / Free X' },
    ],
  },
  { id: 'mode', currentValue: 'build', options: [{ value: 'build' }, { value: 'plan' }] },
];

describe('reading run helpers', () => {
  it('compacts counts and formats the digest manifest line', () => {
    expect(compactCount(999)).toBe('999');
    expect(compactCount(1000)).toBe('1k');
    expect(compactCount(1250)).toBe('1.3k');
    expect(compactCount(182400)).toBe('182k');
    expect(compactCount(240000)).toBe('240k');
    expect(digestSummaryLine(MANIFEST)).toBe(
      '2,104 files · 8 path groups · 62 outlines · 6 docs · 6 learnings · 182k of 240k chars — not truncated',
    );
    expect(digestSummaryLine({ ...MANIFEST, truncated: true }).endsWith('— truncated')).toBe(true);
    expect(digestSummaryLine({ ...MANIFEST, files: 1, parts: 1, summaries: 1, docs: 1, learnings: 1 })).toBe('1 file · 1 path group · 1 outline · 1 doc · 1 learning · 182k of 240k chars — not truncated');
  });

  it('formats elapsed time as minutes and seconds', () => {
    expect(formatElapsed(0)).toBe('00:00');
    expect(formatElapsed(38)).toBe('00:38');
    expect(formatElapsed(72)).toBe('01:12');
    expect(formatElapsed(3605)).toBe('60:05');
    expect(formatElapsed(-5)).toBe('00:00');
  });

  it('strips the repository root from tool paths', () => {
    expect(displayReadingPath('/repo/src/a.ts', '/repo')).toBe('src/a.ts');
    expect(displayReadingPath('/repo/', '/repo')).toBe('repo');
    expect(displayReadingPath('/other/file.ts', '/repo')).toBe('/other/file.ts');
    expect(displayReadingPath(null, '/repo')).toBeNull();
  });

  it('maps ACP tool kinds to readable action labels', () => {
    expect(readingToolAction('read')).toBe('Read');
    expect(readingToolAction('search')).toBe('Search');
    expect(readingToolAction('grep')).toBe('Search');
    expect(readingToolAction('edit')).toBe('Write');
    expect(readingToolAction('execute')).toBe('Run');
    expect(readingToolAction('fetch')).toBe('Fetch');
    expect(readingToolAction('think')).toBe('Think');
    expect(readingToolAction('custom')).toBe('Custom');
    expect(readingToolAction(undefined)).toBe('Tool');
  });
});

describe('reading timeline reducer', () => {
  it('coalesces thoughts, upserts tool calls, counts permissions and accumulates writing', () => {
    const events: ReadingRunEvent[] = [
      { kind: 'thought', text: 'Start from ' },
      { kind: 'thought', text: 'the map.' },
      { kind: 'tool', toolCallId: 'c1', title: 'Read routes.py', toolKind: 'read', path: '/repo/routes.py', status: 'pending' },
      { kind: 'tool', toolCallId: 'c1', status: 'completed' },
      { kind: 'message', text: '{"title":' },
      { kind: 'message', text: ' "ok"}' },
      { kind: 'thought', text: 'Now the links.' },
      { kind: 'tool', toolCallId: 'c2', title: 'Search "create"', toolKind: 'search', status: 'in_progress' },
      { kind: 'permission', title: 'Edit store.py', toolKind: 'edit', allowed: false, reason: 'read-only phase: edit request rejected' },
      { kind: 'permission', title: 'Read routes.py', toolKind: 'read', allowed: true, reason: 'allowed read-only tool kind: read' },
    ];
    const model = buildReadingTimeline(events);
    expect(model.messageChars).toBe(15);
    expect(model.toolCalls).toBe(2);
    expect(model.deniedPermissions).toBe(1);
    expect(model.blocks.map((block) => block.kind)).toEqual(['thought', 'tool', 'writing', 'thought', 'tool', 'permission', 'permission']);
    const firstThought = model.blocks[0];
    expect(firstThought.kind === 'thought' && firstThought.text).toBe('Start from the map.');
    const tool = model.blocks[1];
    expect(tool.kind === 'tool' && tool.status).toBe('completed');
    expect(tool.kind === 'tool' && tool.title).toBe('Read routes.py');
    expect(tool.kind === 'tool' && tool.action).toBe('Read');
    expect(tool.kind === 'tool' && tool.path).toBe('/repo/routes.py');
    const writing = model.blocks[2];
    expect(writing.kind === 'writing' && writing.chars).toBe(15);
    const search = model.blocks[4];
    expect(search.kind === 'tool' && search.action).toBe('Search');
    expect(search.kind === 'tool' && search.status).toBe('in_progress');
    const denied = model.blocks[5];
    expect(denied.kind === 'permission' && denied.allowed).toBe(false);
    expect(denied.kind === 'permission' && denied.reason).toContain('read-only');
  });

  it('starts a new writing block after other activity and ignores empty chunks', () => {
    const model = buildReadingTimeline([
      { kind: 'message', text: 'first' },
      { kind: 'message', text: '' },
      { kind: 'thought', text: 'wait' },
      { kind: 'message', text: 'second' },
      { kind: 'tool', toolCallId: '', status: 'pending' },
      { kind: 'thought', text: '' },
    ]);
    expect(model.blocks.map((block) => block.kind)).toEqual(['writing', 'thought', 'writing']);
    expect(model.messageChars).toBe(11);
    expect(model.toolCalls).toBe(0);
    const ids = model.blocks.map((block) => block.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('keeps the first tool title when a later update only carries status', () => {
    const model = buildReadingTimeline([
      { kind: 'tool', toolCallId: 'x', title: 'Read core.py', toolKind: 'read', status: 'pending' },
      { kind: 'tool', toolCallId: 'x', status: 'failed' },
    ]);
    expect(model.blocks).toHaveLength(1);
    const tool = model.blocks[0];
    expect(tool.kind === 'tool' && tool.title).toBe('Read core.py');
    expect(tool.kind === 'tool' && tool.status).toBe('failed');
  });
});

describe('reading model choices', () => {
  it('groups ACP model options by provider and marks the current default', () => {
    const choices = readingModelChoices(MODEL_OPTIONS, 'opencode-go/model-a');
    expect(choices.map((choice) => choice.label)).toEqual(['Model A', 'Model B', 'Free X']);
    expect(choices.map((choice) => choice.provider)).toEqual(['OpenCode Go', 'OpenCode Go', 'OpenCode']);
    expect(choices.map((choice) => choice.isDefault)).toEqual([true, false, false]);
    const other = readingModelChoices(MODEL_OPTIONS, 'opencode-go/model-b');
    expect(other.filter((choice) => choice.isDefault).map((choice) => choice.value)).toEqual(['opencode-go/model-b']);
    expect(readingModelChoices([], null)).toEqual([]);
  });

  it('displays a model name with its provider and falls back gracefully', () => {
    const choices = readingModelChoices(MODEL_OPTIONS, 'opencode-go/model-a');
    expect(readingModelDisplay('opencode-go/model-a', choices)).toEqual({ name: 'Model A', provider: 'OpenCode Go' });
    expect(readingModelDisplay('opencode-go/unknown-model', choices)).toEqual({ name: 'unknown-model', provider: 'OpenCode Go' });
    expect(readingModelDisplay('opencode/free-x', choices)).toEqual({ name: 'Free X', provider: 'OpenCode' });
    expect(readingModelDisplay(null, choices)).toEqual({ name: 'OpenCode default', provider: null });
    expect(readingModelLabel('opencode-go/model-a', choices)).toBe('OpenCode Go / Model A');
    expect(readingModelLabel(null, choices)).toBeNull();
    const namedOptions: AgentConfigOption[] = [
      {
        id: 'model',
        options: [
          { value: 'm1', name: 'Model One' },
          { value: 'opencode-go/m2', name: 'OpenCode Go / Model Two' },
        ],
      },
    ];
    const codexChoices = readingModelChoices(namedOptions, 'm1', 'Codex');
    expect(codexChoices.map((choice) => choice.provider)).toEqual(['Codex', 'OpenCode Go']);
    expect(readingModelDisplay(null, codexChoices)).toEqual({ name: 'OpenCode default', provider: null });
    expect(readingModelDisplay(null, codexChoices, 'Codex')).toEqual({ name: 'Codex default', provider: null });
    expect(readingModelLabel(null, codexChoices, 'Codex')).toBeNull();
  });

  it('names reading phases after the active provider when given one', () => {
    const phases = buildReadingPhases({
      stage: 'running',
      digest: null,
      hasAgentActivity: false,
      writingComplete: false,
      validating: false,
      saving: false,
      repoName: 'storyroom',
      providerName: 'Codex',
    });
    expect(phases[1]).toMatchObject({ name: 'Open Codex session', detail: 'A read-only Codex session for this reading' });
    const stopped = buildReadingPhases({
      stage: 'failed',
      digest: DIGEST,
      hasAgentActivity: true,
      writingComplete: false,
      validating: false,
      saving: false,
      failureKind: 'runtime',
      repoName: 'storyroom',
      providerName: 'Codex',
    });
    expect(stopped[2]).toMatchObject({ status: 'failed', detail: 'Codex stopped before finishing' });
  });
});

describe('reading result facts', () => {
  it('counts only area and flow orientation moves and keeps facts honest', () => {
    const record = recordWith({
      areas: [area('api'), area('web')],
      links: [{ from: 'web', to: 'api', summary: 'calls', anchors: [] }],
      orientation: [
        { title: 'Meet API', summary: '', target: { kind: 'area', id: 'api' } },
        { title: 'Follow a flow', summary: '', target: { kind: 'flow' } },
        { title: 'Coverage', summary: '', target: { kind: 'coverage' } },
      ],
    });
    expect(readingOrientationMoves(record.reading)).toBe(2);
    expect(readingResultFacts(record)).toEqual(['2 areas', '1 link', '2 orientation moves', 'all anchors validated']);
    const minimal = recordWith({ areas: [area('api')], links: [], orientation: [{ title: 'Read', summary: '', target: { kind: 'coverage' } }] });
    expect(readingResultFacts(minimal)).toEqual(['1 area', '0 links', 'all anchors validated']);
    const oneMove = recordWith({ orientation: [{ title: 'Meet', summary: '', target: { kind: 'area', id: 'api' } }] });
    expect(readingResultFacts(oneMove)).toContain('1 orientation move');
  });
});

describe('reading phases', () => {
  const base = {
    stage: 'running' as const,
    digest: null,
    hasAgentActivity: false,
    writingComplete: false,
    validating: false,
    saving: false,
    modelLabel: 'OpenCode Go / Model A',
    repoName: 'storyroom',
  };
  const statuses = (phases: Array<{ status: string }>) => phases.map((phase) => phase.status);

  it('shows the digest, session and agent phases as the run actually progresses', () => {
    const digest = buildReadingPhases(base);
    expect(statuses(digest)).toEqual(['current', 'pending', 'pending', 'pending', 'pending']);
    expect(digest[0].detail).toContain('Reading the code map');

    const session = buildReadingPhases({ ...base, digest: DIGEST });
    expect(statuses(session)).toEqual(['done', 'current', 'pending', 'pending', 'pending']);
    expect(session[0].detail).toBe(digestSummaryLine(MANIFEST));
    expect(session[1].detail).toBe('OpenCode Go / Model A · read-only');

    const agent = buildReadingPhases({ ...base, digest: DIGEST, hasAgentActivity: true });
    expect(statuses(agent)).toEqual(['done', 'done', 'current', 'pending', 'pending']);

    const validating = buildReadingPhases({ ...base, digest: DIGEST, hasAgentActivity: true, writingComplete: true, validating: true });
    expect(statuses(validating)).toEqual(['done', 'done', 'done', 'current', 'pending']);
    expect(validating[3].detail).toBe('Checking anchors, targets and links');

    const saving = buildReadingPhases({ ...base, digest: DIGEST, hasAgentActivity: true, writingComplete: true, saving: true });
    expect(statuses(saving)).toEqual(['done', 'done', 'done', 'done', 'current']);
    expect(saving[4].detail).toBe('Storing the reading locally for storyroom…');
  });

  it('marks a digest failure before any session starts', () => {
    const phases = buildReadingPhases({ ...base, digestFailed: true });
    expect(statuses(phases)).toEqual(['failed', 'pending', 'pending', 'pending', 'pending']);
  });

  it('marks stopped and validation-failed runs without inventing progress', () => {
    const stopped = buildReadingPhases({ ...base, stage: 'stopped', digest: DIGEST, hasAgentActivity: true });
    expect(statuses(stopped)).toEqual(['done', 'done', 'stopped', 'skipped', 'skipped']);
    expect(stopped[4].detail).toBe('Nothing was saved');

    const stoppedEarly = buildReadingPhases({ ...base, stage: 'stopped' });
    expect(statuses(stoppedEarly)).toEqual(['stopped', 'skipped', 'skipped', 'skipped', 'skipped']);

    const invalid = buildReadingPhases({
      ...base,
      stage: 'failed',
      digest: DIGEST,
      hasAgentActivity: true,
      writingComplete: true,
      failureKind: 'validation',
      failureMessage: 'No area cited a real repository file.',
    });
    expect(statuses(invalid)).toEqual(['done', 'done', 'done', 'failed', 'skipped']);
    expect(invalid[3].detail).toBe('No area cited a real repository file.');
    expect(invalid[4].detail).toBe('Nothing was saved');

    const runtimeEarly = buildReadingPhases({ ...base, stage: 'failed', digest: DIGEST, failureKind: 'runtime', failureMessage: 'ACP is off' });
    expect(statuses(runtimeEarly)).toEqual(['done', 'failed', 'skipped', 'skipped', 'skipped']);

    const runtimeMid = buildReadingPhases({ ...base, stage: 'failed', digest: DIGEST, hasAgentActivity: true, failureKind: 'runtime', failureMessage: 'ACP closed' });
    expect(statuses(runtimeMid)).toEqual(['done', 'done', 'failed', 'skipped', 'skipped']);

    const runtimeNoDigest = buildReadingPhases({ ...base, stage: 'failed', failureKind: 'runtime' });
    expect(statuses(runtimeNoDigest)).toEqual(['failed', 'skipped', 'skipped', 'skipped', 'skipped']);
  });

  it('adds a token fact only when the record carries usage', () => {
    const reading = recordWith({ areas: [area('api')] });
    expect(readingResultFacts(reading).some((fact) => fact.includes('tokens'))).toBe(false);
    const withUsage = { ...reading, usage: { inputTokens: 1234, outputTokens: 567, cachedTokens: 90 } };
    const facts = readingResultFacts(withUsage);
    expect(facts.some((fact) => fact.includes('input') && fact.includes('output') && fact.includes('cached') && fact.includes('tokens'))).toBe(true);
  });

  it('marks a save failure after a complete validation without rerunning the agent', () => {
    const phases = buildReadingPhases({
      ...base,
      stage: 'failed',
      failureKind: 'save',
      failureMessage: 'The reading validated but could not be saved locally: disk full',
      digest: DIGEST,
      hasAgentActivity: true,
      writingComplete: true,
    });
    expect(statuses(phases)).toEqual(['done', 'done', 'done', 'done', 'failed']);
    expect(phases[3].status).toBe('done');
    expect(phases[4].detail).toContain('disk full');
  });

  it('marks a saved reading complete with real result counts', () => {
    const record = recordWith({
      areas: [area('api'), area('web')],
      links: [{ from: 'web', to: 'api', summary: 'calls', anchors: [] }],
      orientation: [{ title: 'Meet API', summary: '', target: { kind: 'area', id: 'api' } }],
    });
    const phases = buildReadingPhases({
      ...base,
      stage: 'ready',
      digest: DIGEST,
      hasAgentActivity: true,
      writingComplete: true,
      record,
    });
    expect(statuses(phases)).toEqual(['done', 'done', 'done', 'done', 'done']);
    expect(phases[2].detail).toBe('2 areas · 1 link · 1 orientation move');
    expect(phases[3].detail).toBe('All anchors and targets resolve');
    expect(phases[4].detail).toBe('Stored locally for storyroom');
    expect(buildReadingPhases({ ...base, stage: 'choice' }).every((phase) => phase.status === 'pending')).toBe(true);
  });
});