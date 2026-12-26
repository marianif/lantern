import { describe, expect, it } from 'vitest';
import type { AgentItem, AgentQuestionItem, AgentThoughtItem, AgentToolItem } from './agent';
import { activityLiveLabel, activityToolBucket, groupAgentActivity, summarizeActivity } from './agentActivity';

function thought(id: string, text: string, streaming = false): AgentThoughtItem {
  return { id, kind: 'thought', text, streaming };
}

function tool(id: string, toolKind: string, status: AgentToolItem['status'], extra: Partial<AgentToolItem> = {}): AgentToolItem {
  return { id, kind: 'tool', toolCallId: id, title: id, toolKind, status, ...extra };
}

describe('agent activity trace summary', () => {
  it('names shell-only groups as executed commands', () => {
    const steps = Array.from({ length: 8 }, (_, index) => tool('t' + index, 'execute', 'completed', { command: 'npm test' }));
    expect(summarizeActivity(steps)).toMatchObject({ text: 'Executed 8 commands', failed: 0, commands: 8, steps: 8 });
    expect(summarizeActivity([tool('t1', 'shell', 'completed'), thought('th1', 'checking')])).toMatchObject({
      text: 'Executed 1 command · thinking',
      thoughts: 1,
    });
  });

  it('summarizes mixed groups in count order and keeps failures visible', () => {
    expect(summarizeActivity([
      thought('th1', 'looking'),
      tool('t1', 'execute', 'completed'),
      tool('t2', 'read', 'completed', { path: '/repo/app/src/model/agent.ts' }),
      tool('t3', 'edit', 'completed', { path: '/repo/app/src/model/agent.ts' }),
      tool('t4', 'search', 'completed'),
      tool('t5', 'fetch', 'completed'),
      tool('t6', 'other', 'completed'),
      thought('th2', 'done'),
    ])).toMatchObject({
      text: '1 command · 1 read · 1 search · 1 edit · 1 web call · 1 action · thinking',
      failed: 0,
      steps: 8,
    });
    const failed = summarizeActivity([
      thought('th1', 'first try'),
      tool('t1', 'execute', 'failed', { command: 'npm run test:e2e' }),
      tool('t2', 'execute', 'completed', { command: 'npm test' }),
      thought('th2', 'green now'),
    ]);
    expect(failed).toMatchObject({ text: 'Ran 2 commands · thinking', failed: 1, commands: 2 });
    expect(summarizeActivity([tool('t1', 'read', 'completed'), tool('t2', 'read', 'completed')]).text).toBe('2 reads');
    expect(summarizeActivity([thought('th1', 'only')]).text).toBe('Thinking');
    expect(summarizeActivity([thought('th1', 'one'), thought('th2', 'two')]).text).toBe('2 thoughts');
  });

  it('maps provider tool kinds into compact buckets', () => {
    expect(activityToolBucket('execute')).toBe('command');
    expect(activityToolBucket('terminal')).toBe('command');
    expect(activityToolBucket('read')).toBe('read');
    expect(activityToolBucket('write')).toBe('edit');
    expect(activityToolBucket('webfetch')).toBe('web');
    expect(activityToolBucket('task')).toBe('other');
    expect(activityToolBucket('search')).toBe('search');
  });

  it('describes the live action from the last step', () => {
    const repo = '/Users/ada/repo';
    expect(activityLiveLabel([thought('th1', 'planning', true)], repo)).toBe('Thinking');
    expect(activityLiveLabel([tool('t1', 'execute', 'pending', { command: 'npm run build' })], repo)).toBe('Running shell [command=npm run build]');
    expect(activityLiveLabel([tool('t1', 'execute', 'in_progress')], repo)).toBe('Running command');
    expect(activityLiveLabel([tool('t1', 'read', 'pending', { path: repo + '/app/src/styles.css' })], repo)).toBe('Reading app/src/styles.css');
    expect(activityLiveLabel([tool('t1', 'edit', 'pending', { path: 'app/src/App.tsx' })], repo)).toBe('Editing app/src/App.tsx');
    expect(activityLiveLabel([tool('t1', 'search', 'pending')], repo)).toBe('Searching');
    expect(activityLiveLabel([tool('t1', 'fetch', 'pending')], repo)).toBe('Fetching');
    expect(activityLiveLabel([tool('t1', 'task', 'pending', { title: 'Review' })], repo)).toBe('Running Review');
    expect(activityLiveLabel([tool('t1', 'execute', 'completed', { command: 'npm test' })], repo)).toBe('Working');
  });
});

describe('agent activity grouping', () => {
  it('folds consecutive thoughts and tools while keeping permissions, questions and messages top-level', () => {
    const question: AgentQuestionItem = {
      id: 'question:q1',
      kind: 'question',
      requestId: 'q1',
      message: 'Proceed?',
      schema: { type: 'object', properties: {} },
      status: 'answered',
    };
    const items: AgentItem[] = [
      { id: 'u1', kind: 'user', text: 'Go' },
      thought('th1', 'Plan the work'),
      tool('t1', 'execute', 'completed', { command: 'rg foo' }),
      tool('t2', 'read', 'completed', { path: 'README.md' }),
      thought('th2', 'Found it'),
      { id: 'p1', kind: 'permission', title: 'Edit', toolKind: 'edit', allowed: true, reason: 'ok' },
      tool('t3', 'edit', 'completed', { path: 'README.md' }),
      question,
      { id: 'a1', kind: 'assistant', text: 'Done.' },
    ];
    const entries = groupAgentActivity(items);
    expect(entries.map((entry) => entry.kind)).toEqual(['item', 'activity', 'item', 'activity', 'item', 'item']);
    const first = entries[1];
    expect(first.kind === 'activity' && first.steps.map((step) => step.id)).toEqual(['th1', 't1', 't2', 'th2']);
    expect(first.kind === 'activity' && first.summary.text).toBe('1 command · 1 read · thinking');
    const second = entries[3];
    expect(second.kind === 'activity' && second.summary.text).toBe('1 edit');
    expect(entries[4]).toMatchObject({ kind: 'item', item: { id: 'question:q1' } });
  });

  it('groups legacy tool-only sequences too and returns no empty groups', () => {
    const entries = groupAgentActivity([
      tool('t1', 'read', 'completed', { path: 'a.ts' }),
      tool('t2', 'read', 'completed', { path: 'b.ts' }),
    ]);
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: 'activity', id: 'activity:t1' });
    expect(entries[0].kind === 'activity' && entries[0].summary.text).toBe('2 reads');
    expect(groupAgentActivity([])).toEqual([]);
  });
});
