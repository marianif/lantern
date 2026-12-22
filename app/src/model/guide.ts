import type { RepoFile } from '../types';
import type { ComponentBoundary, NodeConnections } from './component';
import type { FlowLens, FlowProposal, FlowStep } from './flow';
import { stepSpanLabel } from './flow';
import { parseSpan } from './support';
import type { EntryPoint, PartNode } from './territory';
import type { SystemArea } from './areas';

export interface GuideAnchor {
  path: string;
  startLine: number;
  endLine: number;
}

export interface GuideScope {
  key: string;
  label: string;
  context: string;
  anchors: GuideAnchor[];
}

const MAX_ANCHORS = 24;

function addAnchor(anchors: GuideAnchor[], path: string, spanOrRange: string | { start: number; end: number } | null): void {
  if (anchors.length >= MAX_ANCHORS) return;
  const range = typeof spanOrRange === 'string' ? parseSpan(spanOrRange) : spanOrRange;
  if (!range || range.start < 1 || range.end < range.start) return;
  const exists = anchors.some(
    (anchor) => anchor.path === path && anchor.startLine === range.start && anchor.endLine === range.end,
  );
  if (!exists) anchors.push({ path, startLine: range.start, endLine: range.end });
}

function excerptLines(text: string, startLine: number, endLine: number, maxLines = 50): string {
  const lines = text.split(/\r?\n/);
  const safeStart = Math.max(1, Math.min(startLine, lines.length || 1));
  const safeEnd = Math.max(safeStart, Math.min(endLine, lines.length));
  const truncated = safeEnd - safeStart + 1 > maxLines;
  const last = truncated ? safeStart + maxLines - 1 : safeEnd;
  const width = String(last).length;
  const out: string[] = [];
  for (let line = safeStart; line <= last; line += 1) {
    out.push(String(line).padStart(width, ' ') + ' | ' + (lines[line - 1] ?? ''));
  }
  if (truncated) out.push('… ' + (safeEnd - last) + ' more lines omitted');
  return out.join('\n');
}

export function buildComponentGuideScope(
  part: PartNode,
  boundary: ComponentBoundary | null,
  entryPoints: EntryPoint[],
): GuideScope {
  const anchors: GuideAnchor[] = [];
  for (const file of part.files.slice(0, 12)) addAnchor(anchors, file.path, file.span);
  for (const entry of entryPoints) addAnchor(anchors, entry.path, entry.span);
  const lines = [
    'Component part "' + part.id + '" in repository "' + part.name + '".',
    'Derived by: ' + part.derivedBy + '. Files: ' + part.fileCount + '; nodes: ' + part.nodeCount + '; symbols: ' + part.symbolCount + '; languages: ' + (part.languages.join(', ') || 'unknown') + '.',
  ];
  if (boundary) {
    lines.push('Cross-part calls in: ' + (boundary.usedBy.map((link) => link.partId + ' (' + link.total + ')').join(', ') || 'none') + '.');
    lines.push('Cross-part calls out: ' + (boundary.dependsOn.map((link) => link.partId + ' (' + link.total + ')').join(', ') || 'none') + '.');
    if (boundary.symbols.length > 0) {
      lines.push(
        'Top symbols by resolved call degree: ' +
          boundary.symbols
            .slice(0, 8)
            .map((symbol) => symbol.name + ' [' + symbol.kind + ', ' + symbol.path + ' ' + symbol.span + ', in ' + symbol.incoming + ', out ' + symbol.outgoing + ']')
            .join('; ') +
          '.',
      );
    }
    if (boundary.note) lines.push(boundary.note);
  }
  if (entryPoints.length > 0) {
    lines.push('Entry candidates: ' + entryPoints.map((entry) => entry.path + ' ' + entry.span + ' (' + entry.reason + ')').join('; ') + '.');
  }
  lines.push('Files: ' + part.files.slice(0, 10).map((file) => file.path + ' ' + file.span).join('; ') + '.');
  return { key: 'component:' + part.id, label: 'Ask about ' + part.id, context: lines.join('\n'), anchors };
}

export function buildAreaGuideScope(area: SystemArea): GuideScope {
  const anchors: GuideAnchor[] = [];
  for (const anchor of area.anchors) {
    addAnchor(anchors, anchor.path, { start: anchor.startLine, end: anchor.endLine });
    if (anchors.length >= MAX_ANCHORS) break;
  }
  if (anchors.length === 0 && area.files.length > 0) addAnchor(anchors, area.files[0], { start: 1, end: 1 });
  const lines = [
    'System area "' + area.name + '" (role: ' + area.role + ').',
    'Provenance: ' + (area.source === 'agent' ? 'agent reading anchored to real repository files' : 'derived path group from the local Trail code map') + '.',
    'Summary: ' + area.summary,
    'Description: ' + area.description,
    'Files: ' + area.files.length + '; nodes: ' + area.stats.nodes + '; symbols: ' + area.stats.symbols + '; parts: ' + (area.partIds.join(', ') || 'none') + '.',
    'Top files: ' + area.files.slice(0, 10).join('; ') + '.',
  ];
  return { key: 'area:' + area.id, label: 'Ask about ' + area.name, context: lines.join('\n'), anchors };
}

export function buildFlowGuideScope(flow: FlowProposal, lens: FlowLens, selectedStepIndex: number): GuideScope {
  const anchors: GuideAnchor[] = [];
  for (const step of flow.steps) addAnchor(anchors, step.path, step.range);
  const stepLines = flow.steps.map((step) => {
    const relation = step.relationFromPrevious ? 'calls edge from previous step' : 'start of flow';
    const tail = step.isLeaf ? 'leaf (no resolved outgoing calls)' : step.truncated ? 'depth limit reached' : 'continues';
    const selected = step.index === selectedStepIndex ? ' [selected step]' : '';
    return step.order + '. ' + step.name + ' (' + step.kind + ') at ' + step.path + ' ' + stepSpanLabel(step) + ' — ' + relation + '; ' + tail + selected;
  });
  const context = [
    'Flow "' + flow.title + '" (' + (flow.source === 'user' ? 'traced from a symbol' : 'proposal') + ') from a deterministic resolved calls path.',
    'Goal: ' + flow.goal,
    'Active lens: ' + lens + '. Steps:',
    ...stepLines,
  ].join('\n');
  return { key: 'flow:' + flow.id, label: 'Ask about this flow', context, anchors };
}

export function buildStopGuideScope(
  flow: FlowProposal,
  stepIndex: number,
  step: FlowStep,
  file: RepoFile | null,
  connections: NodeConnections,
): GuideScope {
  const anchors: GuideAnchor[] = [];
  addAnchor(anchors, step.path, step.range);
  const previous = stepIndex > 0 ? flow.steps[stepIndex - 1] : null;
  const next = stepIndex < flow.steps.length - 1 ? flow.steps[stepIndex + 1] : null;
  if (previous) addAnchor(anchors, previous.path, previous.range);
  if (next) addAnchor(anchors, next.path, next.range);
  for (const caller of connections.callers) addAnchor(anchors, caller.path, caller.span);
  for (const callee of connections.callees) addAnchor(anchors, callee.path, callee.span);
  const lines = [
    'Stop ' + step.order + ' of ' + flow.steps.length + ' in flow "' + flow.title + '".',
    'Symbol: ' + step.name + ' (' + step.kind + ') at ' + step.path + ' ' + stepSpanLabel(step) + '. Signature: ' + (step.signature ?? 'none recorded') + '.',
    'Previous step: ' + (previous ? previous.name + ' at ' + previous.path + ' ' + stepSpanLabel(previous) : 'none') + '.',
    'Next step: ' + (next ? next.name + ' at ' + next.path + ' ' + stepSpanLabel(next) : step.truncated ? 'depth limit reached' : 'none (leaf)') + '.',
    'Resolved callers: ' + (connections.callers.map((item) => item.name + ' (' + item.path + ' ' + item.span + ')').join('; ') || 'none') + '.',
    'Resolved callees: ' + (connections.callees.map((item) => item.name + ' (' + item.path + ' ' + item.span + ')').join('; ') || 'none') + '.',
  ];
  if (file && step.range) {
    const from = Math.max(1, step.range.start - 2);
    const to = Math.min(file.lineCount, step.range.end + 2);
    lines.push('Code excerpt (real lines ' + from + '–' + to + ' of ' + step.path + '):\n' + excerptLines(file.text, from, to, 50));
  } else {
    lines.push('Code excerpt unavailable for this anchor.');
  }
  return { key: 'stop:' + flow.id + ':' + step.nodeId, label: 'Ask about ' + step.name, context: lines.join('\n'), anchors };
}

export function buildFileGuideScope(
  filePath: string,
  file: RepoFile | null,
  inMap: { partId: string; span: string } | null,
): GuideScope {
  const anchors: GuideAnchor[] = [];
  if (file) addAnchor(anchors, filePath, { start: 1, end: Math.max(1, file.lineCount) });
  if (inMap) addAnchor(anchors, filePath, inMap.span);
  const lines = [
    'File "' + filePath + '" in repository.',
    file ? 'Language: ' + file.language + '; real lines: ' + file.lineCount + '; bytes: ' + file.bytes + '.' : 'File content is not loaded yet.',
    inMap ? 'In the Trail code map as part ' + inMap.partId + ', span ' + inMap.span + '.' : 'Not present in the Trail code map.',
  ];
  if (file) lines.push('Code excerpt (lines 1–' + Math.min(file.lineCount, 60) + '):\n' + excerptLines(file.text, 1, Math.min(file.lineCount, 60), 60));
  return { key: 'file:' + filePath, label: 'Ask about ' + (filePath.split('/').pop() ?? filePath), context: lines.join('\n'), anchors };
}
