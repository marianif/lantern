export const PLUGIN_UI_PLUGIN_SOURCE = 'lantern-plugin';
export const PLUGIN_UI_HOST_SOURCE = 'lantern-host';
export const PLUGIN_UI_TITLE_MAX = 60;

export type PluginUiInbound =
  | { kind: 'ready' }
  | { kind: 'request'; id: number; method: string; params: Record<string, unknown> }
  | null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Parse a message posted by a sandboxed plugin UI iframe. Unknown or malformed messages return null. */
export function parsePluginUiMessage(data: unknown): PluginUiInbound {
  if (!isRecord(data) || data.source !== PLUGIN_UI_PLUGIN_SOURCE) return null;
  if (data.type === 'ready') return { kind: 'ready' };
  if (data.type !== 'request') return null;
  if (typeof data.id !== 'number' || !Number.isInteger(data.id) || data.id < 0) return null;
  if (typeof data.method !== 'string' || !data.method.trim() || data.method.length > 80) return null;
  const params = data.params === undefined ? {} : data.params;
  if (!isRecord(params)) return null;
  return { kind: 'request', id: data.id, method: data.method, params };
}

/** Normalize and validate a surface title sent by a plugin. */
export function normalizeSurfaceTitle(value: unknown): { title?: string; error?: string } {
  if (typeof value !== 'string') return { error: 'Title must be a string.' };
  const title = value.replace(/\s+/g, ' ').trim();
  if (!title) return { error: 'Title cannot be empty.' };
  if (title.length > PLUGIN_UI_TITLE_MAX) return { error: 'Title is longer than ' + PLUGIN_UI_TITLE_MAX + ' characters.' };
  return { title };
}
