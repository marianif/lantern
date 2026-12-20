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

export type WorkbenchView =
  | 'overview'
  | 'component'
  | 'files'
  | 'flow'
  | 'stop'
  | 'coverage'
  | 'syllabus'
  | 'chapter'
  | 'changes'
  | 'change-diff'
  | 'history'
  | 'history-decision'
  | 'history-commit'
  | 'blast-radius'
  | 'blast-scenario';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export interface RecentRepo {
  path: string;
  name: string;
  lastOpenedAt: number;
}


export interface CoverageEntry {
  repoPath: string;
  targetId: string;
  chapterId: string;
  kind: string;
  status: string;
  visitedAt: number;
  anchorHashes: string[];
}

export interface AppState {
  theme: ThemePreference;
  reduceMotion: boolean;
  showSupportFolders: boolean;
  coverageOverlayOnOpen: boolean;
  refreshOnOpen: boolean;
  recentRepos: RecentRepo[];
  coverage: CoverageEntry[];
}

export const DEFAULT_APP_STATE: AppState = {
  theme: 'dark',
  reduceMotion: false,
  showSupportFolders: true,
  coverageOverlayOnOpen: false,
  refreshOnOpen: false,
  recentRepos: [],
  coverage: [],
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
    coverage: Array.isArray(raw.coverage)
      ? raw.coverage.filter(
          (entry): entry is CoverageEntry =>
            !!entry &&
            typeof entry.repoPath === 'string' &&
            typeof entry.targetId === 'string' &&
            typeof entry.chapterId === 'string' &&
            typeof entry.kind === 'string' &&
            typeof entry.status === 'string' &&
            typeof entry.visitedAt === 'number' &&
            Array.isArray(entry.anchorHashes),
        )
      : [],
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

export interface ChangeStats {
  files: number;
  added: number;
  removed: number;
}

export interface ChangedFile {
  path: string;
  status: string;
  added: number;
  removed: number;
  diff: string;
}

export interface ChangeSet {
  repoPath: string;
  branch: string | null;
  files: ChangedFile[];
  stats: ChangeStats;
  fetchedAt: number;
}

export interface DecisionRecord {
  id: string;
  title: string;
  date: string | null;
  status: string;
  source: string;
  sourceRef: string;
  quote: string;
  body: string;
}

export interface CommitSummary {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
  body: string;
  files: string[];
}

export interface HistoryData {
  decisions: DecisionRecord[];
  commits: CommitSummary[];
  generatedAt: number;
}

export interface CommitFileStat {
  path: string;
  added: number;
  removed: number;
}

export interface CommitDetail {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
  body: string;
  files: CommitFileStat[];
  diff: string;
}


/* ---------- V2.2c: OpenCode ACP agent ---------- */

export interface AgentProviderInfo {
  id: string;
  name: string;
  available: boolean;
  acp: boolean;
  binary: string | null;
  version: string | null;
  error: string | null;
}

export interface AgentConfigOptionValue {
  value: string;
  name?: string;
  description?: string;
}

export interface AgentConfigOption {
  id: string;
  name?: string;
  description?: string;
  category?: string;
  type?: string;
  currentValue?: string | boolean | null;
  options?: AgentConfigOptionValue[];
}

export interface AgentSessionInfo {
  provider: string;
  sessionId: string;
  cwd: string;
  configOptions: AgentConfigOption[];
}

export interface AgentAskResult {
  text: string;
  provider: string;
  model: string | null;
  durationMs: number;
  toolCalls: number;
  deniedPermissions: number;
}
