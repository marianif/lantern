import { DEFAULT_PLUGINS_STATE, normalizePluginsState, type PluginsState } from './model/plugins';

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
  | 'area'
  | 'files'
  | 'flow'
  | 'stop'
  | 'coverage'
  | 'syllabus'
  | 'chapter'
  | 'tour'
  | 'changes'
  | 'change-diff'
  | 'history'
  | 'history-decision'
  | 'history-commit'
  | 'blast-radius'
  | 'blast-scenario'
  | 'plugins'
  | 'plugin'
  | 'settings';

export type SettingsSectionId = 'appearance' | 'reading' | 'agent' | 'code-map' | 'plugins' | 'data';

export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export interface RecentRepo {
  path: string;
  name: string;
  lastOpenedAt: number;
}


export interface SyllabusChapterRecord {
  key: string;
  seen: string[];
  readAt?: number;
  recordedAnchors?: string[];
}

export type SyllabusProgressStore = Record<string, Record<string, SyllabusChapterRecord>>;

export interface AppState {
  theme: ThemePreference;
  reduceMotion: boolean;
  showSupportFolders: boolean;
  coverageOverlayOnOpen: boolean;
  refreshOnOpen: boolean;
  recentRepos: RecentRepo[];
  syllabusProgress: SyllabusProgressStore;
  plugins: PluginsState;
}

export const DEFAULT_APP_STATE: AppState = {
  theme: 'dark',
  reduceMotion: false,
  showSupportFolders: true,
  coverageOverlayOnOpen: false,
  refreshOnOpen: false,
  recentRepos: [],
  syllabusProgress: {},
  plugins: DEFAULT_PLUGINS_STATE,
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
  const progress: SyllabusProgressStore = {};
  const rawProgress = raw.syllabusProgress;
  if (rawProgress && typeof rawProgress === 'object' && !Array.isArray(rawProgress)) {
    for (const [repoPath, repoValue] of Object.entries(rawProgress as Record<string, unknown>)) {
      if (!repoPath || !repoValue || typeof repoValue !== 'object' || Array.isArray(repoValue)) continue;
      const chapters: Record<string, SyllabusChapterRecord> = {};
      for (const [chapterId, recordValue] of Object.entries(repoValue as Record<string, unknown>)) {
        if (!chapterId || !recordValue || typeof recordValue !== 'object' || Array.isArray(recordValue)) continue;
        const record = recordValue as Record<string, unknown>;
        if (typeof record.key !== 'string') continue;
        const seen = Array.isArray(record.seen) ? record.seen.filter((id): id is string => typeof id === 'string') : [];
        const normalized: SyllabusChapterRecord = { key: record.key, seen };
        if (typeof record.readAt === 'number' && Number.isFinite(record.readAt)) normalized.readAt = record.readAt;
        if (Array.isArray(record.recordedAnchors)) {
          normalized.recordedAnchors = record.recordedAnchors.filter((hash): hash is string => typeof hash === 'string');
        }
        chapters[chapterId] = normalized;
      }
      if (Object.keys(chapters).length > 0) progress[repoPath] = chapters;
    }
  }
  return {
    theme,
    reduceMotion: raw.reduceMotion === true,
    showSupportFolders: raw.showSupportFolders !== false,
    coverageOverlayOnOpen: raw.coverageOverlayOnOpen === true,
    refreshOnOpen: raw.refreshOnOpen === true,
    recentRepos: recent,
    syllabusProgress: progress,
    plugins: normalizePluginsState(raw.plugins),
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
  parents: string[];
  refs: string[];
  files: string[];
}

export interface HistoryData {
  decisions: DecisionRecord[];
  commits: CommitSummary[];
  generatedAt: number;
}

export interface CommitFileStat {
  path: string;
  oldPath: string | null;
  status: string;
  added: number;
  removed: number;
  binary: boolean;
}

export interface CommitDetail {
  hash: string;
  shortHash: string;
  author: string;
  date: string;
  subject: string;
  body: string;
  files: CommitFileStat[];
}

export interface CommitFileDiff {
  path: string;
  diff: string;
  binary: boolean;
  truncated: boolean;
}


/* ---------- V2.2c: ACP agent (OpenCode, Codex, Claude) ---------- */

export type AgentProviderId = 'opencode' | 'codex' | 'claude';

export interface AgentProviderInfo {
  id: string;
  name: string;
  available: boolean;
  acp: boolean;
  binary: string | null;
  version: string | null;
  error: string | null;
  /** True when the provider's CLI or its ACP adapter is present on this machine. */
  present: boolean;
  /** Path of the provider's own CLI (opencode / codex / claude) when found. */
  cli: string | null;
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

export interface AgentCommandInfo {
  name: string;
  description: string;
  inputHint?: string | null;
}

export interface AgentConversationMeta {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  model: string | null;
  sessionId: string | null;
  turns: number;
  preview: string;
}

export interface AgentHistoryIndex {
  version: number;
  activeId: string | null;
  conversations: AgentConversationMeta[];
}

export interface AgentAskResult {
  text: string;
  provider: string;
  model: string | null;
  durationMs: number;
  toolCalls: number;
  deniedPermissions: number;
}


/* ---------- Overview V3: system reading ---------- */

export interface ReadingDigestLimits {
  maxChars: number;
  maxCacheFiles: number;
  maxCacheExcerptLines: number;
  maxDocs: number;
  maxLearnings: number;
  maxFileIndex: number;
}

export interface ReadingDigestManifest {
  files: number;
  parts: number;
  dirs: number;
  summaries: number;
  docs: number;
  learnings: number;
  hotspots: number;
  chars: number;
  truncated: boolean;
  limits: ReadingDigestLimits;
}

export interface ReadingDigestPartFile {
  path: string;
  symbolCount: number;
  nodeCount: number;
}

export interface ReadingDigestSymbol {
  name: string;
  kind: string;
  path: string;
  span: string;
  incoming: number;
}

export interface ReadingDigestPart {
  id: string;
  kind: string;
  fileCount: number;
  symbolCount: number;
  nodeCount: number;
  languages: string[];
  topFiles: ReadingDigestPartFile[];
  topSymbols: ReadingDigestSymbol[];
}

export interface ReadingDigestScopes {
  scope: string;
  dirs: Array<{
    path: string;
    files: number;
    symbols: number;
    languages: string[];
    hubs: Array<{ name: string; kind: string; path: string; span: string; inDegree: number }>;
  }>;
  dropped: number;
}

export interface ReadingDigestSummary {
  path: string;
  excerpt: string;
  truncated: boolean;
}

export interface ReadingDigestDoc {
  path: string;
  excerpt: string;
  truncated: boolean;
}

export interface ReadingDigestLearning {
  path: string;
  title: string;
  excerpt: string;
}

export interface ReadingDigestHotspot {
  name: string;
  kind: string;
  path: string;
  span: string;
  incoming: number;
}

export interface ReadingDigestEntryPoint {
  path: string;
  reason: string;
  span: string;
}

export interface ReadingDigest {
  repoPath: string;
  repoName: string;
  graphStamp: string;
  generatedAt: number;
  engine: string;
  totals: { files: number; symbols: number; edges: number; languages: string[] };
  parts: ReadingDigestPart[];
  scopes: ReadingDigestScopes[];
  mapDirs: number;
  mapDropped: number;
  summaries: ReadingDigestSummary[];
  docs: ReadingDigestDoc[];
  learnings: ReadingDigestLearning[];
  hotspots: ReadingDigestHotspot[];
  entryPoints: ReadingDigestEntryPoint[];
  files: string[];
  manifest: ReadingDigestManifest;
  text: string;
}

export interface ReadingAnchor {
  path: string;
  span: string;
  startLine: number;
  endLine: number;
  label: string;
  verified: boolean;
}

export interface ReadingStartStep {
  title: string;
  note?: string;
  target: 'file' | 'chapter' | 'flow';
  path?: string;
}

export interface ReadingArea {
  id: string;
  name: string;
  role: string;
  summary: string;
  description: string;
  goodToKnow?: string;
  startHere?: ReadingStartStep[];
  anchors: ReadingAnchor[];
  directories: string[];
  files: string[];
}

export interface ReadingLink {
  from: string;
  to: string;
  summary: string;
  anchors: ReadingAnchor[];
}

export interface ReadingOrientation {
  title: string;
  summary: string;
  target: { kind: 'area' | 'flow' | 'coverage' | 'syllabus'; id?: string };
}

export interface ReadingSyllabusStep {
  title: string;
  ess: string;
  deep?: string;
  point: ReadingAnchor;
  also: ReadingAnchor[];
}

export interface ReadingSyllabusChapter {
  areaId: string;
  objective: string;
  intro?: string;
  understand?: string[];
  steps: ReadingSyllabusStep[];
}

export interface SystemReading {
  title: string;
  summary: string;
  areas: ReadingArea[];
  links: ReadingLink[];
  orientation: ReadingOrientation[];
  syllabus: ReadingSyllabusChapter[];
}

export interface ReadingUsage {
  inputTokens?: number;
  outputTokens?: number;
  cachedTokens?: number;
}

export interface ReadingRecord {
  version: number;
  promptVersion?: number;
  digestHash?: string;
  areaFingerprints?: Record<string, string>;
  repoPath: string;
  repoName: string;
  graphStamp: string;
  provider: string;
  model: string;
  generatedAt: number;
  digest: ReadingDigestManifest;
  usage?: ReadingUsage | null;
  reading: SystemReading;
}

export interface ReadingIncrementalCheckpoint {
  previous: SystemReading;
  unchangedIds: string[];
  changedIds: string[];
}

export interface ReadingCheckpoint {
  version: number;
  repoPath: string;
  graphStamp: string;
  model: string | null;
  digest: ReadingDigest;
  text: string;
  elapsedMs: number;
  repairAttempted: boolean;
  updatedAt: number;
  incremental?: ReadingIncrementalCheckpoint | null;
}

/* ---------- Agent reading run (spec 0036) ---------- */

export interface ReadingModelsInfo {
  provider: string;
  model: string | null;
  configOptions: AgentConfigOption[];
}

export interface ReadingRunStart {
  runId: string;
  model: string | null;
}

export type ReadingRunStatus = 'running' | 'done' | 'failed' | 'cancelled';

export type ReadingRunEventKind = 'thought' | 'message' | 'tool' | 'permission';

export interface ReadingRunEvent {
  kind: ReadingRunEventKind;
  text?: string;
  toolCallId?: string;
  title?: string;
  toolKind?: string;
  path?: string | null;
  status?: string;
  allowed?: boolean;
  reason?: string;
}

export interface ReadingRunResult {
  text: string;
  provider: string;
  model: string | null;
  durationMs: number;
  toolCalls: number;
  deniedPermissions: number;
  usage?: ReadingUsage | null;
}

export interface ReadingRunPoll {
  runId: string;
  status: ReadingRunStatus;
  events: ReadingRunEvent[];
  nextCursor: number;
  error: string | null;
  result: ReadingRunResult | null;
  model: string | null;
  durationMs: number;
}
