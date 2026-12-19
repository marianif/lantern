import { invoke } from '@tauri-apps/api/core';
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
  return call('read_change_set', { path });
}

export async function readHistory(path: string): Promise<import('../types').HistoryData> {
  return call('read_history', { path });
}

export async function readCommitDetail(path: string, hash: string): Promise<import('../types').CommitDetail> {
  return call('read_commit_detail', { path, hash });
}
