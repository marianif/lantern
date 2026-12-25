import type { AgentConversationMeta, AgentHistoryIndex } from '../types';
import { agentHistoryGroup } from './agent';

/* ---------- shell mode ---------- */

export type ShellMode = 'workbench' | 'agent';
export const SHELL_MODE_STORAGE_KEY = 'lantern-shell-mode-v1';

export function parseShellMode(raw: unknown): ShellMode {
  return raw === 'agent' ? 'agent' : 'workbench';
}

/* ---------- agent workspace rail metadata (local, UI-only) ---------- */

export type AgentThreadSort = 'recent' | 'custom' | 'az';

export interface AgentWorkspaceMeta {
  /** Conversation ids pinned to the top, in manual order. */
  pinned: string[];
  /** Conversation ids in manual order for the Recent list (used when sort is custom). */
  order: string[];
  /** User-set thread titles, keyed by conversation id. */
  titles: Record<string, string>;
}

export interface AgentWorkspaceState {
  sort: AgentThreadSort;
  meta: AgentWorkspaceMeta;
}

export const AGENT_WORKSPACE_STORAGE_KEY = 'lantern-agent-workspace-v1';

export function emptyWorkspaceMeta(): AgentWorkspaceMeta {
  return { pinned: [], order: [], titles: {} };
}

export function emptyWorkspaceState(): AgentWorkspaceState {
  return { sort: 'recent', meta: emptyWorkspaceMeta() };
}

export function workspaceStateKey(repoPath: string, scopeKey: string | null): string {
  return repoPath + '::' + (scopeKey ?? '');
}

function cleanIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of raw) {
    if (typeof value !== 'string') continue;
    const id = value.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

function cleanTitles(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value !== 'string') continue;
    const title = value.trim().slice(0, 120);
    if (id.trim() && title) out[id.trim()] = title;
  }
  return out;
}

export function parseSortMode(raw: unknown): AgentThreadSort {
  return raw === 'custom' || raw === 'az' ? raw : 'recent';
}

export function parseWorkspaceState(raw: unknown): AgentWorkspaceState {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return emptyWorkspaceState();
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return emptyWorkspaceState();
  const obj = value as Record<string, unknown>;
  const metaRaw = obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta) ? (obj.meta as Record<string, unknown>) : {};
  return {
    sort: parseSortMode(obj.sort),
    meta: {
      pinned: cleanIds(metaRaw.pinned),
      order: cleanIds(metaRaw.order),
      titles: cleanTitles(metaRaw.titles),
    },
  };
}

export function serializeWorkspaceState(state: AgentWorkspaceState): string {
  const normalized = parseWorkspaceState(state);
  return JSON.stringify(normalized);
}

export function parseWorkspaceStore(raw: unknown): Record<string, AgentWorkspaceState> {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, AgentWorkspaceState> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (key.trim()) out[key] = parseWorkspaceState(entry);
  }
  return out;
}

export function serializeWorkspaceStore(store: Record<string, AgentWorkspaceState>): string {
  const out: Record<string, AgentWorkspaceState> = {};
  for (const [key, entry] of Object.entries(store)) {
    if (key.trim()) out[key] = parseWorkspaceState(entry);
  }
  return JSON.stringify(out);
}

/* ---------- thread presentation + ordering ---------- */

export function threadDisplayTitle(meta: AgentConversationMeta, titles: Record<string, string>): string {
  const custom = titles[meta.id]?.trim();
  if (custom) return custom;
  const title = meta.title?.trim();
  return title || 'Untitled thread';
}

export function threadModelLabel(model: string | null | undefined, fallback: string): string {
  const trimmed = (model ?? '').trim();
  if (!trimmed) return fallback;
  const tail = trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : trimmed;
  return tail.replace(/-/g, ' ');
}

export function threadStamp(updatedAt: number, now: number = Date.now()): string {
  const date = new Date(updatedAt);
  if (agentHistoryGroup(updatedAt, now) === 'Today') {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function pinnedThreads(conversations: AgentConversationMeta[], meta: AgentWorkspaceMeta): AgentConversationMeta[] {
  const byId = new Map(conversations.map((item) => [item.id, item]));
  const out: AgentConversationMeta[] = [];
  const seen = new Set<string>();
  for (const id of meta.pinned) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

export function recentThreads(
  conversations: AgentConversationMeta[],
  state: AgentWorkspaceState,
): AgentConversationMeta[] {
  const pinned = new Set(state.meta.pinned);
  const unpinned = conversations.filter((item) => !pinned.has(item.id));
  if (state.sort === 'az') {
    return [...unpinned].sort((a, b) => threadDisplayTitle(a, state.meta.titles).localeCompare(threadDisplayTitle(b, state.meta.titles), 'en', { sensitivity: 'base' }));
  }
  if (state.sort === 'custom') {
    const byId = new Map(unpinned.map((item) => [item.id, item]));
    const out: AgentConversationMeta[] = [];
    const seen = new Set<string>();
    for (const id of state.meta.order) {
      const item = byId.get(id);
      if (!item || seen.has(id)) continue;
      seen.add(id);
      out.push(item);
    }
    const fresh = unpinned
      .filter((item) => !seen.has(item.id))
      .sort((a, b) => b.updatedAt - a.updatedAt);
    return [...fresh, ...out];
  }
  return [...unpinned].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function filterThreads(
  conversations: AgentConversationMeta[],
  query: string,
  titles: Record<string, string>,
): AgentConversationMeta[] {
  const norm = query.trim().toLowerCase();
  if (!norm) return conversations;
  return conversations.filter((item) => {
    const text = [threadDisplayTitle(item, titles), item.title, item.preview, item.model ?? ''].join(' ').toLowerCase();
    return text.includes(norm);
  });
}

export function moveInList(ids: string[], fromId: string, targetId: string, before: boolean): string[] {
  const from = ids.indexOf(fromId);
  if (from < 0 || fromId === targetId) return ids;
  const next = [...ids];
  next.splice(from, 1);
  let target = next.indexOf(targetId);
  if (target < 0) target = next.length - 1;
  if (!before) target += 1;
  next.splice(target, 0, fromId);
  return next;
}

export function moveByOffset(ids: string[], id: string, offset: number): string[] {
  const from = ids.indexOf(id);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= ids.length) return ids;
  const next = [...ids];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

export function setPinned(meta: AgentWorkspaceMeta, id: string, pinned: boolean, currentPinnedOrder: string[] = meta.pinned): AgentWorkspaceMeta {
  const without = meta.pinned.filter((item) => item !== id);
  if (!pinned) return { ...meta, pinned: without };
  const ordered = currentPinnedOrder.filter((item) => item !== id && without.includes(item));
  for (const existing of without) {
    if (!ordered.includes(existing)) ordered.push(existing);
  }
  ordered.push(id);
  return { ...meta, pinned: ordered };
}

export function setPinnedOrder(meta: AgentWorkspaceMeta, orderedVisibleIds: string[]): AgentWorkspaceMeta {
  // Reorder only the ids present in the visible list; keep hidden pinned ids at the end.
  const visible = new Set(orderedVisibleIds);
  const hidden = meta.pinned.filter((id) => !visible.has(id));
  return { ...meta, pinned: [...orderedVisibleIds, ...hidden] };
}

export function setCustomOrder(meta: AgentWorkspaceMeta, orderedIds: string[]): AgentWorkspaceMeta {
  return { ...meta, order: [...orderedIds] };
}

export function renameThread(meta: AgentWorkspaceMeta, id: string, title: string | null): AgentWorkspaceMeta {
  const titles = { ...meta.titles };
  const clean = (title ?? '').trim().slice(0, 120);
  if (clean) titles[id] = clean;
  else delete titles[id];
  return { ...meta, titles };
}

/* ---------- per-thread Context pane preference ---------- */

export type AgentContextTab = 'flow' | 'system' | 'files';

export interface AgentContextPref {
  open: boolean;
  tab: AgentContextTab;
}

export const AGENT_CONTEXT_STORAGE_KEY = 'lantern-agent-context-v1';

export function parseContextTab(raw: unknown): AgentContextTab | null {
  return raw === 'flow' || raw === 'system' || raw === 'files' ? raw : null;
}

export function parseContextPref(raw: unknown): AgentContextPref | null {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const tab = parseContextTab(obj.tab);
  if (!tab || typeof obj.open !== 'boolean') return null;
  return { open: obj.open, tab };
}

export function parseContextStore(raw: unknown): Record<string, AgentContextPref> {
  let value = raw;
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, AgentContextPref> = {};
  for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
    if (!key.trim()) continue;
    let parsed: AgentContextPref | null = null;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
      const obj = entry as Record<string, unknown>;
      const tab = parseContextTab(obj.tab);
      if (tab && typeof obj.open === 'boolean') parsed = { open: obj.open, tab };
    }
    if (parsed) out[key] = parsed;
  }
  return out;
}

export function serializeContextStore(store: Record<string, AgentContextPref>): string {
  const out: Record<string, AgentContextPref> = {};
  for (const [key, entry] of Object.entries(store)) {
    const parsed = parseContextPref(entry);
    if (key.trim() && parsed) out[key] = parsed;
  }
  return JSON.stringify(out);
}

export function contextThreadKey(repoPath: string, scopeKey: string | null, conversationId: string | null): string {
  return repoPath + '::' + (scopeKey ?? '') + '::' + (conversationId ?? 'blank');
}

/* ---------- AgentPanel <-> shell bridge ---------- */

export interface AgentWorkspaceSnapshot {
  repoPath: string;
  scopeKey: string | null;
  providerId: string;
  providerName: string;
  ready: boolean;
  conversationId: string | null;
  history: AgentHistoryIndex;
  historyLoading: boolean;
  historyError: string | null;
  running: boolean;
  initializing: boolean;
  switching: boolean;
}

export interface DeletedAgentConversation {
  id: string;
  meta: AgentConversationMeta;
  thread: unknown;
  wasActive: boolean;
}

export interface AgentWorkspaceApi {
  openConversation(id: string): Promise<void>;
  startNewSession(): Promise<void>;
  deleteConversation(id: string): Promise<DeletedAgentConversation | null>;
  restoreConversation(deleted: DeletedAgentConversation): Promise<void>;
  refreshHistory(): Promise<void>;
}

export const UNDO_DELETE_MS = 7000;
