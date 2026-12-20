import { describe, expect, it } from 'vitest';
import { buildCommitGraph, describeCommitRef } from './commitGraph';

describe('commit graph lanes', () => {
  it('keeps linear history on one lane with no branches', () => {
    const graph = buildCommitGraph([
      { hash: 'c3', parents: ['c2'] },
      { hash: 'c2', parents: ['c1'] },
      { hash: 'c1', parents: [] },
    ]);
    expect(graph.maxLanes).toBe(1);
    expect(graph.info.c3.lane).toBe(0);
    expect(graph.info.c2.lane).toBe(0);
    expect(graph.info.c1.lane).toBe(0);
    expect(graph.info.c3.tip).toBe(true);
    expect(graph.info.c2.tip).toBe(false);
    expect(graph.info.c2.curves).toEqual([]);
  });

  it('opens a second lane for a merged branch and closes it at the common ancestor', () => {
    const graph = buildCommitGraph([
      { hash: 'a', parents: ['b'] },
      { hash: 'b', parents: ['c', 'd'] },
      { hash: 'd', parents: ['g'] },
      { hash: 'c', parents: ['g'] },
      { hash: 'g', parents: ['r'] },
      { hash: 'r', parents: [] },
    ]);
    expect(graph.maxLanes).toBe(2);
    expect(graph.info.a.lane).toBe(0);
    expect(graph.info.b.lane).toBe(0);
    expect(graph.info.b.curves).toEqual([[0, 1]]);
    expect(graph.info.d.lane).toBe(1);
    expect(graph.info.d.tip).toBe(false);
    expect(graph.info.c.lane).toBe(0);
    expect(graph.info.c.curves).toEqual([[0, 1]]);
    expect(graph.info.g.lane).toBe(1);
    expect(graph.info.r.lane).toBe(1);
    expect(graph.info.r.after).toEqual([]);
  });

  it('handles an empty history and keeps an independent branch tip on its own lane', () => {
    expect(buildCommitGraph([])).toEqual({ info: {}, maxLanes: 1 });
    const graph = buildCommitGraph([
      { hash: 'a', parents: ['base'] },
      { hash: 'side', parents: ['base'] },
      { hash: 'base', parents: [] },
    ]);
    expect(graph.info.side.lane).toBe(1);
    expect(graph.info.side.tip).toBe(true);
    expect(graph.info.side.curves).toEqual([[1, 0]]);
    expect(graph.info.base.lane).toBe(0);
  });
});

describe('commit refs labels', () => {
  it('describes HEAD, tags and plain branches', () => {
    expect(describeCommitRef('HEAD -> main')).toEqual({ kind: 'head', label: 'HEAD → main' });
    expect(describeCommitRef('tag: v0.9.0')).toEqual({ kind: 'tag', label: 'tag v0.9.0' });
    expect(describeCommitRef('agent/style-proposals')).toEqual({ kind: 'branch', label: 'agent/style-proposals' });
  });
});
