import type { ArchitectureMap, ArchitectureMapEdge, ArchitectureMapNode } from "../shared/messages";
import type { Tour } from "../shared/schema";
import { neighbors, type GraphSnapshot } from "../trail/graph";

const MAX_CONTEXT_NEIGHBORS = 8;

/** Architectural zone from a repo-relative path: first two directory segments (`src/db`, `src`, `(root)`). */
export function zoneForPath(filePath: string): string {
  const parts = filePath.split("/").filter(Boolean);
  const dirs = parts.slice(0, -1);
  if (dirs.length === 0) return "(root)";
  return dirs.slice(0, 2).join("/");
}

function nodeFromStop(tour: Tour, stopIndex: number): ArchitectureMapNode {
  const stop = tour.stops[stopIndex];
  return {
    nodeId: stop.nodeId,
    name: stop.name,
    kind: stop.kind,
    path: stop.path,
    span: stop.span,
    zone: zoneForPath(stop.path),
    stopIndex,
  };
}

/**
 * Bounded architecture graph for the current tour stop: every tour stop plus up to
 * MAX_CONTEXT_NEIGHBORS unique graph neighbors of the current stop. Tour edges are
 * explicit (with relation/conceptual jumpNote); context edges connect the current stop
 * to its real neighbors and skip pairs already represented by a tour edge.
 */
export function buildArchitectureMap(tour: Tour, currentStop: number, snapshot: GraphSnapshot | null): ArchitectureMap {
  const nodes = new Map<string, ArchitectureMapNode>();
  const edges: ArchitectureMapEdge[] = [];
  for (let index = 0; index < tour.stops.length; index++) {
    const node = nodeFromStop(tour, index);
    if (!nodes.has(node.nodeId)) nodes.set(node.nodeId, node);
  }

  const tourPairs = new Set<string>();
  for (let index = 1; index < tour.stops.length; index++) {
    const previous = tour.stops[index - 1];
    const stop = tour.stops[index];
    const relation = stop.relationFromPrevious ?? "conceptual";
    const conceptual = relation === "conceptual";
    edges.push({
      from: previous.nodeId,
      to: stop.nodeId,
      relation,
      tour: true,
      ...(conceptual ? { conceptual: true } : {}),
      ...(conceptual && stop.jumpNote ? { jumpNote: stop.jumpNote } : {}),
    });
    tourPairs.add(`${previous.nodeId}|${stop.nodeId}`);
    tourPairs.add(`${stop.nodeId}|${previous.nodeId}`);
  }

  const current = tour.stops[currentStop];
  if (current && snapshot) {
    let contextAdded = 0;
    try {
      for (const item of neighbors(snapshot, current.nodeId, { direction: "both" })) {
        const node = item.node;
        if (node.id === current.nodeId) continue;
        if (!nodes.has(node.id)) {
          if (contextAdded >= MAX_CONTEXT_NEIGHBORS) continue;
          nodes.set(node.id, {
            nodeId: node.id,
            name: node.name,
            kind: node.kind,
            path: node.path,
            span: node.span,
            zone: zoneForPath(node.path),
            stopIndex: null,
          });
          contextAdded++;
        }
        const from = item.direction === "out" ? current.nodeId : node.id;
        const to = item.direction === "out" ? node.id : current.nodeId;
        if (tourPairs.has(`${from}|${to}`)) continue;
        const key = `${from}|${to}|${item.relation}`;
        if (edges.some((edge) => `${edge.from}|${edge.to}|${edge.relation}` === key)) continue;
        edges.push({ from, to, relation: item.relation, tour: false });
      }
    } catch {
      // graph unavailable: keep the tour stops and their edges
    }
  }

  return { nodes: Array.from(nodes.values()), edges };
}
