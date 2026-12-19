export type PaletteActionId =
  | 'goto-overview'
  | 'goto-files'
  | 'open-folder'
  | 'refresh-code-map'
  | 'toggle-theme'
  | 'open-settings';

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
  return `${label} is planned for ${version} — not in the V2.0 foundation build.`;
}

export const PALETTE_ENTRIES: PaletteEntry[] = [
  {
    id: 'overview',
    group: 'Go to',
    label: 'Territory Overview',
    description: 'Whole-system parts, dependencies, entry candidates and hotspots',
    keywords: ['system', 'map', 'home', 'territory', 'overview', 'graph'],
    available: true,
    action: 'goto-overview',
  },
  {
    id: 'files',
    group: 'Go to',
    label: 'Files',
    description: 'Read repository files in Monaco (read-only)',
    keywords: ['read', 'code', 'editor', 'monaco', 'browse', 'files'],
    available: true,
    action: 'goto-files',
  },
  {
    id: 'flow',
    group: 'Go to',
    label: 'Flow · Map, Sequence, Data flow, Narrative',
    description: 'Trace how work travels through the system',
    keywords: ['paths', 'flow', 'sequence', 'narrative', 'data', 'steps', 'stop', 'proof'],
    available: false,
    plannedVersion: 'V2.1',
  },
  {
    id: 'coverage',
    group: 'Go to',
    label: 'Coverage & syllabus',
    description: 'Covered, stale and not-started chapters',
    keywords: ['chapters', 'syllabus', 'coverage', 'learning'],
    available: false,
    plannedVersion: 'V2.2',
  },
  {
    id: 'changes',
    group: 'Go to',
    label: 'Change entry',
    description: 'Incoming changes as units of system understanding',
    keywords: ['changes', 'diff', 'entry', 'pull request', 'branch', 'working tree'],
    available: false,
    plannedVersion: 'V2.2',
  },
  {
    id: 'history',
    group: 'Go to',
    label: 'History & why',
    description: 'Decision records, commits and evidence',
    keywords: ['history', 'adr', 'decision', 'why', 'commit'],
    available: false,
    plannedVersion: 'V2.2',
  },
  {
    id: 'blast-radius',
    group: 'Go to',
    label: 'Blast radius',
    description: 'Callers, callees, tests and break scenarios',
    keywords: ['impact', 'callers', 'callees', 'blast', 'radius', 'tests'],
    available: false,
    plannedVersion: 'V2.2',
  },
  {
    id: 'open-folder',
    group: 'Actions',
    label: 'Open folder…',
    description: 'Open a local repository on this Mac',
    keywords: ['open', 'folder', 'repository', 'repo', 'recent'],
    available: true,
    action: 'open-folder',
  },
  {
    id: 'refresh-code-map',
    group: 'Actions',
    label: 'Refresh code map',
    description: 'Run Trail build locally for the open repository',
    keywords: ['refresh', 'sync', 'trail', 'build', 'code map', 'behind'],
    available: true,
    action: 'refresh-code-map',
  },
  {
    id: 'toggle-theme',
    group: 'Actions',
    label: 'Toggle theme',
    description: 'Switch between dark and light',
    keywords: ['theme', 'dark', 'light', 'appearance'],
    available: true,
    action: 'toggle-theme',
  },
  {
    id: 'settings',
    group: 'Actions',
    label: 'Settings',
    description: 'Appearance, reading, local guide, code map and local data',
    keywords: ['settings', 'preferences', 'appearance', 'theme', 'agent'],
    available: true,
    action: 'open-settings',
  },
];
