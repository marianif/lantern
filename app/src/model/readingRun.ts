import type {
  AgentConfigOption,
  ReadingDigest,
  ReadingDigestManifest,
  ReadingRecord,
  ReadingRunEvent,
  SystemReading,
} from '../types';
import { groupModelOptions, modelOptionsFor, normalizeToolStatus, type AgentToolStatus } from './agent';
import { formatNumber } from './format';

export type ReadingFlowStage = 'choice' | 'setup' | 'running' | 'stopped' | 'failed' | 'ready';

export type ReadingTimelineBlock =
  | { kind: 'thought'; id: string; text: string }
  | {
      kind: 'tool';
      id: string;
      toolCallId: string;
      action: string;
      title: string;
      path: string | null;
      status: AgentToolStatus;
    }
  | { kind: 'permission'; id: string; title: string; allowed: boolean; reason: string; toolKind: string }
  | { kind: 'writing'; id: string; chars: number };

export interface ReadingTimelineModel {
  blocks: ReadingTimelineBlock[];
  messageChars: number;
  toolCalls: number;
  deniedPermissions: number;
}

export function readingToolAction(kind: string | undefined): string {
  const value = (kind ?? '').trim().toLowerCase();
  if (!value) return 'Tool';
  if (value === 'read') return 'Read';
  if (value === 'search' || value === 'grep' || value === 'glob' || value === 'list') return 'Search';
  if (value === 'edit' || value === 'write' || value === 'delete' || value === 'move') return 'Write';
  if (value === 'execute' || value === 'shell' || value === 'terminal') return 'Run';
  if (value === 'fetch' || value === 'web') return 'Fetch';
  if (value === 'think') return 'Think';
  return value.charAt(0).toUpperCase() + value.slice(1);
}

/**
 * Folds the raw streamed ACP events into the blocks the reading timeline shows:
 * consecutive reasoning chunks become one block, tool updates upsert by toolCallId,
 * permission requests become their own rows, and agent message chunks accumulate
 * into a "writing the reading" block that reports characters received so far.
 */
export function buildReadingTimeline(events: ReadingRunEvent[]): ReadingTimelineModel {
  const blocks: ReadingTimelineBlock[] = [];
  let messageChars = 0;
  let toolCalls = 0;
  let deniedPermissions = 0;
  let writingBlock: Extract<ReadingTimelineBlock, { kind: 'writing' }> | null = null;
  let blockIndex = 0;

  for (const event of events) {
    if (event.kind === 'thought') {
      const text = event.text ?? '';
      if (!text) continue;
      const last = blocks[blocks.length - 1];
      if (last && last.kind === 'thought') {
        last.text += text;
      } else {
        blocks.push({ kind: 'thought', id: 'thought-' + blockIndex++, text });
      }
      writingBlock = null;
    } else if (event.kind === 'message') {
      const text = event.text ?? '';
      if (!text) continue;
      messageChars += text.length;
      if (writingBlock) {
        writingBlock.chars += text.length;
      } else {
        writingBlock = { kind: 'writing', id: 'writing-' + blockIndex++, chars: text.length };
        blocks.push(writingBlock);
      }
    } else if (event.kind === 'tool') {
      const toolCallId = event.toolCallId ?? '';
      if (!toolCallId) continue;
      writingBlock = null;
      const existing = blocks.find(
        (block): block is Extract<ReadingTimelineBlock, { kind: 'tool' }> => block.kind === 'tool' && block.toolCallId === toolCallId,
      );
      if (!existing) {
        blocks.push({
          kind: 'tool',
          id: 'tool-' + blockIndex++,
          toolCallId,
          action: readingToolAction(event.toolKind),
          title: event.title?.trim() || 'Tool call',
          path: event.path ?? null,
          status: normalizeToolStatus(event.status),
        });
        toolCalls += 1;
      } else {
        if (event.title && event.title.trim()) existing.title = event.title.trim();
        if (event.toolKind) existing.action = readingToolAction(event.toolKind);
        if (event.path) existing.path = event.path;
        if (event.status) existing.status = normalizeToolStatus(event.status);
      }
    } else if (event.kind === 'permission') {
      writingBlock = null;
      const allowed = event.allowed !== false;
      if (!allowed) deniedPermissions += 1;
      blocks.push({
        kind: 'permission',
        id: 'permission-' + blockIndex++,
        title: event.title?.trim() || 'Tool permission',
        allowed,
        reason: event.reason ?? '',
        toolKind: event.toolKind ?? 'other',
      });
    }
  }

  return { blocks, messageChars, toolCalls, deniedPermissions };
}

export type ReadingPhaseKey = 'digest' | 'session' | 'agent' | 'validate' | 'save';
export type ReadingPhaseStatus = 'pending' | 'current' | 'done' | 'failed' | 'stopped' | 'skipped';

export interface ReadingPhase {
  key: ReadingPhaseKey;
  name: string;
  status: ReadingPhaseStatus;
  detail: string;
}

export interface ReadingPhasesInput {
  stage: ReadingFlowStage;
  digest: ReadingDigest | null;
  hasAgentActivity: boolean;
  writingComplete: boolean;
  validating: boolean;
  saving: boolean;
  digestFailed?: boolean;
  failureKind?: 'validation' | 'runtime' | 'save' | null;
  failureMessage?: string | null;
  modelLabel?: string | null;
  record?: ReadingRecord | null;
  repoName?: string;
  providerName?: string;
}

/** The five real phases of a reading run; statuses follow the actual run, never a timer. */
export function buildReadingPhases(input: ReadingPhasesInput): ReadingPhase[] {
  const providerName = input.providerName?.trim() || 'OpenCode';
  const phases: ReadingPhase[] = [
    { key: 'digest', name: 'Prepare the digest', status: 'pending', detail: 'Code map, path groups, outlines, docs, learnings' },
    {
      key: 'session',
      name: 'Open ' + providerName + ' session',
      status: 'pending',
      detail: input.modelLabel ? input.modelLabel + ' · read-only' : 'A read-only ' + providerName + ' session for this reading',
    },
    { key: 'agent', name: 'Agent reading', status: 'pending', detail: 'Reasoning and reading files' },
    { key: 'validate', name: 'Validate anchors', status: 'pending', detail: 'Anchors, targets and links must resolve' },
    { key: 'save', name: 'Save locally', status: 'pending', detail: 'Only a validated reading is saved' },
  ];
  const [digestPhase, sessionPhase, agentPhase, validatePhase, savePhase] = phases;
  const digestLine = input.digest ? digestSummaryLine(input.digest.manifest) : null;
  const repoName = input.repoName || 'this repository';
  const failureMessage = input.failureMessage?.trim() || '';

  if (input.stage === 'running') {
    if (!input.digest) {
      if (input.digestFailed) {
        digestPhase.status = 'failed';
        digestPhase.detail = 'The code map digest could not be prepared';
      } else {
        digestPhase.status = 'current';
        digestPhase.detail = 'Reading the code map, docs and learnings…';
      }
      return phases;
    }
    digestPhase.status = 'done';
    digestPhase.detail = digestLine ?? 'Digest ready';
    if (!input.hasAgentActivity && !input.validating && !input.saving && !input.writingComplete) {
      sessionPhase.status = 'current';
      sessionPhase.detail = input.modelLabel ? input.modelLabel + ' · read-only' : 'Opening a read-only session…';
      return phases;
    }
    sessionPhase.status = 'done';
    if (input.saving) {
      agentPhase.status = 'done';
      agentPhase.detail = 'Reading written';
      validatePhase.status = 'done';
      validatePhase.detail = 'All anchors and targets resolve';
      savePhase.status = 'current';
      savePhase.detail = 'Storing the reading locally for ' + repoName + '…';
    } else if (input.validating) {
      agentPhase.status = 'done';
      agentPhase.detail = 'Reading written';
      validatePhase.status = 'current';
      validatePhase.detail = 'Checking anchors, targets and links';
    } else {
      agentPhase.status = 'current';
      agentPhase.detail = input.writingComplete ? 'Reading written' : 'Reasoning and reading files';
    }
    return phases;
  }

  if (input.stage === 'stopped') {
    if (input.digest) {
      digestPhase.status = 'done';
      digestPhase.detail = digestLine ?? 'Digest ready';
      sessionPhase.status = 'done';
      agentPhase.status = 'stopped';
      agentPhase.detail = 'Stopped mid-reading';
    } else {
      digestPhase.status = 'stopped';
      digestPhase.detail = 'Stopped before the digest was ready';
      sessionPhase.status = 'skipped';
      sessionPhase.detail = 'Skipped';
      agentPhase.status = 'skipped';
      agentPhase.detail = 'Skipped';
    }
    validatePhase.status = 'skipped';
    validatePhase.detail = 'Skipped';
    savePhase.status = 'skipped';
    savePhase.detail = 'Nothing was saved';
    return phases;
  }

  if (input.stage === 'failed') {
    if (input.failureKind === 'save') {
      digestPhase.status = 'done';
      digestPhase.detail = digestLine ?? 'Digest ready';
      sessionPhase.status = 'done';
      agentPhase.status = 'done';
      agentPhase.detail = 'Reading written';
      validatePhase.status = 'done';
      validatePhase.detail = 'All anchors and targets resolve';
      savePhase.status = 'failed';
      savePhase.detail = failureMessage || 'Could not store the reading locally';
    } else if (input.failureKind === 'validation') {
      digestPhase.status = 'done';
      digestPhase.detail = digestLine ?? 'Digest ready';
      sessionPhase.status = 'done';
      agentPhase.status = 'done';
      agentPhase.detail = 'Finished · output did not validate';
      validatePhase.status = 'failed';
      validatePhase.detail = failureMessage || 'The output did not pass validation';
      savePhase.status = 'skipped';
      savePhase.detail = 'Nothing was saved';
    } else if (!input.digest) {
      digestPhase.status = 'failed';
      digestPhase.detail = 'The code map digest could not be prepared';
      for (const phase of [sessionPhase, agentPhase, validatePhase]) {
        phase.status = 'skipped';
        phase.detail = 'Skipped';
      }
      savePhase.status = 'skipped';
      savePhase.detail = 'Nothing was saved';
    } else {
      digestPhase.status = 'done';
      digestPhase.detail = digestLine ?? 'Digest ready';
      if (input.hasAgentActivity) {
        sessionPhase.status = 'done';
        agentPhase.status = 'failed';
        agentPhase.detail = providerName + ' stopped before finishing';
        validatePhase.status = 'skipped';
        validatePhase.detail = 'Skipped';
      } else {
        sessionPhase.status = 'failed';
        sessionPhase.detail = providerName + ' could not be opened';
        agentPhase.status = 'skipped';
        agentPhase.detail = 'Skipped';
        validatePhase.status = 'skipped';
        validatePhase.detail = 'Skipped';
      }
      savePhase.status = 'skipped';
      savePhase.detail = 'Nothing was saved';
    }
    return phases;
  }

  if (input.stage === 'ready') {
    digestPhase.status = 'done';
    digestPhase.detail = digestLine ?? 'Digest ready';
    sessionPhase.status = 'done';
    agentPhase.status = 'done';
    const reading = input.record?.reading;
    if (reading) {
      const areas = reading.areas.length;
      const links = reading.links.length;
      const moves = readingOrientationMoves(reading);
      agentPhase.detail =
        areas + ' ' + (areas === 1 ? 'area' : 'areas') + ' · ' + links + ' ' + (links === 1 ? 'link' : 'links') +
        (moves > 0 ? ' · ' + moves + ' orientation ' + (moves === 1 ? 'move' : 'moves') : '');
    } else {
      agentPhase.detail = 'Reading written';
    }
    validatePhase.status = 'done';
    validatePhase.detail = 'All anchors and targets resolve';
    savePhase.status = 'done';
    savePhase.detail = 'Stored locally for ' + repoName;
    return phases;
  }

  return phases;
}

export function compactCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '0';
  if (value >= 1000) {
    const k = value / 1000;
    const rounded = k >= 100 ? Math.round(k) : Math.round(k * 10) / 10;
    return String(rounded).replace(/\.0$/, '') + 'k';
  }
  return String(Math.round(value));
}

function pluralPhrase(count: number, singular: string): string {
  return count + ' ' + (count === 1 ? singular : singular + 's');
}

export function digestSummaryLine(manifest: ReadingDigestManifest): string {
  const line = [
    formatNumber(manifest.files) + (manifest.files === 1 ? ' file' : ' files'),
    pluralPhrase(manifest.parts, 'path group'),
    pluralPhrase(manifest.summaries, 'outline'),
    pluralPhrase(manifest.docs, 'doc'),
    pluralPhrase(manifest.learnings, 'learning'),
    compactCount(manifest.chars) + ' of ' + compactCount(manifest.limits.maxChars) + ' chars',
  ].join(' · ');
  return line + (manifest.truncated ? ' — truncated' : ' — not truncated');
}

export interface ReadingModelChoice {
  value: string;
  label: string;
  provider: string;
  isDefault: boolean;
}

/** Model choices for the reading picker, grouped from the ACP session's config options. */
export function readingModelChoices(
  configOptions: AgentConfigOption[],
  defaultModel: string | null,
  providerName: string = 'OpenCode',
): ReadingModelChoice[] {
  const session = { provider: 'opencode', sessionId: '', cwd: '', configOptions };
  const choices: ReadingModelChoice[] = [];
  for (const group of groupModelOptions(modelOptionsFor(session))) {
    for (const option of group.options) {
      choices.push({
        value: option.value,
        label: option.label,
        provider: group.group === 'Models' ? providerName : group.group,
        isDefault: option.value === defaultModel,
      });
    }
  }
  return choices;
}

export function readingModelDisplay(
  value: string | null | undefined,
  choices: ReadingModelChoice[],
  providerName: string = 'OpenCode',
): { name: string; provider: string | null } {
  if (!value) return { name: providerName + ' default', provider: null };
  const hit = choices.find((choice) => choice.value === value);
  if (hit) return { name: hit.label, provider: hit.provider };
  const parts = value.split('/');
  const vendor = parts.length > 1 ? parts[0] : '';
  const name = parts[parts.length - 1] || value;
  const provider = vendor === 'opencode-go' ? 'OpenCode Go' : vendor === 'opencode' ? 'OpenCode' : vendor || null;
  return { name, provider };
}

export function readingModelLabel(
  value: string | null | undefined,
  choices: ReadingModelChoice[],
  providerName: string = 'OpenCode',
): string | null {
  if (!value) return null;
  const display = readingModelDisplay(value, choices, providerName);
  return display.provider ? display.provider + ' / ' + display.name : display.name;
}

export function readingOrientationMoves(reading: SystemReading): number {
  return reading.orientation.filter((item) => item.target.kind === 'area' || item.target.kind === 'flow').length;
}

export function readingResultFacts(record: ReadingRecord): string[] {
  const reading = record.reading;
  const facts = [
    String(reading.areas.length) + ' ' + (reading.areas.length === 1 ? 'area' : 'areas'),
    String(reading.links.length) + ' ' + (reading.links.length === 1 ? 'link' : 'links'),
  ];
  const moves = readingOrientationMoves(reading);
  if (moves > 0) facts.push(String(moves) + ' orientation ' + (moves === 1 ? 'move' : 'moves'));
  facts.push('all anchors validated');
  const usage = record.usage;
  if (usage && (usage.inputTokens !== undefined || usage.outputTokens !== undefined)) {
    const parts: string[] = [];
    if (usage.inputTokens !== undefined) parts.push(formatNumber(usage.inputTokens) + ' input');
    if (usage.outputTokens !== undefined) parts.push(formatNumber(usage.outputTokens) + ' output');
    if (usage.cachedTokens !== undefined) parts.push(formatNumber(usage.cachedTokens) + ' cached');
    facts.push(parts.join(' · ') + ' tokens');
  }
  return facts;
}

export function formatElapsed(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  return String(Math.floor(safe / 60)).padStart(2, '0') + ':' + String(safe % 60).padStart(2, '0');
}

export function displayReadingPath(path: string | null | undefined, repoPath: string): string | null {
  if (!path) return null;
  const root = repoPath.replace(/\/+$/, '');
  if (path.startsWith(root + '/')) return path.slice(root.length + 1) || (path.split('/').filter(Boolean).pop() ?? path);
  if (path === root) return path.split('/').pop() ?? path;
  return path;
}