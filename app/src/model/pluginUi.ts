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

export const VISUAL_REVIEW_MAX_ITEMS = 8;

export interface VisualReviewItem {
  id: string;
  title: string;
  kind: 'artifact' | 'component';
  source: string;
  image: string;
  width: number;
  height: number;
  device: 'iphone' | null;
  reason: string | null;
  report: Record<string, unknown> | null;
}

export interface VisualReviewRequest {
  items: VisualReviewItem[];
}

const VISUAL_REVIEW_REL_PATH = /^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+){0,11}$/;

function isSafeRelPath(value: string): boolean {
  return value.length <= 200 && VISUAL_REVIEW_REL_PATH.test(value) && !value.split('/').some((part) => part === '.' || part === '..');
}

/** Validate a plugin's request to send captured screenshots back to the Agent as an automatic visual review. */
export function normalizeVisualReviewRequest(params: unknown): { review?: VisualReviewRequest; error?: string } {
  if (!isRecord(params)) return { error: 'A visual review request must be an object.' };
  const rawItems = params.items;
  if (!Array.isArray(rawItems) || rawItems.length === 0) return { error: 'A visual review request needs at least one item.' };
  if (rawItems.length > VISUAL_REVIEW_MAX_ITEMS) return { error: 'A visual review request has at most ' + VISUAL_REVIEW_MAX_ITEMS + ' items.' };
  const items: VisualReviewItem[] = [];
  for (const raw of rawItems) {
    if (!isRecord(raw)) return { error: 'Each visual review item must be an object.' };
    const id = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(id)) return { error: 'Visual review item ids must be lowercase slugs of at most 64 characters.' };
    const title = typeof raw.title === 'string' ? raw.title.replace(/\s+/g, ' ').trim() : '';
    if (!title || title.length > 80) return { error: 'Visual review titles must be 1–80 characters.' };
    const kind = raw.kind === 'component' ? 'component' : raw.kind === undefined || raw.kind === 'artifact' ? 'artifact' : null;
    if (!kind) return { error: 'Visual review kind must be artifact or component.' };
    const source = typeof raw.source === 'string' ? raw.source.trim() : '';
    if (!source || !isSafeRelPath(source) || !source.toLowerCase().endsWith('.html')) {
      return { error: 'Visual review source must be an .html file inside the workspace.' };
    }
    const image = typeof raw.image === 'string' ? raw.image.trim() : '';
    if (!image || !isSafeRelPath(image) || !image.startsWith('previews/') || !image.toLowerCase().endsWith('.png')) {
      return { error: 'Visual review screenshots must be .png files inside previews/.' };
    }
    const width = typeof raw.width === 'number' && Number.isInteger(raw.width) ? raw.width : 0;
    const height = typeof raw.height === 'number' && Number.isInteger(raw.height) ? raw.height : 0;
    if (width < 160 || width > 1600 || height < 140 || height > 1200) {
      return { error: 'Visual review frames must be 160–1600 × 140–1200 px.' };
    }
    const device = raw.device === 'iphone' ? 'iphone' : null;
    const reason = typeof raw.reason === 'string' ? raw.reason.replace(/\s+/g, ' ').trim().slice(0, 120) || null : null;
    let report: Record<string, unknown> | null = null;
    if (isRecord(raw.report)) {
      try {
        if (JSON.stringify(raw.report).length <= 4000) report = raw.report;
      } catch {
        report = null;
      }
    }
    items.push({ id, title, kind, source, image, width, height, device, reason, report });
  }
  return { review: { items } };
}
