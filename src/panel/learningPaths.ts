import { randomUUID } from "node:crypto";
import type { FlowProposal, LearningPath, LearningPathStep } from "../shared/schema";
import { repoKeyFor } from "../storage/paths";
import { FLOW_RELATIONS, type GraphSnapshot } from "../trail/graph";

const MAX_PATH_STEPS = 4;
const MAX_REACH_DEPTH = 6;
const MAX_REACH_VISITED = 300;

function buildOutgoingAdjacency(snapshot: GraphSnapshot): Map<string, string[]> {
  const allowed = new Set<string>(FLOW_RELATIONS);
  const adjacency = new Map<string, string[]>();
  for (const edge of snapshot.edges) {
    if (!allowed.has(edge.relation)) continue;
    const list = adjacency.get(edge.source) ?? [];
    list.push(edge.target);
    adjacency.set(edge.source, list);
  }
  return adjacency;
}

function reachableStarts(
  adjacency: Map<string, string[]>,
  start: string,
  targets: Set<string>,
): Set<string> {
  const reached = new Set<string>();
  const visited = new Set<string>([start]);
  let frontier: string[] = [start];
  for (let depth = 0; depth < MAX_REACH_DEPTH && frontier.length > 0; depth++) {
    const next: string[] = [];
    for (const nodeId of frontier) {
      for (const target of adjacency.get(nodeId) ?? []) {
        if (visited.has(target)) continue;
        visited.add(target);
        if (targets.has(target)) reached.add(target);
        if (visited.size >= MAX_REACH_VISITED) return reached;
        next.push(target);
      }
    }
    frontier = next;
  }
  return reached;
}

/** Order flows by graph reachability between their start nodes (Kahn, ties keep proposal order). */
export function sortFlowsForLearningPath(flows: FlowProposal[], snapshot: GraphSnapshot | null): FlowProposal[] {
  if (flows.length <= 1 || !snapshot) return flows.slice();
  const starts = new Set(flows.map((flow) => flow.startNodeId));
  const adjacency = buildOutgoingAdjacency(snapshot);
  const edges = flows.map(() => new Set<number>());
  for (let i = 0; i < flows.length; i++) {
    const reached = reachableStarts(adjacency, flows[i].startNodeId, starts);
    for (let j = 0; j < flows.length; j++) {
      if (i !== j && reached.has(flows[j].startNodeId)) edges[i].add(j);
    }
  }
  // Mutual reachability is a cycle in the dependency graph: keep proposal order for that pair.
  for (let i = 0; i < flows.length; i++) {
    for (let j = i + 1; j < flows.length; j++) {
      if (edges[i].has(j) && edges[j].has(i)) {
        edges[i].delete(j);
        edges[j].delete(i);
      }
    }
  }
  const indegree = flows.map(() => 0);
  for (let i = 0; i < flows.length; i++) {
    for (const j of edges[i]) indegree[j]++;
  }
  const ready: number[] = [];
  for (let i = 0; i < flows.length; i++) {
    if (indegree[i] === 0) ready.push(i);
  }
  ready.sort((a, b) => a - b);
  const ordered: FlowProposal[] = [];
  while (ready.length > 0) {
    const index = ready.shift() as number;
    ordered.push(flows[index]);
    for (const target of edges[index]) {
      indegree[target]--;
      if (indegree[target] === 0) {
        ready.push(target);
        ready.sort((a, b) => a - b);
      }
    }
  }
  if (ordered.length < flows.length) {
    const seen = new Set(ordered.map((flow) => flow.id));
    for (const flow of flows) {
      if (!seen.has(flow.id)) ordered.push(flow);
    }
  }
  return ordered;
}

export interface BuildLearningPathOptions {
  root: string;
  snapshot: GraphSnapshot | null;
  now?: () => Date;
  newId?: () => string;
}

/** Build a 2–4 step learning path from proposed flows, ordered by graph reachability. */
export function buildLearningPath(flows: FlowProposal[], options: BuildLearningPathOptions): LearningPath | null {
  if (flows.length < 2) return null;
  const ordered = sortFlowsForLearningPath(flows, options.snapshot).slice(0, MAX_PATH_STEPS);
  if (ordered.length < 2) return null;
  const steps: LearningPathStep[] = ordered.map((flow) => ({
    id: flow.id,
    title: flow.title,
    goal: flow.goal,
    startNodeId: flow.startNodeId,
    startPath: flow.startPath,
  }));
  const now = options.now ?? (() => new Date());
  const newId = options.newId ?? randomUUID;
  return {
    id: newId(),
    repoKey: repoKeyFor(options.root),
    createdAt: now().toISOString(),
    title: "Main flows of this repository",
    goal: `Walk ${steps.length} real flows in dependency order, then explain the system back in your own words.`,
    steps,
  };
}
