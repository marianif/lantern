import type {
  AgentCommandInfo,
  AgentConfigOption,
  AgentConfigOptionValue,
  AgentConversationMeta,
  AgentProviderId,
  AgentProviderInfo,
  AgentSessionInfo,
} from '../types';
import type { GuideScope } from './guide';
import { isElicitationSchemaObject, summarizeElicitationAnswer } from './agentElicitation';

export const AGENT_PROVIDER_IDS: AgentProviderId[] = ['opencode', 'codex', 'claude'];

const AGENT_PROVIDER_NAMES: Record<AgentProviderId, string> = {
  opencode: 'OpenCode',
  codex: 'Codex',
  claude: 'Claude',
};

/** Strict parser for an explicitly saved provider id; returns null when absent or unknown. */
export function parseAgentProviderId(value: unknown): AgentProviderId | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().toLowerCase();
  return (AGENT_PROVIDER_IDS as string[]).includes(trimmed) ? (trimmed as AgentProviderId) : null;
}

/** Coerces an unknown persisted/provider id to a supported provider id (default OpenCode). */
export function normalizeAgentProviderId(value: unknown): AgentProviderId {
  return parseAgentProviderId(value) ?? 'opencode';
}

/** Human-readable provider name, preferring the probed provider list over the built-in fallback names. */
export function agentProviderLabel(providerId: unknown, providers: AgentProviderInfo[] = []): string {
  const id = normalizeAgentProviderId(providerId);
  const match = providers.find((provider) => provider.id === id);
  const name = match?.name?.trim();
  return name || AGENT_PROVIDER_NAMES[id];
}

/** Built-in label for a provider id when no probe result is available yet. */
export function agentProviderDefaultName(providerId: unknown): string {
  return AGENT_PROVIDER_NAMES[normalizeAgentProviderId(providerId)];
}

/** Strips the provider prefix some CLI adapters print before the version (e.g. "opencode v2.4.3"). */
export function agentProviderVersionLabel(version: string | null | undefined): string {
  if (!version) return '';
  const trimmed = version.trim();
  const stripped = trimmed.replace(/^(?:opencode|codex|claude)\s+/i, '').trim();
  return stripped || trimmed;
}

export type StartupProviderChoice = {
  providerId: AgentProviderId | null;
  chooser: 'none' | 'first-run' | 'missing';
  staleProviderId: AgentProviderId | null;
};

/**
 * Startup provider rule. An explicit saved choice is reused only while that provider is still
 * present on this machine (even if its adapter is not ready yet, so its off state stays visible).
 * Without a saved choice, or when the saved provider disappeared, never pick a default: the user
 * chooses from what the probe found.
 */
export function resolveStartupProviderChoice(
  providers: AgentProviderInfo[],
  storedId?: string | null,
): StartupProviderChoice {
  const stored = parseAgentProviderId(storedId);
  if (!stored) return { providerId: null, chooser: 'first-run', staleProviderId: null };
  const match = providers.find((provider) => provider.id === stored);
  if (match?.present) return { providerId: stored, chooser: 'none', staleProviderId: null };
  return { providerId: null, chooser: 'missing', staleProviderId: stored };
}

/**
 * History storage scope for a provider. OpenCode keeps the legacy scope unchanged so existing
 * histories stay attached; other providers get their own suffix ("repo::codex",
 * "plugin:flow-canvas::codex").
 */
export function agentHistoryScope(
  scope: string | null | undefined,
  providerId?: AgentProviderId | string | null,
): string | null {
  const id = normalizeAgentProviderId(providerId);
  if (id === 'opencode') return scope ?? null;
  const base = typeof scope === 'string' && scope.trim() ? scope : 'repo';
  return base + '::' + id;
}

export type AgentToolStatus = 'pending' | 'in_progress' | 'completed' | 'failed' | 'unknown';

export interface AgentAttachment {
  key: string;
  label: string;
  text: string;
}

export interface AgentUserItem {
  id: string;
  kind: 'user';
  text: string;
  contextLabel?: string | null;
  contextText?: string | null;
  command?: string | null;
  /** Automatic visual review turn sent by the host after the canvas captured changed HTML. */
  auto?: boolean;
}

export interface AgentAssistantItem {
  id: string;
  kind: 'assistant';
  text: string;
  streaming?: boolean;
  messageId?: string | null;
}

export interface AgentToolItem {
  id: string;
  kind: 'tool';
  toolCallId: string;
  title: string;
  toolKind: string;
  status: AgentToolStatus;
  path?: string | null;
  /** Single-line, bounded shell command extracted from the provider's raw input. */
  command?: string | null;
  /** Number of output lines reported by the provider; the output body itself is never stored. */
  outputLines?: number | null;
}

export interface AgentThoughtItem {
  id: string;
  kind: 'thought';
  text: string;
  streaming?: boolean;
  messageId?: string | null;
}

export type AgentPermissionStatus = 'pending' | 'allowed' | 'denied' | 'cancelled';
export type AgentPermissionPromptKind = 'read' | 'plan_edit' | 'other';

export interface AgentPermissionItem {
  id: string;
  kind: 'permission';
  title: string;
  toolKind: string;
  allowed: boolean;
  reason: string;
  /** Present for user-consent prompts (permission_request / permission_resolved); absent on automatic policy rows. */
  requestId?: string | null;
  status?: AgentPermissionStatus;
  promptKind?: AgentPermissionPromptKind;
  folders?: string[];
  targets?: string[];
  byUser?: boolean;
  decision?: string | null;
}

export interface AgentNoticeItem {
  id: string;
  kind: 'notice';
  tone: 'info' | 'error';
  text: string;
}

export type AgentSubagentState = 'running' | 'requires_action' | 'idle' | 'done' | 'failed' | 'cancelled';

export interface AgentSubagentItem {
  id: string;
  kind: 'subagent';
  subagentId: string;
  parentSubagentId: string | null;
  depth: number;
  title: string;
  description: string;
  state: AgentSubagentState;
  stopReason?: string | null;
  cancelable?: boolean;
  items: AgentItem[];
}

export type AgentQuestionStatus = 'pending' | 'answered' | 'declined' | 'cancelled' | 'expired';

export interface AgentQuestionItem {
  id: string;
  kind: 'question';
  requestId: string;
  message: string;
  schema: Record<string, unknown>;
  status: AgentQuestionStatus;
  content?: Record<string, unknown> | null;
  answerSummary?: string | null;
  toolCallId?: string | null;
}

export type AgentItem =
  | AgentUserItem
  | AgentAssistantItem
  | AgentToolItem
  | AgentThoughtItem
  | AgentPermissionItem
  | AgentNoticeItem
  | AgentSubagentItem
  | AgentQuestionItem;

export interface AgentElicitationAnswerAction {
  action: 'accept' | 'decline' | 'cancel';
  content?: Record<string, unknown> | null;
}

export type AgentEvent =
  | { repoPath: string; sessionId: string; type: 'turn_started' }
  | { repoPath: string; sessionId: string; type: 'compacted' }
  | { repoPath: string; sessionId: string; type: 'commands_update'; commands: AgentCommandInfo[] }
  | { repoPath: string; sessionId: string; type: 'message_chunk'; messageId?: string | null; text: string; subagentId?: string | null }
  | { repoPath: string; sessionId: string; type: 'thought_chunk'; messageId?: string | null; text: string; subagentId?: string | null }
  | {
      repoPath: string;
      sessionId: string;
      type: 'tool_call' | 'tool_call_update';
      toolCallId: string;
      title?: string;
      kind?: string;
      status?: string;
      path?: string | null;
      command?: string | null;
      outputLines?: number | null;
      subagentId?: string | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'permission';
      toolCallId?: string | null;
      title: string;
      kind: string;
      allowed: boolean;
      reason: string;
      subagentId?: string | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'permission_request';
      requestId: string;
      toolCallId?: string | null;
      title: string;
      kind: string;
      promptKind?: string | null;
      reason?: string | null;
      folders?: string[];
      targets?: string[];
      subagentId?: string | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'permission_resolved';
      requestId: string;
      decision: string;
      allowed: boolean;
      reason?: string | null;
      promptKind?: string | null;
      folders?: string[];
      targets?: string[];
      subagentId?: string | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'subagent_update';
      subagentId: string;
      parentSubagentId?: string | null;
      depth?: number;
      title?: string | null;
      description?: string | null;
      state?: string | null;
      stopReason?: string | null;
      cancelable?: boolean | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'subagent_message';
      subagentId?: string | null;
      messageId: string;
      direction?: 'in' | 'out' | string | null;
      text: string;
      append?: boolean;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'elicitation';
      requestId: string;
      message: string;
      schema: Record<string, unknown>;
      toolCallId?: string | null;
      subagentId?: string | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'elicitation_resolved';
      requestId: string;
      action: 'accept' | 'decline' | 'cancel' | string;
      content?: Record<string, unknown> | null;
      reason?: string | null;
      expired?: boolean;
      subagentId?: string | null;
    }
  | {
      repoPath: string;
      sessionId: string;
      type: 'turn_finished';
      stopReason?: string | null;
      error?: string | null;
    };

export interface AgentThread {
  version: 1;
  repoPath: string;
  scope?: string | null;
  provider: AgentProviderId;
  sessionId: string | null;
  model: string | null;
  effort?: string | null;
  /** Signature of the plugin surface skill already in this session's context (null when guidance must be sent again). */
  skillSignature?: string | null;
  items: AgentItem[];
  updatedAt: number;
}

export interface AgentConversationState {
  items: AgentItem[];
  running: boolean;
}

export function createEmptyAgentThread(
  repoPath: string,
  model: string | null = null,
  scope: string | null = null,
  effort: string | null = null,
  provider: AgentProviderId = 'opencode',
): AgentThread {
  return {
    version: 1,
    repoPath,
    ...(scope ? { scope } : {}),
    provider: normalizeAgentProviderId(provider),
    sessionId: null,
    model,
    effort,
    items: [],
    updatedAt: Date.now(),
  };
}

export function normalizeToolStatus(raw: unknown): AgentToolStatus {
  if (typeof raw !== 'string') return 'unknown';
  const value = raw.toLowerCase();
  if (value === 'pending') return 'pending';
  if (value === 'in_progress' || value === 'running' || value === 'started') return 'in_progress';
  if (value === 'completed' || value === 'complete' || value === 'success' || value === 'done') return 'completed';
  if (value === 'failed' || value === 'error') return 'failed';
  return 'unknown';
}

const MAX_SUBAGENT_DEPTH = 5;
const MAX_SUBAGENT_ITEMS = 140;
const MAX_SUBAGENT_TITLE = 160;
const MAX_SUBAGENT_DESCRIPTION = 600;
const MAX_QUESTION_MESSAGE = 4000;
const MAX_SUBAGENT_ASSISTANT_CHARS = 16000;
const MAX_SUBAGENT_NOTICE_CHARS = 6000;
const MAX_THOUGHT_CHARS = 16000;
const MAX_TOOL_COMMAND_CHARS = 200;

function nextItemId(items: AgentItem[], prefix: string): string {
  let index = items.length + 1;
  const existing = new Set(items.map((item) => item.id));
  while (existing.has(prefix + index)) index += 1;
  return prefix + index;
}

function freezeStreaming(items: AgentItem[]): AgentItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.kind === 'assistant' && item.streaming) {
      changed = true;
      return { ...item, streaming: false };
    }
    if (item.kind === 'thought' && item.streaming) {
      changed = true;
      return { ...item, streaming: false };
    }
    if (item.kind === 'subagent') {
      const nested = freezeStreaming(item.items);
      if (nested !== item.items) {
        changed = true;
        return { ...item, items: nested };
      }
    }
    return item;
  });
  return changed ? next : items;
}

function settleSubagents(items: AgentItem[], outcome: 'done' | 'failed' | 'cancelled'): AgentItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.kind !== 'subagent') return item;
    const nested = settleSubagents(item.items, outcome);
    let state = item.state;
    const stopReason = item.stopReason ?? null;
    let nextStopReason = stopReason;
    if (state === 'running' || state === 'requires_action') {
      state = outcome;
      nextStopReason = outcome === 'cancelled' ? 'cancelled' : outcome === 'failed' ? 'error' : 'end_turn';
    }
    if (nested !== item.items || state !== item.state || nextStopReason !== stopReason) {
      changed = true;
      return { ...item, items: nested, state, stopReason: nextStopReason };
    }
    return item;
  });
  return changed ? next : items;
}

function expirePendingQuestions(items: AgentItem[]): AgentItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.kind === 'question' && item.status === 'pending') {
      changed = true;
      return { ...item, status: 'cancelled' as const, answerSummary: itIsExpiredSummary };
    }
    if (item.kind === 'permission' && item.status === 'pending') {
      changed = true;
      return { ...item, allowed: false, status: 'cancelled' as const, reason: itIsExpiredSummary };
    }
    if (item.kind === 'subagent') {
      const nested = expirePendingQuestions(item.items);
      if (nested !== item.items) {
        changed = true;
        return { ...item, items: nested };
      }
    }
    return item;
  });
  return changed ? next : items;
}

const itIsExpiredSummary = 'No answer submitted before the turn ended.';

function appendNotice(state: AgentConversationState, tone: 'info' | 'error', text: string): AgentConversationState {
  const items = [...freezeStreaming(state.items), { id: nextItemId(state.items, 'notice-'), kind: 'notice' as const, tone, text }];
  return { ...state, items };
}

function finalizeAgentItems(items: AgentItem[], outcome: 'done' | 'failed' | 'cancelled'): AgentItem[] {
  return expirePendingQuestions(settleSubagents(freezeStreaming(items), outcome));
}

export function beginAgentUserTurn(
  state: AgentConversationState,
  text: string,
  attachment: AgentAttachment | null,
  commandName: string | null = null,
): AgentConversationState {
  const items = freezeStreaming(state.items);
  const item: AgentUserItem = {
    id: nextItemId(items, 'user-'),
    kind: 'user',
    text,
    contextLabel: commandName ? null : attachment?.label ?? null,
    contextText: commandName ? null : attachment?.text ?? null,
    command: commandName,
  };
  return { items: [...items, item], running: true };
}

export function beginVisualReviewTurn(state: AgentConversationState, text: string): AgentConversationState {
  const items = freezeStreaming(state.items);
  const item: AgentUserItem = {
    id: nextItemId(items, 'user-'),
    kind: 'user',
    text,
    contextLabel: null,
    contextText: null,
    command: null,
    auto: true,
  };
  return { items: [...items, item], running: true };
}

export function failAgentTurn(state: AgentConversationState, message: string): AgentConversationState {
  return appendNotice({ items: finalizeAgentItems(state.items, 'failed'), running: false }, 'error', message);
}

export function normalizeSubagentState(raw: unknown, stopReason: unknown = null): AgentSubagentState {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  const reason = typeof stopReason === 'string' ? stopReason.trim().toLowerCase() : '';
  if (value === 'requires_action' || value === 'waiting' || value === 'requiresaction') return 'requires_action';
  if (value === 'running' || value === 'in_progress' || value === 'inprogress' || value === 'started') return 'running';
  if (value === 'failed' || value === 'error') return 'failed';
  if (value === 'cancelled' || value === 'canceled') return 'cancelled';
  if (value === 'done' || value === 'completed' || value === 'complete' || value === 'succeeded' || value === 'end_turn') return 'done';
  if (value === 'idle') {
    if (reason === 'cancelled' || reason === 'canceled') return 'cancelled';
    if (reason === 'error' || reason === 'failed') return 'failed';
    return 'done';
  }
  return 'idle';
}

function boundedText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  return text.slice(0, maxChars - 1) + '…';
}

function pushBounded(items: AgentItem[], item: AgentItem, nested: boolean): AgentItem[] {
  if (!nested) return [...items, item];
  if (items.length < MAX_SUBAGENT_ITEMS) return [...items, item];
  return [...items.slice(items.length - (MAX_SUBAGENT_ITEMS - 1)), item];
}

function containsSubagent(items: AgentItem[], subagentId: string): boolean {
  for (const item of items) {
    if (item.kind !== 'subagent') continue;
    if (item.subagentId === subagentId) return true;
    if (containsSubagent(item.items, subagentId)) return true;
  }
  return false;
}

const MAX_PERMISSION_TEXT = 240;
const MAX_PERMISSION_TITLE = 200;
const MAX_PERMISSION_LIST = 12;
const MAX_PERMISSION_TARGET_CHARS = 320;

function normalizePermissionPromptKind(raw: unknown): AgentPermissionPromptKind {
  return raw === 'read' || raw === 'plan_edit' ? raw : 'other';
}

function normalizePermissionList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const list: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;
    list.push(boundedText(trimmed, MAX_PERMISSION_TARGET_CHARS));
    if (list.length >= MAX_PERMISSION_LIST) break;
  }
  return list;
}

function applyItemEvent(
  items: AgentItem[],
  event: Exclude<AgentEvent, { type: 'turn_started' } | { type: 'turn_finished' } | { type: 'commands_update' } | { type: 'compacted' } | { type: 'subagent_update' } | { type: 'elicitation_resolved' } | { type: 'permission_resolved' }>,
  nested: boolean,
): AgentItem[] {
  if (event.type === 'thought_chunk') {
    if (!event.text) return items;
    const last = items[items.length - 1];
    if (last && last.kind === 'thought' && last.streaming) {
      const next = [...items];
      const combined = last.text + event.text;
      next[next.length - 1] = { ...last, text: boundedText(combined, MAX_THOUGHT_CHARS) };
      return next;
    }
    const next = [...freezeStreaming(items)];
    const item: AgentThoughtItem = {
      id: nextItemId(next, 'thought-'),
      kind: 'thought',
      text: boundedText(event.text, MAX_THOUGHT_CHARS),
      streaming: true,
      messageId: event.messageId ?? null,
    };
    return pushBounded(next, item, nested);
  }
  if (event.type === 'message_chunk') {
    if (!event.text) return items;
    const next = [...items];
    const last = next[next.length - 1];
    if (last && last.kind === 'assistant' && last.streaming) {
      const combined = last.text + event.text;
      next[next.length - 1] = { ...last, text: nested ? boundedText(combined, MAX_SUBAGENT_ASSISTANT_CHARS) : combined };
      return next;
    }
    const item: AgentAssistantItem = {
      id: nextItemId(next, 'assistant-'),
      kind: 'assistant',
      text: nested ? boundedText(event.text, MAX_SUBAGENT_ASSISTANT_CHARS) : event.text,
      streaming: true,
      messageId: event.messageId ?? null,
    };
    return pushBounded([...freezeStreaming(next)], item, nested);
  }
  if (event.type === 'tool_call' || event.type === 'tool_call_update') {
    const next = [...freezeStreaming(items)];
    const index = next.findIndex((item) => item.kind === 'tool' && item.toolCallId === event.toolCallId);
    const status = normalizeToolStatus(event.status);
    if (index !== -1) {
      const existing = next[index] as AgentToolItem;
      next[index] = {
        ...existing,
        title: event.title ?? existing.title,
        toolKind: event.kind ?? existing.toolKind,
        status,
        path: event.path ?? existing.path ?? null,
        command: event.command ?? existing.command ?? null,
        outputLines: typeof event.outputLines === 'number' && Number.isFinite(event.outputLines)
          ? Math.max(0, Math.floor(event.outputLines))
          : existing.outputLines ?? null,
      };
      return next;
    }
    const item: AgentToolItem = {
      id: 'tool:' + event.toolCallId,
      kind: 'tool',
      toolCallId: event.toolCallId,
      title: event.title ?? event.toolCallId,
      toolKind: event.kind ?? 'tool',
      status,
      path: event.path ?? null,
      command: event.command ?? null,
      outputLines: typeof event.outputLines === 'number' && Number.isFinite(event.outputLines)
        ? Math.max(0, Math.floor(event.outputLines))
        : null,
    };
    return pushBounded(next, item, nested);
  }
  if (event.type === 'permission') {
    const next = [...freezeStreaming(items)];
    const item: AgentPermissionItem = {
      id: nextItemId(items, 'permission-'),
      kind: 'permission',
      title: event.title || 'Tool permission',
      toolKind: event.kind || 'other',
      allowed: event.allowed,
      reason: event.reason || (event.allowed ? 'Allowed by permission policy.' : 'Blocked by permission policy.'),
    };
    return pushBounded(next, item, nested);
  }
  if (event.type === 'subagent_message') {
    if (!event.text) return items;
    const direction = event.direction === 'out' ? 'out' : 'in';
    const id = 'submsg:' + direction + ':' + event.messageId;
    const next = [...freezeStreaming(items)];
    const index = next.findIndex((item) => item.id === id && item.kind === 'notice');
    const prefix = direction === 'in' ? 'From parent: ' : 'To parent: ';
    if (index !== -1) {
      const existing = next[index] as AgentNoticeItem;
      const combined = event.append ? existing.text + event.text : prefix + event.text;
      next[index] = { ...existing, text: boundedText(combined, MAX_SUBAGENT_NOTICE_CHARS) };
      return next;
    }
    const item: AgentNoticeItem = {
      id,
      kind: 'notice',
      tone: 'info',
      text: boundedText(prefix + event.text, MAX_SUBAGENT_NOTICE_CHARS),
    };
    return pushBounded(next, item, nested);
  }
  if (event.type === 'permission_request') {
    const next = [...freezeStreaming(items)];
    const requestId = event.requestId;
    if (!requestId) return next;
    const promptKind = normalizePermissionPromptKind(event.promptKind);
    const folders = normalizePermissionList(event.folders);
    const targets = normalizePermissionList(event.targets);
    const title = boundedText(event.title || 'Tool permission', MAX_PERMISSION_TITLE);
    const reason = boundedText(event.reason || 'Waiting for your permission.', MAX_PERMISSION_TEXT);
    const toolKind = event.kind || 'other';
    const pendingIndex = next.findIndex((item) => item.kind === 'permission' && item.requestId === requestId && item.status === 'pending');
    if (pendingIndex !== -1) {
      const existing = next[pendingIndex] as AgentPermissionItem;
      next[pendingIndex] = { ...existing, title, toolKind, reason, promptKind, folders, targets };
      return next;
    }
    const baseId = 'permission:' + requestId;
    let id = baseId;
    if (next.some((item) => item.id === id)) {
      let suffix = 2;
      while (next.some((item) => item.id === baseId + ':' + suffix)) suffix += 1;
      id = baseId + ':' + suffix;
    }
    const item: AgentPermissionItem = {
      id,
      kind: 'permission',
      requestId,
      title,
      toolKind,
      allowed: false,
      status: 'pending',
      reason,
      promptKind,
      folders,
      targets,
    };
    return pushBounded(next, item, nested);
  }
  if (event.type === 'elicitation') {
    const schema = isElicitationSchemaObject(event.schema) ? event.schema : {};
    const next = [...freezeStreaming(items)];
    const baseId = 'question:' + event.requestId;
    const pendingIndex = next.findIndex((item) => item.id === baseId && item.kind === 'question' && item.status === 'pending');
    if (pendingIndex !== -1) {
      const existing = next[pendingIndex] as AgentQuestionItem;
      next[pendingIndex] = {
        ...existing,
        message: boundedText(event.message || 'The agent asked a question.', MAX_QUESTION_MESSAGE),
        schema,
        toolCallId: event.toolCallId ?? existing.toolCallId ?? null,
      };
      return next;
    }
    // A provider (or a restored session) may reuse a request id after an earlier question was resolved or expired.
    // Keep the old transcript record untouched and append a fresh pending question with a unique item id.
    let id = baseId;
    if (next.some((item) => item.id === id)) {
      let suffix = 2;
      while (next.some((item) => item.id === baseId + ':' + suffix)) suffix += 1;
      id = baseId + ':' + suffix;
    }
    const item: AgentQuestionItem = {
      id,
      kind: 'question',
      requestId: event.requestId,
      message: boundedText(event.message || 'The agent asked a question.', MAX_QUESTION_MESSAGE),
      schema,
      status: 'pending',
      toolCallId: event.toolCallId ?? null,
    };
    return pushBounded(next, item, nested);
  }
  return items;
}

function questionResolution(event: Extract<AgentEvent, { type: 'elicitation_resolved' }>): Pick<AgentQuestionItem, 'status' | 'content' | 'answerSummary'> {
  const action = String(event.action || '').toLowerCase();
  if (action === 'accept') {
    const content = event.content && typeof event.content === 'object' && !Array.isArray(event.content)
      ? event.content
      : {};
    return { status: 'answered', content, answerSummary: null };
  }
  if (action === 'decline') return { status: 'declined', content: null, answerSummary: null };
  return {
    status: event.expired ? 'expired' : 'cancelled',
    content: null,
    answerSummary: typeof event.reason === 'string' && event.reason.trim() ? boundedText(event.reason.trim(), 240) : null,
  };
}

function resolveQuestionInTree(items: AgentItem[], event: Extract<AgentEvent, { type: 'elicitation_resolved' }>): AgentItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.kind === 'question' && item.requestId === event.requestId && item.status === 'pending') {
      changed = true;
      const resolved = questionResolution(event);
      const summary = resolved.status === 'answered' && resolved.content
        ? summarizeElicitationAnswer(item.schema, resolved.content)
        : resolved.answerSummary;
      return { ...item, ...resolved, answerSummary: summary };
    }
    if (item.kind === 'subagent') {
      const nested = resolveQuestionInTree(item.items, event);
      if (nested !== item.items) {
        changed = true;
        return { ...item, items: nested };
      }
    }
    return item;
  });
  return changed ? next : items;
}

function resolvePermissionInTree(items: AgentItem[], event: Extract<AgentEvent, { type: 'permission_resolved' }>): AgentItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (item.kind === 'permission' && item.requestId === event.requestId && item.status === 'pending') {
      changed = true;
      const allowed = event.allowed === true;
      const decision = typeof event.decision === 'string' ? event.decision : '';
      const status: AgentPermissionStatus = allowed ? 'allowed' : decision === 'cancelled' ? 'cancelled' : 'denied';
      const fallback = allowed ? 'Allowed by you.' : status === 'cancelled' ? 'The permission request was cancelled.' : 'Denied by you.';
      const reason = typeof event.reason === 'string' && event.reason.trim() ? boundedText(event.reason.trim(), MAX_PERMISSION_TEXT) : fallback;
      const folders = event.folders !== undefined ? normalizePermissionList(event.folders) : item.folders ?? [];
      const targets = event.targets !== undefined ? normalizePermissionList(event.targets) : item.targets ?? [];
      return { ...item, allowed, status, reason, folders, targets, byUser: true, decision: decision || null };
    }
    if (item.kind === 'subagent') {
      const nested = resolvePermissionInTree(item.items, event);
      if (nested !== item.items) {
        changed = true;
        return { ...item, items: nested };
      }
    }
    return item;
  });
  return changed ? next : items;
}

function updateSubagentDirect(items: AgentItem[], event: Extract<AgentEvent, { type: 'subagent_update' }>): AgentItem[] {
  const id = 'subagent:' + event.subagentId;
  const index = items.findIndex((item) => item.kind === 'subagent' && item.subagentId === event.subagentId);
  if (index !== -1) {
    const existing = items[index] as AgentSubagentItem;
    const nextState = typeof event.state === 'string' ? normalizeSubagentState(event.state, event.stopReason) : existing.state;
    const nextTitle = typeof event.title === 'string' && event.title.trim() ? boundedText(event.title.trim(), MAX_SUBAGENT_TITLE) : existing.title;
    const nextDescription = typeof event.description === 'string' && event.description.trim()
      ? boundedText(event.description.trim(), MAX_SUBAGENT_DESCRIPTION)
      : existing.description;
    const nextDepth = typeof event.depth === 'number' && Number.isFinite(event.depth) ? Math.max(1, Math.min(MAX_SUBAGENT_DEPTH, Math.round(event.depth))) : existing.depth;
    const nextStop = event.stopReason !== undefined ? (typeof event.stopReason === 'string' ? event.stopReason : null) : existing.stopReason;
    const nextCancelable = typeof event.cancelable === 'boolean' ? event.cancelable : existing.cancelable;
    const nextParent = event.parentSubagentId !== undefined ? event.parentSubagentId ?? null : existing.parentSubagentId;
    const next: AgentSubagentItem = {
      ...existing,
      title: nextTitle,
      description: nextDescription,
      depth: nextDepth,
      state: nextState,
      stopReason: nextStop,
      cancelable: nextCancelable,
      parentSubagentId: nextParent,
    };
    if (
      next.title === existing.title && next.description === existing.description && next.depth === existing.depth
      && next.state === existing.state && (next.stopReason ?? null) === (existing.stopReason ?? null)
      && next.cancelable === existing.cancelable && next.parentSubagentId === existing.parentSubagentId
    ) return items;
    const copy = [...items];
    copy[index] = next;
    return copy;
  }
  const item: AgentSubagentItem = {
    id,
    kind: 'subagent',
    subagentId: event.subagentId,
    parentSubagentId: event.parentSubagentId ?? null,
    depth: typeof event.depth === 'number' && Number.isFinite(event.depth) ? Math.max(1, Math.min(MAX_SUBAGENT_DEPTH, Math.round(event.depth))) : 1,
    title: typeof event.title === 'string' && event.title.trim() ? boundedText(event.title.trim(), MAX_SUBAGENT_TITLE) : 'Subagent',
    description: typeof event.description === 'string' ? boundedText(event.description.trim(), MAX_SUBAGENT_DESCRIPTION) : '',
    state: typeof event.state === 'string' ? normalizeSubagentState(event.state, event.stopReason) : 'running',
    stopReason: typeof event.stopReason === 'string' ? event.stopReason : null,
    cancelable: event.cancelable === true,
    items: [],
  };
  return [...items, item];
}

function applySubagentUpdate(items: AgentItem[], event: Extract<AgentEvent, { type: 'subagent_update' }>): AgentItem[] {
  const parentId = event.parentSubagentId ?? null;
  if (!parentId || !containsSubagent(items, parentId)) {
    return updateSubagentDirect(items, event);
  }
  return items.map((item) => {
    if (item.kind !== 'subagent') return item;
    if (item.subagentId === parentId) {
      const nested = updateSubagentDirect(item.items, event);
      return nested === item.items ? item : { ...item, items: nested };
    }
    if (!containsSubagent(item.items, parentId)) return item;
    const nested = applySubagentUpdate(item.items, event);
    return nested === item.items ? item : { ...item, items: nested };
  });
}

function routeEventToSubagent(
  items: AgentItem[],
  subagentId: string,
  event: Exclude<AgentEvent, { type: 'turn_started' } | { type: 'turn_finished' } | { type: 'commands_update' } | { type: 'compacted' } | { type: 'subagent_update' } | { type: 'elicitation_resolved' } | { type: 'permission_resolved' }>,
): AgentItem[] {
  if (!containsSubagent(items, subagentId)) {
    // A child event can arrive just before its announcement: keep a single placeholder that the update can fill in.
    const placeholder: AgentSubagentItem = {
      id: 'subagent:' + subagentId,
      kind: 'subagent',
      subagentId,
      parentSubagentId: null,
      depth: 1,
      title: 'Subagent',
      description: '',
      state: 'running',
      stopReason: null,
      cancelable: false,
      items: [],
    };
    return [...items, { ...placeholder, items: applyItemEvent([], event, true) }];
  }
  return items.map((item) => {
    if (item.kind !== 'subagent') return item;
    if (item.subagentId === subagentId) {
      const nested = applyItemEvent(item.items, event, true);
      return nested === item.items ? item : { ...item, items: nested };
    }
    if (!containsSubagent(item.items, subagentId)) return item;
    const nested = routeEventToSubagent(item.items, subagentId, event);
    return nested === item.items ? item : { ...item, items: nested };
  });
}

export function applyAgentEvent(state: AgentConversationState, event: AgentEvent): AgentConversationState {
  if (event.type === 'turn_started') {
    return { items: freezeStreaming(state.items), running: true };
  }
  if (event.type === 'commands_update' || event.type === 'compacted') {
    return state;
  }
  if (event.type === 'turn_finished') {
    const outcome: 'done' | 'failed' | 'cancelled' = event.error ? 'failed' : event.stopReason === 'cancelled' ? 'cancelled' : 'done';
    const frozen = finalizeAgentItems(state.items, outcome);
    let next: AgentConversationState = { items: frozen, running: false };
    if (event.error) {
      next = appendNotice(next, 'error', 'Agent error: ' + event.error);
    } else if (event.stopReason === 'cancelled') {
      next = appendNotice(next, 'info', 'Turn cancelled.');
    } else {
      const last = frozen[frozen.length - 1];
      if (last && last.kind === 'user' && last.command) {
        next = appendNotice(next, 'info', '/' + last.command + ' completed.');
      }
    }
    return next;
  }
  if (event.type === 'subagent_update') {
    if (!event.subagentId.trim()) return state;
    const items = applySubagentUpdate(state.items, event);
    return items === state.items ? state : { ...state, items };
  }
  if (event.type === 'elicitation_resolved') {
    const items = resolveQuestionInTree(state.items, event);
    return items === state.items ? state : { ...state, items };
  }
  if (event.type === 'permission_resolved') {
    const items = resolvePermissionInTree(state.items, event);
    return items === state.items ? state : { ...state, items };
  }
  const subagentId = typeof (event as { subagentId?: unknown }).subagentId === 'string' ? String((event as { subagentId: string }).subagentId) : null;
  if (subagentId) {
    const items = routeEventToSubagent(state.items, subagentId, event);
    return { ...state, items };
  }
  const items = applyItemEvent(state.items, event, false);
  return items === state.items ? state : { ...state, items };
}

export function mergeToolStatusLabel(status: AgentToolStatus): string {
  if (status === 'completed') return 'done';
  if (status === 'in_progress') return 'running';
  if (status === 'failed') return 'failed';
  if (status === 'pending') return 'pending';
  return 'unknown';
}

function normalizeSubagentStateForStorage(value: unknown): AgentSubagentState {
  const state = normalizeSubagentState(value);
  if (state === 'running' || state === 'requires_action') return 'idle';
  return state;
}

function normalizeItem(value: unknown, depth: number = 0): AgentItem | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== 'string') return null;
  if (raw.kind === 'user') {
    if (typeof raw.text !== 'string') return null;
    return {
      id: raw.id,
      kind: 'user',
      text: raw.text,
      contextLabel: typeof raw.contextLabel === 'string' ? raw.contextLabel : null,
      contextText: typeof raw.contextText === 'string' ? raw.contextText : null,
      command: typeof raw.command === 'string' && raw.command.trim() ? raw.command.trim() : null,
      ...(raw.auto === true ? { auto: true } : {}),
    };
  }
  if (raw.kind === 'assistant') {
    if (typeof raw.text !== 'string') return null;
    return {
      id: raw.id,
      kind: 'assistant',
      text: depth > 0 ? boundedText(raw.text, MAX_SUBAGENT_ASSISTANT_CHARS) : raw.text,
      streaming: false,
      messageId: typeof raw.messageId === 'string' ? raw.messageId : null,
    };
  }
  if (raw.kind === 'thought') {
    if (typeof raw.text !== 'string') return null;
    return {
      id: raw.id,
      kind: 'thought',
      text: boundedText(raw.text, MAX_THOUGHT_CHARS),
      streaming: false,
      messageId: typeof raw.messageId === 'string' ? raw.messageId : null,
    };
  }
  if (raw.kind === 'tool') {
    if (typeof raw.toolCallId !== 'string' || typeof raw.title !== 'string') return null;
    const rawCommand = typeof raw.command === 'string' ? raw.command.trim() : '';
    return {
      id: raw.id,
      kind: 'tool',
      toolCallId: raw.toolCallId,
      title: raw.title,
      toolKind: typeof raw.toolKind === 'string' ? raw.toolKind : 'tool',
      status: normalizeToolStatus(raw.status),
      path: typeof raw.path === 'string' ? raw.path : null,
      command: rawCommand ? boundedText(rawCommand, MAX_TOOL_COMMAND_CHARS) : null,
      outputLines: typeof raw.outputLines === 'number' && Number.isFinite(raw.outputLines) && raw.outputLines >= 0
        ? Math.floor(raw.outputLines)
        : null,
    };
  }
  if (raw.kind === 'permission') {
    if (typeof raw.title !== 'string') return null;
    const promptKind = normalizePermissionPromptKind(raw.promptKind);
    const rawStatus = typeof raw.status === 'string' ? raw.status : '';
    let status: AgentPermissionStatus = rawStatus === 'pending' || rawStatus === 'allowed' || rawStatus === 'denied' || rawStatus === 'cancelled'
      ? rawStatus
      : raw.allowed === true ? 'allowed' : 'denied';
    let allowed = raw.allowed === true;
    let reason = typeof raw.reason === 'string' ? boundedText(raw.reason, MAX_PERMISSION_TEXT) : '';
    // A prompt that was still waiting when the thread was saved can no longer be answered.
    if (status === 'pending') {
      status = 'cancelled';
      allowed = false;
      reason = itIsExpiredSummary;
    }
    const item: AgentPermissionItem = {
      id: raw.id,
      kind: 'permission',
      title: boundedText(raw.title, MAX_PERMISSION_TITLE),
      toolKind: typeof raw.toolKind === 'string' ? raw.toolKind : 'other',
      allowed,
      reason,
      status,
    };
    if (typeof raw.requestId === 'string' && raw.requestId.trim()) item.requestId = raw.requestId;
    if (promptKind !== 'other') item.promptKind = promptKind;
    const folders = normalizePermissionList(raw.folders);
    if (folders.length) item.folders = folders;
    const targets = normalizePermissionList(raw.targets);
    if (targets.length) item.targets = targets;
    if (raw.byUser === true) item.byUser = true;
    if (typeof raw.decision === 'string') item.decision = raw.decision;
    return item;
  }
  if (raw.kind === 'notice') {
    if (typeof raw.text !== 'string') return null;
    return {
      id: raw.id,
      kind: 'notice',
      tone: raw.tone === 'error' ? 'error' : 'info',
      text: raw.text,
    };
  }
  if (raw.kind === 'question') {
    if (typeof raw.requestId !== 'string' || !raw.requestId.trim() || typeof raw.message !== 'string') return null;
    if (!isElicitationSchemaObject(raw.schema)) return null;
    const statusRaw = typeof raw.status === 'string' ? raw.status : '';
    const status: AgentQuestionStatus = statusRaw === 'pending'
      ? 'expired'
      : statusRaw === 'answered' || statusRaw === 'declined' || statusRaw === 'cancelled' || statusRaw === 'expired'
        ? statusRaw
        : 'cancelled';
    const content = raw.content && typeof raw.content === 'object' && !Array.isArray(raw.content)
      ? raw.content as Record<string, unknown>
      : null;
    const summary = status === 'answered' && content
      ? summarizeElicitationAnswer(raw.schema, content)
      : typeof raw.answerSummary === 'string' && raw.answerSummary.trim()
        ? boundedText(raw.answerSummary.trim(), 400)
        : null;
    return {
      id: raw.id,
      kind: 'question',
      requestId: raw.requestId,
      message: boundedText(raw.message, MAX_QUESTION_MESSAGE),
      schema: raw.schema,
      status,
      content: status === 'answered' ? content : null,
      answerSummary: summary,
      toolCallId: typeof raw.toolCallId === 'string' ? raw.toolCallId : null,
    };
  }
  if (raw.kind === 'subagent') {
    const subagentId = typeof raw.subagentId === 'string' ? raw.subagentId.trim() : '';
    if (!subagentId) return null;
    const storedDepth = Math.max(1, Math.min(MAX_SUBAGENT_DEPTH, depth + 1));
    const nestedRaw = Array.isArray(raw.items) && storedDepth < MAX_SUBAGENT_DEPTH ? raw.items : [];
    const nestedItems = nestedRaw
      .map((item) => normalizeItem(item, storedDepth))
      .filter((item): item is AgentItem => item !== null)
      .slice(-MAX_SUBAGENT_ITEMS);
    return {
      id: raw.id,
      kind: 'subagent',
      subagentId,
      parentSubagentId: typeof raw.parentSubagentId === 'string' && raw.parentSubagentId.trim() ? raw.parentSubagentId : null,
      depth: storedDepth,
      title: typeof raw.title === 'string' && raw.title.trim() ? boundedText(raw.title.trim(), MAX_SUBAGENT_TITLE) : 'Subagent',
      description: typeof raw.description === 'string' ? boundedText(raw.description.trim(), MAX_SUBAGENT_DESCRIPTION) : '',
      state: normalizeSubagentStateForStorage(raw.state),
      stopReason: typeof raw.stopReason === 'string' ? raw.stopReason : null,
      cancelable: raw.cancelable === true,
      items: nestedItems,
    };
  }
  return null;
}

export interface PendingAgentQuestion {
  item: AgentQuestionItem;
  subagentTitles: string[];
}

export function collectPendingQuestions(items: AgentItem[], subagentTitles: string[] = []): PendingAgentQuestion[] {
  const pending: PendingAgentQuestion[] = [];
  for (const item of items) {
    if (item.kind === 'question' && item.status === 'pending') {
      pending.push({ item, subagentTitles });
    } else if (item.kind === 'subagent') {
      pending.push(...collectPendingQuestions(item.items, [...subagentTitles, item.title]));
    }
  }
  return pending;
}


export interface PendingAgentPermission {
  item: AgentPermissionItem;
  subagentTitles: string[];
}

export function collectPendingPermissions(items: AgentItem[], subagentTitles: string[] = []): PendingAgentPermission[] {
  const pending: PendingAgentPermission[] = [];
  for (const item of items) {
    if (item.kind === 'permission' && item.status === 'pending') {
      pending.push({ item, subagentTitles });
    } else if (item.kind === 'subagent') {
      pending.push(...collectPendingPermissions(item.items, [...subagentTitles, item.title]));
    }
  }
  return pending;
}

export function normalizeAgentThread(value: unknown, repoPath: string, scope: string | null = null): AgentThread {
  const empty = createEmptyAgentThread(repoPath, null, scope);
  if (!value || typeof value !== 'object') return empty;
  const raw = value as Record<string, unknown>;
  if (raw.version !== 1) return empty;
  if (typeof raw.repoPath === 'string' && raw.repoPath !== repoPath) return empty;
  const rawScope = typeof raw.scope === 'string' && raw.scope.trim() ? raw.scope.trim() : null;
  if (rawScope !== (scope ?? null)) return empty;
  const items = Array.isArray(raw.items)
    ? raw.items.map((item) => normalizeItem(item, 0)).filter((item): item is AgentItem => item !== null)
    : [];
  return {
    version: 1,
    repoPath,
    ...(scope ? { scope } : {}),
    provider: normalizeAgentProviderId(raw.provider),
    sessionId: typeof raw.sessionId === 'string' && raw.sessionId.trim() ? raw.sessionId : null,
    model: typeof raw.model === 'string' && raw.model.trim() ? raw.model : null,
    effort: typeof raw.effort === 'string' && raw.effort.trim() ? raw.effort : null,
    ...(typeof raw.skillSignature === 'string' && raw.skillSignature.trim() ? { skillSignature: raw.skillSignature.trim() } : {}),
    items,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
  };
}

export function buildAgentThread(
  repoPath: string,
  sessionId: string | null,
  model: string | null,
  items: AgentItem[],
  now: number = Date.now(),
  scope: string | null = null,
  effort: string | null = null,
  provider: AgentProviderId = 'opencode',
  skillSignature: string | null = null,
): AgentThread {
  return {
    version: 1,
    repoPath,
    ...(scope ? { scope } : {}),
    provider: normalizeAgentProviderId(provider),
    sessionId,
    model,
    effort,
    ...(skillSignature ? { skillSignature } : {}),
    items: freezeStreaming(items).map((item) => (item.kind === 'user' ? { ...item } : item)),
    updatedAt: now,
  };
}

export function modelConfigOption(session: AgentSessionInfo | null): AgentConfigOption | null {
  if (!session) return null;
  return session.configOptions.find((option) => option.id === 'model') ?? null;
}

export function modelOptionsFor(session: AgentSessionInfo | null): AgentConfigOptionValue[] {
  const option = modelConfigOption(session);
  if (!option || !Array.isArray(option.options)) return [];
  return option.options.filter(
    (item): item is AgentConfigOptionValue => !!item && typeof item.value === 'string' && item.value.length > 0,
  );
}

export function currentModelFor(session: AgentSessionInfo | null, fallback: string | null = null): string | null {
  const option = modelConfigOption(session);
  if (option && typeof option.currentValue === 'string' && option.currentValue) return option.currentValue;
  return fallback;
}

export function sessionConfigOption(session: AgentSessionInfo | null, id: string): AgentConfigOption | null {
  if (!session) return null;
  return session.configOptions.find((option) => option.id === id) ?? null;
}

export function configOptionsFor(session: AgentSessionInfo | null, id: string): AgentConfigOptionValue[] {
  const option = sessionConfigOption(session, id);
  if (!option || !Array.isArray(option.options)) return [];
  return option.options.filter(
    (item): item is AgentConfigOptionValue => !!item && typeof item.value === 'string' && item.value.length > 0,
  );
}

export function currentConfigValue(session: AgentSessionInfo | null, id: string, fallback: string | null = null): string | null {
  const option = sessionConfigOption(session, id);
  if (option && typeof option.currentValue === 'string' && option.currentValue) return option.currentValue;
  return fallback;
}

export function withConfigValue(
  configOptions: AgentConfigOption[],
  id: string,
  value: string,
): AgentConfigOption[] {
  return configOptions.map((option) => (option.id === id ? { ...option, currentValue: value } : option));
}

export interface ModelOptionGroup {
  group: string;
  options: Array<{ value: string; label: string; description?: string }>;
}

export function groupModelOptions(options: AgentConfigOptionValue[]): ModelOptionGroup[] {
  const groups: ModelOptionGroup[] = [];
  const indexByGroup = new Map<string, number>();
  for (const option of options) {
    const name = option.name?.trim() || option.value;
    const parts = name.split(' / ');
    const group = parts.length > 1 ? parts[0] : 'Models';
    const label = parts.length > 1 ? parts.slice(1).join(' / ') : name;
    let index = indexByGroup.get(group);
    if (index === undefined) {
      index = groups.length;
      indexByGroup.set(group, index);
      groups.push({ group, options: [] });
    }
    groups[index].options.push({ value: option.value, label, description: option.description });
  }
  return groups;
}

const MAX_ATTACHMENT_CHARS = 6000;

function boundedAttachmentText(text: string): string {
  const trimmed = text.trim();
  if (trimmed.length <= MAX_ATTACHMENT_CHARS) return trimmed;
  return trimmed.slice(0, MAX_ATTACHMENT_CHARS) + '\n… (context truncated)';
}

export function makeAgentAttachment(key: string, label: string, text: string): AgentAttachment | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  return { key, label: label.trim() || key, text: boundedAttachmentText(trimmed) };
}

export function attachmentFromGuideScope(scope: GuideScope): AgentAttachment {
  let label = scope.label.replace(/^Ask about /, '').trim();
  if (label === 'this flow') {
    const match = /^Flow "([^"]+)"/m.exec(scope.context);
    label = match ? 'Flow · ' + match[1] : 'Flow';
  }
  return {
    key: scope.key,
    label: label || scope.key,
    text: boundedAttachmentText(scope.context),
  };
}

export function buildPluginWorkspaceNote(root: string | null | undefined): string | null {
  const pathValue = root?.trim();
  if (!pathValue) return null;
  return '[Lantern granted plugin workspace · writable]\nEdits are allowed only inside this folder:\n' + pathValue + '\nDo not edit repository files or any other path.\n[End workspace access]';
}

export function buildAgentPrompt(
  text: string,
  attachment: AgentAttachment | null,
  pluginSkillPreamble: string | null = null,
  pluginWorkspaceRoot: string | null = null,
): string {
  const question = text.trim();
  const preamble = pluginSkillPreamble?.trim();
  const workspaceNote = buildPluginWorkspaceNote(pluginWorkspaceRoot);
  let prompt = [preamble, workspaceNote, question].filter((part): part is string => Boolean(part)).join('\n\n');
  if (attachment) {
    prompt +=
      '\n\n[Lantern context attached · ' +
      attachment.label +
      ']\n' +
      attachment.text +
      '\n[End attached context]';
  }
  return prompt;
}

/* ---------- read-only message rendering helpers ---------- */

const CODE_EXTENSIONS = new Set([
  'py', 'pyi', 'tsx', 'ts', 'jsx', 'js', 'mjs', 'cjs', 'rs', 'json', 'md', 'mdx', 'toml', 'yaml', 'yml', 'css', 'html', 'sh', 'sql', 'txt',
]);

export interface AgentTextSegment {
  type: 'text' | 'code';
  text: string;
  lang?: string;
}

export function splitAgentMessage(text: string): AgentTextSegment[] {
  const segments: AgentTextSegment[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    const open = text.indexOf('```', cursor);
    if (open === -1) {
      if (cursor < text.length) segments.push({ type: 'text', text: text.slice(cursor) });
      break;
    }
    if (open > cursor) segments.push({ type: 'text', text: text.slice(cursor, open) });
    const afterOpen = open + 3;
    const lineEnd = text.indexOf('\n', afterOpen);
    const hasLangLine = lineEnd !== -1 && /^[A-Za-z0-9_+-]*\s*$/.test(text.slice(afterOpen, lineEnd));
    const lang = hasLangLine ? text.slice(afterOpen, lineEnd).trim() : '';
    const bodyStart = hasLangLine ? lineEnd + 1 : afterOpen;
    const close = text.indexOf('```', bodyStart);
    if (close === -1) {
      segments.push({ type: 'code', text: text.slice(bodyStart), lang });
      break;
    }
    segments.push({ type: 'code', text: text.slice(bodyStart, close).replace(/\n$/, ''), lang });
    cursor = close + 3;
    if (text[cursor] === '\n') cursor += 1;
  }
  return segments;
}

export interface AgentInlineToken {
  type: 'text' | 'code' | 'citation';
  text: string;
  path?: string;
  lines?: string;
  resolved?: boolean;
}

function cleanCitationPath(raw: string): string {
  return raw.trim().replace(/^\.\//, '').replace(/[),.;:]+$/, '');
}

export function resolveCitationPath(rawPath: string, repoFiles: string[]): string | null {
  const clean = cleanCitationPath(rawPath);
  if (!clean) return null;
  if (repoFiles.includes(clean)) return clean;
  const suffix = '/' + clean;
  const matches = repoFiles.filter((file) => file.endsWith(suffix));
  return matches.length === 1 ? matches[0] : null;
}

function looksLikeCodePath(raw: string): boolean {
  const clean = cleanCitationPath(raw);
  const dot = clean.lastIndexOf('.');
  if (dot <= 0 || dot === clean.length - 1) return false;
  const ext = clean.slice(dot + 1).toLowerCase();
  return CODE_EXTENSIONS.has(ext);
}

function citationFromSpec(rawSpec: string, repoFiles: string[]): { path: string; lines: string; resolved: boolean; target: string } | null {
  const trimmed = rawSpec.trim();
  const match = /^([A-Za-z0-9_./-]+\.[A-Za-z0-9]+)(?::(\d+)(?:[-–]L?(\d+))?|\s+L(\d+)(?:[-–]L?(\d+))?)?$/.exec(trimmed);
  if (!match) return null;
  const rawPath = match[1];
  if (!looksLikeCodePath(rawPath)) return null;
  const start = match[2] ?? match[4] ?? null;
  const end = match[3] ?? match[5] ?? null;
  const lines = start ? (end ? start + '–' + end : start) : '';
  const target = resolveCitationPath(rawPath, repoFiles);
  return { path: rawPath, lines, resolved: Boolean(target), target: target ?? rawPath };
}

const INLINE_CITATION = /`([^`\n]+)`|((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.[A-Za-z0-9]+)(?::(\d+)(?:[-–]L?(\d+))?|\s+L(\d+)(?:[-–]L?(\d+))?)?/g;

export function parseInlineAgentText(text: string, repoFiles: string[]): AgentInlineToken[] {
  const tokens: AgentInlineToken[] = [];
  let cursor = 0;
  INLINE_CITATION.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_CITATION.exec(text)) !== null) {
    const start = match.index;
    const full = match[0];
    if (start > cursor) tokens.push({ type: 'text', text: text.slice(cursor, start) });
    if (match[1] !== undefined) {
      const spec = match[1];
      const citation = citationFromSpec(spec, repoFiles);
      if (citation && (citation.resolved || spec.includes('/'))) {
        tokens.push({
          type: 'citation',
          text: spec,
          path: citation.target,
          lines: citation.lines,
          resolved: citation.resolved,
        });
      } else {
        tokens.push({ type: 'code', text: spec });
      }
    } else {
      const rawPath = match[2];
      const before = start > 0 ? text[start - 1] : '';
      if (/[A-Za-z0-9_]/.test(before) || !looksLikeCodePath(rawPath)) {
        tokens.push({ type: 'text', text: full });
        cursor = start + full.length;
        continue;
      }
      const startLine = match[3] ?? match[5] ?? '';
      const endLine = match[4] ?? match[6] ?? '';
      const lines = startLine ? (endLine ? startLine + '–' + endLine : startLine) : '';
      const target = resolveCitationPath(rawPath, repoFiles);
      if (target || rawPath.includes('/')) {
        tokens.push({
          type: 'citation',
          text: full,
          path: target ?? rawPath,
          lines,
          resolved: Boolean(target),
        });
      } else {
        tokens.push({ type: 'text', text: full });
      }
    }
    cursor = start + full.length;
  }
  if (cursor < text.length) tokens.push({ type: 'text', text: text.slice(cursor) });
  return tokens;
}

/* ---------- conversation history + OpenCode command helpers ---------- */

function normalizeHistoryText(value: string, maxChars: number, fallback: string): string {
  const normalized = value.split(/\s+/).filter(Boolean).join(' ');
  if (!normalized) return fallback;
  if (normalized.length <= maxChars) return normalized;
  return normalized.slice(0, Math.max(1, maxChars - 1)) + '…';
}

export function newAgentConversationId(now: number = Date.now()): string {
  const random = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return 'c-' + now.toString(36) + '-' + random;
}

export function buildAgentConversationMeta(
  id: string,
  thread: AgentThread,
  createdAt: number | null,
  now: number = Date.now(),
): AgentConversationMeta {
  const firstUser = thread.items.find((item): item is AgentUserItem => item.kind === 'user' && item.text.trim().length > 0);
  const lastText = [...thread.items]
    .reverse()
    .find((item): item is AgentUserItem | Extract<AgentItem, { kind: 'assistant' }> | Extract<AgentItem, { kind: 'notice' }> =>
      item.kind === 'user' || item.kind === 'assistant' || item.kind === 'notice');
  const updatedAt = Number.isFinite(thread.updatedAt) && thread.updatedAt > 0 ? Math.round(thread.updatedAt) : now;
  const created = createdAt && createdAt > 0 ? Math.round(createdAt) : updatedAt;
  return {
    id,
    title: normalizeHistoryText(firstUser?.text ?? '', 56, 'Untitled conversation'),
    createdAt: created,
    updatedAt: Math.max(updatedAt, created),
    model: thread.model && thread.model.trim() ? thread.model.trim() : null,
    sessionId: thread.sessionId && thread.sessionId.trim() ? thread.sessionId.trim() : null,
    turns: thread.items.filter((item) => item.kind === 'user').length,
    preview: normalizeHistoryText(lastText && 'text' in lastText ? lastText.text : '', 120, ''),
  };
}

export type AgentHistoryGroup = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Older';

export function agentHistoryGroup(updatedAt: number, now: number = Date.now()): AgentHistoryGroup {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const today = start.getTime();
  const day = 24 * 60 * 60 * 1000;
  if (updatedAt >= today) return 'Today';
  if (updatedAt >= today - day) return 'Yesterday';
  if (updatedAt >= today - 7 * day) return 'Previous 7 days';
  return 'Older';
}

/** Returns the filter query when the composer holds a slash command prefix, otherwise null. */
export function commandPaletteQuery(text: string): string | null {
  const match = /^\/([A-Za-z0-9._-]*)$/.exec(text);
  return match ? match[1].toLowerCase() : null;
}

export function filterAgentCommands(commands: AgentCommandInfo[], query: string): AgentCommandInfo[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return commands;
  return commands.filter((command) => command.name.toLowerCase().includes(needle) || command.description.toLowerCase().includes(needle));
}

/** The OpenCode command or skill matched by the leading slash token, when advertised in the session catalog. */
export function openCodeCommandFor(text: string, commands: AgentCommandInfo[]): AgentCommandInfo | null {
  const match = /^\/([A-Za-z0-9][A-Za-z0-9._-]*)(?=[ 	]|$)/.exec(text.trimStart());
  if (!match) return null;
  const name = match[1].toLowerCase();
  return commands.find((command) => command.name.toLowerCase() === name) ?? null;
}
