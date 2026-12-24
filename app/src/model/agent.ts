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

export const AGENT_PROVIDER_IDS: AgentProviderId[] = ['opencode', 'codex', 'claude'];

const AGENT_PROVIDER_NAMES: Record<AgentProviderId, string> = {
  opencode: 'OpenCode',
  codex: 'Codex',
  claude: 'Claude',
};

/** Coerces an unknown persisted/provider id to a supported provider id (default OpenCode). */
export function normalizeAgentProviderId(value: unknown): AgentProviderId {
  return typeof value === 'string' && (AGENT_PROVIDER_IDS as string[]).includes(value)
    ? (value as AgentProviderId)
    : 'opencode';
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

/**
 * Picks the provider to show after a probe: a stored id stays selected when the probe knows it
 * (even if unavailable, so its off state is visible); otherwise prefer the first ready provider in
 * OpenCode → Codex → Claude order, falling back to the first entry.
 */
export function resolveAgentProviderId(
  providers: AgentProviderInfo[],
  storedId?: string | null,
): AgentProviderId {
  const stored = typeof storedId === 'string' ? storedId.trim() : '';
  if (stored && providers.some((provider) => provider.id === stored)) {
    return normalizeAgentProviderId(stored);
  }
  for (const id of AGENT_PROVIDER_IDS) {
    const provider = providers.find((item) => item.id === id);
    if (provider && provider.available && provider.acp) return id;
  }
  const first = providers[0]?.id;
  return first ? normalizeAgentProviderId(first) : 'opencode';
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
}

export interface AgentPermissionItem {
  id: string;
  kind: 'permission';
  title: string;
  toolKind: string;
  allowed: boolean;
  reason: string;
}

export interface AgentNoticeItem {
  id: string;
  kind: 'notice';
  tone: 'info' | 'error';
  text: string;
}

export type AgentItem =
  | AgentUserItem
  | AgentAssistantItem
  | AgentToolItem
  | AgentPermissionItem
  | AgentNoticeItem;

export type AgentEvent =
  | { repoPath: string; sessionId: string; type: 'turn_started' }
  | { repoPath: string; sessionId: string; type: 'compacted' }
  | { repoPath: string; sessionId: string; type: 'commands_update'; commands: AgentCommandInfo[] }
  | { repoPath: string; sessionId: string; type: 'message_chunk'; messageId?: string | null; text: string }
  | {
      repoPath: string;
      sessionId: string;
      type: 'tool_call' | 'tool_call_update';
      toolCallId: string;
      title?: string;
      kind?: string;
      status?: string;
      path?: string | null;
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
    return item;
  });
  return changed ? next : items;
}

function appendNotice(state: AgentConversationState, tone: 'info' | 'error', text: string): AgentConversationState {
  const items = [...freezeStreaming(state.items), { id: nextItemId(state.items, 'notice-'), kind: 'notice' as const, tone, text }];
  return { ...state, items };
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

export function failAgentTurn(state: AgentConversationState, message: string): AgentConversationState {
  return appendNotice({ items: freezeStreaming(state.items), running: false }, 'error', message);
}

export function applyAgentEvent(state: AgentConversationState, event: AgentEvent): AgentConversationState {
  if (event.type === 'turn_started') {
    return { items: freezeStreaming(state.items), running: true };
  }
  if (event.type === 'commands_update' || event.type === 'compacted') {
    return state;
  }
  if (event.type === 'message_chunk') {
    if (!event.text) return state;
    const items = [...state.items];
    const last = items[items.length - 1];
    if (last && last.kind === 'assistant' && last.streaming) {
      items[items.length - 1] = { ...last, text: last.text + event.text };
      return { ...state, items };
    }
    items.push({
      id: nextItemId(state.items, 'assistant-'),
      kind: 'assistant',
      text: event.text,
      streaming: true,
      messageId: event.messageId ?? null,
    });
    return { ...state, items };
  }
  if (event.type === 'tool_call' || event.type === 'tool_call_update') {
    const items = [...freezeStreaming(state.items)];
    const index = items.findIndex((item) => item.kind === 'tool' && item.toolCallId === event.toolCallId);
    const status = normalizeToolStatus(event.status);
    if (index !== -1) {
      const existing = items[index] as AgentToolItem;
      items[index] = {
        ...existing,
        title: event.title ?? existing.title,
        toolKind: event.kind ?? existing.toolKind,
        status,
        path: event.path ?? existing.path ?? null,
      };
    } else {
      const item: AgentToolItem = {
        id: 'tool:' + event.toolCallId,
        kind: 'tool',
        toolCallId: event.toolCallId,
        title: event.title ?? event.toolCallId,
        toolKind: event.kind ?? 'tool',
        status,
        path: event.path ?? null,
      };
      items.push(item);
    }
    return { ...state, items };
  }
  if (event.type === 'permission') {
    const items = [...freezeStreaming(state.items)];
    items.push({
      id: nextItemId(state.items, 'permission-'),
      kind: 'permission',
      title: event.title || 'Tool permission',
      toolKind: event.kind || 'other',
      allowed: event.allowed,
      reason: event.reason || (event.allowed ? 'Allowed in read-only policy.' : 'Read-only phase: request rejected.'),
    });
    return { ...state, items };
  }
  if (event.type === 'turn_finished') {
    const frozen = freezeStreaming(state.items);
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
  return state;
}

export function mergeToolStatusLabel(status: AgentToolStatus): string {
  if (status === 'completed') return 'done';
  if (status === 'in_progress') return 'running';
  if (status === 'failed') return 'failed';
  if (status === 'pending') return 'pending';
  return 'unknown';
}

function normalizeItem(value: unknown): AgentItem | null {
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
    };
  }
  if (raw.kind === 'assistant') {
    if (typeof raw.text !== 'string') return null;
    return {
      id: raw.id,
      kind: 'assistant',
      text: raw.text,
      streaming: false,
      messageId: typeof raw.messageId === 'string' ? raw.messageId : null,
    };
  }
  if (raw.kind === 'tool') {
    if (typeof raw.toolCallId !== 'string' || typeof raw.title !== 'string') return null;
    return {
      id: raw.id,
      kind: 'tool',
      toolCallId: raw.toolCallId,
      title: raw.title,
      toolKind: typeof raw.toolKind === 'string' ? raw.toolKind : 'tool',
      status: normalizeToolStatus(raw.status),
      path: typeof raw.path === 'string' ? raw.path : null,
    };
  }
  if (raw.kind === 'permission') {
    if (typeof raw.title !== 'string') return null;
    return {
      id: raw.id,
      kind: 'permission',
      title: raw.title,
      toolKind: typeof raw.toolKind === 'string' ? raw.toolKind : 'other',
      allowed: raw.allowed === true,
      reason: typeof raw.reason === 'string' ? raw.reason : '',
    };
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
  return null;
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
    ? raw.items.map(normalizeItem).filter((item): item is AgentItem => item !== null)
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
