import type { RecentRepo, RepoSnapshot } from '../types';
import { deriveTerritory, nonSupportParts } from './territory';

export function upsertRecent(recent: RecentRepo[], entry: RecentRepo, limit = 6): RecentRepo[] {
  const rest = recent.filter((item) => item.path !== entry.path);
  return [entry, ...rest].slice(0, limit);
}

export function choosePartAfterSnapshot(snapshot: RepoSnapshot, previousPartId: string | null): string | null {
  const model = deriveTerritory(snapshot);
  if (!model) return null;
  if (previousPartId) {
    const exact = model.parts.find((part) => part.id === previousPartId);
    if (exact) return exact.id;
  }
  const preferred = nonSupportParts(model)[0] ?? model.parts[0];
  return preferred?.id ?? null;
}

export interface PaletteSearchItem {
  id: string;
  group: string;
  label: string;
  keywords?: string[];
}

export function filterPaletteItems<T extends PaletteSearchItem>(items: T[], query: string): T[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return items;
  return items.filter((item) => {
    const haystack = [item.group, item.label, ...(item.keywords ?? [])].join(' ').toLowerCase();
    return tokens.every((token) => haystack.includes(token));
  });
}

export function nextIndex(current: number, length: number, delta: number): number {
  if (length <= 0) return -1;
  const next = (current + delta) % length;
  return next < 0 ? next + length : next;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === 'input' || tag === 'textarea' || tag === 'select' || target.isContentEditable;
}

export function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return 'Unknown error';
  }
}
