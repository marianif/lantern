import type { DefinitionLocation, LspDiagnostic } from '../types';

export type LspLanguage = 'python' | 'typescript';

export interface LspProblem {
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'info' | 'hint';
  label: string;
  message: string;
  source: string | null;
  code: string | null;
}

export interface LspMarker {
  startLineNumber: number;
  startColumn: number;
  endLineNumber: number;
  endColumn: number;
  severity: number;
  message: string;
  source: string;
}

export interface LspLoadState {
  key: string;
  status: 'idle' | 'unsupported' | 'loading' | 'ready' | 'unavailable';
  server: string | null;
  diagnostics: LspDiagnostic[];
  error: string | null;
  diagnosticsPublished: boolean;
}

export type LspActionState =
  | {
      kind: 'hover' | 'definition';
      status: 'loading' | 'done' | 'error';
      text?: string;
      locations?: DefinitionLocation[];
      error?: string | null;
    }
  | null;

export const EMPTY_LSP_STATE: LspLoadState = {
  key: '',
  status: 'idle',
  server: null,
  diagnostics: [],
  error: null,
  diagnosticsPublished: false,
};

export function lspLanguageFor(language: string): LspLanguage | null {
  const lower = language.toLowerCase();
  if (lower === 'python') return 'python';
  if (lower === 'typescript' || lower === 'javascript') return 'typescript';
  return null;
}

function severityInfo(severity: number | undefined): Pick<LspProblem, 'severity' | 'label'> {
  if (severity === 1) return { severity: 'error', label: 'Error' };
  if (severity === 2) return { severity: 'warning', label: 'Warning' };
  if (severity === 3) return { severity: 'info', label: 'Info' };
  return { severity: 'hint', label: 'Hint' };
}

function markerSeverity(severity: number | undefined): number {
  // LSP: 1 Error, 2 Warning, 3 Info, 4 Hint. Monaco MarkerSeverity: Error 8, Warning 4, Info 2, Hint 1.
  if (severity === 1) return 8;
  if (severity === 2) return 4;
  if (severity === 3) return 2;
  return 1;
}

function codeText(code: LspDiagnostic['code']): string | null {
  if (typeof code === 'string' || typeof code === 'number') return String(code);
  if (code && typeof code === 'object' && code.value !== undefined) return String(code.value);
  return null;
}

export function diagnosticProblems(diagnostics: LspDiagnostic[]): LspProblem[] {
  if (!Array.isArray(diagnostics)) return [];
  return diagnostics
    .filter((diagnostic) => diagnostic && diagnostic.range && diagnostic.range.start && typeof diagnostic.message === 'string')
    .map((diagnostic) => {
      const info = severityInfo(diagnostic.severity);
      return {
        line: diagnostic.range.start.line + 1,
        column: diagnostic.range.start.character + 1,
        ...info,
        message: diagnostic.message,
        source: diagnostic.source ?? null,
        code: codeText(diagnostic.code),
      };
    })
    .sort((a, b) => a.line - b.line || a.column - b.column || a.severity.localeCompare(b.severity));
}

export function buildLspMarkers(diagnostics: LspDiagnostic[]): LspMarker[] {
  if (!Array.isArray(diagnostics)) return [];
  return diagnostics
    .filter((diagnostic) => diagnostic && diagnostic.range && diagnostic.range.start && diagnostic.range.end)
    .sort((a, b) => a.range.start.line - b.range.start.line || a.range.start.character - b.range.start.character)
    .map((diagnostic) => ({
      startLineNumber: diagnostic.range.start.line + 1,
      startColumn: diagnostic.range.start.character + 1,
      endLineNumber: Math.max(diagnostic.range.start.line + 1, diagnostic.range.end.line + 1),
      endColumn: Math.max(1, diagnostic.range.end.character + 1),
      severity: markerSeverity(diagnostic.severity),
      message: diagnostic.message,
      source: diagnostic.source ?? 'LSP',
    }));
}

export function cleanHoverText(contents: string): string {
  return contents
    .replace(/^```[a-zA-Z0-9_-]*\s*$/gm, '')
    .replace(/^---\s*$/gm, '')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function problemSummary(problems: LspProblem[]): string {
  if (problems.length === 0) return 'No problems';
  const errors = problems.filter((problem) => problem.severity === 'error').length;
  const warnings = problems.filter((problem) => problem.severity === 'warning').length;
  if (errors > 0 && warnings > 0) return `${errors} ${errors === 1 ? 'error' : 'errors'}, ${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`;
  if (errors > 0) return `${errors} ${errors === 1 ? 'error' : 'errors'}`;
  if (warnings > 0) return `${warnings} ${warnings === 1 ? 'warning' : 'warnings'}`;
  return `${problems.length} ${problems.length === 1 ? 'problem' : 'problems'}`;
}
