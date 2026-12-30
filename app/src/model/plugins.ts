import type { WorkbenchView } from '../types';
import type { IconName } from '../components/Icon';

export const PLUGIN_CATEGORIES = ['Reading', 'Visual', 'Docs', 'Study', 'Utility'] as const;
export type PluginCategory = (typeof PLUGIN_CATEGORIES)[number];

export type BuiltinPluginId = 'system' | 'files' | 'git' | 'coverage';
export type PluginSource = 'bundled' | 'local';
export type PluginInstallScope = 'global' | 'project';
export type PluginTab = 'discover' | 'installed' | 'updates' | 'local';
export type PluginStatus = 'not-installed' | 'installed-enabled' | 'installed-disabled';

export interface PluginPermissions {
  repository: boolean;
  storage: boolean;
  network: string[];
}

export interface PluginWorkspaceCapabilities {
  read: boolean;
  write: boolean;
  /** Optional subfolder inside the plugin's repository workspace where its Agent chat may write. */
  agentFolder?: string;
}

/** Real runtime capabilities declared by a local plugin (enforced by the UI host bridge). */
export interface PluginCapabilities {
  storage: boolean;
  workspace: PluginWorkspaceCapabilities;
  /** Reads this repository's GitHub data (pull requests, issues, branches, Actions runs and workflows) and can dispatch, re-run or cancel workflows through the host's gh CLI allowlist. */
  github: boolean;
  /** Can attach selected context to the native Agent composer. */
  agent: boolean;
}

export interface PluginAdd {
  icon: IconName;
  title: string;
  text: string;
}

export interface NativeBlockRow {
  ref?: string;
  title: string;
  status?: string;
  text: string;
  file?: string;
}

export interface NativeBlockSection {
  heading: string;
  rows: NativeBlockRow[];
}

export interface NativeBlockDocument {
  title: string;
  lede: string;
  stats?: Array<[string, string]>;
  sections: NativeBlockSection[];
}

export interface PluginDefinition {
  id: string;
  name: string;
  author: string;
  /** Optional SPDX license identifier or expression declared by a local plugin (for example MIT). */
  license?: string;
  version: string;
  category: PluginCategory;
  icon: IconName;
  tagline: string;
  description: string;
  permissions: PluginPermissions;
  adds: PluginAdd[];
  /** Static native blocks for declarative local plugins; bundled plugins provide their data through code. */
  surface?: NativeBlockDocument;
  /** JavaScript entry file for code-bearing local plugins, executed in the extension host process. */
  entry?: string;
  /** HTML entry file for UI plugins, rendered inside an isolated sandboxed surface. */
  ui?: string;
  /** Declared runtime capabilities; absent on built-in and bundled definitions. */
  capabilities?: PluginCapabilities;
  /** Relative `SKILL.md`-format instruction files shipped with a local plugin. */
  skills?: string[];
  source: PluginSource;
}

export interface InstalledPlugin {
  id: string;
  version: string;
  enabled: boolean;
  source: PluginSource;
  installedAt: number;
  /** Global plugins are available in every repository; project plugins only in `repoPath`. */
  scope: PluginInstallScope;
  /** Canonical repository path for a project-scoped install. */
  repoPath?: string;
  /** Per-repository enable overrides for global installs (canonical repoPath -> enabled). */
  repoEnabled?: Record<string, boolean>;
  path?: string;
  /** Snapshot of the validated local manifest, kept so the plugin works after a restart. */
  manifest?: PluginDefinition;
}

export interface PluginsState {
  builtins: Record<BuiltinPluginId, boolean>;
  /** Version of each built-in surface currently applied. */
  builtinVersions: Record<BuiltinPluginId, string>;
  installed: InstalledPlugin[];
}

export interface BuiltinPlugin {
  id: BuiltinPluginId;
  name: string;
  icon: IconName;
  /** Version of this built-in surface shipping with the app. */
  version: string;
  role: string;
  description: string;
  /** Optional note shown when a newer built-in version is available. */
  releaseNote?: string;
  adds: PluginAdd[];
  /** View that opens when the built-in plugin is active. */
  view: WorkbenchView;
  railGroup: 'top' | 'bottom';
}

export const BUILTIN_PLUGINS: BuiltinPlugin[] = [
  {
    id: 'system',
    name: 'System map',
    icon: 'map',
    version: '0.1.1',
    role: 'The map of the system, its areas, flows and proof stops.',
    description:
      'The home surface: the map of the system, its areas, the flows through them and the proof stops where each idea is explained in plain language.',
    releaseNote: 'Full-bleed map-first stage with the in-stage selection inspector, orthogonal connectors and a chapter-first area dossier.',
    adds: [
      { icon: 'map', title: 'Areas and flows', text: 'The shape of the system, named in human words first and linked to the code underneath.' },
      { icon: 'flow', title: 'Guided reading', text: 'Where to start and what to read next, from the reading path and the syllabus.' },
      { icon: 'fileText', title: 'Proof stops', text: 'Each concept lands on the exact lines that prove it, read-only.' },
    ],
    view: 'overview',
    railGroup: 'top',
  },
  {
    id: 'files',
    name: 'Files',
    icon: 'files',
    version: '0.1.0',
    role: 'Read any file in the repository, read-only.',
    description:
      'Read any file in the repository without leaving Lantern. Code is the evidence behind a chapter, never the first destination.',
    adds: [
      { icon: 'files', title: 'Read-only file tree', text: 'Every tracked file, with support folders kept quiet at the bottom.' },
      { icon: 'code', title: 'Monaco viewer', text: 'Syntax, search inside a file and language diagnostics on the exact lines.' },
    ],
    view: 'files',
    railGroup: 'top',
  },
  {
    id: 'git',
    name: 'Git',
    icon: 'changes',
    version: '0.1.0',
    role: 'Working-tree changes, commits and recorded decisions.',
    description: 'Changes, commits and recorded decisions. What is different right now, what changed recently, and why it changed.',
    adds: [
      { icon: 'changes', title: 'Changes and commits', text: 'The working tree and the commit history, grouped by the story they tell.' },
      { icon: 'book', title: 'Decisions', text: 'Recorded choices attached to the commits and files they left behind.' },
    ],
    view: 'changes',
    railGroup: 'top',
  },
  {
    id: 'coverage',
    name: 'Coverage & syllabus',
    icon: 'coverage',
    version: '0.1.1',
    role: 'Syllabus programme, chapters and guided tours.',
    description:
      'The reading programme of the system: chapters grouped by role, the syllabus chapter by chapter, and guided tours through the code behind them.',
    releaseNote: 'Coverage is absorbed into the Syllabus: grouped chapters, an editorial chapter page and the two-column guided tour inside the stage.',
    adds: [
      { icon: 'coverage', title: 'Syllabus programme', text: 'What you have read, what is in progress and what still needs another look, in map order.' },
      { icon: 'flow', title: 'Chapters and tours', text: 'Chapters written for reading, with a guided tour through the code behind each one.' },
    ],
    view: 'coverage',
    railGroup: 'top',
  },
];

export const BUILTIN_IDS: BuiltinPluginId[] = ['system', 'files', 'git', 'coverage'];

/** Manifest icons a local plugin may ask for. */
export const PLUGIN_ICON_NAMES: IconName[] = [
  'map',
  'files',
  'folder',
  'search',
  'changes',
  'coverage',
  'book',
  'shield',
  'fileText',
  'code',
  'alert',
  'check',
  'flow',
  'puzzle',
  'play',
  'download',
];

/**
 * The catalog that ships with the app until the online marketplace is connected.
 * Installing a bundled plugin registers it in local state; no network is used.
 */
export const BUNDLED_CATALOG: PluginDefinition[] = [
  {
    id: 'spec-visualizer',
    name: 'Spec visualizer',
    author: 'Lantern',
    version: '1.0.0',
    category: 'Docs',
    icon: 'fileText',
    tagline: 'Specs and ADRs, next to the code they govern.',
    description:
      'Spec visualizer reads the governing markdown in your repository — specs and ADRs — and shows what is in force, what is still pending and which documents exist. Plain-language summaries come first; the file itself is one click away in Files.',
    permissions: { repository: true, storage: false, network: [] },
    adds: [
      { icon: 'book', title: 'What is in force', text: 'Specs from specs/ and decisions from docs/adr/, newest first, with the status written in the document.' },
      { icon: 'flow', title: 'Linked to the files', text: 'Every row opens the original markdown in the read-only Files view.' },
      { icon: 'check', title: 'Reading order kept', text: 'A short summary opens the surface; the raw document never leads.' },
    ],
    source: 'bundled',
  },
];

/** Version assumed for built-in plugins in state saved before built-ins carried versions. */
export const BUILTIN_BASELINE_VERSION = '0.1.0';

/** Versions of the built-in surfaces shipping with this build. */
export function defaultBuiltinVersions(): Record<BuiltinPluginId, string> {
  const versions = {} as Record<BuiltinPluginId, string>;
  for (const builtin of BUILTIN_PLUGINS) versions[builtin.id] = builtin.version;
  return versions;
}

function baselineBuiltinVersions(): Record<BuiltinPluginId, string> {
  const versions = {} as Record<BuiltinPluginId, string>;
  for (const id of BUILTIN_IDS) versions[id] = BUILTIN_BASELINE_VERSION;
  return versions;
}

export const DEFAULT_PLUGINS_STATE: PluginsState = {
  builtins: { system: true, files: true, git: true, coverage: true },
  builtinVersions: defaultBuiltinVersions(),
  installed: [],
};

export function builtinById(id: string): BuiltinPlugin | null {
  return BUILTIN_PLUGINS.find((plugin) => plugin.id === id) ?? null;
}

export function isBuiltinId(id: string): id is BuiltinPluginId {
  return BUILTIN_IDS.includes(id as BuiltinPluginId);
}

export function bundledById(id: string): PluginDefinition | null {
  return BUNDLED_CATALOG.find((plugin) => plugin.id === id) ?? null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function textValue(value: unknown, max: number): string {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeNetwork(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const hosts: string[] = [];
  for (const entry of value.slice(0, 5)) {
    const host = textValue(entry, 120).toLowerCase();
    if (host === '*') {
      return ['*'];
    }
    if (/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) && !hosts.includes(host)) hosts.push(host);
  }
  return hosts;
}

function normalizePermissions(value: unknown): PluginPermissions {
  const raw = isRecord(value) ? value : {};
  return {
    repository: raw.repository !== false,
    storage: raw.storage === true,
    network: normalizeNetwork(raw.network),
  };
}

function normalizeAdds(value: unknown): PluginAdd[] {
  if (!Array.isArray(value)) return [];
  const adds: PluginAdd[] = [];
  for (const entry of value.slice(0, 4)) {
    if (!isRecord(entry)) continue;
    const title = textValue(entry.title, 60);
    const text = textValue(entry.text, 240);
    const icon = typeof entry.icon === 'string' && (PLUGIN_ICON_NAMES as string[]).includes(entry.icon) ? (entry.icon as IconName) : 'fileText';
    if (title && text) adds.push({ icon, title, text });
  }
  return adds;
}

function normalizeBlocks(value: unknown): NativeBlockDocument | null {
  if (!isRecord(value)) return null;
  const title = textValue(value.title, 80);
  const lede = textValue(value.lede, 240);
  const rawSections = Array.isArray(value.sections) ? value.sections.slice(0, 6) : [];
  const sections: NativeBlockSection[] = [];
  for (const rawSection of rawSections) {
    if (!isRecord(rawSection)) continue;
    const heading = textValue(rawSection.heading, 60);
    const rawRows = Array.isArray(rawSection.rows) ? rawSection.rows.slice(0, 12) : [];
    const rows: NativeBlockRow[] = [];
    for (const rawRow of rawRows) {
      if (!isRecord(rawRow)) continue;
      const rowTitle = textValue(rawRow.title, 120);
      const text = textValue(rawRow.text, 360);
      if (!rowTitle || !text) continue;
      const row: NativeBlockRow = { title: rowTitle, text };
      const ref = textValue(rawRow.ref, 60);
      const status = textValue(rawRow.status, 24);
      const file = textValue(rawRow.file, 200);
      if (ref) row.ref = ref;
      if (status) row.status = status;
      if (file) row.file = file;
      rows.push(row);
    }
    if (heading && rows.length) sections.push({ heading, rows });
  }
  if (!sections.length) return null;
  return { title: title || 'Plugin surface', lede, sections };
}

/** Validate a local manifest object (already parsed JSON) into a PluginDefinition. */
const UI_PATH_MAX_CHARS = 120;
const UI_PATH_MAX_DEPTH = 4;

/** Validate the manifest's ui field: relative HTML entry path inside the plugin folder. */
export function validatePluginUiEntry(value: unknown): { ui?: string; error?: string } {
  if (typeof value !== 'string') return { error: 'The ui field must be a relative path to an HTML file (for example ui/index.html).' };
  const trimmed = value.trim();
  if (!trimmed) return { error: 'The ui field needs a relative path to an HTML file (for example ui/index.html).' };
  if (trimmed.length > UI_PATH_MAX_CHARS) return { error: 'The ui path is longer than ' + UI_PATH_MAX_CHARS + ' characters.' };
  if (trimmed.includes('\\') || trimmed.includes('\0') || trimmed.startsWith('/')) {
    return { error: 'The ui path must be a relative path inside the plugin folder.' };
  }
  const parts = trimmed.split('/');
  if (parts.length > UI_PATH_MAX_DEPTH) return { error: 'The ui path can be at most ' + UI_PATH_MAX_DEPTH + ' folders deep.' };
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return { error: 'The ui path cannot contain empty, . or .. segments.' };
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/.test(part)) {
      return { error: 'Each ui path segment must start with a letter, digit or underscore and use only letters, digits, dots, underscores and hyphens.' };
    }
  }
  if (!parts[parts.length - 1].toLowerCase().endsWith('.html')) return { error: 'The ui field must point to an .html file.' };
  return { ui: trimmed };
}

/** Which runtime a local plugin uses: UI surface, extension host entry or manifest blocks. */
export function localPluginKind(definition: PluginDefinition): 'ui' | 'entry' | 'blocks' {
  if (definition.ui) return 'ui';
  if (definition.entry) return 'entry';
  return 'blocks';
}

const NO_CAPABILITIES: PluginCapabilities = { storage: false, workspace: { read: false, write: false }, github: false, agent: false };

function validatePluginFolderPath(value: unknown, field: string): { folder?: string; error?: string } {
  if (typeof value !== 'string') return { error: field + ' must be a relative folder path.' };
  const trimmed = value.trim();
  if (!trimmed) return { error: field + ' needs a relative folder path.' };
  if (trimmed.length > 120) return { error: field + ' is longer than 120 characters.' };
  if (trimmed.includes('\\') || trimmed.includes('\0') || trimmed.startsWith('/')) return { error: field + ' must be a relative path inside the workspace folder.' };
  const parts = trimmed.split('/');
  if (parts.length > 4) return { error: field + ' can be at most 4 folders deep.' };
  for (const part of parts) {
    if (!part || part === '.' || part === '..' || !/^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/.test(part)) {
      return { error: field + ' segments must start with a letter, digit or underscore and use only letters, digits, dots, underscores and hyphens.' };
    }
  }
  return { folder: parts.join('/') };
}

function normalizeCapabilities(raw: unknown): { capabilities?: PluginCapabilities; error?: string } {
  if (raw === undefined || raw === null) return { capabilities: { ...NO_CAPABILITIES, workspace: { ...NO_CAPABILITIES.workspace } } };
  if (!isRecord(raw)) return { error: 'capabilities must be a JSON object.' };
  if (raw.storage !== undefined && typeof raw.storage !== 'boolean') return { error: 'capabilities.storage must be true or false.' };
  if (raw.github !== undefined && typeof raw.github !== 'boolean') return { error: 'capabilities.github must be true or false.' };
  if (raw.agent !== undefined && typeof raw.agent !== 'boolean') return { error: 'capabilities.agent must be true or false.' };
  if (raw.workspace !== undefined && raw.workspace !== null && !isRecord(raw.workspace)) return { error: 'capabilities.workspace must be a JSON object.' };
  const workspaceRaw = isRecord(raw.workspace) ? raw.workspace : {};
  if (workspaceRaw.read !== undefined && typeof workspaceRaw.read !== 'boolean') return { error: 'capabilities.workspace.read must be true or false.' };
  if (workspaceRaw.write !== undefined && typeof workspaceRaw.write !== 'boolean') return { error: 'capabilities.workspace.write must be true or false.' };
  const read = workspaceRaw.read === true;
  const write = workspaceRaw.write === true;
  if (write && !read) return { error: 'capabilities.workspace.write requires capabilities.workspace.read.' };
  const workspace: PluginWorkspaceCapabilities = { read, write };
  if (workspaceRaw.agentFolder !== undefined && workspaceRaw.agentFolder !== null) {
    const checked = validatePluginFolderPath(workspaceRaw.agentFolder, 'capabilities.workspace.agentFolder');
    if (checked.error) return { error: checked.error };
    if (!read || !write) return { error: 'capabilities.workspace.agentFolder requires capabilities.workspace.read and capabilities.workspace.write.' };
    if (checked.folder) workspace.agentFolder = checked.folder;
  }
  return { capabilities: { storage: raw.storage === true, workspace, github: raw.github === true, agent: raw.agent === true } };
}

const SKILL_PATH_MAX_CHARS = 120;
const SKILL_PATH_MAX_DEPTH = 4;
const SKILL_FILES_MAX = 8;

/** Validate one manifest skill path: relative .md file inside the plugin folder. */
export function validatePluginSkillPath(value: unknown): { path?: string; error?: string } {
  if (typeof value !== 'string') return { error: 'Each skills entry must be a relative path to a .md file.' };
  const trimmed = value.trim();
  if (!trimmed) return { error: 'Each skills entry needs a relative path to a .md file.' };
  if (trimmed.length > SKILL_PATH_MAX_CHARS) return { error: 'A skill path is longer than ' + SKILL_PATH_MAX_CHARS + ' characters.' };
  if (trimmed.includes('\\') || trimmed.includes('\0') || trimmed.startsWith('/')) return { error: 'Skill paths must be relative paths inside the plugin folder.' };
  const parts = trimmed.split('/');
  if (parts.length > SKILL_PATH_MAX_DEPTH) return { error: 'A skill path can be at most ' + SKILL_PATH_MAX_DEPTH + ' folders deep.' };
  for (const part of parts) {
    if (!part || part === '.' || part === '..') return { error: 'Skill paths cannot contain empty, . or .. segments.' };
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,63}$/.test(part)) return { error: 'Each skill path segment must start with a letter, digit or underscore and use only letters, digits, dots, underscores and hyphens.' };
  }
  if (!parts[parts.length - 1].toLowerCase().endsWith('.md')) return { error: 'Skill files must end in .md.' };
  return { path: trimmed };
}

export function parseLocalPluginManifestObject(raw: unknown): { plugin?: PluginDefinition; error?: string } {
  if (!isRecord(raw)) return { error: 'plugin.json must contain a JSON object.' };
  const id = textValue(raw.id, 48).toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,47}$/.test(id)) {
    return { error: 'The manifest needs an id of 2–48 lowercase letters, digits or hyphens (for example "course-notes").' };
  }
  if (isBuiltinId(id) || bundledById(id)) {
    return { error: 'The id "' + id + '" is reserved by a built-in or bundled plugin. Choose another id.' };
  }
  const name = textValue(raw.name, 60);
  if (!name) return { error: 'The manifest needs a name (1–60 characters).' };
  const version = textValue(raw.version, 20) || '0.1.0';
  if (!/^[0-9A-Za-z][0-9A-Za-z.+-]*$/.test(version)) return { error: 'The version must look like 0.1.0.' };
  const author = textValue(raw.author, 60) || 'You';
  const licenseRaw = textValue(raw.license, 40);
  if (licenseRaw && !/^[A-Za-z0-9][A-Za-z0-9.+\- ()]{0,39}$/.test(licenseRaw)) {
    return { error: 'The license must be an SPDX identifier or expression such as MIT (1–40 characters).' };
  }
  const categoryRaw = textValue(raw.category, 20);
  if (!(PLUGIN_CATEGORIES as readonly string[]).includes(categoryRaw)) {
    return { error: 'The category must be one of: ' + PLUGIN_CATEGORIES.join(', ') + '.' };
  }
  const category = categoryRaw as PluginCategory;
  const iconRaw = textValue(raw.icon, 20);
  const icon = (PLUGIN_ICON_NAMES as string[]).includes(iconRaw) ? (iconRaw as IconName) : 'fileText';
  const tagline = textValue(raw.tagline, 140);
  if (!tagline) return { error: 'The manifest needs a tagline (1–140 characters).' };
  const description = textValue(raw.description, 600) || tagline;
  const entryRaw = textValue(raw.entry, 80);
  let entry: string | undefined;
  if (entryRaw) {
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,78}\.(js|mjs|cjs)$/.test(entryRaw)) {
      return { error: 'The entry must be a file name ending in .js, .mjs or .cjs (no folders).' };
    }
    entry = entryRaw;
  }
  let ui: string | undefined;
  if (raw.ui !== undefined && raw.ui !== null) {
    const parsedUi = validatePluginUiEntry(raw.ui);
    if (parsedUi.error) return { error: parsedUi.error };
    ui = parsedUi.ui;
  }
  if (entry && ui) {
    return { error: 'Use either ui or entry in the manifest, not both.' };
  }
  const parsedCapabilities = normalizeCapabilities(raw.capabilities);
  if (parsedCapabilities.error || !parsedCapabilities.capabilities) return { error: parsedCapabilities.error ?? 'Invalid capabilities.' };
  if (parsedCapabilities.capabilities.github && !ui) {
    return { error: 'capabilities.github requires a ui entry: GitHub access is available only to UI plugins.' };
  }
  const skills: string[] = [];
  if (raw.skills !== undefined && raw.skills !== null) {
    if (!Array.isArray(raw.skills) || raw.skills.length < 1 || raw.skills.length > SKILL_FILES_MAX) {
      return { error: 'skills must list 1–' + SKILL_FILES_MAX + ' markdown files.' };
    }
    const seenSkills = new Set<string>();
    for (const rawSkill of raw.skills) {
      const parsedSkill = validatePluginSkillPath(rawSkill);
      if (parsedSkill.error || !parsedSkill.path) return { error: parsedSkill.error ?? 'Invalid skill path.' };
      if (seenSkills.has(parsedSkill.path)) return { error: 'The manifest lists a skill path more than once.' };
      seenSkills.add(parsedSkill.path);
      skills.push(parsedSkill.path);
    }
  }
  const blocks = normalizeBlocks(raw.blocks);
  if (!blocks && !entry && !ui) {
    return { error: 'The manifest needs blocks with at least one section and one row (title and text), an entry JavaScript file, or a ui HTML entry.' };
  }
  return {
    plugin: {
      id,
      name,
      author,
      ...(licenseRaw ? { license: licenseRaw } : {}),
      version,
      category,
      icon,
      tagline,
      description,
      permissions: normalizePermissions(raw.permissions),
      adds: normalizeAdds(raw.adds),
      ...(blocks ? { surface: blocks } : {}),
      ...(entry ? { entry } : {}),
      ...(ui ? { ui } : {}),
      capabilities: parsedCapabilities.capabilities,
      ...(skills.length ? { skills } : {}),
      source: 'local',
    },
  };
}

/** Validate the raw text of a local plugin.json file. */
export function parseLocalPluginManifest(text: string): { plugin?: PluginDefinition; error?: string } {
  if (text.length > 64 * 1024) return { error: 'plugin.json is larger than 64 KB.' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { error: 'plugin.json is not valid JSON.' };
  }
  return parseLocalPluginManifestObject(raw);
}

function normalizeLocalDefinition(raw: unknown): PluginDefinition | null {
  if (!isRecord(raw)) return null;
  const result = parseLocalPluginManifestObject(raw);
  return result.plugin ?? null;
}

function normalizeBuiltinVersions(raw: unknown): Record<BuiltinPluginId, string> {
  const versions = baselineBuiltinVersions();
  if (!isRecord(raw)) return versions;
  for (const id of BUILTIN_IDS) {
    const value = textValue(raw[id], 20);
    if (value) versions[id] = value;
  }
  return versions;
}

export function normalizePluginsState(value: unknown): PluginsState {
  const raw = isRecord(value) ? value : {};
  const rawBuiltins = isRecord(raw.builtins) ? raw.builtins : {};
  const builtins = {} as Record<BuiltinPluginId, boolean>;
  for (const id of BUILTIN_IDS) builtins[id] = rawBuiltins[id] !== false;
  // Fresh or empty state starts at the shipped built-in versions; legacy saved state without versions
  // starts at the 0.1.0 baseline so newer shipped built-ins show as updates the user can apply.
  const builtinVersions = isRecord(raw.builtinVersions)
    ? normalizeBuiltinVersions(raw.builtinVersions)
    : 'builtins' in raw || 'installed' in raw
      ? baselineBuiltinVersions()
      : defaultBuiltinVersions();
  const installed: InstalledPlugin[] = [];
  const seen = new Set<string>();
  if (Array.isArray(raw.installed)) {
    for (const entry of raw.installed) {
      if (!isRecord(entry)) continue;
      const id = textValue(entry.id, 48);
      if (!id || isBuiltinId(id)) continue;
      const source = entry.source === 'local' ? 'local' : entry.source === 'bundled' ? 'bundled' : null;
      if (!source) continue;
      const repoPath = textValue(entry.repoPath, 1000);
      // A project record without a repository cannot be scoped anywhere: drop it instead of widening it to global.
      if (entry.scope === 'project' && !repoPath) continue;
      const scope: PluginInstallScope = entry.scope === 'project' ? 'project' : 'global';
      const key = scope === 'project' ? id + '@' + repoPath : id;
      if (seen.has(key)) continue;
      if (scope === 'global' && seen.has(id)) continue;
      const installedAt = typeof entry.installedAt === 'number' && Number.isFinite(entry.installedAt) ? entry.installedAt : Date.now();
      let repoEnabled: Record<string, boolean> | undefined;
      if (scope === 'global' && isRecord(entry.repoEnabled)) {
        const map: Record<string, boolean> = {};
        for (const [repoKey, value] of Object.entries(entry.repoEnabled)) {
          if (typeof value === 'boolean' && repoKey.trim()) map[repoKey] = value;
        }
        if (Object.keys(map).length > 0) repoEnabled = map;
      }
      // Global installs keep enablement per repository. Legacy shared `enabled: false` is migrated to
      // the default enabled state (projects can disable the plugin individually), while project records
      // keep their single-repo enabled flag.
      const enabled = scope === 'project' ? entry.enabled !== false : true;
      const scopeFields = scope === 'project' ? { scope, repoPath } : { scope, ...(repoEnabled ? { repoEnabled } : {}) };
      if (source === 'bundled') {
        const def = bundledById(id);
        if (!def) continue;
        const version = textValue(entry.version, 20) || def.version;
        installed.push({ id, version, enabled, source: 'bundled', installedAt, ...scopeFields });
        seen.add(key);
        if (scope === 'global') seen.add(id);
      } else {
        const definition = normalizeLocalDefinition(entry.manifest);
        if (!definition) continue;
        const path = textValue(entry.path, 500);
        installed.push({
          id,
          version: definition.version,
          enabled,
          source: 'local',
          installedAt,
          ...scopeFields,
          ...(path ? { path } : {}),
          manifest: definition,
        });
        seen.add(key);
        if (scope === 'global') seen.add(id);
      }
    }
  }
  return { builtins, builtinVersions, installed };
}

/** Effective definition for an installed record, or null when a bundled plugin disappeared from the catalog. */
export function installedDefinition(record: InstalledPlugin): PluginDefinition | null {
  if (record.source === 'local') return record.manifest ?? null;
  return bundledById(record.id);
}

export function recordAvailableInRepo(record: InstalledPlugin, repoPath?: string | null): boolean {
  if (record.scope !== 'project') return true;
  return Boolean(repoPath && record.repoPath === repoPath);
}

/** Active installed records for a repository: one per plugin id, preferring a project record over a global one. */
export function installedRecordsForRepo(state: PluginsState, repoPath?: string | null): InstalledPlugin[] {
  const projectIds = new Set(
    repoPath
      ? state.installed.filter((record) => record.scope === 'project' && record.repoPath === repoPath).map((record) => record.id)
      : [],
  );
  return state.installed.filter((record) => {
    if (!recordAvailableInRepo(record, repoPath)) return false;
    if (record.scope === 'global' && projectIds.has(record.id)) return false;
    return true;
  });
}

/**
 * Record for a plugin id. When repoPath is provided, a project install for that repository wins over a
 * global install, which still applies to every other repository; without it the global record is
 * returned when present, otherwise the first record.
 */
export function installedRecord(state: PluginsState, id: string, repoPath?: string | null): InstalledPlugin | null {
  const matches = state.installed.filter((record) => record.id === id);
  if (!matches.length) return null;
  if (repoPath === undefined) return matches.find((record) => record.scope === 'global') ?? matches[0];
  if (repoPath) {
    const project = matches.find((record) => record.scope === 'project' && record.repoPath === repoPath);
    if (project) return project;
  }
  return matches.find((record) => record.scope === 'global') ?? null;
}

/** Whether an installed record is enabled for a repository. Global installs keep per-repo overrides. */
export function pluginEnabledInRepo(record: InstalledPlugin, repoPath?: string | null): boolean {
  if (record.scope !== 'global') return record.enabled;
  if (repoPath && record.repoEnabled && Object.prototype.hasOwnProperty.call(record.repoEnabled, repoPath)) {
    return record.repoEnabled[repoPath];
  }
  return record.enabled;
}

export function pluginStatus(state: PluginsState, id: string, repoPath?: string | null): PluginStatus {
  if (isBuiltinId(id)) return state.builtins[id] !== false ? 'installed-enabled' : 'installed-disabled';
  const record = installedRecord(state, id, repoPath);
  if (!record) return 'not-installed';
  const enabled = repoPath === undefined ? record.enabled : pluginEnabledInRepo(record, repoPath);
  return enabled ? 'installed-enabled' : 'installed-disabled';
}

export function enabledBuiltinIds(state: PluginsState): BuiltinPluginId[] {
  return BUILTIN_IDS.filter((id) => state.builtins[id] !== false);
}

/** Third-party plugins that are installed and enabled for the repository (or everywhere when omitted). */
export function enabledInstalledPlugins(state: PluginsState, repoPath?: string | null): Array<{ record: InstalledPlugin; definition: PluginDefinition }> {
  const result: Array<{ record: InstalledPlugin; definition: PluginDefinition }> = [];
  const projectIds = repoPath
    ? new Set(state.installed.filter((record) => record.scope === 'project' && record.repoPath === repoPath).map((record) => record.id))
    : null;
  for (const record of state.installed) {
    if (repoPath !== undefined) {
      if (!recordAvailableInRepo(record, repoPath)) continue;
      if (projectIds && record.scope === 'global' && projectIds.has(record.id)) continue;
      if (!pluginEnabledInRepo(record, repoPath)) continue;
    } else if (!record.enabled) continue;
    const definition = installedDefinition(record);
    if (definition) result.push({ record, definition });
  }
  return result;
}

export interface InstallScopeOptions {
  scope?: PluginInstallScope;
  repoPath?: string | null;
}

function resolveInstallScope(options?: InstallScopeOptions): { scope: PluginInstallScope; repoPath?: string } {
  const repoPath = options?.repoPath?.trim() || undefined;
  const scope: PluginInstallScope = options?.scope === 'project' && repoPath ? 'project' : 'global';
  return scope === 'project' ? { scope, repoPath } : { scope: 'global' };
}

function recordKey(record: Pick<InstalledPlugin, 'id' | 'scope' | 'repoPath'>): string {
  return record.scope === 'project' ? record.id + '@' + (record.repoPath ?? '') : record.id;
}

function recordScopeFields(scope: PluginInstallScope, repoPath?: string): { scope: PluginInstallScope; repoPath?: string } {
  return scope === 'project' && repoPath ? { scope, repoPath } : { scope: 'global' };
}

export function installBundledPlugin(state: PluginsState, definition: PluginDefinition, now: number, options?: InstallScopeOptions): PluginsState {
  const { scope, repoPath } = resolveInstallScope(options);
  const existing = installedRecord(state, definition.id, repoPath ?? null);
  if (existing && (scope === 'project' || existing.scope === 'global')) return state;
  const base = scope === 'global' ? state.installed.filter((record) => record.id !== definition.id) : state.installed;
  return {
    ...state,
    installed: [
      ...base,
      { id: definition.id, version: definition.version, enabled: true, source: 'bundled', installedAt: now, ...recordScopeFields(scope, repoPath) },
    ],
  };
}

export function installLocalPlugin(state: PluginsState, definition: PluginDefinition, path: string, now: number, options?: InstallScopeOptions): PluginsState {
  if (definition.source !== 'local') return state;
  const { scope, repoPath } = resolveInstallScope(options);
  const targetFields = recordScopeFields(scope, repoPath);
  const targetKey = recordKey({ id: definition.id, ...targetFields });
  const existing = state.installed.find((record) => recordKey(record) === targetKey);
  if (existing) {
    return {
      ...state,
      installed: state.installed.map((record) =>
        recordKey(record) === targetKey
          ? { ...record, version: definition.version, enabled: true, source: 'local', path, manifest: definition, ...targetFields }
          : record,
      ),
    };
  }
  // A global install already covers every repository; update it instead of adding a project duplicate.
  // Choosing this project clears a disabled override so the plugin is enabled in the current repository.
  const globalExisting = scope === 'project' ? state.installed.find((record) => record.id === definition.id && record.scope === 'global') : null;
  if (globalExisting) {
    return {
      ...state,
      installed: state.installed.map((record) => {
        if (record.id !== definition.id || record.scope !== 'global') return record;
        const { repoEnabled, ...rest } = record;
        const next: InstalledPlugin = { ...rest, version: definition.version, enabled: true, source: 'local', path, manifest: definition };
        if (repoEnabled) {
          const remaining = { ...repoEnabled };
          if (repoPath) delete remaining[repoPath];
          if (Object.keys(remaining).length > 0) next.repoEnabled = remaining;
        }
        return next;
      }),
    };
  }
  const base = scope === 'global' ? state.installed.filter((record) => record.id !== definition.id) : state.installed;
  return {
    ...state,
    installed: [
      ...base,
      { id: definition.id, version: definition.version, enabled: true, source: 'local', installedAt: now, ...targetFields, path, manifest: definition },
    ],
  };
}

export function setPluginEnabled(state: PluginsState, id: string, enabled: boolean, repoPath?: string | null): PluginsState {
  if (isBuiltinId(id)) {
    if (state.builtins[id] === enabled) return state;
    return { ...state, builtins: { ...state.builtins, [id]: enabled } };
  }
  const record = installedRecord(state, id, repoPath);
  if (!record) return state;
  const key = recordKey(record);
  if (record.scope === 'global' && repoPath) {
    if (pluginEnabledInRepo(record, repoPath) === enabled) return state;
    const nextOverrides = { ...(record.repoEnabled ?? {}) };
    if (enabled === record.enabled) delete nextOverrides[repoPath];
    else nextOverrides[repoPath] = enabled;
    return {
      ...state,
      installed: state.installed.map((entry) => {
        if (recordKey(entry) !== key) return entry;
        const { repoEnabled: _drop, ...rest } = entry;
        return Object.keys(nextOverrides).length > 0 ? { ...rest, repoEnabled: nextOverrides } : rest;
      }),
    };
  }
  if (record.enabled === enabled) return state;
  return {
    ...state,
    installed: state.installed.map((entry) => (recordKey(entry) === key ? { ...entry, enabled } : entry)),
  };
}

export function togglePluginEnabled(state: PluginsState, id: string, repoPath?: string | null): PluginsState {
  return setPluginEnabled(state, id, pluginStatus(state, id, repoPath) !== 'installed-enabled', repoPath);
}

/** Uninstall the record active in this repository, or every record for the plugin when no repo is given. */
export function uninstallPlugin(state: PluginsState, id: string, repoPath?: string | null): PluginsState {
  if (isBuiltinId(id)) return state;
  if (repoPath === undefined) {
    const next = state.installed.filter((record) => record.id !== id);
    return next.length === state.installed.length ? state : { ...state, installed: next };
  }
  const record = installedRecord(state, id, repoPath);
  if (!record) return state;
  const key = recordKey(record);
  return { ...state, installed: state.installed.filter((entry) => recordKey(entry) !== key) };
}

/** Change an installed plugin between global and this project. */
export function changePluginScope(state: PluginsState, id: string, scope: PluginInstallScope, repoPath: string | null): PluginsState {
  if (isBuiltinId(id)) return state;
  const record = installedRecord(state, id, repoPath);
  if (!record) return state;
  if (scope === 'project' && !repoPath) return state;
  if (record.scope === scope) return state;
  let next: InstalledPlugin;
  if (scope === 'project') {
    const currentEnabled = repoPath ? pluginEnabledInRepo(record, repoPath) : record.enabled;
    const { repoEnabled: _drop, ...rest } = record;
    next = { ...rest, enabled: currentEnabled, scope: 'project', repoPath: repoPath ?? undefined };
  } else {
    const { repoPath: _dropRepo, ...rest } = record;
    const enabledInCurrent = repoPath ? pluginEnabledInRepo(record, repoPath) : record.enabled;
    next = {
      ...rest,
      scope: 'global',
      enabled: true,
      ...(enabledInCurrent ? {} : { repoEnabled: repoPath ? { [repoPath]: false } : {} }),
    };
    if (!repoPath || enabledInCurrent) {
      delete (next as { repoEnabled?: Record<string, boolean> }).repoEnabled;
    }
  }
  const filtered = state.installed.filter((entry) => {
    if (entry.id !== id) return true;
    if (scope === 'global') return false;
    // Converting to project: drop the global record and any existing record for the same repo.
    return entry.scope === 'project' && entry.repoPath !== repoPath;
  });
  return { ...state, installed: [...filtered, next] };
}

/** Version of a built-in surface recorded as applied in this state. */
export function builtinVersion(state: PluginsState, id: BuiltinPluginId): string {
  return state.builtinVersions?.[id] ?? BUILTIN_BASELINE_VERSION;
}

/** True when this build ships a newer version of the built-in than the one recorded as applied. */
export function builtinUpdateAvailable(state: PluginsState, builtin: BuiltinPlugin): boolean {
  return builtinVersion(state, builtin.id) !== builtin.version;
}

/** Built-in surfaces that have a newer version shipping with this build. */
export function builtinUpdates(state: PluginsState): BuiltinPlugin[] {
  return BUILTIN_PLUGINS.filter((builtin) => builtinUpdateAvailable(state, builtin));
}

/** Apply the shipped version of a built-in surface; enabled state, install records and data stay as they are. */
export function updateBuiltinPlugin(state: PluginsState, id: BuiltinPluginId): PluginsState {
  const builtin = builtinById(id);
  if (!builtin || !builtinUpdateAvailable(state, builtin)) return state;
  return { ...state, builtinVersions: { ...state.builtinVersions, [id]: builtin.version } };
}

export function updateAvailableFor(state: PluginsState, definition: PluginDefinition, repoPath?: string | null): boolean {
  if (definition.source !== 'bundled') return false;
  const record = installedRecord(state, definition.id, repoPath);
  return Boolean(record && record.source === 'bundled' && record.version !== definition.version);
}

export function updateInstalledPlugin(state: PluginsState, definition: PluginDefinition, repoPath?: string | null): PluginsState {
  const record = installedRecord(state, definition.id, repoPath);
  if (!record || record.version === definition.version) return state;
  const key = recordKey(record);
  return {
    ...state,
    installed: state.installed.map((entry) => (recordKey(entry) === key ? { ...entry, version: definition.version } : entry)),
  };
}

export function reloadLocalPlugin(state: PluginsState, id: string, definition: PluginDefinition, path: string): PluginsState {
  if (definition.source !== 'local') return state;
  if (!state.installed.some((record) => record.id === id && record.source === 'local')) return state;
  return {
    ...state,
    installed: state.installed.map((entry) =>
      entry.id === id ? { ...entry, version: definition.version, path, manifest: definition } : entry,
    ),
  };
}

/** Short permission line for cards and rows. */
export function permissionSummary(definition: PluginDefinition): string {
  const parts: string[] = [];
  if (definition.permissions.repository) parts.push('Reads repo');
  // Legacy manifests declare storage only under permissions; modern manifests also declare capabilities.storage.
  if (definition.permissions.storage && !definition.capabilities?.storage) parts.push('Local data');
  if (definition.permissions.network.length) {
    parts.push('Network (' + (definition.permissions.network.includes('*') ? 'any host' : definition.permissions.network.join(', ')) + ')');
  }
  const capabilities = definition.capabilities;
  if (capabilities?.storage) parts.push('Plugin data');
  if (capabilities?.workspace.read) parts.push(capabilities.workspace.write ? 'Repo folder read/write' : 'Repo folder read');
  if (capabilities?.github) parts.push('GitHub');
  if (capabilities?.agent) parts.push('Agent context');
  if (definition.skills?.length) parts.push('Agent instructions');
  return parts.length ? parts.join(' · ') : 'No permissions requested';
}

export function statusLabel(status: PluginStatus): string {
  if (status === 'installed-enabled') return 'Enabled';
  if (status === 'installed-disabled') return 'Disabled';
  return 'Not installed';
}

export function isPluginSurfaceAvailable(state: PluginsState, id: string): boolean {
  return pluginStatus(state, id) === 'installed-enabled';
}


function safeRelativeFile(value: string): string | null {
  const trimmed = value.trim().replace(/\\/g, '/');
  if (!trimmed || trimmed.startsWith('/')) return null;
  const parts = trimmed.split('/').filter((part) => part !== '' && part !== '.');
  if (!parts.length || parts.some((part) => part === '..')) return null;
  return parts.join('/');
}

/**
 * Sanitize a native-block document returned by a plugin running in the extension host.
 * The host is isolated, but the renderer still caps sizes and shapes before drawing.
 */
export function normalizeHostDocument(value: unknown): NativeBlockDocument | null {
  if (!isRecord(value)) return null;
  const title = textValue(value.title, 120);
  const lede = textValue(value.lede, 600);
  if (!title) return null;
  const sections: NativeBlockSection[] = [];
  if (Array.isArray(value.sections)) {
    for (const rawSection of value.sections.slice(0, 12)) {
      if (!isRecord(rawSection)) continue;
      const heading = textValue(rawSection.heading, 80) || 'Rows';
      const rows: NativeBlockRow[] = [];
      if (Array.isArray(rawSection.rows)) {
        for (const rawRow of rawSection.rows.slice(0, 40)) {
          if (!isRecord(rawRow)) continue;
          const rowTitle = textValue(rawRow.title, 140);
          const text = textValue(rawRow.text, 700);
          if (!rowTitle || !text) continue;
          const row: NativeBlockRow = { title: rowTitle, text };
          const ref = textValue(rawRow.ref, 80);
          const status = textValue(rawRow.status, 30);
          const file = typeof rawRow.file === 'string' && rawRow.file ? safeRelativeFile(rawRow.file) : null;
          if (ref) row.ref = ref;
          if (status) row.status = status;
          if (file) row.file = file;
          rows.push(row);
        }
      }
      if (rows.length) sections.push({ heading, rows });
    }
  }
  const stats: Array<[string, string]> = [];
  if (Array.isArray(value.stats)) {
    for (const entry of value.stats.slice(0, 6)) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const statValue = textValue(entry[0], 24);
      const statLabel = textValue(entry[1], 40);
      if (statValue && statLabel) stats.push([statValue, statLabel]);
    }
  }
  if (!sections.length && !lede) return null;
  const doc: NativeBlockDocument = { title, lede, sections };
  if (stats.length) doc.stats = stats;
  return doc;
}