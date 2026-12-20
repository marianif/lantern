import { afterEach, describe, expect, it, vi } from 'vitest';
import { readChangeSet, readCommitDetail, readHistory } from './bridge';

describe('VCS bridge payloads', () => {
  const originalFetch = globalThis.fetch;
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    (globalThis as { window?: unknown }).window = originalWindow;
  });

  it('uses repoPath (Tauri camelCase) for read_change_set, read_history and read_commit_detail', async () => {
    (globalThis as { window?: unknown }).window = {};
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({}), { status: 200 }));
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
});
