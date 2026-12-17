import fs from "node:fs";
import path from "node:path";
import type { GraphNode, GraphSnapshot, SnapshotNeighbor } from "../trail/graph";
import { neighbors, parseSpan } from "../trail/graph";
import type { TrailAskHit, TrailAskResult, TrailMap } from "../trail/TrailAdapter";
import type { Tour } from "../shared/schema";
import { discoverEntryPoints } from "../trail/entryPoints";

export const PROPOSAL_CONTEXT_BUDGET = 24_000;
export const TOUR_SLICE_BUDGET = 32_000;
export const ASK_CONTEXT_BUDGET = 16_000;
export const TEACH_BACK_CONTEXT_BUDGET = 14_000;
export const FILE_TOUR_CONTEXT_BUDGET = 32_000;
export const GLOSSARY_CONTEXT_BUDGET = 16_000;

export function compactNodeLine(node: GraphNode): string {
  const signature = (node.signature ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  return `${node.id} | ${node.kind} | ${node.name} | ${node.path}:${node.span} | ${signature}`;
}

const MODEL_NAME = /(model|entity|schema|store|database|db|table|record)/i;
const MODEL_PATH = /(^|[\/._-])(models?|entities|entity|schema|store|db|database|types?)([\/._-]|$)/i;
const MODEL_KINDS = new Set(["interface", "type", "class", "struct", "enum"]);

export function isModelish(node: GraphNode): boolean {
  if (!MODEL_KINDS.has(node.kind)) return false;
  return MODEL_NAME.test(node.name) || MODEL_PATH.test(node.path) || /(^|\/)(models?|entities|schema)\//i.test(node.path);
}

function flowDegree(snapshot: GraphSnapshot): Map<string, number> {
  const degree = new Map<string, number>();
  for (const edge of snapshot.edges) {
    if (edge.relation !== "calls" && edge.relation !== "references") continue;
    degree.set(edge.source, (degree.get(edge.source) ?? 0) + 1);
    degree.set(edge.target, (degree.get(edge.target) ?? 0) + 1);
  }
  return degree;
}

function byDegreeThenId(degree: Map<string, number>) {
  return (a: GraphNode, b: GraphNode): number => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0) || a.id.localeCompare(b.id);
}

function askHitNode(snapshot: GraphSnapshot, hit: TrailAskHit): GraphNode | null {
  const match = /^(.*):(L\d+-L?\d+)$/.exec(hit.pointer);
  if (!match) return null;
  for (const node of snapshot.nodes.values()) {
    if (node.path === match[1] && node.span === match[2]) return node;
  }
  return null;
}

export interface MappedAskHit {
  node: GraphNode;
  hit: TrailAskHit;
  degree: number;
}

/** Resolve `trail ask` pointers to graph nodes; isolated hits (degree 0) go last. */
export function mapAskHits(snapshot: GraphSnapshot, askResult?: TrailAskResult): MappedAskHit[] {
  if (!askResult) return [];
  const degree = flowDegree(snapshot);
  const mapped: MappedAskHit[] = [];
  const seen = new Set<string>();
  for (const hit of askResult.hits) {
    const node = askHitNode(snapshot, hit);
    if (!node || seen.has(node.id)) continue;
    seen.add(node.id);
    mapped.push({ node, hit, degree: degree.get(node.id) ?? 0 });
  }
  return mapped.sort((a, b) => {
    const aIsolated = a.degree === 0 ? 1 : 0;
    const bIsolated = b.degree === 0 ? 1 : 0;
    if (aIsolated !== bIsolated) return aIsolated - bIsolated;
    return b.degree - a.degree || a.node.id.localeCompare(b.node.id);
  });
}

function clampContext(text: string, budget: number): string {
  if (text.length <= budget) return text;
  return `${text.slice(0, budget - 20)}\n…(truncated)\n`;
}

export function trimTrailMap(map: TrailMap | undefined): string {
  if (!map) return "Map unavailable.";
  const trimmed = {
    totals: map.totals,
    scopes: (map.scopes ?? []).map((scope) => ({
      scope: scope.scope,
      dirs: (scope.dirs ?? []).slice(0, 8).map((dir) => ({
        path: dir.path,
        files: dir.files,
        symbols: dir.symbols,
        hubs: (dir.hubs ?? []).slice(0, 3).map((hub) => hub.name),
      })),
    })),
    hotspots: (map.hotspots ?? []).slice(0, 15),
  };
  const text = JSON.stringify(trimmed);
  return text.length > 4000 ? `${text.slice(0, 4000)}…` : text;
}

export interface ProposalContextInput {
  root: string;
  snapshot: GraphSnapshot;
  map?: TrailMap;
  askResult?: TrailAskResult;
  goal?: string;
}

export function buildProposalContext(input: ProposalContextInput): string {
  const { root, snapshot, map, askResult, goal } = input;
  const degree = flowDegree(snapshot);
  const nodes = [...snapshot.nodes.values()];
  const entryPoints = discoverEntryPoints({ root, snapshot, limit: 20 });
  const models = nodes.filter(isModelish).sort(byDegreeThenId(degree)).slice(0, 40);
  const hubs = [...nodes].sort(byDegreeThenId(degree)).slice(0, 30);
  const seeds = mapAskHits(snapshot, askResult).slice(0, 12);

  const parts: string[] = [];
  const languages = snapshot.meta?.languages?.length ? `, languages: ${snapshot.meta.languages.join(", ")}` : "";
  parts.push(`Repository: ${path.basename(root) || root}\nGraph: ${snapshot.nodes.size} nodes, ${snapshot.edges.length} edges${languages}`);
  parts.push(`## Map (scopes/dirs/hubs)\n${trimTrailMap(map)}`);
  const entryLines = entryPoints.length
    ? entryPoints.map((entry) => `${entry.nodeId} | ${entry.kind} | ${entry.name} | ${entry.path}:${entry.span} | ${entry.reason} | score=${entry.score}`).join("\n")
    : "None found.";
  parts.push(`## Entry-point chapters\n${entryLines}`);
  parts.push(`## Model-ish nodes\n${models.length ? models.map(compactNodeLine).join("\n") : "None found."}`);
  parts.push(`## Hubs\n${hubs.length ? hubs.map(compactNodeLine).join("\n") : "None found."}`);
  if (goal || seeds.length > 0) {
    const seedLines = seeds.length
      ? seeds.map((seed) => `${seed.node.id} | ${seed.node.kind} | ${seed.node.span} | degree=${seed.degree}`).join("\n")
      : "No seed hits.";
    parts.push(`## Seed hits${goal ? ` for goal "${goal}"` : ""}\n${seedLines}`);
  }
  return clampContext(parts.join("\n\n"), PROPOSAL_CONTEXT_BUDGET);
}

export function readExcerptBySpan(root: string, relativePath: string, span: string, maxLines: number): string {
  const parsed = parseSpan(span);
  if (!parsed) return "";
  let lines: string[];
  try {
    lines = fs.readFileSync(path.join(root, relativePath), "utf8").split("\n");
  } catch {
    return "";
  }
  const start = Math.max(1, parsed.start);
  const end = Math.min(parsed.end, lines.length);
  if (start > end) return "";
  const limited = lines.slice(start - 1, Math.min(end, start - 1 + maxLines));
  let text = limited.join("\n");
  if (end - start + 1 > maxLines) text += "\n…";
  return text;
}

export function readNodeExcerpt(root: string, node: GraphNode, maxLines: number): string {
  return readExcerptBySpan(root, node.path, node.span, maxLines);
}

function adjacency(snapshot: GraphSnapshot): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (from: string, to: string) => {
    const list = map.get(from);
    if (list) {
      if (!list.includes(to)) list.push(to);
    } else {
      map.set(from, [to]);
    }
  };
  for (const edge of snapshot.edges) {
    if (edge.relation !== "calls" && edge.relation !== "references") continue;
    add(edge.source, edge.target);
    add(edge.target, edge.source);
  }
  return map;
}

export interface TourSliceInput {
  root: string;
  snapshot: GraphSnapshot;
  seedNodeId: string;
}

export interface TourSliceResult {
  text: string;
  offeredNodeIds: string[];
}

export function buildTourSlice(input: TourSliceInput): TourSliceResult {
  const { root, snapshot, seedNodeId } = input;
  if (!snapshot.nodes.has(seedNodeId)) {
    throw new Error(`Seed node not found in graph: ${seedNodeId}`);
  }
  const graphAdj = adjacency(snapshot);
  const distance = new Map<string, number>([[seedNodeId, 0]]);
  let frontier = [seedNodeId];
  for (let hop = 1; hop <= 3; hop++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighborId of graphAdj.get(id) ?? []) {
        if (distance.has(neighborId) || !snapshot.nodes.has(neighborId)) continue;
        distance.set(neighborId, hop);
        next.push(neighborId);
      }
    }
    frontier = next;
  }
  const degree = flowDegree(snapshot);
  const reached = [...distance.keys()]
    .map((id) => snapshot.nodes.get(id) as GraphNode)
    .sort((a, b) => (distance.get(a.id) ?? 0) - (distance.get(b.id) ?? 0) || byDegreeThenId(degree)(a, b))
    .slice(0, 200);
  const reachedIds = new Set(reached.map((node) => node.id));
  const modelNodes = [...snapshot.nodes.values()]
    .filter((node) => reachedIds.has(node.id) && isModelish(node))
    .sort(byDegreeThenId(degree))
    .slice(0, 20);

  const maxChars = TOUR_SLICE_BUDGET;
  let text = `Seed: ${seedNodeId}\nAllowed starting map (${reached.length} nodes):\n`;
  const offeredNodeIds: string[] = [];
  const listedIds = new Set<string>();
  const headerLimit = maxChars - 13_000;
  for (const node of reached) {
    const line = `${compactNodeLine(node)}\n`;
    if (text.length + line.length > headerLimit) break;
    text += line;
    offeredNodeIds.push(node.id);
    listedIds.add(node.id);
  }
  if (modelNodes.length > 0) {
    const modelHeader = "\nModel-ish nodes:\n";
    if (text.length + modelHeader.length < maxChars) text += modelHeader;
    for (const node of modelNodes) {
      if (listedIds.has(node.id)) continue;
      const line = `${compactNodeLine(node)}\n`;
      if (text.length + line.length > maxChars) break;
      text += line;
      offeredNodeIds.push(node.id);
      listedIds.add(node.id);
    }
  }
  const excerptNodes = [...reached]
    .filter((node) => node.kind !== "file")
    .slice(0, 12);
  let excerptsAdded = 0;
  for (const node of excerptNodes) {
    const code = readNodeExcerpt(root, node, 80);
    if (!code) continue;
    const block = `\n### ${node.id} (${node.span})\n\`\`\`\n${code}\n\`\`\`\n`;
    if (text.length + block.length > maxChars) break;
    if (excerptsAdded === 0) text += "\n## Source excerpts\n";
    text += block;
    excerptsAdded++;
  }
  return { text: clampContext(text, maxChars), offeredNodeIds };
}

export interface FileTourContextInput {
  root: string;
  snapshot: GraphSnapshot;
  filePath: string;
}

/** Symbol nodes that belong to one repo-relative file, ordered by source position. */
export function fileTourNodes(snapshot: GraphSnapshot, filePath: string): GraphNode[] {
  return [...snapshot.nodes.values()]
    .filter((node) => node.path === filePath && node.kind !== "file")
    .sort((a, b) => {
      const startA = parseSpan(a.span)?.start ?? 0;
      const startB = parseSpan(b.span)?.start ?? 0;
      const endA = parseSpan(a.span)?.end ?? 0;
      const endB = parseSpan(b.span)?.end ?? 0;
      return startA - startB || endA - endB || a.id.localeCompare(b.id);
    });
}

export function buildFileTourContext(input: FileTourContextInput): string {
  const { root, snapshot, filePath } = input;
  const nodes = fileTourNodes(snapshot, filePath);
  const ids = new Set(nodes.map((node) => node.id));
  const relations = snapshot.edges
    .filter(
      (edge) =>
        (edge.relation === "calls" || edge.relation === "references") && ids.has(edge.source) && ids.has(edge.target),
    )
    .slice(0, 120)
    .map((edge) => `${edge.source} -> ${edge.target} | ${edge.relation}`);
  const maxChars = FILE_TOUR_CONTEXT_BUDGET;
  const head = [
    `Repository: ${path.basename(root) || root}
File: ${filePath} (${nodes.length} symbols in the graph)`,
    `## Nodes in this file\n${nodes.slice(0, 120).map(compactNodeLine).join("\n") || "None found."}`,
    `## Relations inside this file\n${relations.length ? relations.join("\n") : "None found."}`,
  ].join("\n\n");
  let text = head;
  let source = "";
  try {
    source = fs.readFileSync(path.join(root, filePath), "utf8");
  } catch {
    source = "";
  }
  const header = "\n\n## Source\n```\n";
  const footer = "\n```";
  if (source) {
    const numbered = source
      .replace(/\r/g, "")
      .split("\n")
      .map((line, index) => `${index + 1}: ${line}`)
      .join("\n");
    const available = maxChars - text.length - header.length - footer.length;
    if (available > 100) {
      const clipped = numbered.length > available ? `${numbered.slice(0, available - 20)}\n…(truncated)` : numbered;
      text += `${header}${clipped}${footer}`;
    }
  }
  return clampContext(text, maxChars);
}

export interface AskHistoryTurn {
  role: "you" | "guide";
  text: string;
}

export interface AskContextInput {
  root: string;
  snapshot: GraphSnapshot;
  tour: Tour;
  stopIndex: number;
  question: string;
  /** Previous exchanges on this stop, used when the backend cannot resume a session. */
  history?: AskHistoryTurn[];
}

export function buildAskContext(input: AskContextInput): string {
  const { root, snapshot, tour, stopIndex, question } = input;
  const stop = tour.stops[stopIndex];
  if (!stop) throw new Error(`Stop index out of range: ${stopIndex}`);
  const node = snapshot.nodes.get(stop.nodeId);
  const stopLines = tour.stops
    .map((item) => `${item.order} | ${item.title} | ${item.nodeId} | ${item.name} | ${item.path}`)
    .join("\n");
  let neighborLines = "None";
  try {
    const list: SnapshotNeighbor[] = neighbors(snapshot, stop.nodeId, { direction: "both" });
    if (list.length > 0) {
      neighborLines = list
        .slice(0, 20)
        .map((item) => `${item.direction} | ${item.relation} | ${item.node.id} | ${item.node.path}:${item.node.span}`)
        .join("\n");
    }
  } catch {
    neighborLines = "None";
  }
  const relation = stop.relationFromPrevious ?? "none";
  const head = [
    `Tour: ${tour.title}`,
    `Goal: ${tour.goal}`,
    `Stops:\n${stopLines}`,
    `Current stop:\norder: ${stop.order}\ntitle: ${stop.title}\nnodeId: ${stop.nodeId}\nname: ${stop.name}\nkind: ${stop.kind}\npath: ${stop.path}\nspan: ${stop.span}\nwhy: ${stop.why}\nrelation from previous: ${relation}${stop.jumpNote ? `\njump note: ${stop.jumpNote}` : ""}`,
    `Neighbors:\n${neighborLines}`,
  ].join("\n\n");
  const historyTurns = (input.history ?? [])
    .filter((turn) => turn.text.trim().length > 0)
    .slice(-6);
  let historyBlock = "";
  if (historyTurns.length > 0) {
    const lines = historyTurns.map(
      (turn) => `${turn.role === "you" ? "Student" : "Guide"}: ${turn.text.trim().slice(0, 1200)}`,
    );
    historyBlock = `\n\nPrevious exchange on this stop:\n${lines.join("\n").slice(0, 4000)}`;
  }
  const questionLine = `${historyBlock}\n\nStudent question: ${question}`;
  const excerptHeader = `\n\nSource excerpt (${stop.path}:${stop.span}):\n\`\`\`\n`;
  const excerpt = node ? readNodeExcerpt(root, node, 160) : readExcerptBySpan(root, stop.path, stop.span, 160);
  const fixedLength = head.length + questionLine.length + excerptHeader.length + 5;
  const available = Math.max(0, ASK_CONTEXT_BUDGET - fixedLength);
  let excerptText = excerpt;
  if (excerptText.length > available) {
    excerptText = `${excerptText.slice(0, Math.max(0, available - 4))}…`;
  }
  let result = `${head}${excerptHeader}${excerptText}\n\`\`\`${questionLine}`;
  if (result.length > ASK_CONTEXT_BUDGET) {
    result = `${result.slice(0, ASK_CONTEXT_BUDGET - questionLine.length - 30)}…${questionLine}`;
  }
  return clampContext(result, ASK_CONTEXT_BUDGET);
}

export interface TeachBackContextInput {
  root: string;
  tour: Tour;
  response: string;
}

export function buildTeachBackContext(input: TeachBackContextInput): string {
  const { root, tour, response } = input;
  const responseText = response.trim().slice(0, 4000);
  const stopLines = tour.stops
    .map((item) => {
      const relation = item.relationFromPrevious ?? "start";
      const jump = item.jumpNote ? ` | jump: ${item.jumpNote}` : "";
      return `${item.order} | ${item.title} | ${item.name} (${item.kind}) | ${item.path}:${item.span} | relation: ${relation}${jump} | why: ${item.why}`;
    })
    .join("\n");
  const head = [`Tour: ${tour.title}`, `Goal: ${tour.goal}`, `Stops:\n${stopLines}`].join("\n\n");
  const responseBlock = `Student explanation:\n${responseText}`;
  const excerptHeader = `\n\nSource excerpts:`;
  const budgetLeft = TEACH_BACK_CONTEXT_BUDGET - head.length - responseBlock.length - excerptHeader.length - 40;
  let excerpts = "";
  if (budgetLeft > 200) {
    for (const stop of tour.stops) {
      const code = readExcerptBySpan(root, stop.path, stop.span, 20);
      if (!code) continue;
      const block = `\n### Stop ${stop.order + 1}: ${stop.name} (${stop.path}:${stop.span})\n\`\`\`\n${code}\n\`\`\``;
      if (excerpts.length + block.length > budgetLeft) break;
      excerpts += block;
    }
  }
  return clampContext(`${head}${excerpts ? `${excerptHeader}${excerpts}` : ""}\n\n${responseBlock}`, TEACH_BACK_CONTEXT_BUDGET);
}

function numberedExcerptBySpan(root: string, relativePath: string, span: string, maxLines: number): string {
  const parsed = parseSpan(span);
  if (!parsed) return "";
  let lines: string[];
  try {
    lines = fs.readFileSync(path.join(root, relativePath), "utf8").replace(/\r/g, "").split("\n");
  } catch {
    return "";
  }
  const start = Math.max(1, parsed.start);
  const end = Math.min(parsed.end, lines.length, start + maxLines - 1);
  if (start > end) return "";
  const numbered: string[] = [];
  for (let lineNumber = start; lineNumber <= end; lineNumber++) {
    numbered.push(`${lineNumber}: ${lines[lineNumber - 1] ?? ""}`);
  }
  if (parsed.end > end) numbered.push("…");
  return numbered.join("\n");
}

export interface GlossaryContextInput {
  root: string;
  tour: Tour;
}

export function buildGlossaryContext(input: GlossaryContextInput): string {
  const { root, tour } = input;
  const stopLines = tour.stops
    .map((item) => {
      const relation = item.relationFromPrevious ?? "start";
      const jump = item.jumpNote ? ` | jump: ${item.jumpNote}` : "";
      return `${item.order} | ${item.title} | ${item.name} (${item.kind}) | ${item.path}:${item.span} | relation: ${relation}${jump} | why: ${item.why}`;
    })
    .join("\n");
  const head = [`Tour: ${tour.title}`, `Goal: ${tour.goal}`, `Stops:\n${stopLines}`].join("\n\n");
  const excerptsHeader = "\n\nNumbered source excerpts (path:line anchors must point inside these):";
  const budget = GLOSSARY_CONTEXT_BUDGET - head.length - excerptsHeader.length - 30;
  let excerpts = "";
  if (budget > 200) {
    for (const stop of tour.stops) {
      const code = numberedExcerptBySpan(root, stop.path, stop.span, 25);
      if (!code) continue;
      const block = `\n### Stop ${stop.order + 1}: ${stop.name} (${stop.path}:${stop.span})\n\`\`\`\n${code}\n\`\`\``;
      if (excerpts.length + block.length > budget) break;
      excerpts += block;
    }
  }
  return clampContext(`${head}${excerpts ? `${excerptsHeader}${excerpts}` : ""}`, GLOSSARY_CONTEXT_BUDGET);
}
