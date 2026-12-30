import { describe, expect, it } from 'vitest';
import {
  agentHistoryGroup,
  agentHistoryScope,
  agentProviderDefaultName,
  agentProviderLabel,
  agentProviderVersionLabel,
  applyAgentEvent,
  attachmentFromGuideScope,
  beginAgentUserTurn,
  beginVisualReviewTurn,
  buildAgentConversationMeta,
  buildAgentPrompt,
  buildAgentThread,
  collectPendingPermissions,
  collectPendingQuestions,
  commandPaletteQuery,
  configOptionsFor,
  createEmptyAgentThread,
  currentConfigValue,
  currentModelFor,
  failAgentTurn,
  filterAgentCommands,
  groupModelOptions,
  makeAgentAttachment,
  modelOptionsFor,
  newAgentConversationId,
  normalizeAgentProviderId,
  normalizeAgentThread,
  normalizeToolStatus,
  openCodeCommandFor,
  parseInlineAgentText,
  parseAgentProviderId,
  resolveStartupProviderChoice,
  resolveCitationPath,
  sessionConfigOption,
  splitAgentMessage,
  type AgentConversationState,
  type AgentEvent,
  type AgentItem,
  type AgentQuestionItem,
  type AgentSubagentItem,
  withConfigValue,
} from './agent';
import type { AgentProviderInfo, AgentSessionInfo } from '../types';

const REPO = '/repo';
const FILES = ['apps/api/routes.py', 'apps/api/store.py', 'apps/web/src/App.tsx', 'docs/notes.md'];

function ev<T extends AgentEvent['type']>(type: T, rest: Record<string, unknown> = {}): AgentEvent {
  return { repoPath: REPO, sessionId: 'ses_1', type, ...rest } as AgentEvent;
}

describe('agent event reducer', () => {
  it('streams assistant text into chronological blocks separated by tools and permissions', () => {
    let state: AgentConversationState = { items: [], running: false };
    state = beginAgentUserTurn(state, 'Why does create_project call the store?', {
      key: 'stop:1',
      label: 'Stop 02 · create_project',
      text: 'Stop context',
    });
    expect(state.running).toBe(true);
    expect(state.items[0]).toMatchObject({ kind: 'user', contextLabel: 'Stop 02 · create_project' });

    state = applyAgentEvent(state, ev('turn_started'));
    state = applyAgentEvent(state, ev('message_chunk', { text: 'The route is thin. ', messageId: 'm1' }));
    state = applyAgentEvent(state, ev('message_chunk', { text: 'It delegates to store.py.', messageId: 'm1' }));
    let assistant = state.items.filter((item) => item.kind === 'assistant');
    expect(assistant).toHaveLength(1);
    expect(assistant[0]).toMatchObject({ text: 'The route is thin. It delegates to store.py.', streaming: true });

    state = applyAgentEvent(state, ev('tool_call', { toolCallId: 't1', title: 'Read store.py', kind: 'read', status: 'pending', path: 'apps/api/store.py' }));
    expect(state.items[state.items.length - 1]).toMatchObject({ kind: 'tool', toolCallId: 't1', status: 'pending' });
    expect(state.items.find((item) => item.kind === 'assistant')).toMatchObject({ streaming: false });

    state = applyAgentEvent(state, ev('tool_call_update', { toolCallId: 't1', status: 'completed', title: 'Read store.py' }));
    expect(state.items.filter((item) => item.kind === 'tool')).toHaveLength(1);
    expect(state.items[state.items.length - 1]).toMatchObject({ status: 'completed' });

    state = applyAgentEvent(state, ev('permission', { title: 'Edit store.py', kind: 'edit', allowed: false, reason: 'read-only phase' }));
    expect(state.items[state.items.length - 1]).toMatchObject({ kind: 'permission', allowed: false, toolKind: 'edit' });

    state = applyAgentEvent(state, ev('message_chunk', { text: 'Validation happens before the save.', messageId: 'm1' }));
    assistant = state.items.filter((item) => item.kind === 'assistant');
    expect(assistant).toHaveLength(2);
    expect(assistant[1]).toMatchObject({ text: 'Validation happens before the save.', streaming: true });
    expect(state.items.map((item) => item.kind)).toEqual(['user', 'assistant', 'tool', 'permission', 'assistant']);

    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'end_turn' }));
    expect(state.running).toBe(false);
    expect(state.items.every((item) => item.kind !== 'assistant' || !item.streaming)).toBe(true);
  });

  it('surfaces errors and cancellation notices, and failAgentTurn stops running', () => {
    let state = beginAgentUserTurn({ items: [], running: false }, 'Question', null);
    state = applyAgentEvent(state, ev('turn_finished', { error: 'session not found' }));
    expect(state.running).toBe(false);
    expect(state.items[state.items.length - 1]).toMatchObject({ kind: 'notice', tone: 'error' });
    expect(state.items[state.items.length - 1]).toMatchObject({ text: 'Agent error: session not found' });

    state = beginAgentUserTurn(state, 'Second', null);
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'cancelled' }));
    expect(state.items[state.items.length - 1]).toMatchObject({ kind: 'notice', tone: 'info', text: 'Turn cancelled.' });

    const failed = failAgentTurn({ items: [], running: true }, 'Could not send prompt.');
    expect(failed.running).toBe(false);
    expect(failed.items[0]).toMatchObject({ kind: 'notice', tone: 'error', text: 'Could not send prompt.' });
  });
});

describe('agent thread, models and attachments', () => {
  it('normalizes threads backward-safely and freezes streaming items', () => {
    const empty = normalizeAgentThread(null, REPO);
    expect(empty).toMatchObject({ version: 1, repoPath: REPO, provider: 'opencode', sessionId: null, model: null, items: [] });
    expect(normalizeAgentThread({ version: 1, repoPath: '/other', items: [] }, REPO).items).toEqual([]);
    const thread = buildAgentThread(
      REPO,
      'ses_1',
      'opencode-go/deepseek-v4.1-flash',
      [
        { id: 'u1', kind: 'user', text: 'Hello' },
        { id: 'a1', kind: 'assistant', text: 'Streaming…', streaming: true },
        { id: 't1', kind: 'tool', toolCallId: 't1', title: 'Read', toolKind: 'read', status: 'completed' },
        { id: 'p1', kind: 'permission', title: 'Edit', toolKind: 'edit', allowed: false, reason: 'read-only' },
        { id: 'n1', kind: 'notice', tone: 'info', text: 'Note' },
      ],
      123,
    );
    expect(thread.updatedAt).toBe(123);
    expect(thread.items[1]).toMatchObject({ kind: 'assistant', streaming: false });
    const normalized = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO);
    expect(normalized.sessionId).toBe('ses_1');
    expect(normalized.model).toBe('opencode-go/deepseek-v4.1-flash');
    expect(normalized.items).toHaveLength(5);
    expect(normalizeToolStatus('in_progress')).toBe('in_progress');
    expect(normalizeToolStatus('completed')).toBe('completed');
    expect(normalizeToolStatus('mystery')).toBe('unknown');
  });

  it('keeps plugin-scoped threads separate and prepends a plugin skill preamble', () => {
    const scoped = buildAgentThread(REPO, 'ses_p', 'opencode-go/deepseek-v4.1-flash', [{ id: 'u1', kind: 'user', text: 'Hi' }], 123, 'plugin:flow-canvas');
    expect(scoped.scope).toBe('plugin:flow-canvas');
    expect(normalizeAgentThread(JSON.parse(JSON.stringify(scoped)), REPO, 'plugin:flow-canvas').items).toHaveLength(1);
    expect(normalizeAgentThread(JSON.parse(JSON.stringify(scoped)), REPO, null).items).toEqual([]);
    expect(normalizeAgentThread(JSON.parse(JSON.stringify(buildAgentThread(REPO, 'ses_r', null, []))), REPO, 'plugin:flow-canvas').items).toEqual([]);
    const simplified = normalizeAgentThread(JSON.parse(JSON.stringify(buildAgentThread(REPO, 'ses_1', null, []))), REPO);
    expect(simplified).toMatchObject({ version: 1, repoPath: REPO, sessionId: 'ses_1', items: [] });
    expect('scope' in simplified).toBe(false);
    const attachment = makeAgentAttachment('k', 'Planner › Hero', 'Selected hero');
    const prompt = buildAgentPrompt('Make this compact', attachment, '[Lantern plugin guidance · Flow canvas v0.1.0]\nSkill body\n[End plugin guidance]');
    expect(prompt.startsWith('[Lantern plugin guidance · Flow canvas v0.1.0]')).toBe(true);
    expect(prompt).toContain('Make this compact');
    expect(prompt).toContain('[Lantern context attached · Planner › Hero]');
    expect(prompt.endsWith('[End attached context]')).toBe(true);
    expect(buildAgentPrompt('No skill', null, null)).toBe('No skill');
    const withWorkspace = buildAgentPrompt('Edit the hero', attachment, '[Lantern plugin guidance · Flow canvas v0.1.0]\nSkill\n[End plugin guidance]', '/Users/me/flow-workspace');
    expect(withWorkspace.indexOf('[Lantern plugin guidance')).toBeLessThan(withWorkspace.indexOf('[Lantern granted plugin workspace · writable]'));
    expect(withWorkspace).toContain('Edits are allowed only inside this folder:\n/Users/me/flow-workspace');
    expect(withWorkspace).toContain('Do not edit repository files or any other path.');
    expect(withWorkspace.indexOf('[End workspace access]')).toBeLessThan(withWorkspace.indexOf('Edit the hero'));
    expect(withWorkspace.endsWith('[End attached context]')).toBe(true);
    expect(buildAgentPrompt('Plain', null, null, null)).toBe('Plain');
  });

  it('groups model options and resolves current model with fallback', () => {
    const session: AgentSessionInfo = {
      provider: 'opencode',
      sessionId: 'ses_1',
      cwd: REPO,
      configOptions: [
        {
          id: 'model',
          currentValue: 'opencode-go/kimi-k3.1-pro-fast',
          options: [
            { value: 'opencode/big-pickle', name: 'Default / OpenCode / Big Pickle' },
            { value: 'opencode-go/kimi-k3.1-pro-fast', name: 'OpenCode Go / Kimi K3.1 Pro Fast' },
            { value: 'opencode-go/deepseek-v4.1-flash', name: 'OpenCode Go / DeepSeek V4.1 Flash' },
          ],
        },
        { id: 'mode', currentValue: 'plan', options: [{ value: 'build' }, { value: 'plan' }] },
      ],
    };
    expect(currentModelFor(session)).toBe('opencode-go/kimi-k3.1-pro-fast');
    expect(currentModelFor(null, 'fallback')).toBe('fallback');
    expect(modelOptionsFor(session)).toHaveLength(3);
    const groups = groupModelOptions(modelOptionsFor(session));
    expect(groups.map((group) => group.group)).toEqual(['Default', 'OpenCode Go']);
    expect(groups[1].options.map((option) => option.label)).toEqual(['Kimi K3.1 Pro Fast', 'DeepSeek V4.1 Flash']);
  });

  it('reads effort and mode config options and persists effort in the thread', () => {
    const session: AgentSessionInfo = {
      provider: 'opencode',
      sessionId: 'ses_1',
      cwd: REPO,
      configOptions: [
        { id: 'model', currentValue: 'm1', options: [{ value: 'm1', name: 'OpenCode Go / M1' }] },
        {
          id: 'effort',
          currentValue: 'high',
          options: [
            { value: 'default', name: 'Default' },
            { value: 'low', name: 'Low' },
            { value: 'high', name: 'High' },
            { value: 'max', name: 'Max' },
          ],
        },
        { id: 'mode', currentValue: 'plan', options: [{ value: 'build' }, { value: 'plan' }] },
      ],
    };
    expect(sessionConfigOption(session, 'mode')?.currentValue).toBe('plan');
    expect(configOptionsFor(session, 'effort').map((option) => option.value)).toEqual(['default', 'low', 'high', 'max']);
    expect(currentConfigValue(session, 'effort')).toBe('high');
    expect(currentConfigValue(null, 'effort', 'fallback')).toBe('fallback');
    expect(withConfigValue(session.configOptions, 'mode', 'build').find((option) => option.id === 'mode')?.currentValue).toBe('build');
    expect(session.configOptions.find((option) => option.id === 'mode')?.currentValue).toBe('plan');
    const thread = buildAgentThread(REPO, 'ses_1', 'm1', [{ id: 'u1', kind: 'user', text: 'Hello' }], 123, 'plugin:flow-canvas', 'high');
    expect(thread.effort).toBe('high');
    const normalized = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO, 'plugin:flow-canvas');
    expect(normalized.effort).toBe('high');
    expect(normalizeAgentThread({ version: 1, repoPath: REPO, items: [] }, REPO).effort).toBeNull();
  });

  it('builds explicit context attachments and prompts', () => {
    const scope = {
      key: 'stop:f:1',
      label: 'Ask about create_project',
      context: 'Stop 2 of 5. Symbol create_project at apps/api/routes.py L135–L141.',
      anchors: [],
    };
    const attachment = attachmentFromGuideScope(scope);
    expect(attachment).toEqual({ key: scope.key, label: 'create_project', text: scope.context });
    const prompt = buildAgentPrompt('  Why does this call the store?  ', attachment);
    expect(prompt).toContain('Why does this call the store?');
    expect(prompt).toContain('[Lantern context attached · create_project]');
    expect(prompt).toContain(scope.context);
    expect(prompt).toContain('[End attached context]');
    expect(buildAgentPrompt('Only question', null)).toBe('Only question');
  });
});

describe('citation parsing and message segments', () => {
  it('resolves paths exactly or by unique suffix and parses inline citations', () => {
    expect(resolveCitationPath('./apps/api/store.py', FILES)).toBe('apps/api/store.py');
    expect(resolveCitationPath('store.py', FILES)).toBe('apps/api/store.py');
    expect(resolveCitationPath('missing.py', FILES)).toBeNull();
    const tokens = parseInlineAgentText(
      'Call `create_project` in `routes.py:135`; writes happen in store.py:527 and `ghost/file.py:10`. Unknown apps/api/nope.py stays flagged.',
      FILES,
    );
    expect(tokens.find((token) => token.type === 'code' && token.text === 'create_project')).toBeTruthy();
    const citations = tokens.filter((token) => token.type === 'citation');
    expect(citations.map((token) => [token.path, token.lines, token.resolved])).toEqual([
      ['apps/api/routes.py', '135', true],
      ['apps/api/store.py', '527', true],
      ['ghost/file.py', '10', false],
      ['apps/api/nope.py', '', false],
    ]);
    const safe = parseInlineAgentText('Project uses `project.json` and Next.js.', FILES);
    expect(safe.every((token) => token.type !== 'citation')).toBe(true);
  });

  it('splits fenced code and handles an unclosed streaming fence', () => {
    const segments = splitAgentMessage('Before\n```ts\nconst x = 1;\n```\nAfter');
    expect(segments).toEqual([
      { type: 'text', text: 'Before\n' },
      { type: 'code', text: 'const x = 1;', lang: 'ts' },
      { type: 'text', text: 'After' },
    ]);
    const unclosed = splitAgentMessage('Answer\n```python\nprint("streaming")');
    expect(unclosed[1]).toMatchObject({ type: 'code', lang: 'python', text: 'print("streaming")' });
  });
});
describe('OpenCode commands, history metadata and grouping', () => {
  const catalog = [
    { name: 'compact', description: 'Compact the session' },
    { name: 'trail', description: 'Use for ANY task in this repo.' },
    { name: 'opencode', description: 'Use this skill for OpenCode questions.' },
  ];

  it('ignores commands_update events in the transcript reducer', () => {
    const state: AgentConversationState = { items: [], running: false };
    const next = applyAgentEvent(state, {
      repoPath: REPO,
      sessionId: 'ses_1',
      type: 'commands_update',
      commands: catalog,
    });
    expect(next).toBe(state);
  });

  it('marks command turns, skips attachments and reports completion without output', () => {
    let state = beginAgentUserTurn({ items: [], running: false }, '/compact', { key: 'ctx', label: 'Context', text: 'should not attach' }, 'compact');
    const user = state.items[0];
    expect(user).toMatchObject({ kind: 'user', text: '/compact', command: 'compact', contextLabel: null, contextText: null });
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'end_turn' }));
    expect(state.items[state.items.length - 1]).toMatchObject({ kind: 'notice', tone: 'info', text: '/compact completed.' });

    let withOutput = beginAgentUserTurn({ items: [], running: false }, '/trail check this', null, 'trail');
    withOutput = applyAgentEvent(withOutput, ev('turn_started'));
    withOutput = applyAgentEvent(withOutput, ev('message_chunk', { text: 'Trail says hi.', messageId: 'm-cmd' }));
    withOutput = applyAgentEvent(withOutput, ev('turn_finished', { stopReason: 'end_turn' }));
    expect(withOutput.items.map((item) => item.kind)).toEqual(['user', 'assistant']);
    expect(withOutput.items[0]).toMatchObject({ command: 'trail' });
  });

  it('normalizes command user items and keeps legacy user items compatible', () => {
    const thread = buildAgentThread(REPO, 'ses_cmd', 'opencode-go/test', [
      { id: 'u1', kind: 'user', text: '/compact', command: 'compact' },
      { id: 'u2', kind: 'user', text: 'plain question' },
    ], 1234);
    const normalized = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO);
    expect(normalized.items[0]).toMatchObject({ kind: 'user', command: 'compact' });
    expect(normalized.items[1]).toMatchObject({ kind: 'user', command: null });
  });

  it('detects the advertised slash command or skill at the start of a prompt', () => {
    expect(openCodeCommandFor('/compact', catalog)?.name).toBe('compact');
    expect(openCodeCommandFor('  /trail check this spec', catalog)?.name).toBe('trail');
    expect(openCodeCommandFor('/opencode how does ACP work?', catalog)?.name).toBe('opencode');
    expect(openCodeCommandFor('/COMPACT', catalog)?.name).toBe('compact');
    expect(openCodeCommandFor('/plan', catalog)).toBeNull();
    expect(openCodeCommandFor('please run /compact', catalog)).toBeNull();
    expect(openCodeCommandFor('/compactor', catalog)).toBeNull();
  });

  it('opens and filters the slash palette only for a bare command prefix', () => {
    expect(commandPaletteQuery('/')).toBe('');
    expect(commandPaletteQuery('/co')).toBe('co');
    expect(commandPaletteQuery('/trail')).toBe('trail');
    expect(commandPaletteQuery('/compact ')).toBeNull();
    expect(commandPaletteQuery('hello')).toBeNull();
    expect(filterAgentCommands(catalog, '').map((item) => item.name)).toEqual(['compact', 'trail', 'opencode']);
    expect(filterAgentCommands(catalog, 'co').map((item) => item.name)).toEqual(['compact', 'opencode']);
    expect(filterAgentCommands(catalog, 'session').map((item) => item.name)).toEqual(['compact']);
    expect(filterAgentCommands(catalog, 'zzz')).toEqual([]);
  });

  it('builds conversation history metadata from the thread', () => {
    const longPrompt = 'Wireframe a three-step booking flow for a wellness studio and keep every label short';
    const thread = buildAgentThread(REPO, 'ses_hist', 'opencode-go/deepseek-v4.1-flash', [
      { id: 'u1', kind: 'user', text: longPrompt, command: null },
      { id: 'a1', kind: 'assistant', text: 'First answer', streaming: false, messageId: null },
      { id: 't1', kind: 'tool', toolCallId: 'c1', title: 'Read project.json', toolKind: 'read', status: 'completed', path: null },
      { id: 'u2', kind: 'user', text: '/compact', command: 'compact' },
    ], 9_000);
    const meta = buildAgentConversationMeta('c-1', thread, 4_000, 10_000);
    expect(meta).toMatchObject({
      id: 'c-1',
      createdAt: 4_000,
      updatedAt: 9_000,
      turns: 2,
      model: 'opencode-go/deepseek-v4.1-flash',
      sessionId: 'ses_hist',
      preview: '/compact',
    });
    expect(meta.title.length).toBeLessThanOrEqual(56);
    expect(meta.title.endsWith('…')).toBe(true);
    const fallback = buildAgentConversationMeta('c-2', buildAgentThread(REPO, null, null, [], 20_000), null, 20_000);
    expect(fallback).toMatchObject({ title: 'Untitled conversation', turns: 0, createdAt: 20_000, updatedAt: 20_000 });
    expect(newAgentConversationId(1_700_000_000_000)).toMatch(/^c-[a-z0-9]+-[a-z0-9]{6}$/);
  });

  it('groups conversations by local day boundaries', () => {
    const now = new Date(2026, 11, 24, 15, 0, 0).getTime();
    expect(agentHistoryGroup(new Date(2026, 11, 24, 0, 5, 0).getTime(), now)).toBe('Today');
    expect(agentHistoryGroup(new Date(2026, 11, 23, 23, 55, 0).getTime(), now)).toBe('Yesterday');
    expect(agentHistoryGroup(new Date(2026, 11, 20, 12, 0, 0).getTime(), now)).toBe('Previous 7 days');
    expect(agentHistoryGroup(new Date(2026, 11, 10, 12, 0, 0).getTime(), now)).toBe('Older');
  });
});

function providerInfo(
  id: AgentProviderInfo['id'],
  overrides: Partial<AgentProviderInfo> = {},
): AgentProviderInfo {
  const names: Record<string, string> = { opencode: 'OpenCode', codex: 'Codex', claude: 'Claude' };
  return {
    id,
    name: names[id] ?? id,
    available: true,
    acp: true,
    binary: '/usr/local/bin/' + id,
    version: id === 'opencode' ? 'opencode v2.4.3' : id === 'codex' ? '2.18.0' : '1.0.0',
    error: null,
    present: true,
    cli: '/usr/local/bin/' + id,
    ...overrides,
  };
}

describe('agent providers', () => {
  it('normalizes provider ids, labels and versions while keeping OpenCode defaults', () => {
    expect(normalizeAgentProviderId('opencode')).toBe('opencode');
    expect(normalizeAgentProviderId('codex')).toBe('codex');
    expect(normalizeAgentProviderId('claude')).toBe('claude');
    expect(normalizeAgentProviderId('gemini')).toBe('opencode');
    expect(normalizeAgentProviderId(undefined)).toBe('opencode');
    expect(agentProviderDefaultName('codex')).toBe('Codex');
    expect(agentProviderDefaultName('unknown')).toBe('OpenCode');
    expect(agentProviderLabel('claude')).toBe('Claude');
    expect(agentProviderLabel('codex', [providerInfo('codex', { name: 'Codex CLI' })])).toBe('Codex CLI');
    expect(agentProviderLabel('codex', [providerInfo('codex', { name: '  ' })])).toBe('Codex');
    expect(agentProviderVersionLabel('opencode v2.4.3')).toBe('v2.4.3');
    expect(agentProviderVersionLabel('codex 2.18.0')).toBe('2.18.0');
    expect(agentProviderVersionLabel('Claude 1.0.0')).toBe('1.0.0');
    expect(agentProviderVersionLabel('2.18.0')).toBe('2.18.0');
    expect(agentProviderVersionLabel(null)).toBe('');
  });

  it('parses only explicit saved provider ids and never invents an OpenCode choice', () => {
    expect(parseAgentProviderId('opencode')).toBe('opencode');
    expect(parseAgentProviderId(' Codex ')).toBe('codex');
    expect(parseAgentProviderId('claude')).toBe('claude');
    expect(parseAgentProviderId('gemini')).toBeNull();
    expect(parseAgentProviderId('')).toBeNull();
    expect(parseAgentProviderId(null)).toBeNull();
    expect(parseAgentProviderId(undefined)).toBeNull();
  });

  it('asks the user on first run instead of defaulting to a provider', () => {
    const list = [providerInfo('opencode'), providerInfo('codex'), providerInfo('claude')];
    expect(resolveStartupProviderChoice(list, null)).toEqual({ providerId: null, chooser: 'first-run', staleProviderId: null });
    expect(resolveStartupProviderChoice(list, '')).toEqual({ providerId: null, chooser: 'first-run', staleProviderId: null });
    expect(resolveStartupProviderChoice(list, 'gemini')).toEqual({ providerId: null, chooser: 'first-run', staleProviderId: null });
    expect(resolveStartupProviderChoice([], null)).toEqual({ providerId: null, chooser: 'first-run', staleProviderId: null });
  });

  it('reuses an explicit choice only while that provider is still present on this machine', () => {
    const list = [
      providerInfo('opencode', { available: false, acp: false, binary: null, present: false, cli: null, error: 'missing' }),
      providerInfo('codex', { available: false, acp: false, binary: null, present: true, cli: '/usr/local/bin/codex', error: 'adapter needed' }),
      providerInfo('claude', { present: false, cli: null, available: false, acp: false, binary: null, error: 'missing' }),
    ];
    // Saved Claude disappeared: ask again and report which one is stale.
    expect(resolveStartupProviderChoice(list, 'claude')).toEqual({ providerId: null, chooser: 'missing', staleProviderId: 'claude' });
    // Saved Codex is present (CLI found) though its adapter is not ready yet: keep it selected.
    expect(resolveStartupProviderChoice(list, 'codex')).toEqual({ providerId: 'codex', chooser: 'none', staleProviderId: null });
    // Saved provider unknown to the probe list counts as missing.
    expect(resolveStartupProviderChoice([providerInfo('claude')], 'codex')).toEqual({ providerId: null, chooser: 'missing', staleProviderId: 'codex' });
    expect(resolveStartupProviderChoice(list, 'opencode')).toEqual({ providerId: null, chooser: 'missing', staleProviderId: 'opencode' });
    // An explicit valid choice is kept even when another provider is ready first.
    const claudeOnly = [providerInfo('opencode', { present: false }), providerInfo('claude')];
    expect(resolveStartupProviderChoice(claudeOnly, 'claude')).toEqual({ providerId: 'claude', chooser: 'none', staleProviderId: null });
  });

  it('stores provider on threads and normalizes legacy or invalid values to OpenCode', () => {
    const codex = buildAgentThread(
      REPO,
      'ses_codex',
      'gpt-5-codex',
      [{ id: 'u1', kind: 'user', text: 'Hi' }],
      123,
      'plugin:flow-canvas',
      'high',
      'codex',
    );
    expect(codex.provider).toBe('codex');
    expect(codex.scope).toBe('plugin:flow-canvas');
    const restored = normalizeAgentThread(JSON.parse(JSON.stringify(codex)), REPO, 'plugin:flow-canvas');
    expect(restored).toMatchObject({ provider: 'codex', sessionId: 'ses_codex', effort: 'high', model: 'gpt-5-codex' });
    expect(restored.items).toHaveLength(1);

    const legacy = buildAgentThread(REPO, 'ses_legacy', 'opencode-go/test', [], 123);
    expect(legacy.provider).toBe('opencode');
    const legacyRaw = { version: 1, repoPath: REPO, sessionId: 'ses_old', model: null, items: [] } as Record<string, unknown>;
    expect(normalizeAgentThread(legacyRaw, REPO).provider).toBe('opencode');
    expect(normalizeAgentThread({ ...legacyRaw, provider: 'gemini' }, REPO).provider).toBe('opencode');
    expect(normalizeAgentThread({ ...legacyRaw, provider: 'claude' }, REPO).provider).toBe('claude');
    expect(createEmptyAgentThread(REPO).provider).toBe('opencode');
    expect(createEmptyAgentThread(REPO, 'm', 'plugin:flow-canvas', 'max', 'claude')).toMatchObject({
      provider: 'claude',
      scope: 'plugin:flow-canvas',
      effort: 'max',
    });
  });

  it('persists the surface skill signature with the thread and accepts compacted events', () => {
    const thread = buildAgentThread(REPO, 'ses_skill', 'm', [{ id: 'u1', kind: 'user', text: 'Hi' }], 123, 'plugin:flow-canvas', null, 'opencode', 'flow-canvas:design-system:0.2.3:0983eaa8');
    expect(thread.skillSignature).toBe('flow-canvas:design-system:0.2.3:0983eaa8');
    const restored = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO, 'plugin:flow-canvas');
    expect(restored.skillSignature).toBe('flow-canvas:design-system:0.2.3:0983eaa8');
    const nonString = normalizeAgentThread({ ...JSON.parse(JSON.stringify(thread)), skillSignature: 42 }, REPO, 'plugin:flow-canvas');
    expect(nonString.skillSignature).toBeUndefined();
    expect(buildAgentThread(REPO, 'ses_plain', null, [], 1).skillSignature).toBeUndefined();
    const state: AgentConversationState = { items: [{ id: 'u1', kind: 'user', text: 'Hi' }], running: true };
    expect(applyAgentEvent(state, { repoPath: REPO, sessionId: 'ses_skill', type: 'compacted' })).toBe(state);
  });

  it('scopes history separately per provider without breaking existing OpenCode scopes', () => {
    expect(agentHistoryScope('plugin:flow-canvas', 'opencode')).toBe('plugin:flow-canvas');
    expect(agentHistoryScope(null, 'opencode')).toBeNull();
    expect(agentHistoryScope('plugin:flow-canvas', null)).toBe('plugin:flow-canvas');
    expect(agentHistoryScope('plugin:flow-canvas', 'codex')).toBe('plugin:flow-canvas::codex');
    expect(agentHistoryScope('plugin:flow-canvas', 'claude')).toBe('plugin:flow-canvas::claude');
    expect(agentHistoryScope(null, 'codex')).toBe('repo::codex');
    expect(agentHistoryScope(null, 'claude')).toBe('repo::claude');
    expect(agentHistoryScope('', 'codex')).toBe('repo::codex');
    expect(agentHistoryScope(undefined, 'opencode')).toBeNull();
  });
});


describe('subagent sessions and elicitation items', () => {
  const questionSchema = {
    type: 'object',
    properties: {
      pm: { type: 'string', oneOf: [{ const: 'bun', title: 'Bun' }, { const: 'npm', title: 'npm' }] },
      pm_custom: { type: 'string' },
    },
    required: ['pm'],
  };

  it('nests child session events under their subagent and settles them at turn end', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('subagent_update', {
      subagentId: 'child', title: 'Explore the codebase', description: 'Reads relevant modules', state: 'running', depth: 1,
    }));
    state = applyAgentEvent(state, ev('message_chunk', { subagentId: 'child', text: 'Looking at the map. ', messageId: 'm1' }));
    state = applyAgentEvent(state, ev('tool_call', { subagentId: 'child', toolCallId: 'c1', title: 'Read App.tsx', kind: 'read', status: 'pending', path: 'app/src/App.tsx' }));
    state = applyAgentEvent(state, ev('permission', { subagentId: 'child', title: 'Edit App.tsx', kind: 'edit', allowed: true, reason: 'allowed edit inside the repository: edit' }));
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'cancelled' }));
    const card = state.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(card).toBeTruthy();
    expect(card).toMatchObject({ subagentId: 'child', title: 'Explore the codebase', state: 'cancelled', depth: 1 });
    expect(card?.items.map((item) => item.kind)).toEqual(['assistant', 'tool', 'permission']);
    expect(card?.items[0]).toMatchObject({ text: 'Looking at the map. ', streaming: false });
    expect(card?.items[1]).toMatchObject({ toolCallId: 'c1', status: 'pending', path: 'app/src/App.tsx' });
    expect(card?.items[2]).toMatchObject({ allowed: true });
  });

  it('nests subagents inside subagents and creates placeholders for early child events', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'child', title: 'Parent subagent', state: 'running' }));
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'grand', parentSubagentId: 'child', title: 'Nested reviewer', state: 'running' }));
    state = applyAgentEvent(state, ev('message_chunk', { subagentId: 'grand', text: 'Deep findings', messageId: 'm2' }));
    state = applyAgentEvent(state, ev('subagent_message', { subagentId: 'grand', messageId: 'msg1', direction: 'in', text: 'Review this file' }));
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'grand', parentSubagentId: 'child', state: 'requires_action' }));
    const card = state.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    const nested = card?.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(nested).toMatchObject({ subagentId: 'grand', parentSubagentId: 'child', title: 'Nested reviewer', state: 'requires_action' });
    expect(nested?.items.map((item) => item.kind)).toEqual(['assistant', 'notice']);
    expect(nested?.items[0]).toMatchObject({ text: 'Deep findings' });
    expect(nested?.items[1]).toMatchObject({ text: 'From parent: Review this file' });

    // A child update before its announcement keeps a placeholder that the announcement later fills in.
    let early: AgentConversationState = { items: [], running: true };
    early = applyAgentEvent(early, ev('message_chunk', { subagentId: 'late', text: 'Early work', messageId: 'm3' }));
    early = applyAgentEvent(early, ev('subagent_update', { subagentId: 'late', title: 'Late announced', state: 'running' }));
    const late = early.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(late).toMatchObject({ subagentId: 'late', title: 'Late announced' });
    expect(late?.items[0]).toMatchObject({ text: 'Early work' });
  });

  it('routes sibling child events only into their own card and nests grandchildren once', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'a', title: 'Child A', state: 'running' }));
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'b', title: 'Child B', state: 'running' }));
    state = applyAgentEvent(state, ev('message_chunk', { subagentId: 'b', text: 'Only B', messageId: 'mb' }));
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'b1', parentSubagentId: 'b', title: 'Grandchild B1', state: 'running' }));
    state = applyAgentEvent(state, ev('tool_call', { subagentId: 'b1', toolCallId: 't1', title: 'Nested tool', kind: 'read', status: 'pending' }));
    state = applyAgentEvent(state, ev('message_chunk', { subagentId: 'late', text: 'Unannounced child', messageId: 'ml' }));

    const roots = state.items.filter((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(roots.map((item) => item.subagentId)).toEqual(['a', 'b', 'late']);
    const a = roots[0];
    const b = roots[1];
    const late = roots[2];
    expect(a.items).toEqual([]);
    expect(b.items.filter((item) => item.kind === 'assistant')).toHaveLength(1);
    expect(b.items.some((item) => item.kind === 'subagent' && item.subagentId === 'late')).toBe(false);
    const grand = b.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(grand).toMatchObject({ subagentId: 'b1', title: 'Grandchild B1' });
    expect(grand?.items.filter((item) => item.kind === 'tool')).toHaveLength(1);
    expect(late.items).toHaveLength(1);
  });

  it('tracks pending questions from root and child transcripts and resolves them with a summary', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('elicitation', { requestId: 'elicit-1', message: 'Which package manager?', schema: questionSchema }));
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'child', title: 'Setup helper', state: 'requires_action' }));
    state = applyAgentEvent(state, ev('elicitation', { requestId: 'elicit-2', subagentId: 'child', message: 'Install?', schema: { type: 'object', properties: { ok: { type: 'boolean' } } } }));
    let pending = collectPendingQuestions(state.items);
    expect(pending.map((entry) => entry.item.requestId)).toEqual(['elicit-1', 'elicit-2']);
    expect(pending[1].subagentTitles).toEqual(['Setup helper']);

    state = applyAgentEvent(state, ev('elicitation_resolved', { requestId: 'elicit-1', action: 'accept', content: { pm: 'bun' } }));
    const answered = state.items.find((item): item is AgentQuestionItem => item.kind === 'question' && item.requestId === 'elicit-1');
    expect(answered).toMatchObject({ status: 'answered', content: { pm: 'bun' } });
    expect(answered?.answerSummary).toContain('Bun');
    state = applyAgentEvent(state, ev('elicitation_resolved', { requestId: 'elicit-2', action: 'decline' }));
    pending = collectPendingQuestions(state.items);
    expect(pending).toHaveLength(0);
    const child = state.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(child?.items.find((item) => item.kind === 'question')).toMatchObject({ status: 'declined' });

    // Turn end dismisses any still-pending question for safety.
    let interrupted: AgentConversationState = { items: [], running: true };
    interrupted = applyAgentEvent(interrupted, ev('elicitation', { requestId: 'elicit-3', message: 'Q?', schema: questionSchema }));
    interrupted = applyAgentEvent(interrupted, ev('turn_finished', { stopReason: 'cancelled' }));
    expect(interrupted.items.find((item) => item.kind === 'question')).toMatchObject({ status: 'cancelled' });
  });

  it('keeps an expired question record and opens a fresh pending one when a requestId is reused', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('elicitation', { requestId: 'elicit-same', message: 'First?', schema: questionSchema }));
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'cancelled' }));
    state = applyAgentEvent(state, ev('elicitation', { requestId: 'elicit-same', message: 'Second?', schema: questionSchema }));
    const questions = state.items.filter((item): item is AgentQuestionItem => item.kind === 'question');
    expect(questions).toHaveLength(2);
    expect(questions[0]).toMatchObject({ id: 'question:elicit-same', status: 'cancelled' });
    expect(questions[1]).toMatchObject({ id: 'question:elicit-same:2', requestId: 'elicit-same', status: 'pending', message: 'Second?' });
    state = applyAgentEvent(state, ev('elicitation_resolved', { requestId: 'elicit-same', action: 'accept', content: { pm: 'bun' } }));
    const after = state.items.filter((item): item is AgentQuestionItem => item.kind === 'question');
    expect(after[0].status).toBe('cancelled');
    expect(after[1]).toMatchObject({ status: 'answered', content: { pm: 'bun' } });
  });

  it('persists nested subagent and question records with safe normalization caps', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'child', title: 'Explore', state: 'running' }));
    state = applyAgentEvent(state, ev('message_chunk', { subagentId: 'child', text: 'child text', messageId: 'm1' }));
    state = applyAgentEvent(state, ev('elicitation', { requestId: 'elicit-9', subagentId: 'child', message: 'Pick', schema: questionSchema }));
    const thread = buildAgentThread(REPO, 'ses_1', null, state.items, 100);
    const restored = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO);
    const card = restored.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(card).toMatchObject({ title: 'Explore', state: 'idle' });
    const question = card?.items.find((item): item is AgentQuestionItem => item.kind === 'question');
    expect(question).toMatchObject({ status: 'expired', requestId: 'elicit-9' });

    const deeplyNested = {
      version: 1, repoPath: REPO, provider: 'opencode', sessionId: 'ses_1', model: null, updatedAt: 1, items: [],
    } as unknown as Record<string, unknown>;
    let node: Record<string, unknown> = { id: 'subagent:root', kind: 'subagent', subagentId: 'root', parentSubagentId: null, depth: 1, title: 'Root', description: '', state: 'done', items: [] };
    deeplyNested.items = [node];
    for (let index = 2; index <= 8; index += 1) {
      const child = { id: 'subagent:s' + index, kind: 'subagent', subagentId: 's' + index, parentSubagentId: 's' + (index - 1), depth: index, title: 'Level ' + index, description: '', state: 'done', items: [] };
      node.items = [child];
      node = child;
    }
    const normalized = normalizeAgentThread(deeplyNested, REPO);
    let current: AgentItem[] = normalized.items;
    let levels = 0;
    while (current.length > 0) {
      const next = current[0];
      if (next.kind !== 'subagent') break;
      levels += 1;
      current = next.items;
    }
    expect(levels).toBe(5);
  });
});

describe('agent activity trace items', () => {
  it('accumulates thought chunks, freezes them at tool boundaries and merges compact tool metadata', () => {
    let state: AgentConversationState = beginAgentUserTurn({ items: [], running: false }, 'Run the suite', null);
    state = applyAgentEvent(state, ev('turn_started'));
    state = applyAgentEvent(state, ev('thought_chunk', { text: 'Looking at the bridge ', messageId: 'th1' }));
    state = applyAgentEvent(state, ev('thought_chunk', { text: 'and the reducer.', messageId: 'th1' }));
    let thought = state.items.find((item) => item.kind === 'thought');
    expect(thought).toMatchObject({ text: 'Looking at the bridge and the reducer.', streaming: true, messageId: 'th1' });

    state = applyAgentEvent(state, ev('tool_call', { toolCallId: 't1', title: 'Run tests', kind: 'execute', status: 'pending', command: 'npm test' }));
    thought = state.items.find((item) => item.kind === 'thought');
    expect(thought).toMatchObject({ streaming: false });
    const pending = state.items[state.items.length - 1];
    expect(pending).toMatchObject({ kind: 'tool', toolCallId: 't1', command: 'npm test', outputLines: null, status: 'pending' });

    state = applyAgentEvent(state, ev('tool_call_update', { toolCallId: 't1', status: 'completed', outputLines: 3, command: 'npm test -- --run' }));
    const done = state.items[state.items.length - 1];
    expect(done).toMatchObject({ kind: 'tool', command: 'npm test -- --run', outputLines: 3, status: 'completed' });

    state = applyAgentEvent(state, ev('thought_chunk', { text: 'Green.', messageId: 'th2' }));
    state = applyAgentEvent(state, ev('tool_call', { toolCallId: 't2', title: 'Read README', kind: 'read', status: 'failed', path: 'README.md', outputLines: 2 }));
    state = applyAgentEvent(state, ev('message_chunk', { text: 'Final answer.', messageId: 'm1' }));
    expect(state.items.map((item) => item.kind)).toEqual(['user', 'thought', 'tool', 'thought', 'tool', 'assistant']);
    expect(state.items.filter((item) => item.kind === 'thought').every((item) => item.kind === 'thought' && !item.streaming)).toBe(true);
    expect(state.items[state.items.length - 1]).toMatchObject({ kind: 'assistant', text: 'Final answer.', streaming: true });
  });

  it('normalizes thought and tool metadata backward-safely with caps', () => {
    const thread = buildAgentThread(REPO, 'ses_1', null, [
      { id: 'th1', kind: 'thought', text: 'x'.repeat(20000), streaming: true, messageId: 'th' },
      { id: 'tool:long', kind: 'tool', toolCallId: 'long', title: 'Run', toolKind: 'execute', status: 'completed', command: 'y'.repeat(300), outputLines: 64 },
      { id: 'tool:bad', kind: 'tool', toolCallId: 'bad', title: 'Run', toolKind: 'execute', status: 'completed', command: '   ', outputLines: -3 },
    ], 100);
    const restored = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO);
    const thought = restored.items.find((item) => item.kind === 'thought');
    expect(thought).toMatchObject({ streaming: false, messageId: 'th' });
    expect(thought?.kind === 'thought' && thought.text.length).toBe(16000);
    expect(thought?.kind === 'thought' && thought.text.endsWith('…')).toBe(true);
    expect(restored.items[1]).toMatchObject({ kind: 'tool', outputLines: 64 });
    const command = restored.items[1].kind === 'tool' ? restored.items[1].command : '';
    expect(command?.length).toBe(200);
    expect(command?.endsWith('…')).toBe(true);
    expect(restored.items[2]).toMatchObject({ kind: 'tool', command: null, outputLines: null });
    expect(normalizeAgentThread({ version: 1, repoPath: REPO, items: [{ id: 'th', kind: 'thought', text: 4 }] }, REPO).items).toEqual([]);
  });

  it('routes child thought and tool metadata into subagent cards and settles streaming thoughts', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'child', title: 'Review child', state: 'running' }));
    state = applyAgentEvent(state, ev('thought_chunk', { subagentId: 'child', text: 'Checking the fold boundary.', messageId: 'cth' }));
    state = applyAgentEvent(state, ev('tool_call', { subagentId: 'child', toolCallId: 'c1', title: 'Run child check', kind: 'execute', status: 'pending', command: 'npm test' }));
    state = applyAgentEvent(state, ev('message_chunk', { subagentId: 'child', text: 'Child done.', messageId: 'cm' }));
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'end_turn' }));
    const card = state.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(card?.items.map((item) => item.kind)).toEqual(['thought', 'tool', 'assistant']);
    expect(card?.items[0]).toMatchObject({ streaming: false, text: 'Checking the fold boundary.' });
    expect(card?.items[1]).toMatchObject({ command: 'npm test', kind: 'tool' });
    expect(card?.items[2]).toMatchObject({ streaming: false });

    let early: AgentConversationState = { items: [], running: true };
    early = applyAgentEvent(early, ev('thought_chunk', { subagentId: 'late', text: 'Early thought', messageId: 'eth' }));
    early = applyAgentEvent(early, ev('subagent_update', { subagentId: 'late', title: 'Late announced', state: 'running' }));
    const late = early.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(late).toMatchObject({ subagentId: 'late', title: 'Late announced' });
    expect(late?.items[0]).toMatchObject({ kind: 'thought', text: 'Early thought' });
  });

  it('collects pending permission requests, resolves them by user decision and expires them on turn end', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('permission_request', {
      requestId: 'perm-1',
      toolCallId: 'call_read',
      title: 'Read tokens.json',
      kind: 'read',
      promptKind: 'read',
      reason: "read access outside this chat's allowed folder",
      folders: ['/Users/me/project/src'],
      targets: ['/Users/me/project/src/tokens.json'],
    }));
    expect(collectPendingPermissions(state.items)).toHaveLength(1);
    const pending = state.items[state.items.length - 1];
    expect(pending).toMatchObject({
      kind: 'permission',
      requestId: 'perm-1',
      status: 'pending',
      allowed: false,
      promptKind: 'read',
      folders: ['/Users/me/project/src'],
    });
    state = applyAgentEvent(state, ev('permission_resolved', {
      requestId: 'perm-1',
      decision: 'allow_always',
      allowed: true,
      reason: 'Allowed by you for this folder.',
      promptKind: 'read',
      folders: ['/Users/me/project/src'],
      targets: ['/Users/me/project/src/tokens.json'],
    }));
    expect(collectPendingPermissions(state.items)).toHaveLength(0);
    expect(state.items[state.items.length - 1]).toMatchObject({
      kind: 'permission',
      status: 'allowed',
      allowed: true,
      byUser: true,
      decision: 'allow_always',
      reason: 'Allowed by you for this folder.',
    });

    // A second prompt denied by the user, and a third still pending when the turn ends.
    state = applyAgentEvent(state, ev('permission_request', { requestId: 'perm-2', title: 'Edit artifact', kind: 'edit', promptKind: 'plan_edit', reason: 'Plan mode is read-only', targets: ['/repo/.lantern/flow-canvas/index.html'] }));
    state = applyAgentEvent(state, ev('permission_resolved', { requestId: 'perm-2', decision: 'deny', allowed: false, reason: 'Denied by you.' }));
    expect(state.items[state.items.length - 1]).toMatchObject({ requestId: 'perm-2', status: 'denied', allowed: false, byUser: true });
    state = applyAgentEvent(state, ev('permission_request', { requestId: 'perm-3', title: 'Read notes', kind: 'read', promptKind: 'read', folders: ['/outside'] }));
    expect(collectPendingPermissions(state.items)).toHaveLength(1);
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'cancelled' }));
    expect(collectPendingPermissions(state.items)).toHaveLength(0);
    const expired = state.items.find((item) => item.kind === 'permission' && item.requestId === 'perm-3');
    expect(expired).toMatchObject({ status: 'cancelled', allowed: false, reason: 'No answer submitted before the turn ended.' });

    // Saved threads cannot keep a pending prompt alive.
    const restored = normalizeAgentThread({
      version: 1,
      repoPath: REPO,
      items: [{ id: 'permission:perm-9', kind: 'permission', requestId: 'perm-9', title: 'Read notes', toolKind: 'read', allowed: false, status: 'pending', reason: 'waiting', promptKind: 'read', folders: ['/outside'] }],
    }, REPO);
    expect(restored.items[0]).toMatchObject({ kind: 'permission', status: 'cancelled', allowed: false, reason: 'No answer submitted before the turn ended.' });
  });

  it('routes a subagent permission request into the child card and collects it for the dock', () => {
    let state: AgentConversationState = { items: [], running: true };
    state = applyAgentEvent(state, ev('subagent_update', { subagentId: 'child', title: 'Explore child', state: 'running' }));
    state = applyAgentEvent(state, ev('permission_request', { subagentId: 'child', requestId: 'perm-c', title: 'Read README', kind: 'read', promptKind: 'read', folders: ['/repo'] }));
    const card = state.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(card?.items[0]).toMatchObject({ kind: 'permission', requestId: 'perm-c', status: 'pending' });
    const pending = collectPendingPermissions(state.items);
    expect(pending).toHaveLength(1);
    expect(pending[0].subagentTitles).toEqual(['Explore child']);
    state = applyAgentEvent(state, ev('permission_resolved', { subagentId: 'child', requestId: 'perm-c', decision: 'allow_once', allowed: true, reason: 'Allowed by you.' }));
    const updated = state.items.find((item): item is AgentSubagentItem => item.kind === 'subagent');
    expect(updated?.items[0]).toMatchObject({ status: 'allowed', allowed: true, reason: 'Allowed by you.' });
  });
});

describe('automatic visual review turns', () => {
  it('adds an auto-flagged user turn that runs until the provider ends it', () => {
    let state = beginVisualReviewTurn({ items: [], running: false }, '[Lantern visual review · automatic · round 1 of 3]');
    expect(state.running).toBe(true);
    const turn = state.items[0];
    expect(turn).toMatchObject({ kind: 'user', auto: true, text: '[Lantern visual review · automatic · round 1 of 3]' });
    state = applyAgentEvent(state, ev('turn_finished', { stopReason: 'end_turn' }));
    expect(state.running).toBe(false);
  });

  it('keeps the auto flag when a thread is saved and restored', () => {
    const thread = buildAgentThread(
      REPO,
      'ses_1',
      'opencode-go/deepseek-v4.1-flash',
      [{ id: 'u1', kind: 'user', text: 'review', auto: true }, { id: 'a1', kind: 'assistant', text: 'Visual review passed · x' }],
      123,
    );
    const restored = normalizeAgentThread(JSON.parse(JSON.stringify(thread)), REPO);
    expect(restored.items[0]).toMatchObject({ kind: 'user', auto: true });
    const plain = normalizeAgentThread({ version: 1, repoPath: REPO, items: [{ id: 'u2', kind: 'user', text: 'hello' }] }, REPO);
    expect((plain.items[0] as { auto?: boolean }).auto).toBeUndefined();
  });
});
