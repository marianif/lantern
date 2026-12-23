import { describe, expect, it } from 'vitest';
import {
  applyAgentEvent,
  attachmentFromGuideScope,
  beginAgentUserTurn,
  buildAgentPrompt,
  buildAgentThread,
  currentModelFor,
  failAgentTurn,
  groupModelOptions,
  makeAgentAttachment,
  modelOptionsFor,
  normalizeAgentThread,
  normalizeToolStatus,
  parseInlineAgentText,
  resolveCitationPath,
  splitAgentMessage,
  type AgentConversationState,
  type AgentEvent,
} from './agent';
import type { AgentSessionInfo } from '../types';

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
