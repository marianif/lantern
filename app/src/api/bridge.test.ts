import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  agentAnswerElicitation,
  agentAnswerPermission,
  agentAsk,
  agentCancel,
  agentClose,
  agentDeleteSession,
  agentLoadSession,
  agentNewSession,
  agentPrompt,
  agentProviders,
  agentProbe,
  agentSetConfig,
  agentSetSessionGrants,
  readChangeSet,
  readCommitDetail,
  readCommitFileDiff,
  readHistory,
  readingModels,
  readingRunStart,
} from './bridge';

describe('VCS bridge payloads', () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    (globalThis as { window?: unknown }).window = originalWindow;
  });

  it('uses repoPath (Tauri camelCase) for read_change_set, read_history and read_commit_detail', async () => {
    (globalThis as { window?: unknown }).window = {};
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({}), { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await readChangeSet('/repo');
    await readHistory('/repo');
    await readCommitDetail('/repo', 'abc123');

    const calls = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')),
    }));
    expect(calls.map((call) => call.url)).toEqual([
      '/__lantern/read_change_set',
      '/__lantern/read_history',
      '/__lantern/read_commit_detail',
    ]);
    expect(calls.map((call) => call.body)).toEqual([
      { repoPath: '/repo' },
      { repoPath: '/repo' },
      { repoPath: '/repo', hash: 'abc123' },
    ]);
  });

  it('sends repoPath, hash, path and oldPath for read_commit_file_diff', async () => {
    (globalThis as { window?: unknown }).window = {};
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify({}), { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await readCommitFileDiff('/repo', 'abc123', 'src/new.py', 'src/old.py');
    await readCommitFileDiff('/repo', 'abc123', 'README.md');

    const calls = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')),
    }));
    expect(calls.map((call) => call.url)).toEqual([
      '/__lantern/read_commit_file_diff',
      '/__lantern/read_commit_file_diff',
    ]);
    expect(calls.map((call) => call.body)).toEqual([
      { repoPath: '/repo', hash: 'abc123', path: 'src/new.py', oldPath: 'src/old.py' },
      { repoPath: '/repo', hash: 'abc123', path: 'README.md', oldPath: null },
    ]);
  });
});

describe('multi-provider agent bridge payloads', () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    (globalThis as { window?: unknown }).window = originalWindow;
  });

  it('sends agent_providers and passes optional provider ids through agent and reading commands', async () => {
    (globalThis as { window?: unknown }).window = {};
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response(JSON.stringify([]), { status: 200 }));
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await agentProviders();
    await agentProbe('codex');
    await agentProbe();
    await agentNewSession('/repo', 'model-x', 'high', 'codex');
    await agentLoadSession('/repo', 'ses_1', null, null, 'claude');
    await agentSetConfig('/repo', 'ses_1', 'effort', 'max', 'codex');
    await agentPrompt('/repo', 'ses_1', 'hello', 'codex');
    await agentCancel('/repo', 'ses_1', 'codex');
    await agentClose('/repo', 'codex');
    await agentClose();
    await agentDeleteSession('/repo', 'ses_1', 'claude');
    await agentAsk('/repo', 'narrate', 'model-y', 'codex');
    await agentSetSessionGrants('/repo', 'ses_1', ['/workspace'], 'codex');
    await agentSetSessionGrants('/repo', 'ses_1', ['/workspace'], 'codex', ['/docs']);
    await agentAnswerElicitation('/repo', 'ses_1', 'elicit-1', 'accept', { pm: 'bun' }, 'codex');
    await agentAnswerPermission('/repo', 'ses_1', 'perm-1', 'allow_once', 'codex');
    await readingModels('/repo', 'claude');
    await readingRunStart('/repo', 'read this', null, 'codex');

    const calls = fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      body: JSON.parse(String((init as RequestInit | undefined)?.body ?? '{}')),
    }));
    expect(calls.map((call) => call.url)).toEqual([
      '/__lantern/agent_providers',
      '/__lantern/agent_probe',
      '/__lantern/agent_probe',
      '/__lantern/agent_new_session',
      '/__lantern/agent_load_session',
      '/__lantern/agent_set_config',
      '/__lantern/agent_prompt',
      '/__lantern/agent_cancel',
      '/__lantern/agent_close',
      '/__lantern/agent_close',
      '/__lantern/agent_delete_session',
      '/__lantern/agent_ask',
      '/__lantern/agent_set_session_grants',
      '/__lantern/agent_set_session_grants',
      '/__lantern/agent_answer_elicitation',
      '/__lantern/agent_answer_permission',
      '/__lantern/reading_models',
      '/__lantern/reading_run_start',
    ]);
    expect(calls.map((call) => call.body)).toEqual([
      {},
      { provider: 'codex' },
      { provider: null },
      { repoPath: '/repo', model: 'model-x', effort: 'high', provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', model: null, effort: null, provider: 'claude' },
      { repoPath: '/repo', sessionId: 'ses_1', configId: 'effort', value: 'max', provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', text: 'hello', provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', provider: 'codex' },
      { repoPath: '/repo', provider: 'codex' },
      { repoPath: null, provider: null },
      { repoPath: '/repo', sessionId: 'ses_1', provider: 'claude' },
      { repoPath: '/repo', prompt: 'narrate', model: 'model-y', provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', roots: ['/workspace'], readRoots: [], provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', roots: ['/workspace'], readRoots: ['/docs'], provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', requestId: 'elicit-1', action: 'accept', content: { pm: 'bun' }, provider: 'codex' },
      { repoPath: '/repo', sessionId: 'ses_1', requestId: 'perm-1', decision: 'allow_once', provider: 'codex' },
      { repoPath: '/repo', provider: 'claude' },
      { repoPath: '/repo', prompt: 'read this', model: null, provider: 'codex' },
    ]);
  });
});
