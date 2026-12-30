import { describe, expect, it } from 'vitest';
import {
  addAgentReadGrants,
  AGENT_READ_GRANTS_KEY,
  loadAgentReadGrants,
  normalizeAgentReadGrants,
  removeAgentReadGrant,
  saveAgentReadGrants,
} from './agentGrants';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    dump: () => Object.fromEntries(data),
  };
}

describe('agent read grants', () => {
  it('normalizes folder lists safely', () => {
    expect(normalizeAgentReadGrants(null)).toEqual([]);
    expect(normalizeAgentReadGrants([' /a ', '/a', 'relative', '', 4, '/b'])).toEqual(['/a', '/b']);
    expect(normalizeAgentReadGrants(Array.from({ length: 80 }, (_, index) => '/folder/' + index))).toHaveLength(50);
  });

  it('loads and saves explicitly stored grants', () => {
    const storage = memoryStorage({ [AGENT_READ_GRANTS_KEY]: '["/Users/me/project","bad"]' });
    expect(loadAgentReadGrants(storage)).toEqual(['/Users/me/project']);
    expect(loadAgentReadGrants(memoryStorage({ [AGENT_READ_GRANTS_KEY]: 'not json' }))).toEqual([]);
    const saved = saveAgentReadGrants(['/a', '/a', 'relative'], storage);
    expect(saved).toEqual(['/a']);
    expect(JSON.parse(storage.getItem(AGENT_READ_GRANTS_KEY) ?? '[]')).toEqual(['/a']);
  });

  it('adds without duplicates and removes a folder', () => {
    expect(addAgentReadGrants(['/a'], ['/a', '/b'])).toEqual(['/a', '/b']);
    expect(removeAgentReadGrant(['/a', '/b'], '/a')).toEqual(['/b']);
  });
});
