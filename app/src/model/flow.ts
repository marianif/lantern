import type { WiringGraph, WiringNode } from '../types';
import { baseName, dirName } from './format';
import { isSupportPath, parseSpan, partIdForPath } from './support';

export const FLOW_MAX_STEPS = 8;
export const FLOW_MAX_PROPOSALS = 4;

export type FlowSource = 'proposal' | 'user';
export type FlowLens = 'map' | 'sequence' | 'data' | 'narrative';

export const FLOW_LENSES: Array<{ id: FlowLens; label: string }> = [
  { id: 'map', label: 'Map' },
  { id: 'sequence', label: 'Sequence' },
  { id: 'data', label: 'Data flow' },
  { id: 'narrative', label: 'Narrative' },
];

export interface LineRange {
  start: number;
  end: number;
}

export interface FlowStep {
  index: number;
  order: number;
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  range: LineRange | null;
  signature: string | null;
  partId: string;
  fileBase: string;
  relationFromPrevious: 'calls' | null;
  isLeaf: boolean;
  truncated: boolean;
}

export interface FlowProposal {
  id: string;
  title: string;
  goal: string;
  source: FlowSource;
  startNodeId: string;
  steps: FlowStep[];
  partIds: string[];
  graphStamp: string;
  provenance: 'derived';
  rule: string;
}

export interface FlowGraphContext {
  nodeById: Map<string, WiringNode>;
  outgoing: Map<string, string[]>;
  incoming: Map<string, string[]>;
}

export function formatLineRange(range: LineRange | null): string {
  if (!range) return 'span unavailable';
  return range.start === range.end ? `L${range.start}` : `L${range.start}–L${range.end}`;
}

export function stepSpanLabel(step: Pick<FlowStep, 'span' | 'range'>): string {
  return step.range ? formatLineRange(step.range) : step.span || 'span unavailable';
}

function nodeKey(node: WiringNode | undefined): string {
  if (!node) return '';
  return [node.name, node.path, node.span, node.kind, node.id].join('|');
}

function pathTieKey(ids: string[], nodeById: Map<string, WiringNode>): string {
  return ids.map((id) => nodeKey(nodeById.get(id))).join('\u0001');
}

function comparePathsByTie(a: string[], b: string[], nodeById: Map<string, WiringNode>): number {
  return pathTieKey(a, nodeById).localeCompare(pathTieKey(b, nodeById));
}

export function buildFlowGraphContext(graph: WiringGraph | null | undefined): FlowGraphContext | null {
  if (!graph || !Array.isArray(graph.nodes) || !Array.isArray(graph.edges)) return null;
  const nodeById = new Map<string, WiringNode>();
  for (const node of graph.nodes) {
    if (node && typeof node.id === 'string') nodeById.set(node.id, node);
  }
  const outgoingSets = new Map<string, Set<string>>();
  const incomingSets = new Map<string, Set<string>>();
  for (const edge of graph.edges) {
    if (!edge || edge.relation !== 'calls') continue;
    if (!nodeById.has(edge.source) || !nodeById.has(edge.target)) continue;
    if (edge.source === edge.target) continue;
    if (!outgoingSets.has(edge.source)) outgoingSets.set(edge.source, new Set());
    outgoingSets.get(edge.source)!.add(edge.target);
    if (!incomingSets.has(edge.target)) incomingSets.set(edge.target, new Set());
    incomingSets.get(edge.target)!.add(edge.source);
  }
  const sortIds = (ids: Iterable<string>) =>
    [...ids].sort((left, right) => nodeKey(nodeById.get(left)).localeCompare(nodeKey(nodeById.get(right))));
  const outgoing = new Map<string, string[]>();
  for (const [id, set] of outgoingSets) outgoing.set(id, sortIds(set));
  const incoming = new Map<string, string[]>();
  for (const [id, set] of incomingSets) incoming.set(id, sortIds(set));
  return { nodeById, outgoing, incoming };
}

function longestFromStart(startId: string, ctx: FlowGraphContext, maxSteps: number): string[] {
  if (!ctx.nodeById.has(startId)) return [];
  const seen = new Set<string>([startId]);
  const walk = (current: string, depth: number): string[] => {
    let best = [current];
    if (depth >= maxSteps) return best;
    const nextIds = ctx.outgoing.get(current) ?? [];
    for (const nextId of nextIds) {
      if (seen.has(nextId)) continue;
      seen.add(nextId);
      const tail = walk(nextId, depth + 1);
      seen.delete(nextId);
      const candidate = [current, ...tail];
      if (candidate.length > best.length) {
        best = candidate;
      } else if (candidate.length === best.length && comparePathsByTie(candidate, best, ctx.nodeById) < 0) {
        best = candidate;
      }
    }
    return best;
  };
  return walk(startId, 1);
}

function buildFlowFromIds(
  ids: string[],
  ctx: FlowGraphContext,
  options: { id: string; source: FlowSource; graphStamp: string },
): FlowProposal | null {
  if (ids.length === 0) return null;
  const steps: FlowStep[] = [];
  const partIds: string[] = [];
  for (let index = 0; index < ids.length; index += 1) {
    const node = ctx.nodeById.get(ids[index]);
    if (!node) return null;
    const partId = partIdForPath(node.path);
    if (!partIds.includes(partId)) partIds.push(partId);
    const outgoing = ctx.outgoing.get(node.id) ?? [];
    const isLast = index === ids.length - 1;
    steps.push({
      index,
      order: index + 1,
      nodeId: node.id,
      name: node.name,
      kind: node.kind,
      path: node.path,
      span: node.span || '',
      range: parseSpan(node.span),
      signature: node.signature ?? null,
      partId,
      fileBase: baseName(node.path),
      relationFromPrevious: index === 0 ? null : 'calls',
      isLeaf: isLast && outgoing.length === 0,
      truncated: isLast && outgoing.length > 0,
    });
  }
  const first = steps[0];
  const last = steps[steps.length - 1];
  const title = `Call path from ${first.name}`;
  const stepCountLabel = `${steps.length} ${steps.length === 1 ? 'step' : 'steps'}`;
  const partCountLabel = `${partIds.length} ${partIds.length === 1 ? 'part' : 'parts'}`;
  const leafNote = last.isLeaf
    ? 'ends at a node with no resolved outgoing calls'
    : last.truncated
      ? `stops at the ${FLOW_MAX_STEPS}-step depth limit`
      : 'resolved calls path';
  const goal = `Resolved calls path: ${first.path} ${stepSpanLabel(first)} → ${last.name}. ${stepCountLabel} across ${partCountLabel}; ${leafNote}.`;
  return {
    id: options.id,
    title,
    goal,
    source: options.source,
    startNodeId: first.nodeId,
    steps,
    partIds,
    graphStamp: options.graphStamp,
    provenance: 'derived',
    rule: `longest simple resolved calls path (max ${FLOW_MAX_STEPS} steps)`,
  };
}

export function deriveFlowProposals(
  graph: WiringGraph | null | undefined,
  graphStamp: string,
  maxSteps = FLOW_MAX_STEPS,
  maxProposals = FLOW_MAX_PROPOSALS,
): FlowProposal[] {
  const ctx = buildFlowGraphContext(graph);
  if (!ctx) return [];
  const candidates: Array<{ startId: string; ids: string[] }> = [];
  for (const node of ctx.nodeById.values()) {
    if (node.kind !== 'function' && node.kind !== 'method') continue;
    if (!node.path || isSupportPath(node.path)) continue;
    const nonSupportCallers = (ctx.incoming.get(node.id) ?? []).filter((callerId) => {
      const caller = ctx.nodeById.get(callerId);
      return caller ? !isSupportPath(caller.path) : false;
    });
    if (nonSupportCallers.length > 0) continue;
    if ((ctx.outgoing.get(node.id)?.length ?? 0) === 0) continue;
    const ids = longestFromStart(node.id, ctx, maxSteps);
    if (ids.length >= 2) candidates.push({ startId: node.id, ids });
  }
  candidates.sort((a, b) => {
    if (b.ids.length !== a.ids.length) return b.ids.length - a.ids.length;
    return comparePathsByTie(a.ids, b.ids, ctx.nodeById);
  });

  const bestByPart = new Map<string, { startId: string; ids: string[] }>();
  for (const candidate of candidates) {
    const startPath = ctx.nodeById.get(candidate.startId)?.path ?? '';
    const partId = partIdForPath(startPath);
    if (!bestByPart.has(partId)) bestByPart.set(partId, candidate);
  }
  const selected: Array<{ startId: string; ids: string[] }> = [];
  const selectedStarts = new Set<string>();
  const partBest = [...bestByPart.values()].sort((a, b) => {
    if (b.ids.length !== a.ids.length) return b.ids.length - a.ids.length;
    return comparePathsByTie(a.ids, b.ids, ctx.nodeById);
  });
  for (const candidate of [...partBest, ...candidates]) {
    if (selected.length >= maxProposals) break;
    if (selectedStarts.has(candidate.startId)) continue;
    selected.push(candidate);
    selectedStarts.add(candidate.startId);
  }
  selected.sort((a, b) => {
    if (b.ids.length !== a.ids.length) return b.ids.length - a.ids.length;
    return comparePathsByTie(a.ids, b.ids, ctx.nodeById);
  });
  return selected
    .map((candidate) =>
      buildFlowFromIds(candidate.ids, ctx, {
        id: `flow:proposal:${candidate.startId}`,
        source: 'proposal',
        graphStamp,
      }),
    )
    .filter((flow): flow is FlowProposal => flow !== null);
}

export function deriveFlowFromNode(
  graph: WiringGraph | null | undefined,
  nodeId: string,
  graphStamp: string,
  maxSteps = FLOW_MAX_STEPS,
): FlowProposal | null {
  const ctx = buildFlowGraphContext(graph);
  if (!ctx || !ctx.nodeById.has(nodeId)) return null;
  const ids = longestFromStart(nodeId, ctx, maxSteps);
  if (ids.length === 0) return null;
  return buildFlowFromIds(ids, ctx, {
    id: `flow:user:${nodeId}`,
    source: 'user',
    graphStamp,
  });
}

export function findFlowById(flows: FlowProposal[], flowId: string | null | undefined): FlowProposal | null {
  if (!flowId) return null;
  return flows.find((flow) => flow.id === flowId) ?? null;
}

/* ---------- derived representations (same steps, no independent structure) ---------- */

export interface SequenceLifeline {
  id: string;
  label: string;
  detail: string;
}

export interface SequenceMessage {
  stepIndex: number;
  order: number;
  name: string;
  relation: 'calls';
  fromIndex: number;
  toIndex: number;
  direction: 'right' | 'left' | 'self';
  label: string;
}

export interface SequenceModel {
  lifelines: SequenceLifeline[];
  messages: SequenceMessage[];
  lifelineKind: 'file' | 'part';
}

export function buildSequenceModel(flow: FlowProposal, maxFileLifelines = 6): SequenceModel {
  const uniqueFiles: string[] = [];
  const uniqueParts: string[] = [];
  for (const step of flow.steps) {
    if (!uniqueFiles.includes(step.path)) uniqueFiles.push(step.path);
    if (!uniqueParts.includes(step.partId)) uniqueParts.push(step.partId);
  }
  const lifelineKind: 'file' | 'part' = uniqueFiles.length <= maxFileLifelines ? 'file' : 'part';
  const lifelines: SequenceLifeline[] =
    lifelineKind === 'file'
      ? uniqueFiles.map((filePath) => ({
          id: filePath,
          label: baseName(filePath),
          detail: dirName(filePath) || '(root)',
        }))
      : uniqueParts.map((partId) => ({ id: partId, label: partId, detail: 'part' }));
  const indexForStep = (step: FlowStep): number => {
    const key = lifelineKind === 'file' ? step.path : step.partId;
    return Math.max(0, lifelines.findIndex((lifeline) => lifeline.id === key));
  };
  const messages: SequenceMessage[] = [];
  for (let i = 1; i < flow.steps.length; i += 1) {
    const step = flow.steps[i];
    const fromIndex = indexForStep(flow.steps[i - 1]);
    const toIndex = indexForStep(step);
    const direction: SequenceMessage['direction'] =
      fromIndex === toIndex ? 'self' : toIndex > fromIndex ? 'right' : 'left';
    messages.push({
      stepIndex: i,
      order: step.order,
      name: step.name,
      relation: step.relationFromPrevious ?? 'calls',
      fromIndex,
      toIndex,
      direction,
      label: `${step.order}. ${step.name}() · calls`,
    });
  }
  return { lifelines, messages, lifelineKind };
}

export interface NarrativeParagraph {
  stepIndex: number;
  order: number;
  title: string;
  step: FlowStep;
  anchors: Array<{ label: string; path: string; span: string }>;
  sentences: string[];
  stale: boolean;
}

export function buildNarrative(flow: FlowProposal): NarrativeParagraph[] {
  return flow.steps.map((step, index) => {
    const prev = index > 0 ? flow.steps[index - 1] : null;
    const next = index < flow.steps.length - 1 ? flow.steps[index + 1] : null;
    const anchors: NarrativeParagraph['anchors'] = [
      { label: `${step.fileBase} ${stepSpanLabel(step)}`, path: step.path, span: stepSpanLabel(step) },
    ];
    const stale = step.range === null;
    if (stale) {
      return {
        stepIndex: index,
        order: step.order,
        title: `Stop ${step.order} · ${step.name}`,
        step,
        anchors,
        sentences: [],
        stale: true,
      };
    }
    const sentences: string[] = [
      `${step.name} is a ${step.kind} in ${step.path} at ${stepSpanLabel(step)}.`,
    ];
    if (prev) {
      sentences.push(`It is reached from ${prev.name} through a resolved calls edge.`);
      anchors.push({
        label: `${prev.fileBase} ${stepSpanLabel(prev)}`,
        path: prev.path,
        span: stepSpanLabel(prev),
      });
    }
    if (next) {
      sentences.push(
        `The resolved path continues to ${next.name} in ${next.path} at ${stepSpanLabel(next)}.`,
      );
      anchors.push({
        label: `${next.fileBase} ${stepSpanLabel(next)}`,
        path: next.path,
        span: stepSpanLabel(next),
      });
    } else if (step.truncated) {
      sentences.push(
        `The path stops at the ${flow.steps.length}-step limit; resolved calls continue from this node in the graph.`,
      );
    } else {
      sentences.push('No resolved outgoing call is recorded from this node in this snapshot.');
    }
    const dedupedAnchors = anchors.filter(
      (anchor, anchorIndex) =>
        anchors.findIndex((other) => other.path === anchor.path && other.span === anchor.span) === anchorIndex,
    );
    return {
      stepIndex: index,
      order: step.order,
      title: `Stop ${step.order} · ${step.name}`,
      step,
      anchors: dedupedAnchors,
      sentences,
      stale: false,
    };
  });
}

export interface HighlightResolution {
  startLine: number;
  endLine: number;
  clamped: boolean;
}

export function resolveHighlight(range: LineRange | null, lineCount: number): HighlightResolution | null {
  if (!range || lineCount <= 0) return null;
  if (range.start < 1 || range.end < range.start) return null;
  if (range.start > lineCount) return null;
  // Model rule: a file anchor may end at lineCount + 1 (trailing newline).
  if (range.end > lineCount + 1) return null;
  const endLine = Math.min(range.end, lineCount);
  return { startLine: range.start, endLine, clamped: range.end > lineCount };
}

export function narrativeSentenceCount(flow: FlowProposal): number {
  return buildNarrative(flow).reduce((sum, paragraph) => sum + paragraph.sentences.length, 0);
}

export function stepAnchorLabel(step: FlowStep): string {
  return `${step.fileBase} ${stepSpanLabel(step)}`;
}

export function pickFlowStartForFile(
  graph: WiringGraph | null | undefined,
  filePath: string,
  maxSteps = FLOW_MAX_STEPS,
): string | null {
  const ctx = buildFlowGraphContext(graph);
  if (!ctx) return null;
  const candidates = [...ctx.nodeById.values()].filter(
    (node) => node.path === filePath && (node.kind === 'function' || node.kind === 'method'),
  );
  if (candidates.length === 0) return null;
  let best: { id: string; len: number; root: boolean; out: number } | null = null;
  for (const node of candidates) {
    const len = longestFromStart(node.id, ctx, maxSteps).length;
    const out = (ctx.outgoing.get(node.id) ?? []).length;
    const nonSupportCallers = (ctx.incoming.get(node.id) ?? []).filter((callerId) => {
      const caller = ctx.nodeById.get(callerId);
      return caller ? !isSupportPath(caller.path) : false;
    }).length;
    const candidate = { id: node.id, len, root: nonSupportCallers === 0, out };
    const better =
      !best ||
      candidate.len > best.len ||
      (candidate.len === best.len && Number(candidate.root) > Number(best.root)) ||
      (candidate.len === best.len && candidate.root === best.root && candidate.out > best.out) ||
      (candidate.len === best.len &&
        candidate.root === best.root &&
        candidate.out === best.out &&
        nodeKey(node) < nodeKey(ctx.nodeById.get(best.id)));
    if (better) best = candidate;
  }
  return best?.id ?? null;
}
