export type PaletteActionId =
  | 'goto-overview'
  | 'goto-files'
  | 'goto-flow'
  | 'goto-coverage'
  | 'goto-plugins'
  | 'goto-changes'
  | 'goto-history'
  | 'goto-blast-radius'
  | 'open-folder'
  | 'refresh-code-map'
  | 'toggle-theme'
  | 'open-settings'
  | 'open-settings-page';

export interface PaletteEntry {
  id: string;
  group: 'Go to' | 'Actions';
  label: string;
  description: string;
  keywords: string[];
  available: boolean;
  plannedVersion?: string;
  action?: PaletteActionId;
}

export interface PaletteItem extends PaletteEntry {
  run: () => void;
}

export function plannedMessage(label: string, version: string): string {
  return `${label} is planned for ${version} — not built yet.`;
}

export const PALETTE_ENTRIES: PaletteEntry[] = [
  { id: 'overview', group: 'Go to', label: 'Territory Overview', description: 'Whole-system reading: areas, roles, orientation and coverage', keywords: ['system', 'map', 'home', 'territory', 'overview', 'graph'], available: true, action: 'goto-overview' },
  { id: 'files', group: 'Go to', label: 'Files', description: 'Read repository files in Monaco (read-only)', keywords: ['read', 'code', 'editor', 'monaco', 'browse', 'files'], available: true, action: 'goto-files' },
  { id: 'flow', group: 'Go to', label: 'Flow · Map, Sequence, Data flow, Narrative', description: 'Trace a resolved call path and open any stop as proof', keywords: ['paths', 'flow', 'sequence', 'narrative', 'data', 'steps', 'stop', 'proof'], available: true, action: 'goto-flow' },
  { id: 'coverage', group: 'Go to', label: 'Coverage & syllabus', description: 'Syllabus programme, chapters, reading progress and guided code tour', keywords: ['coverage', 'syllabus', 'programme', 'chapters', 'stale', 'progress', 'orientation', 'tour', 'guided', 'steps'], available: true, action: 'goto-coverage' },
  { id: 'plugins', group: 'Go to', label: 'Plugins & Marketplace', description: 'Installed plugins, built-in surfaces, local plugins and the bundled marketplace preview', keywords: ['plugins', 'extensions', 'marketplace', 'addons', 'builtin', 'local plugin', 'spec visualizer'], available: true, action: 'goto-plugins' },
  { id: 'changes', group: 'Go to', label: 'Git · Changes', description: 'Working-tree changes as derived units and diff proof', keywords: ['changes', 'change entry', 'diff', 'entry', 'working tree', 'working tree changes', 'git'], available: true, action: 'goto-changes' },
  { id: 'history', group: 'Go to', label: 'Git · Commits & decisions', description: 'Local commit tree, per-file diffs, ADRs and live checks', keywords: ['history', 'history & why', 'adr', 'decision', 'why', 'commit', 'commits', 'evidence', 'rationale', 'git'], available: true, action: 'goto-history' },
  { id: 'blast-radius', group: 'Go to', label: 'Blast radius', description: 'Callers, callees, tests, break scenarios and leaf check', keywords: ['impact', 'callers', 'callees', 'blast', 'radius', 'tests', 'scenarios', 'leaf'], available: true, action: 'goto-blast-radius' },
  { id: 'agentic-editing', group: 'Go to', label: 'Agentic editing', description: 'Plan, impact preview and approval for agent-made changes', keywords: ['agent', 'edit', 'plan', 'checkpoint', 'approval', 'v2.3'], available: false, plannedVersion: 'V2.3' },
  { id: 'open-folder', group: 'Actions', label: 'Open folder…', description: 'Open a local repository on this Mac', keywords: ['open', 'folder', 'repository', 'repo', 'recent'], available: true, action: 'open-folder' },
  { id: 'refresh-code-map', group: 'Actions', label: 'Refresh code map', description: 'Run Trail build locally for the open repository', keywords: ['refresh', 'sync', 'trail', 'build', 'code map', 'behind'], available: true, action: 'refresh-code-map' },
  { id: 'toggle-theme', group: 'Actions', label: 'Toggle theme', description: 'Switch between dark and light', keywords: ['theme', 'dark', 'light', 'appearance'], available: true, action: 'toggle-theme' },
  { id: 'settings', group: 'Actions', label: 'Quick settings', description: 'Theme, motion and reading toggles', keywords: ['settings', 'preferences', 'quick', 'appearance', 'theme', 'motion'], available: true, action: 'open-settings' },
  { id: 'settings-page', group: 'Actions', label: 'Open settings page', description: 'Appearance, reading, agent, code map, plugins and local data', keywords: ['settings', 'preferences', 'appearance', 'theme', 'agent', 'plugins', 'code map', 'data', 'about', 'page'], available: true, action: 'open-settings-page' },
];
