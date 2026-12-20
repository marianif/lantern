import type { RepoFile } from '../types';
import type { ComponentBoundary, NodeConnections } from './component';
import type { FlowLens, FlowProposal, FlowStep } from './flow';
import { formatLineRange, stepSpanLabel } from './flow';
import { parseSpan } from './support';
import type { EntryPoint, PartNode } from './territory';
import type { SystemArea } from './areas';

export interface GuideAnchor {
  path: string;
  startLine: number;
  endLine: number;
}

export interface GuideClaim {
  text: string;
  anchors: GuideAnchor[];
}

export interface GuideScope {
  key: string;
  label: string;
  context: string;
  anchors: GuideAnchor[];
}

export type GuideAskState =
  | { status: 'loading'; question: string }
  | { status: 'answer'; question: string; claims: GuideClaim[]; dropped: number }
  | { status: 'failed'; question: string; error: string; dropped: number }
  | null;

export interface GuideParseResult {
  ok: boolean;
  claims: GuideClaim[];
  dropped: number;
  error: string | null;
}

const MAX_ANCHORS = 24;
const MAX_CLAIMS = 5;

function addAnchor(anchors: GuideAnchor[], path: string, spanOrRange: string | { start: number; end: number } | null): void {
  if (anchors.length >= MAX_ANCHORS) return;
  const range = typeof spanOrRange === 'string' ? parseSpan(spanOrRange) : spanOrRange;
  if (!range || range.start < 1 || range.end < range.start) return;
  const exists = anchors.some(
    (anchor) => anchor.path === path && anchor.startLine === range.start && anchor.endLine === range.end,
  );
  if (!exists) anchors.push({ path, startLine: range.start, endLine: range.end });
}

export function anchorLabel(anchor: GuideAnchor): string {
  return (anchor.path.split('/').pop() ?? anchor.path) + ' ' + formatLineRange({ start: anchor.startLine, end: anchor.endLine });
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

export function buildGuidePrompt(scope: GuideScope, question: string): string {
  const anchors = scope.anchors.length
    ? scope.anchors.map((anchor, index) => (index + 1) + '. ' + anchor.path + ' L' + anchor.startLine + '–L' + anchor.endLine).join('\n')
    : '(none available — return {"claims":[]})';
  return [
    "You are Lantern's optional local reading guide. Answer the QUESTION about the selected object using ONLY the bounded context and the ALLOWED ANCHORS below.",
    'Do not edit files, do not run commands, do not propose changes, do not use tools to modify anything.',
    'Return ONLY JSON with this shape: {"claims":[{"text":"one concise explanation","anchors":[{"path":"relative/path","startLine":1,"endLine":2}]}]}.',
    'Rules:',
    '- 1 to 5 concise English claims. Each claim MUST have at least one anchor copied EXACTLY from ALLOWED ANCHORS (same path and line range).',
    '- Never cite a path or line range that is not in ALLOWED ANCHORS.',
    '- Do not invent components, edges, decisions, rationale, tests or runtime behavior.',
    '- If the context cannot support an answer, return {"claims":[]} instead of guessing.',
    '- No markdown fences or commentary around the JSON.',
    '',
    'REPOSITORY: ' + scope.label,
    'CONTEXT:',
    scope.context,
    '',
    'ALLOWED ANCHORS:',
    anchors,
    '',
    'QUESTION: ' + question.trim(),
  ].join('\n');
}

function extractJsonObject(raw: string): unknown | null {
  let text = raw.trim();
  const fenceChar = String.fromCharCode(96);
  const fence = new RegExp('^' + fenceChar + '{3}(?:json)?\\s*([\\s\\S]*?)\\s*' + fenceChar + '{3}$', 'i').exec(text);
  if (fence) text = fence[1].trim();
  try {
    return JSON.parse(text);
  } catch {
    // Scan for the first balanced object/array.
  }
  for (let start = 0; start < text.length; start += 1) {
    const first = text[start];
    if (first !== '{' && first !== '[') continue;
    const open = first;
    const close = first === '{' ? '}' : ']';
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let i = start; i < text.length; i += 1) {
      const ch = text[i];
      if (inString) {
        if (escaped) escaped = false;
        else if (ch === '\\') escaped = true;
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === open) depth += 1;
      else if (ch === close) {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(text.slice(start, i + 1));
          } catch {
            break;
          }
        }
      }
    }
  }
  return null;
}

function normalizeAnchor(value: unknown): GuideAnchor | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as { path?: unknown; startLine?: unknown; endLine?: unknown };
  if (typeof raw.path !== 'string' || !raw.path.trim()) return null;
  if (typeof raw.startLine !== 'number' || typeof raw.endLine !== 'number') return null;
  if (!Number.isInteger(raw.startLine) || !Number.isInteger(raw.endLine)) return null;
  if (raw.startLine < 1 || raw.endLine < raw.startLine) return null;
  return { path: raw.path.trim(), startLine: raw.startLine, endLine: raw.endLine };
}

function anchorAllowed(anchor: GuideAnchor, allowed: GuideAnchor[]): GuideAnchor | null {
  for (const item of allowed) {
    if (
      item.path === anchor.path &&
      anchor.startLine >= item.startLine &&
      anchor.endLine <= item.endLine &&
      anchor.endLine >= anchor.startLine
    ) {
      return anchor;
    }
  }
  return null;
}

export function validateGuideOutput(raw: string, allowed: GuideAnchor[]): GuideParseResult {
  if (!raw || !raw.trim()) {
    return { ok: false, claims: [], dropped: 0, error: 'Agent returned an empty answer.' };
  }
  const parsed = extractJsonObject(raw);
  if (parsed === null) {
    return { ok: false, claims: [], dropped: 0, error: 'Agent answer was not valid JSON.' };
  }
  const record = parsed as { claims?: unknown };
  const rawClaims = Array.isArray(parsed) ? parsed : record.claims;
  if (!Array.isArray(rawClaims)) {
    return { ok: false, claims: [], dropped: 0, error: 'Agent answer did not include a claims list.' };
  }
  const claims: GuideClaim[] = [];
  const seenTexts = new Set<string>();
  let dropped = 0;
  for (const item of rawClaims) {
    if (!item || typeof item !== 'object') {
      dropped += 1;
      continue;
    }
    const candidate = item as { text?: unknown; anchors?: unknown };
    const text = typeof candidate.text === 'string' ? candidate.text.trim() : '';
    const rawAnchors = Array.isArray(candidate.anchors) ? candidate.anchors : [];
    const validAnchors: GuideAnchor[] = [];
    for (const rawAnchor of rawAnchors) {
      const anchor = normalizeAnchor(rawAnchor);
      const allowedAnchor = anchor ? anchorAllowed(anchor, allowed) : null;
      if (!allowedAnchor) continue;
      if (!validAnchors.some((a) => a.path === allowedAnchor.path && a.startLine === allowedAnchor.startLine && a.endLine === allowedAnchor.endLine)) {
        validAnchors.push(allowedAnchor);
      }
    }
    if (!text || validAnchors.length === 0 || claims.length >= MAX_CLAIMS) {
      dropped += 1;
      continue;
    }
    const key = text.toLowerCase();
    if (seenTexts.has(key)) {
      dropped += 1;
      continue;
    }
    seenTexts.add(key);
    claims.push({ text, anchors: validAnchors.slice(0, 4) });
  }
  if (claims.length === 0) {
    return {
      ok: false,
      claims: [],
      dropped,
      error: dropped > 0 ? 'No anchored claims survived validation (' + dropped + ' dropped).' : 'Agent returned no claims.',
    };
  }
  return { ok: true, claims, dropped, error: null };
}

export function toGuideAskState(raw: string, scope: GuideScope, question: string): GuideAskState {
  const result = validateGuideOutput(raw, scope.anchors);
  if (result.ok) {
    return { status: 'answer', question, claims: result.claims, dropped: result.dropped };
  }
  return { status: 'failed', question, error: result.error ?? 'No anchored answer returned.', dropped: result.dropped };
}
