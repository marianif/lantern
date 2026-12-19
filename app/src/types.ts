export type CodeMapStatus = 'in_sync' | 'behind' | 'unavailable';

export interface WiringNode {
  id: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  signature?: string | null;
  exported?: boolean;
  origin?: string;
  body_hash?: string;
  chars?: number;
  summary_state?: string;
  summary?: string | null;
  crux?: string | null;
}

export interface WiringEdge {
  source: string;
  target: string;
  relation: string;
  confidence?: string;
}

export interface WiringGraph {
  meta?: {
    version?: number;
    nodeCount?: number;
    edgeCount?: number;
    languages?: string[];
    scopes?: Array<{ prefix: string; label: string; markers?: string[] }>;
  };
  nodes: WiringNode[];
  edges: WiringEdge[];
}

export interface CodeMapState {
  status: CodeMapStatus;
  nodes: number;
  edges: number;
  inSync: boolean;
  graphStamp: string | null;
  message: string | null;
  trailAvailable: boolean;
}

export interface RepoSnapshot {
  repoPath: string;
  repoName: string;
  branch: string | null;
  repoFiles: string[];
  workingTreeChanges: number;
  codeMap: CodeMapState;
  graph: WiringGraph | null;
  fetchedAt: number;
}

export interface RepoFile {
  path: string;
  text: string;
  lineCount: number;
  bytes: number;
  language: string;
}

export type WorkbenchView = 'overview' | 'component' | 'files' | 'flow' | 'stop';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export interface RecentRepo {
  path: string;
  name: string;
  lastOpenedAt: number;
}

export interface AppState {
  theme: ThemePreference;
  reduceMotion: boolean;
  showSupportFolders: boolean;
  coverageOverlayOnOpen: boolean;
  refreshOnOpen: boolean;
  recentRepos: RecentRepo[];
}

export const DEFAULT_APP_STATE: AppState = {
  theme: 'dark',
  reduceMotion: false,
  showSupportFolders: true,
  coverageOverlayOnOpen: false,
  refreshOnOpen: false,
  recentRepos: [],
};

export function normalizeAppState(value: unknown): AppState {
  const raw = (value ?? {}) as Partial<AppState>;
  const theme: ThemePreference = raw.theme === 'light' || raw.theme === 'system' ? raw.theme : 'dark';
  const recent = Array.isArray(raw.recentRepos)
    ? raw.recentRepos.filter(
        (entry): entry is RecentRepo =>
          !!entry &&
          typeof entry.path === 'string' &&
          typeof entry.name === 'string' &&
          typeof entry.lastOpenedAt === 'number',
      )
    : [];
  return {
    theme,
    reduceMotion: raw.reduceMotion === true,
    showSupportFolders: raw.showSupportFolders !== false,
    coverageOverlayOnOpen: raw.coverageOverlayOnOpen === true,
    refreshOnOpen: raw.refreshOnOpen === true,
    recentRepos: recent,
  };
}

export interface LspOpenResult {
  server: string;
  root: string;
  fileUri: string;
}

export interface LspDiagnostic {
  range: {
    start: { line: number; character: number };
    end: { line: number; character: number };
  };
  severity?: number;
  code?: string | number | { value?: string | number };
  source?: string;
  message: string;
}

export interface LspDiagnosticsResult {
  ready: boolean;
  diagnostics: LspDiagnostic[];
}

export interface LspHoverResult {
  contents: string | null;
}

export interface DefinitionLocation {
  path: string;
  line: number;
  column: number;
}

export interface TerminalInfo {
  shell: string;
  cwd: string;
  cols: number;
  rows: number;
}
