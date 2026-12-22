export const AGENT_DOCK_STORAGE_KEY = 'lantern-agent-dock-v1';
export const AGENT_DOCK_DEFAULT_WIDTH = 340;
export const AGENT_DOCK_MIN_WIDTH = 280;
export const AGENT_DOCK_MAX_WIDTH = 640;
export const AGENT_DOCK_MIN_STAGE = 420;
export const AGENT_DOCK_RAIL_WIDTH = 48;
/** Conservative reserve for the widest left sidebar (tour sidebar) so the stage stays usable. */
export const AGENT_DOCK_SIDEBAR_RESERVE = 296;
export const AGENT_DOCK_KEYBOARD_STEP = 16;

export interface AgentDockPrefs {
  open: boolean;
  width: number;
}

export const DEFAULT_AGENT_DOCK_PREFS: AgentDockPrefs = {
  open: true,
  width: AGENT_DOCK_DEFAULT_WIDTH,
};

export function maxAgentDockWidth(viewportWidth: number, sidebarOpen: boolean): number {
  const reserved = AGENT_DOCK_RAIL_WIDTH + (sidebarOpen ? AGENT_DOCK_SIDEBAR_RESERVE : 0) + AGENT_DOCK_MIN_STAGE;
  const available = Math.floor(viewportWidth - reserved);
  return Math.max(AGENT_DOCK_MIN_WIDTH, Math.min(AGENT_DOCK_MAX_WIDTH, available));
}

export function clampAgentDockWidth(width: number, viewportWidth: number, sidebarOpen: boolean): number {
  const max = maxAgentDockWidth(viewportWidth, sidebarOpen);
  const finite = Number.isFinite(width) ? width : AGENT_DOCK_DEFAULT_WIDTH;
  return Math.round(Math.min(max, Math.max(AGENT_DOCK_MIN_WIDTH, finite)));
}

export function parseAgentDockPrefs(raw: string | null | undefined): AgentDockPrefs {
  if (!raw) return { ...DEFAULT_AGENT_DOCK_PREFS };
  try {
    const parsed = JSON.parse(raw) as { open?: unknown; width?: unknown };
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_AGENT_DOCK_PREFS };
    const open = typeof parsed.open === 'boolean' ? parsed.open : DEFAULT_AGENT_DOCK_PREFS.open;
    const rawWidth = typeof parsed.width === 'number' && Number.isFinite(parsed.width) ? parsed.width : AGENT_DOCK_DEFAULT_WIDTH;
    const width = Math.round(Math.min(AGENT_DOCK_MAX_WIDTH, Math.max(AGENT_DOCK_MIN_WIDTH, rawWidth)));
    return { open, width };
  } catch {
    return { ...DEFAULT_AGENT_DOCK_PREFS };
  }
}

export function serializeAgentDockPrefs(prefs: AgentDockPrefs): string {
  return JSON.stringify({
    open: prefs.open,
    width: Math.round(Math.min(AGENT_DOCK_MAX_WIDTH, Math.max(AGENT_DOCK_MIN_WIDTH, prefs.width))),
  });
}