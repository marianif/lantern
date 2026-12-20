export interface CommitGraphNode {
  lane: number;
  entering: Array<string | null>;
  after: Array<string | null>;
  curves: Array<[number, number]>;
  tip: boolean;
}

export interface CommitGraph {
  info: Record<string, CommitGraphNode>;
  maxLanes: number;
}

export function buildCommitGraph(commits: Array<{ hash: string; parents: string[] }>): CommitGraph {
  const info: Record<string, CommitGraphNode> = {};
  let lanes: Array<string | null> = [];
  let maxLanes = 1;
  for (const commit of commits) {
    const entering = lanes.slice();
    let lane = lanes.indexOf(commit.hash);
    let tip = false;
    if (lane === -1) {
      tip = true;
      lane = lanes.indexOf(null);
      if (lane === -1) {
        lane = lanes.length;
        lanes.push(commit.hash);
      } else {
        lanes[lane] = commit.hash;
      }
    }
    while (entering.length <= lane) entering.push(null);
    const after = lanes.slice();
    const curves: Array<[number, number]> = [];
    if (commit.parents.length === 0) {
      after[lane] = null;
    } else {
      const firstParent = commit.parents[0];
      const existing = after.findIndex((hash, index) => hash === firstParent && index !== lane);
      if (existing !== -1) {
        after[lane] = null;
        curves.push([lane, existing]);
      } else {
        after[lane] = firstParent;
      }
      for (let index = 1; index < commit.parents.length; index += 1) {
        const parent = commit.parents[index];
        const parentLane = after.findIndex((hash) => hash === parent);
        if (parentLane !== -1) {
          curves.push([lane, parentLane]);
          continue;
        }
        let free = after.indexOf(null);
        if (free === -1) {
          after.push(parent);
          free = after.length - 1;
        } else {
          after[free] = parent;
        }
        curves.push([lane, free]);
        while (entering.length <= free) entering.push(null);
      }
    }
    while (after.length > 0 && after[after.length - 1] === null) after.pop();
    lanes = after.slice();
    maxLanes = Math.max(maxLanes, entering.length, after.length, lane + 1);
    info[commit.hash] = { lane, entering, after, curves, tip };
  }
  return { info, maxLanes };
}

export type CommitRefKind = 'head' | 'tag' | 'branch';

export interface CommitRefInfo {
  kind: CommitRefKind;
  label: string;
}

export function describeCommitRef(ref: string): CommitRefInfo {
  const trimmed = ref.trim();
  if (trimmed.startsWith('HEAD -> ')) return { kind: 'head', label: 'HEAD → ' + trimmed.slice(8).trim() };
  if (trimmed === 'HEAD') return { kind: 'head', label: 'HEAD' };
  if (trimmed.startsWith('tag: ')) return { kind: 'tag', label: 'tag ' + trimmed.slice(5).trim() };
  return { kind: 'branch', label: trimmed };
}
