import fs from "node:fs";
import path from "node:path";
import type { GraphNode, GraphSnapshot } from "./graph";
import { parseSpan } from "./graph";

export const ENTRY_POINT_DEFAULT_LIMIT = 8;

const SOURCE_SCAN_LIMIT = 120;
const SOURCE_MAX_LINES = 80;
const SOURCE_LEAD_LINES = 5;
const REACH_LIMIT = 200;
const REACH_DEPTH = 4;

const ENTRY_KINDS = new Set(["function", "method", "class", "struct"]);

const TEST_PATH = /(^|\/)(__tests__|__mocks__|tests?|specs?|fixtures?|e2e|stories)(\/|$)|\.(test|spec|stories|e2e)\.[^/]+$/i;
const IGNORED_PATH = /(^|\/)(dist|build|out|coverage|node_modules|vendor|generated|migrations?)\//i;
const CONFIG_PATH =
  /(^|\/)[^/]+\.config\.[^/]+$|(^|\/)(vite|webpack|rollup|esbuild|babel|jest|vitest|playwright|eslint|prettier|tailwind|postcss)\.[^/]+$|\.d\.ts$|(^|\/)package\.json$/i;

interface HintRule {
  reason: string;
  score: number;
  pattern: RegExp;
}

const HINTS: HintRule[] = [
  { reason: "Route or controller", score: 32, pattern: /(^|[\/._\-\s])(routes?|controllers?|endpoints?|api)([\/._\-\s]|$)/i },
  { reason: "Handler", score: 30, pattern: /(^|[\/._\-\s])(handlers?|webhooks?|listeners?|lambda)([\/._\-\s]|$)/i },
  { reason: "Background job", score: 28, pattern: /(^|[\/._\-\s])(workers?|jobs?|cron|tasks?|queues?)([\/._\-\s]|$)/i },
  { reason: "CLI or command", score: 28, pattern: /(^|[\/._\-\s])(cli|bin|commands?|scripts?|main)([\/._\-\s]|$)/i },
  { reason: "UI entry", score: 26, pattern: /(^|[\/._\-\s])(pages?|screens?|views?|app)([\/._\-\s]|$)/i },
  { reason: "Startup entry", score: 26, pattern: /(^|[\/._\-\s])(server|index|entry|bootstrap)([\/._\-\s]|$)/i },
];

interface SourceRule {
  reason: string;
  score: number;
  pattern: RegExp;
}

const SOURCE_RULES: SourceRule[] = [
  {
    reason: "App entry",
    score: 74,
    pattern: /\b(?:registerRootComponent|registerHeadlessTask)\s*\(|AppRegistry\.registerComponent\s*\(/,
  },
  {
    reason: "UI root",
    score: 72,
    pattern: /\bcreateRoot\s*\(|\bReactDOM\.(?:createRoot|render|hydrate)\s*\(|@main\b|\bcreateApp\s*\(|\bapp\.mount\s*\(/,
  },
  {
    reason: "CLI entry point",
    score: 70,
    pattern: /if\s+__name__\s*==\s*['"]__main__['"]/,
  },
  {
    reason: "Scheduled or event handler",
    score: 68,
    pattern: /@(?:Cron|Interval|Timeout|Scheduled|EventPattern|MessagePattern|EventHandler|OnEvent)\b/,
  },
  {
    reason: "HTTP route",
    score: 66,
    pattern:
      /@(?:Controller|Get|Post|Put|Patch|Delete|Route|RequestMapping|GetMapping|PostMapping|PutMapping|PatchMapping|DeleteMapping)\b|\b(?:app|router|server)\.(?:get|post|put|patch|delete|all|route)\s*\(|@(?:app|router|bp)\.(?:route|get|post|put|patch|delete)\s*\(|\bexport\s+(?:async\s+)?(?:function|const)\s+(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\b/,
  },
  {
    reason: "Request handler",
    score: 64,
    pattern:
      /\bexports\.handler\b|\bexport\s+(?:async\s+)?(?:const|function)\s+handler\b|\bfunction\s+handler\s*\(|\b(?:lambdaHandler|handleRequest|handleEvent|onRequest|onEvent)\b/,
  },
  {
    reason: "Main entry point",
    score: 60,
    pattern: /\b(?:func|fn)\s+main\s*\(|\bstatic\s+void\s+main\s*\(|\bexport\s+(?:async\s+)?function\s+main\b|\b(?:async\s+)?function\s+main\s*\(/,
  },
  {
    reason: "CLI entry point",
    score: 58,
    pattern: /@(?:click\.)?command\b|\bprocess\.argv\b/,
  },
];

export interface EntryPoint {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  reason: string;
  score: number;
}

export interface EntryPointDiscoveryInput {
  root: string;
  snapshot: GraphSnapshot;
  limit?: number;
}

function tokenizedNode(node: GraphNode): string {
  const camelSplit = node.name.replace(/([a-z0-9])([A-Z])/g, "$1-$2");
  return `${camelSplit} ${node.path}`.toLowerCase();
}

function hintFor(node: GraphNode): HintRule | null {
  const lowerPath = node.path.toLowerCase();
  if (/(^|\/)(app|pages|routes|screens)\//.test(lowerPath)) {
    return { reason: "UI route", score: 38, pattern: /(?:)/ };
  }
  const base = lowerPath.split("/").pop()?.replace(/\.[^.]+$/, "") ?? "";
  if (base === "ui" || base === "root") {
    return { reason: "UI entry", score: 28, pattern: /(?:)/ };
  }
  const text = tokenizedNode(node);
  for (const hint of HINTS) {
    if (hint.pattern.test(text)) return hint;
  }
  return null;
}

function isCandidateNode(node: GraphNode): boolean {
  if (!ENTRY_KINDS.has(node.kind)) return false;
  if (TEST_PATH.test(node.path) || IGNORED_PATH.test(node.path) || CONFIG_PATH.test(node.path)) return false;
  return true;
}

function bestSourceSignal(source: string): SourceRule | null {
  if (!source) return null;
  let best: SourceRule | null = null;
  for (const rule of SOURCE_RULES) {
    if (!rule.pattern.test(source)) continue;
    if (!best || rule.score > best.score) best = rule;
  }
  return best;
}

function readSourceWindow(root: string, node: GraphNode, cache: Map<string, string[] | null>): string {
  const parsed = parseSpan(node.span);
  if (!parsed) return "";
  let lines = cache.get(node.path);
  if (lines === undefined) {
    try {
      lines = fs.readFileSync(path.join(root, node.path), "utf8").split("\n");
    } catch {
      lines = null;
    }
    cache.set(node.path, lines);
  }
  if (!lines) return "";
  const startIndex = Math.max(0, parsed.start - 1 - SOURCE_LEAD_LINES);
  const endIndex = Math.min(lines.length, parsed.start - 1 + SOURCE_MAX_LINES);
  return lines.slice(startIndex, endIndex).join("\n");
}

function flowAdjacency(snapshot: GraphSnapshot): Map<string, string[]> {
  const adjacency = new Map<string, string[]>();
  for (const edge of snapshot.edges) {
    if (edge.relation !== "calls" && edge.relation !== "references") continue;
    const list = adjacency.get(edge.source);
    if (list) {
      if (!list.includes(edge.target)) list.push(edge.target);
    } else {
      adjacency.set(edge.source, [edge.target]);
    }
  }
  return adjacency;
}

function incomingCallCounts(snapshot: GraphSnapshot): Map<string, number> {
  const incoming = new Map<string, number>();
  for (const edge of snapshot.edges) {
    if (edge.relation !== "calls") continue;
    incoming.set(edge.target, (incoming.get(edge.target) ?? 0) + 1);
  }
  return incoming;
}

function reachCount(adjacency: Map<string, string[]>, startId: string): number {
  const seen = new Set<string>([startId]);
  let frontier = [startId];
  for (let depth = 0; depth < REACH_DEPTH; depth++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const target of adjacency.get(id) ?? []) {
        if (seen.has(target) || seen.size >= REACH_LIMIT) continue;
        seen.add(target);
        next.push(target);
      }
      if (seen.size >= REACH_LIMIT) break;
    }
    frontier = next;
    if (frontier.length === 0 || seen.size >= REACH_LIMIT) break;
  }
  return seen.size - 1;
}

function fallbackReason(hint: HintRule | null, signal: SourceRule | null, exported: boolean, inCalls: number): string {
  if (signal) return signal.reason;
  if (hint) return hint.reason;
  if (exported && inCalls === 0) return "Exported symbol with no internal callers";
  if (exported) return "Exported symbol";
  return "Symbol entry candidate";
}

/**
 * Deterministic entry-point chapters discovered from the Trail graph plus bounded source windows.
 * No agent call and no network: same inputs produce the same ordered list.
 */
export function discoverEntryPoints(input: EntryPointDiscoveryInput): EntryPoint[] {
  const { root, snapshot } = input;
  const limit = input.limit ?? ENTRY_POINT_DEFAULT_LIMIT;
  if (limit <= 0) return [];

  const incoming = incomingCallCounts(snapshot);
  const adjacency = flowAdjacency(snapshot);
  const candidates = [...snapshot.nodes.values()]
    .filter(isCandidateNode)
    .map((node) => {
      const hint = hintFor(node);
      const exported = node.exported === true;
      const inCalls = incoming.get(node.id) ?? 0;
      const preScore = (hint?.score ?? 0) + (inCalls === 0 ? 10 : 0) + (exported ? 5 : 0);
      return { node, hint, exported, inCalls, preScore };
    })
    .sort(
      (a, b) =>
        b.preScore - a.preScore ||
        a.node.path.localeCompare(b.node.path) ||
        a.node.id.localeCompare(b.node.id),
    )
    .slice(0, SOURCE_SCAN_LIMIT);

  const fileCache = new Map<string, string[] | null>();
  const scored = candidates.map((candidate) => {
    const source = readSourceWindow(root, candidate.node, fileCache);
    const signal = bestSourceSignal(source);
    const reach = reachCount(adjacency, candidate.node.id);
    const score =
      (signal?.score ?? 0) +
      (candidate.hint?.score ?? 0) +
      (candidate.inCalls === 0 ? 10 : 0) +
      (candidate.exported ? 5 : 0) +
      Math.min(reach, 25);
    const reason = fallbackReason(candidate.hint, signal, candidate.exported, candidate.inCalls);
    return { node: candidate.node, score, reach, reason };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.reach - a.reach ||
      a.node.path.localeCompare(b.node.path) ||
      a.node.id.localeCompare(b.node.id),
  );

  return scored.slice(0, limit).map(({ node, score, reason }) => ({
    nodeId: node.id,
    name: node.name,
    kind: node.kind,
    path: node.path,
    span: node.span,
    reason,
    score,
  }));
}
