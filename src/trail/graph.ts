import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { z } from "zod";
import type { Relation } from "../shared/schema";

export const GRAPH_FILE_CANDIDATES = [
  path.join(".trail", "cache", ".graph", "wiring.json"),
  path.join("graft", ".graph", "wiring.json"),
] as const;

export const graphNodeSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    kind: z.string(),
    path: z.string(),
    span: z.string(),
    signature: z.string().nullable().optional(),
    exported: z.boolean().optional(),
    origin: z.string().optional(),
    summary: z.string().nullable().optional(),
    crux: z.string().nullable().optional(),
    summary_state: z.string().optional(),
  })
  .passthrough();
export type GraphNode = z.infer<typeof graphNodeSchema>;

export const graphEdgeSchema = z
  .object({
    source: z.string(),
    target: z.string(),
    relation: z.string(),
    confidence: z.string(),
  })
  .passthrough();
export type GraphEdge = z.infer<typeof graphEdgeSchema>;

const wiringSchema = z
  .object({
    meta: z
      .object({
        version: z.number().optional(),
        nodeCount: z.number().optional(),
        edgeCount: z.number().optional(),
        languages: z.array(z.string()).optional(),
        scopes: z.array(z.unknown()).optional(),
      })
      .passthrough()
      .optional(),
    nodes: z.array(graphNodeSchema),
    edges: z.array(graphEdgeSchema),
  })
  .passthrough();
export type WiringMeta = NonNullable<z.infer<typeof wiringSchema>["meta"]>;

export interface GraphSnapshot {
  nodes: Map<string, GraphNode>;
  edges: GraphEdge[];
  stamp: string;
  meta?: WiringMeta;
}

export function sha256Stamp(bytes: Buffer | string): string {
  return createHash("sha256").update(bytes).digest("hex").slice(0, 16);
}

export function parseWiring(raw: string | Buffer, stamp: string): GraphSnapshot {
  const parsedJson: unknown = JSON.parse(raw.toString());
  const result = wiringSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new Error(`Invalid wiring.json: ${result.error.issues[0]?.message ?? "shape mismatch"}`);
  }
  const nodes = new Map<string, GraphNode>();
  for (const node of result.data.nodes) {
    if (nodes.has(node.id)) throw new Error(`Duplicate node id in wiring.json: ${node.id}`);
    nodes.set(node.id, node);
  }
  return { nodes, edges: result.data.edges, stamp, meta: result.data.meta };
}

export interface SpanRange {
  start: number;
  end: number;
}

export function parseSpan(span: string): SpanRange | null {
  const match = /^L(\d+)-L?(\d+)$/.exec(span);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  return { start, end };
}

export function findGraphFile(root: string): string | null {
  for (const candidate of GRAPH_FILE_CANDIDATES) {
    const file = path.join(root, candidate);
    try {
      if (fs.statSync(file).isFile()) return file;
    } catch {
      // try the next location
    }
  }
  return null;
}

export const FLOW_RELATIONS = ["calls", "references"] as const;
export type FlowRelation = (typeof FLOW_RELATIONS)[number];

export interface SnapshotNeighbor {
  node: GraphNode;
  relation: FlowRelation;
  direction: "in" | "out";
}

export interface NeighborOptions {
  direction?: "in" | "out" | "both";
  relations?: readonly FlowRelation[];
}

/** Flow neighbors of a node from snapshot edges; contains/imports/extends/implements are excluded. */
export function neighbors(snapshot: GraphSnapshot, nodeId: string, options: NeighborOptions = {}): SnapshotNeighbor[] {
  const direction = options.direction ?? "both";
  const relations = new Set<FlowRelation>(options.relations ?? FLOW_RELATIONS);
  const seen = new Set<string>();
  const result: SnapshotNeighbor[] = [];
  for (const edge of snapshot.edges) {
    if (!relations.has(edge.relation as FlowRelation)) continue;
    const relation = edge.relation as FlowRelation;
    let otherId: string | null = null;
    let edgeDirection: "in" | "out" | null = null;
    if (edge.source === nodeId && (direction === "out" || direction === "both")) {
      otherId = edge.target;
      edgeDirection = "out";
    } else if (edge.target === nodeId && (direction === "in" || direction === "both")) {
      otherId = edge.source;
      edgeDirection = "in";
    }
    if (!otherId || !edgeDirection) continue;
    const key = `${edgeDirection}:${relation}:${otherId}`;
    if (seen.has(key)) continue;
    const node = snapshot.nodes.get(otherId);
    if (!node) continue;
    seen.add(key);
    result.push({ node, relation, direction: edgeDirection });
  }
  return result;
}

/**
 * Graph-authoritative relation between two consecutive stops (V6 priority):
 * calls prev→cur, calls cur→prev, references prev→cur, references cur→prev; else null.
 */
export function directRelation(snapshot: GraphSnapshot, previousId: string, currentId: string): Relation | null {
  const has = (source: string, target: string, relation: FlowRelation): boolean =>
    snapshot.edges.some((edge) => edge.source === source && edge.target === target && edge.relation === relation);
  if (has(previousId, currentId, "calls")) return "calls";
  if (has(currentId, previousId, "calls")) return "called_by";
  if (has(previousId, currentId, "references")) return "references";
  if (has(currentId, previousId, "references")) return "referenced_by";
  return null;
}