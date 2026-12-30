import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { open as openDialog } from '@tauri-apps/plugin-dialog';
import type { AppState, RepoFile, RepoSnapshot } from '../types';

const LOCAL_STATE_KEY = 'lantern-app-state-v1';

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

async function call<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (isTauriRuntime()) {
    return invoke<T>(command, args);
  }
  const response = await fetch(`/__lantern/${command}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(args ?? {}),
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `Request failed: ${response.status}`);
  }
  return (await response.json()) as T;
}

export async function openRepo(path: string): Promise<RepoSnapshot> {
  return call<RepoSnapshot>('open_repo', { path });
}

export async function refreshCodeMap(path: string): Promise<RepoSnapshot> {
  return call<RepoSnapshot>('refresh_code_map', { path });
}

export async function readRepoFile(repoPath: string, relPath: string): Promise<RepoFile> {
  return call<RepoFile>('read_repo_file', { repoPath, relPath });
}

export async function detectLocalAgents(): Promise<string[]> {
  try {
    return await call<string[]>('detect_local_agents');
  } catch {
    return [];
  }
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openDialog({
    directory: true,
    multiple: false,
    title: 'Open a local repository',
  });
  return typeof selected === 'string' ? selected : null;
}

export async function pickWorkingFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openDialog({
    directory: true,
    multiple: false,
    title: 'Choose a working folder',
  });
  return typeof selected === 'string' ? selected : null;
}

export async function resolveAgentFolder(rawPath: string): Promise<string> {
  return call<string>('agent_resolve_folder', { repoPath: rawPath });
}

export async function readLocalPluginManifest(folderPath: string): Promise<string> {
  return call<string>('read_local_plugin_manifest', { folderPath });
}

export interface LocalPluginSkillFile {
  path: string;
  text: string;
}

/** Read a local plugin's declared skill markdown files (host validates containment and size). */
export async function readLocalPluginSkills(pluginDir: string, skills: string[]): Promise<LocalPluginSkillFile[]> {
  return call<LocalPluginSkillFile[]>('read_local_plugin_skills', { pluginDir, skills });
}

export async function pickPluginFolder(): Promise<string | null> {
  if (!isTauriRuntime()) return null;
  const selected = await openDialog({ directory: true, multiple: false, title: 'Choose a plugin folder' });
  return typeof selected === 'string' ? selected : null;
}

export interface LocalPluginUiTarget {
  url: string;
}

/** Resolve a local plugin's UI entry into an isolated URL served by Lantern (not the workbench origin). */
export async function prepareLocalPluginUi(input: { pluginDir: string; ui: string }): Promise<LocalPluginUiTarget> {
  return call<LocalPluginUiTarget>('prepare_local_plugin_ui', input);
}

export interface PluginWorkspaceInfo {
  granted: boolean;
  missing: boolean;
  read: boolean;
  write: boolean;
  path: string | null;
  name: string | null;
}

export interface PluginWorkspaceFile {
  path: string;
  size: number;
  mtime?: number;
}

export interface PluginWorkspaceFiles {
  files: PluginWorkspaceFile[];
  truncated: boolean;
}

export async function pluginStorageGet(pluginId: string, repoPath: string, key: string): Promise<{ found: boolean; value: unknown }> {
  const value = await call<unknown | null>('plugin_storage_get', { pluginId, repoPath, key });
  return { found: value !== null && value !== undefined, value: value ?? null };
}

export async function pluginStorageSet(pluginId: string, repoPath: string, key: string, value: unknown): Promise<null> {
  return call<null>('plugin_storage_set', { pluginId, repoPath, key, value });
}

export async function pluginStorageDelete(pluginId: string, repoPath: string, key: string): Promise<null> {
  return call<null>('plugin_storage_delete', { pluginId, repoPath, key });
}

export async function pluginStorageList(pluginId: string, repoPath: string): Promise<string[]> {
  return call<string[]>('plugin_storage_list', { pluginId, repoPath });
}

export async function pluginStorageClear(pluginId: string, repoPath: string): Promise<null> {
  return call<null>('plugin_storage_clear', { pluginId, repoPath });
}

export async function pluginWorkspaceInfo(pluginId: string, repoPath: string): Promise<PluginWorkspaceInfo> {
  return call<PluginWorkspaceInfo>('plugin_workspace_info', { pluginId, repoPath });
}

export async function pluginWorkspaceFiles(pluginId: string, repoPath: string, subpath = ''): Promise<PluginWorkspaceFiles> {
  return call<PluginWorkspaceFiles>('plugin_workspace_files', { pluginId, repoPath, subpath });
}

export async function pluginWorkspaceReadText(pluginId: string, repoPath: string, path: string): Promise<string> {
  return call<string>('plugin_workspace_read_text', { pluginId, repoPath, path });
}

export async function pluginWorkspaceWriteText(pluginId: string, repoPath: string, path: string, text: string): Promise<null> {
  return call<null>('plugin_workspace_write_text', { pluginId, repoPath, path, text });
}

export async function pluginWorkspaceAssetBase(pluginId: string, repoPath: string, web = false, network: string[] = []): Promise<string | null> {
  return call<string | null>('plugin_workspace_asset_base', { pluginId, repoPath, web, network });
}

export interface PluginCaptureHtmlResult {
  path: string;
  width: number;
  height: number;
  bytes: number;
  report: Record<string, unknown> | null;
}

/** Render a workspace HTML file at the frame size and save a PNG preview inside previews/. */
export async function pluginCaptureHtml(
  pluginId: string,
  repoPath: string,
  source: string,
  width: number,
  height: number,
  output: string,
): Promise<PluginCaptureHtmlResult> {
  return call<PluginCaptureHtmlResult>('plugin_capture_html', { pluginId, repoPath, source, width, height, output });
}

export async function pluginWorkspaceAgentRoot(pluginId: string, repoPath: string, folder?: string | null): Promise<string> {
  return call<string>('plugin_workspace_agent_root', { pluginId, repoPath, folder: folder ?? null });
}

export async function clearPluginHostData(pluginId: string, repoPath: string): Promise<null> {
  return call<null>('plugin_data_clear', { pluginId, repoPath });
}

export interface LocalPluginSurfaceResponse {
  ok: boolean;
  document?: unknown;
  error?: string;
}

/** Run a code-bearing local plugin surface in the extension host process (read-only repo access). */
export async function runLocalPluginSurface(input: {
  pluginDir: string;
  entry: string;
  repoPath: string;
  repoFiles: string[];
  repoName: string;
}): Promise<LocalPluginSurfaceResponse> {
  return call<LocalPluginSurfaceResponse>('run_local_plugin_surface', input);
}


// ---------- GitHub capability (host-owned gh allowlist) ----------

export const GITHUB_ERROR_CODES = [
  'gh_missing',
  'gh_unauthenticated',
  'no_github_remote',
  'not_a_workflow',
  'dispatch_disabled',
  'invalid_ref',
  'invalid_input',
  'invalid_id',
  'run_not_completed',
  'rate_limited',
  'timeout',
  'gh_failed',
  'unsupported',
] as const;
export type GitHubErrorCode = (typeof GITHUB_ERROR_CODES)[number];

/** A coded failure from a host github.* bridge method. */
export class GitHubBridgeError extends Error {
  code: GitHubErrorCode;
  constructor(code: GitHubErrorCode, message: string) {
    super(message);
    this.name = 'GitHubBridgeError';
    this.code = code;
  }
}

export interface GitHubRepoInfo {
  owner: string;
  name: string;
  defaultBranch: string;
  url: string;
}

export interface GitHubStatus {
  available: boolean;
  authenticated: boolean;
  account: string | null;
  host: string | null;
  repo: GitHubRepoInfo | null;
  error: string | null;
}

export interface GitHubWorkflow {
  id: string | null;
  name: string;
  path: string;
  file: string;
  state: string;
  source: string | null;
  sourceTruncated: boolean;
}

export interface GitHubRun {
  id: string;
  runNumber: number;
  workflowName: string;
  title: string;
  event: string;
  branch: string;
  sha: string;
  status: string;
  conclusion: string | null;
  createdAt: string;
  startedAt: string | null;
  updatedAt: string | null;
  url: string;
  attempt: number;
}

export interface GitHubRunStep {
  number: number;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
}

export interface GitHubRunJob {
  id: string;
  name: string;
  status: string;
  conclusion: string | null;
  startedAt: string | null;
  completedAt: string | null;
  steps: GitHubRunStep[];
}

export interface GitHubRunDetail extends GitHubRun {
  jobs: GitHubRunJob[];
}

export interface GitHubLog {
  text: string;
  lines: number;
  truncated: boolean;
}

export interface GitHubCheck {
  name: string;
  status: string;
  conclusion: string | null;
}

export interface GitHubPull {
  number: number;
  title: string;
  state: string;
  isDraft: boolean;
  author: string;
  authorIsBot: boolean;
  headRefName: string;
  baseRefName: string;
  mergeable: string;
  reviewDecision: string | null;
  updatedAt: string;
  url: string;
  labels: string[];
  autoQueue: boolean;
  checks: GitHubCheck[];
}

export interface GitHubPullDetail extends GitHubPull {
  body: string;
  additions: number;
  deletions: number;
  changedFiles: number;
  commentsCount: number;
  commitsCount: number;
}

export interface GitHubIssue {
  number: number;
  title: string;
  state: string;
  author: string;
  labels: string[];
  commentsCount: number;
  updatedAt: string;
  url: string;
}

export interface GitHubIssueDetail extends GitHubIssue {
  body: string;
}

export interface GitHubBranch {
  name: string;
  isDefault: boolean;
  protected: boolean;
  autoQueue: boolean;
  sha: string;
  commit: string;
  updatedAt: string | null;
}

function bridgeErrorText(reason: unknown): string {
  let text = typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : String(reason ?? '');
  text = text.trim();
  if (text.startsWith('"') && text.endsWith('"')) {
    try {
      const parsed = JSON.parse(text);
      if (typeof parsed === 'string') text = parsed.trim();
    } catch {
      /* keep the raw text */
    }
  }
  return text;
}

function toGitHubBridgeError(reason: unknown): GitHubBridgeError {
  if (reason instanceof GitHubBridgeError) return reason;
  const text = bridgeErrorText(reason);
  const match = text.match(/^([a-z_]+):\s*([\s\S]*)$/);
  if (match && (GITHUB_ERROR_CODES as readonly string[]).includes(match[1])) {
    return new GitHubBridgeError(match[1] as GitHubErrorCode, match[2].trim() || text);
  }
  return new GitHubBridgeError('gh_failed', text || 'GitHub request failed.');
}

async function githubCall<T>(command: string, args: Record<string, unknown>): Promise<T> {
  try {
    return await call<T>(command, args);
  } catch (reason) {
    throw toGitHubBridgeError(reason);
  }
}

export async function pluginGitHubStatus(repoPath: string): Promise<GitHubStatus> {
  return githubCall<GitHubStatus>('plugin_github_status', { repoPath });
}

export async function pluginGitHubWorkflows(repoPath: string): Promise<{ workflows: GitHubWorkflow[] }> {
  return githubCall<{ workflows: GitHubWorkflow[] }>('plugin_github_workflows', { repoPath });
}

export async function pluginGitHubRuns(repoPath: string, workflow?: string, limit?: number): Promise<{ runs: GitHubRun[] }> {
  return githubCall<{ runs: GitHubRun[] }>('plugin_github_runs', { repoPath, workflow: workflow ?? null, limit: limit ?? null });
}

export async function pluginGitHubRun(repoPath: string, id: string): Promise<{ run: GitHubRunDetail }> {
  return githubCall<{ run: GitHubRunDetail }>('plugin_github_run', { repoPath, id });
}

export async function pluginGitHubLog(
  repoPath: string,
  id: string,
  options: { jobId?: string; failedOnly?: boolean; maxLines?: number } = {},
): Promise<GitHubLog> {
  return githubCall<GitHubLog>('plugin_github_log', {
    repoPath,
    id,
    jobId: options.jobId ?? null,
    failedOnly: options.failedOnly ?? false,
    maxLines: options.maxLines ?? null,
  });
}

export async function pluginGitHubDispatch(
  repoPath: string,
  workflow: string,
  ref: string,
  inputs?: Record<string, string>,
): Promise<{ dispatched: boolean }> {
  return githubCall<{ dispatched: boolean }>('plugin_github_dispatch', { repoPath, workflow, refName: ref, inputs: inputs ?? null });
}

export async function pluginGitHubRerun(repoPath: string, id: string, failedOnly = false): Promise<{ rerun: boolean }> {
  return githubCall<{ rerun: boolean }>('plugin_github_rerun', { repoPath, id, failedOnly });
}

export async function pluginGitHubCancel(repoPath: string, id: string): Promise<{ cancelled: boolean }> {
  return githubCall<{ cancelled: boolean }>('plugin_github_cancel', { repoPath, id });
}

export async function pluginGitHubOpenRun(repoPath: string, id: string): Promise<{ opened: boolean }> {
  return githubCall<{ opened: boolean }>('plugin_github_open_run', { repoPath, id });
}

export async function pluginGitHubPulls(repoPath: string, state?: string, limit?: number): Promise<{ pulls: GitHubPull[] }> {
  return githubCall<{ pulls: GitHubPull[] }>('plugin_github_pulls', { repoPath, state: state ?? null, limit: limit ?? null });
}

export async function pluginGitHubPull(repoPath: string, number: number): Promise<{ pull: GitHubPullDetail }> {
  return githubCall<{ pull: GitHubPullDetail }>('plugin_github_pull', { repoPath, number });
}

export async function pluginGitHubIssues(repoPath: string, state?: string, limit?: number): Promise<{ issues: GitHubIssue[] }> {
  return githubCall<{ issues: GitHubIssue[] }>('plugin_github_issues', { repoPath, state: state ?? null, limit: limit ?? null });
}

export async function pluginGitHubIssue(repoPath: string, number: number): Promise<{ issue: GitHubIssueDetail }> {
  return githubCall<{ issue: GitHubIssueDetail }>('plugin_github_issue', { repoPath, number });
}

export async function pluginGitHubBranches(repoPath: string, limit?: number): Promise<{ branches: GitHubBranch[] }> {
  return githubCall<{ branches: GitHubBranch[] }>('plugin_github_branches', { repoPath, limit: limit ?? null });
}

export async function pluginGitHubOpenPath(repoPath: string, target: string): Promise<{ opened: boolean }> {
  return githubCall<{ opened: boolean }>('plugin_github_open_path', { repoPath, target });
}

export async function loadAppState(): Promise<AppState | null> {
  try {
    const state = await call<AppState>('get_app_state');
    return state ?? null;
  } catch {
    // Dev server unavailable (for example a plain static preview): use browser storage.
    try {
      const raw = window.localStorage.getItem(LOCAL_STATE_KEY);
      return raw ? (JSON.parse(raw) as AppState) : null;
    } catch {
      return null;
    }
  }
}

export async function saveAppState(state: AppState): Promise<void> {
  try {
    window.localStorage.setItem(LOCAL_STATE_KEY, JSON.stringify(state));
  } catch {
    // Storage can be disabled; the desktop store still receives the state below.
  }
  try {
    await call<void>('set_app_state', { state });
  } catch {
    // Browser fallback already captured it in localStorage.
  }
}

/* ---------- V2.1b: LSP, terminal and guide ---------- */

export async function lspOpenFile(
  repoPath: string,
  language: string,
  relPath: string,
  text: string,
): Promise<import('../types').LspOpenResult> {
  return call('lsp_open_file', { repoPath, language, relPath, text });
}

export async function lspDiagnostics(
  repoPath: string,
  language: string,
  relPath: string,
): Promise<import('../types').LspDiagnosticsResult> {
  return call('lsp_diagnostics', { repoPath, language, relPath });
}

export async function lspHover(
  repoPath: string,
  language: string,
  relPath: string,
  line: number,
  character: number,
): Promise<import('../types').LspHoverResult> {
  return call('lsp_hover', { repoPath, language, relPath, line, character });
}

export async function lspDefinition(
  repoPath: string,
  language: string,
  relPath: string,
  line: number,
  character: number,
): Promise<import('../types').DefinitionLocation[]> {
  return call('lsp_definition', { repoPath, language, relPath, line, character });
}

export async function lspShutdown(): Promise<void> {
  await call('lsp_shutdown');
}

export async function guideAsk(repoPath: string, prompt: string): Promise<string> {
  return call<string>('guide_ask', { repoPath, prompt });
}

export async function terminalStart(
  repoPath: string,
  cols: number,
  rows: number,
): Promise<import('../types').TerminalInfo> {
  return call('terminal_start', { repoPath, cols, rows });
}

export async function terminalWrite(data: string): Promise<void> {
  await call('terminal_write', { data });
}

export async function terminalResize(cols: number, rows: number): Promise<void> {
  await call('terminal_resize', { cols, rows });
}

export async function terminalStop(): Promise<void> {
  await call('terminal_stop');
}

export async function readChangeSet(path: string): Promise<import('../types').ChangeSet> {
  return call('read_change_set', { repoPath: path });
}

export async function readHistory(path: string): Promise<import('../types').HistoryData> {
  return call('read_history', { repoPath: path });
}

export async function readCommitDetail(path: string, hash: string): Promise<import('../types').CommitDetail> {
  return call('read_commit_detail', { repoPath: path, hash });
}

export async function readCommitFileDiff(
  repoPath: string,
  hash: string,
  filePath: string,
  oldPath: string | null = null,
): Promise<import('../types').CommitFileDiff> {
  return call('read_commit_file_diff', { repoPath, hash, path: filePath, oldPath });
}

/* ---------- V2.2c: ACP agent (OpenCode, Codex, Claude) ---------- */

export async function agentProviders(): Promise<import('../types').AgentProviderInfo[]> {
  return call<import('../types').AgentProviderInfo[]>('agent_providers');
}

export async function agentProbe(provider?: string | null): Promise<import('../types').AgentProviderInfo> {
  return call<import('../types').AgentProviderInfo>('agent_probe', { provider: provider ?? null });
}

export async function agentNewSession(repoPath: string, model?: string | null, effort?: string | null, provider?: string | null): Promise<import('../types').AgentSessionInfo> {
  return call<import('../types').AgentSessionInfo>('agent_new_session', { repoPath, model: model ?? null, effort: effort ?? null, provider: provider ?? null });
}

export async function agentLoadSession(repoPath: string, sessionId: string, model?: string | null, effort?: string | null, provider?: string | null): Promise<import('../types').AgentSessionInfo> {
  return call<import('../types').AgentSessionInfo>('agent_load_session', { repoPath, sessionId, model: model ?? null, effort: effort ?? null, provider: provider ?? null });
}

export async function agentSetConfig(repoPath: string, sessionId: string, configId: string, value: string, provider?: string | null): Promise<import('../types').AgentConfigOption[]> {
  return call<import('../types').AgentConfigOption[]>('agent_set_config', { repoPath, sessionId, configId, value, provider: provider ?? null });
}

export async function agentPrompt(repoPath: string, sessionId: string, text: string, provider?: string | null): Promise<void> {
  await call<void>('agent_prompt', { repoPath, sessionId, text, provider: provider ?? null });
}

export async function agentCancel(repoPath: string, sessionId: string, provider?: string | null): Promise<void> {
  await call<void>('agent_cancel', { repoPath, sessionId, provider: provider ?? null });
}

export async function agentClose(repoPath?: string | null, provider?: string | null): Promise<void> {
  await call<void>('agent_close', { repoPath: repoPath ?? null, provider: provider ?? null });
}

export async function agentDeleteSession(repoPath: string, sessionId: string, provider?: string | null): Promise<void> {
  await call<void>('agent_delete_session', { repoPath, sessionId, provider: provider ?? null });
}

export async function agentAsk(repoPath: string, prompt: string, model?: string | null, provider?: string | null): Promise<import('../types').AgentAskResult> {
  return call<import('../types').AgentAskResult>('agent_ask', { repoPath, prompt, model: model ?? null, provider: provider ?? null });
}

export async function agentStoreGet(repoPath: string, scope: string | null = null): Promise<unknown | null> {
  return call<unknown | null>('agent_store_get', { repoPath, scope });
}

export async function agentStoreSet(repoPath: string, thread: unknown, scope: string | null = null): Promise<void> {
  await call<void>('agent_store_set', { repoPath, thread, scope });
}

export async function agentHistoryList(repoPath: string, scope: string | null = null): Promise<import('../types').AgentHistoryIndex> {
  return call<import('../types').AgentHistoryIndex>('agent_history_list', { repoPath, scope });
}

export async function agentHistoryGet(repoPath: string, scope: string | null, id: string): Promise<unknown | null> {
  return call<unknown | null>('agent_history_get', { repoPath, scope, id });
}

export async function agentHistorySave(
  repoPath: string,
  scope: string | null,
  id: string,
  thread: unknown,
  meta: import('../types').AgentConversationMeta,
): Promise<import('../types').AgentHistoryIndex> {
  return call<import('../types').AgentHistoryIndex>('agent_history_save', { repoPath, scope, id, thread, meta });
}

export async function agentHistorySetActive(
  repoPath: string,
  scope: string | null,
  id: string | null,
): Promise<import('../types').AgentHistoryIndex> {
  return call<import('../types').AgentHistoryIndex>('agent_history_set_active', { repoPath, scope, id });
}

export async function agentHistoryDelete(
  repoPath: string,
  scope: string | null,
  id: string,
): Promise<import('../types').AgentHistoryIndex> {
  return call<import('../types').AgentHistoryIndex>('agent_history_delete', { repoPath, scope, id });
}

/** Set (or clear, with empty lists) the session-scoped authorized write roots (repository root or plugin workspace) and the extra read folders the user allowed for this session. */
export async function agentSetSessionGrants(
  repoPath: string,
  sessionId: string,
  roots: string[],
  provider?: string | null,
  readRoots: string[] = [],
): Promise<void> {
  await call<void>('agent_set_session_grants', { repoPath, sessionId, roots, readRoots, provider: provider ?? null });
}

export type AgentPermissionDecision = 'allow_once' | 'allow_always' | 'deny';

/** Answer a pending ACP permission request (a user-consent prompt for folder reads or a Plan edit). */
export async function agentAnswerPermission(
  repoPath: string,
  sessionId: string,
  requestId: string,
  decision: AgentPermissionDecision,
  provider?: string | null,
): Promise<void> {
  await call<void>('agent_answer_permission', {
    repoPath,
    sessionId,
    requestId,
    decision,
    provider: provider ?? null,
  });
}

export type AgentElicitationAction = 'accept' | 'decline' | 'cancel';

/** Answer a pending ACP form elicitation (the agent question card) for a session. */
export async function agentAnswerElicitation(
  repoPath: string,
  sessionId: string,
  requestId: string,
  action: AgentElicitationAction,
  content: Record<string, unknown> | null = null,
  provider?: string | null,
): Promise<void> {
  await call<void>('agent_answer_elicitation', {
    repoPath,
    sessionId,
    requestId,
    action,
    content: action === 'accept' ? content ?? {} : null,
    provider: provider ?? null,
  });
}

export async function agentPoll(repoPath: string): Promise<import('../model/agent').AgentEvent[]> {
  return call<import('../model/agent').AgentEvent[]>('agent_poll', { repoPath });
}

export async function subscribeAgentEvents(
  repoPath: string,
  onEvent: (event: import('../model/agent').AgentEvent) => void,
): Promise<() => void> {
  if (isTauriRuntime()) {
    const unlisten = await listen<import('../model/agent').AgentEvent>('agent://event', (event) => {
      if (!repoPath || event.payload.repoPath === repoPath) onEvent(event.payload);
    });
    return unlisten;
  }
  let cancelled = false;
  let timer: number | null = null;
  const poll = async () => {
    if (cancelled) return;
    try {
      const events = await call<import('../model/agent').AgentEvent[]>('agent_poll', { repoPath });
      for (const event of events) {
        if (cancelled) return;
        onEvent(event);
      }
    } catch {
      // A missing dev bridge or closed ACP process is reported through commands.
    }
    if (!cancelled) timer = window.setTimeout(() => { void poll(); }, 160);
  };
  void poll();
  return () => {
    cancelled = true;
    if (timer !== null) window.clearTimeout(timer);
  };
}

export async function readingDigest(repoPath: string): Promise<import('../types').ReadingDigest> {
  return call<import('../types').ReadingDigest>('reading_digest', { repoPath });
}

export async function readingModels(repoPath: string, provider?: string | null): Promise<import('../types').ReadingModelsInfo> {
  return call<import('../types').ReadingModelsInfo>('reading_models', { repoPath, provider: provider ?? null });
}

export async function readingRunStart(
  repoPath: string,
  prompt: string,
  model: string | null,
  provider?: string | null,
): Promise<import('../types').ReadingRunStart> {
  return call<import('../types').ReadingRunStart>('reading_run_start', { repoPath, prompt, model: model ?? null, provider: provider ?? null });
}

export async function readingRunPoll(runId: string, since: number): Promise<import('../types').ReadingRunPoll> {
  return call<import('../types').ReadingRunPoll>('reading_run_poll', { runId, since });
}

export async function readingRunCancel(runId: string): Promise<void> {
  await call<void>('reading_run_cancel', { runId });
}

export async function readingStoreGet(repoPath: string): Promise<unknown | null> {
  return call<unknown | null>('reading_store_get', { repoPath });
}

export async function readingStoreSet(repoPath: string, record: unknown): Promise<void> {
  await call<void>('reading_store_set', { repoPath, record });
}

export async function readingCheckpointGet(repoPath: string): Promise<unknown | null> {
  return call<unknown | null>('reading_checkpoint_get', { repoPath });
}

export async function readingCheckpointSet(repoPath: string, record: unknown): Promise<void> {
  await call<void>('reading_checkpoint_set', { repoPath, record });
}

export async function readingCheckpointClear(repoPath: string): Promise<void> {
  await call<void>('reading_checkpoint_clear', { repoPath });
}

export async function narrationStoreGet(repoPath: string, fingerprint: string): Promise<unknown | null> {
  return call<unknown | null>('narration_store_get', { repoPath, fingerprint });
}

export async function narrationStoreSet(repoPath: string, fingerprint: string, record: unknown): Promise<void> {
  await call<void>('narration_store_set', { repoPath, fingerprint, record });
}
