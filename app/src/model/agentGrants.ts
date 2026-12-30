export const AGENT_READ_GRANTS_KEY = 'lantern-agent-read-grants-v1';
const MAX_AGENT_READ_GRANTS = 50;

/** Normalize persisted read-folder grants: trimmed absolute folder paths, unique, bounded. */
export function normalizeAgentReadGrants(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const grants: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string') continue;
    const trimmed = entry.trim();
    if (!trimmed || !trimmed.startsWith('/')) continue;
    if (!grants.includes(trimmed)) grants.push(trimmed);
    if (grants.length >= MAX_AGENT_READ_GRANTS) break;
  }
  return grants;
}

export function loadAgentReadGrants(storage: Pick<Storage, 'getItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): string[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(AGENT_READ_GRANTS_KEY);
    if (!raw) return [];
    return normalizeAgentReadGrants(JSON.parse(raw));
  } catch {
    return [];
  }
}

export function saveAgentReadGrants(grants: string[], storage: Pick<Storage, 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage): string[] {
  const normalized = normalizeAgentReadGrants(grants);
  if (storage) {
    try {
      storage.setItem(AGENT_READ_GRANTS_KEY, JSON.stringify(normalized));
    } catch {
      // Storage may be unavailable (private mode / quota); keep the in-memory list.
    }
  }
  return normalized;
}

export function addAgentReadGrants(current: string[], folders: string[]): string[] {
  return normalizeAgentReadGrants([...current, ...folders]);
}

export function removeAgentReadGrant(current: string[], folder: string): string[] {
  return current.filter((entry) => entry !== folder);
}
