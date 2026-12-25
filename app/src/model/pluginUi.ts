export const PLUGIN_UI_PLUGIN_SOURCE = 'lantern-plugin';
export const PLUGIN_UI_HOST_SOURCE = 'lantern-host';
export const PLUGIN_UI_TITLE_MAX = 60;
export const PLUGIN_UI_PANEL_MAX_SECTIONS = 6;
export const PLUGIN_UI_PANEL_MAX_ITEMS = 24;
export const PLUGIN_UI_PANEL_HEADING_MAX = 32;
export const PLUGIN_UI_PANEL_LABEL_MAX = 48;
export const PLUGIN_UI_PANEL_COUNT_MAX = 99999;

export interface PluginUiPanelItem {
  id: string;
  label: string;
  count?: number;
  active?: boolean;
  disabled?: boolean;
}

export interface PluginUiPanelSection {
  heading: string;
  items: PluginUiPanelItem[];
}

export interface PluginUiPanel {
  sections: PluginUiPanelSection[];
}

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


/** Normalize and validate a surface side panel published by a plugin UI. */
export function normalizeSurfacePanel(value: unknown): { panel?: PluginUiPanel; error?: string } {
  if (!isRecord(value)) return { error: 'A surface panel must be an object.' };
  const rawSections = value.sections;
  if (!Array.isArray(rawSections)) return { error: 'Surface panel sections must be an array.' };
  if (rawSections.length > PLUGIN_UI_PANEL_MAX_SECTIONS) return { error: 'A surface panel has at most ' + PLUGIN_UI_PANEL_MAX_SECTIONS + ' sections.' };
  const sections: PluginUiPanelSection[] = [];
  const ids = new Set<string>();
  let totalItems = 0;
  for (const rawSection of rawSections) {
    if (!isRecord(rawSection)) return { error: 'Each surface panel section must be an object.' };
    const heading = typeof rawSection.heading === 'string' ? rawSection.heading.replace(/\s+/g, ' ').trim() : '';
    if (!heading || heading.length > PLUGIN_UI_PANEL_HEADING_MAX) return { error: 'Surface panel headings must be 1–' + PLUGIN_UI_PANEL_HEADING_MAX + ' characters.' };
    const rawItems = rawSection.items;
    if (!Array.isArray(rawItems)) return { error: 'Surface panel section items must be an array.' };
    const items: PluginUiPanelItem[] = [];
    for (const rawItem of rawItems) {
      if (!isRecord(rawItem)) return { error: 'Each surface panel item must be an object.' };
      const id = typeof rawItem.id === 'string' ? rawItem.id.trim() : '';
      if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(id)) return { error: 'Surface panel item ids must be kebab-case slugs.' };
      if (ids.has(id)) return { error: 'Surface panel item ids must be unique.' };
      const label = typeof rawItem.label === 'string' ? rawItem.label.replace(/\s+/g, ' ').trim() : '';
      if (!label || label.length > PLUGIN_UI_PANEL_LABEL_MAX) return { error: 'Surface panel labels must be 1–' + PLUGIN_UI_PANEL_LABEL_MAX + ' characters.' };
      const item: PluginUiPanelItem = { id, label };
      if (rawItem.count !== undefined) {
        if (typeof rawItem.count !== 'number' || !Number.isInteger(rawItem.count) || rawItem.count < 0 || rawItem.count > PLUGIN_UI_PANEL_COUNT_MAX) {
          return { error: 'Surface panel counts must be whole numbers between 0 and ' + PLUGIN_UI_PANEL_COUNT_MAX + '.' };
        }
        item.count = rawItem.count;
      }
      if (rawItem.active !== undefined) {
        if (typeof rawItem.active !== 'boolean') return { error: 'Surface panel active flags must be booleans.' };
        item.active = rawItem.active;
      }
      if (rawItem.disabled !== undefined) {
        if (typeof rawItem.disabled !== 'boolean') return { error: 'Surface panel disabled flags must be booleans.' };
        item.disabled = rawItem.disabled;
      }
      ids.add(id);
      totalItems += 1;
      if (totalItems > PLUGIN_UI_PANEL_MAX_ITEMS) return { error: 'A surface panel has at most ' + PLUGIN_UI_PANEL_MAX_ITEMS + ' items.' };
      items.push(item);
    }
    sections.push({ heading, items });
  }
  return { panel: { sections } };
}