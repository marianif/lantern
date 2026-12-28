import type { AgentConversationMeta, AgentHistoryIndex } from '../types';
import { agentHistoryGroup } from './agent';

/* ---------- shell mode ---------- */

export type ShellMode = 'workbench' | 'agent';
export const SHELL_MODE_STORAGE_KEY = 'lantern-shell-mode-v1';

export function parseShellMode(raw: unknown): ShellMode {
  return raw === 'agent' ? 'agent' : 'workbench';
}

/* ---------- Agent workspace: folders, threads, local UI state ---------- */

export type AgentThreadSort = 'recent' | 'custom' | 'az';

export interface AgentWorkspaceFolder {
  path: string;
  name: string;
  /** True for the repository currently open in the Workbench (never persisted in the extra folders list). */
  workbench?: boolean;
}

/** A history conversation tagged with the working folder it belongs to. */
export interface AgentWorkspaceThread extends Omit<AgentConversationMeta, 'id'> {
  /** Composite workspace id: folder + "::" + conversation id. */
  id: string;
  /** Conversation id inside its folder's history store. */
  conversationId: string;
  folder: string;
  folderName: string;
}

export interface AgentWorkspaceMeta {
  /** Composite thread keys pinned to the top, in manual order. */
  pinned: string[];
  /** Composite thread keys in manual order for the Recent list (used when sort is custom). */
  order: string[];
  /** User-set thread titles, keyed by composite thread key. */
  titles: Record<string, string>;
  /** Composite thread keys archived (read-only, hidden from the active list). */
  archived: string[];
}

export type AgentWorkspaceActive =
  | { kind: 'thread'; key: string; folder: string; conversationId: string }
  | { kind: 'draft'; folder: string };

export interface AgentWorkspaceState {
  sort: AgentThreadSort;
  /** Extra working folders chosen by the user (workbench + recent repositories are derived). */
  folders: AgentWorkspaceFolder[];
  meta: AgentWorkspaceMeta;
  /** Last active selection, restored on the next launch when the thread still exists. */
  active: AgentWorkspaceActive | null;
}

export type AgentWorkspaceFilter =
  | { mode: 'all' }
  | { mode: 'folder'; folder: string }
  | { mode: 'archived' };

export const AGENT_WORKSPACE_STORAGE_KEY = 'lantern-agent-workspace-v2';
export const AGENT_WORKSPACE_LEGACY_KEY = 'lantern-agent-workspace-v1';

export function emptyWorkspaceMeta(): AgentWorkspaceMeta {
  return { pinned: [], order: [], titles: {}, archived: [] };
}

export function emptyWorkspaceState(): AgentWorkspaceState {
  return { sort: 'recent', folders: [], meta: emptyWorkspaceMeta(), active: null };
}

/** Legacy key used by the single-folder workspace (v1) and per-thread Context preferences. */
export function workspaceStateKey(repoPath: string, scopeKey: string | null): string {
  return repoPath + '::' + (scopeKey ?? '');
}

export function workspaceThreadKey(folder: string, conversationId: string): string {
  return folder + '::' + conversationId;
}

export function folderDisplayName(folderPath: string): string {
  const parts = folderPath.split(/[\\/]/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : folderPath || 'Folder';
}

export function toWorkspaceThread(folder: AgentWorkspaceFolder, meta: AgentConversationMeta): AgentWorkspaceThread {
  return {
    ...meta,
    id: workspaceThreadKey(folder.path, meta.id),
    conversationId: meta.id,
    folder: folder.path,
    folderName: folder.name,
  };
}

export function toConversationMeta(thread: AgentWorkspaceThread): AgentConversationMeta {
  return {
    id: thread.conversationId,
    title: thread.title,
    createdAt: thread.createdAt,
    updatedAt: thread.updatedAt,
    model: thread.model,
    sessionId: thread.sessionId,
    turns: thread.turns,
    preview: thread.preview,
  };
}

export function buildWorkspaceFolders(
  workbench: { path: string; name: string } | null,
  extra: AgentWorkspaceFolder[],
  recent: Array<{ path: string; name: string }>,
): AgentWorkspaceFolder[] {
  const out: AgentWorkspaceFolder[] = [];
  const seen = new Set<string>();
  const push = (path: string, name: string, isWorkbench = false) => {
    const cleanPath = path.trim();
    if (!cleanPath || seen.has(cleanPath)) return;
    seen.add(cleanPath);
    const cleanName = name.trim() || folderDisplayName(cleanPath);
    out.push(isWorkbench ? { path: cleanPath, name: cleanName, workbench: true } : { path: cleanPath, name: cleanName });
  };
  if (workbench) push(workbench.path, workbench.name, true);
  for (const folder of extra) push(folder.path, folder.name);
  for (const repo of recent) push(repo.path, repo.name);
  return out;
}

/** Splits merged folder histories into active and archived thread lists using the archived key set. */
export function partitionWorkspaceThreads(
  folders: AgentWorkspaceFolder[],
  histories: Record<string, AgentHistoryIndex | undefined>,
  archivedKeys: string[],
): { active: AgentWorkspaceThread[]; archived: AgentWorkspaceThread[] } {
  const archivedSet = new Set(archivedKeys);
  const active: AgentWorkspaceThread[] = [];
  const archived: AgentWorkspaceThread[] = [];
  for (const folder of folders) {
    const index = histories[folder.path];
    if (!index) continue;
    for (const conversation of index.conversations) {
      const thread = toWorkspaceThread(folder, conversation);
      if (archivedSet.has(thread.id)) archived.push(thread);
      else active.push(thread);
    }
  }
  archived.sort((left, right) => right.updatedAt - left.updatedAt || left.id.localeCompare(right.id));
  return { active, archived };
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

function cleanExtraFolders(raw: unknown): AgentWorkspaceFolder[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: AgentWorkspaceFolder[] = [];
  for (const entry of raw) {
    const value = typeof entry === 'string' ? { path: entry, name: '' } : entry;
    if (!value || typeof value !== 'object' || Array.isArray(value)) continue;
    const obj = value as Record<string, unknown>;
    if (typeof obj.path !== 'string') continue;
    const path = obj.path.trim().slice(0, 1024);
    if (!path || seen.has(path) || out.length >= 40) continue;
    seen.add(path);
    const name = typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim().slice(0, 80) : folderDisplayName(path);
    out.push({ path, name });
  }
  return out;
}

export function parseWorkspaceActive(raw: unknown): AgentWorkspaceActive | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (obj.kind === 'draft') {
    const folder = typeof obj.folder === 'string' ? obj.folder.trim() : '';
    return folder ? { kind: 'draft', folder } : null;
  }
  if (obj.kind === 'thread') {
    const folder = typeof obj.folder === 'string' ? obj.folder.trim() : '';
    const conversationId = typeof obj.conversationId === 'string' ? obj.conversationId.trim() : '';
    if (!folder || !conversationId) return null;
    return { kind: 'thread', key: workspaceThreadKey(folder, conversationId), folder, conversationId };
  }
  return null;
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
    folders: cleanExtraFolders(obj.folders),
    meta: {
      pinned: cleanIds(metaRaw.pinned),
      order: cleanIds(metaRaw.order),
      titles: cleanTitles(metaRaw.titles),
      archived: cleanIds(metaRaw.archived),
    },
    active: parseWorkspaceActive(obj.active),
  };
}

export function serializeWorkspaceState(state: AgentWorkspaceState): string {
  return JSON.stringify(parseWorkspaceState(state));
}

/**
 * Reads the single-folder workspace metadata written by the B′ rail (v1) for one repo+scope
 * and lifts its pins, order, titles and sort into the multi-folder state keyed by the folder.
 */
export function migrateLegacyWorkspaceState(legacyRaw: unknown, legacyKey: string, folder: string): AgentWorkspaceState | null {
  let value = legacyRaw;
  if (typeof legacyRaw === 'string') {
    try {
      value = JSON.parse(legacyRaw);
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entry = (value as Record<string, unknown>)[legacyKey];
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const obj = entry as Record<string, unknown>;
  const metaRaw = obj.meta && typeof obj.meta === 'object' && !Array.isArray(obj.meta) ? (obj.meta as Record<string, unknown>) : {};
  const lift = (ids: string[]) => ids.map((id) => workspaceThreadKey(folder, id));
  const titles: Record<string, string> = {};
  for (const [id, title] of Object.entries(cleanTitles(metaRaw.titles))) titles[workspaceThreadKey(folder, id)] = title;
  return {
    sort: parseSortMode(obj.sort),
    folders: [],
    meta: {
      pinned: lift(cleanIds(metaRaw.pinned)),
      order: lift(cleanIds(metaRaw.order)),
      titles,
      archived: [],
    },
    active: null,
  };
}

/* ---------- thread presentation + ordering ---------- */

export function threadDisplayTitle(meta: { id: string; title: string }, titles: Record<string, string>): string {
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

export function pinnedThreads<T extends { id: string }>(conversations: T[], meta: AgentWorkspaceMeta): T[] {
  const byId = new Map(conversations.map((item) => [item.id, item]));
  const out: T[] = [];
  const seen = new Set<string>();
  for (const id of meta.pinned) {
    const item = byId.get(id);
    if (!item || seen.has(id)) continue;
    seen.add(id);
    out.push(item);
  }
  return out;
}

export function recentThreads<T extends { id: string; updatedAt: number; title: string }>(
  conversations: T[],
  state: { sort: AgentThreadSort; meta: AgentWorkspaceMeta },
): T[] {
  const pinned = new Set(state.meta.pinned);
  const unpinned = conversations.filter((item) => !pinned.has(item.id));
  if (state.sort === 'az') {
    return [...unpinned].sort((a, b) => threadDisplayTitle(a, state.meta.titles).localeCompare(threadDisplayTitle(b, state.meta.titles), 'en', { sensitivity: 'base' }));
  }
  if (state.sort === 'custom') {
    const byId = new Map(unpinned.map((item) => [item.id, item]));
    const out: T[] = [];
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

/** Pinned (manual order) first, then Recent in the active sort mode. */
export function orderedActiveThreads<T extends { id: string; updatedAt: number; title: string }>(
  threads: T[],
  state: { sort: AgentThreadSort; meta: AgentWorkspaceMeta },
): T[] {
  return [...pinnedThreads(threads, state.meta), ...recentThreads(threads, state)];
}

export interface AgentWorkspaceSearchable {
  id: string;
  title: string;
  preview: string;
  model: string | null;
  folder?: string;
  folderName?: string;
}

export function filterThreads<T extends AgentWorkspaceSearchable>(
  conversations: T[],
  query: string,
  titles: Record<string, string>,
): T[] {
  const norm = query.trim().toLowerCase();
  if (!norm) return conversations;
  return conversations.filter((item) => {
    const text = [threadDisplayTitle(item, titles), item.title, item.preview, item.model ?? '', item.folder ?? '', item.folderName ?? ''].join(' ').toLowerCase();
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

/**
 * Reorders only the visible subset of a full manual list, leaving hidden items
 * (other folders, other sections) in the slots they occupied.
 */
export function mergeVisibleOrder(fullOrder: string[], visibleBefore: string[], visibleAfter: string[]): string[] {
  const visibleSet = new Set(visibleBefore);
  let cursor = 0;
  const out = fullOrder.map((id) => (visibleSet.has(id) ? visibleAfter[cursor++] ?? id : id));
  for (const id of visibleAfter) {
    if (!out.includes(id)) out.push(id);
  }
  return out.filter((id, index) => out.indexOf(id) === index);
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

export function setArchived(meta: AgentWorkspaceMeta, key: string, archived: boolean): AgentWorkspaceMeta {
  const without = meta.archived.filter((item) => item !== key);
  return { ...meta, archived: archived ? [...without, key] : without };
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
  /** Effective session folder for the panel while in Agent mode (the workbench repo in classic mode). */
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
  /** Nonce of the workspace target this snapshot was built for (0 in classic dock mode). */
  workspaceNonce: number;
}

/** Controlled selection target for Agent mode: open one conversation (or a blank draft) in the given folder. */
export interface AgentWorkspaceTarget {
  conversationId: string | null;
  nonce: number;
}

export interface DeletedAgentConversation {
  id: string;
  meta: AgentConversationMeta;
  thread: unknown;
  wasActive: boolean;
}

export interface AgentWorkspaceApi {
  flushActiveThread(): Promise<void>;
  openConversation(id: string): Promise<void>;
  startNewSession(): Promise<void>;
  deleteConversation(id: string): Promise<DeletedAgentConversation | null>;
  restoreConversation(deleted: DeletedAgentConversation): Promise<void>;
  refreshHistory(): Promise<void>;
}

export const UNDO_DELETE_MS = 7000;
