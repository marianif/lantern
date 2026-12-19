import { describe, expect, it } from 'vitest';
import type { LspDiagnostic } from '../types';
import { buildLspMarkers, cleanHoverText, diagnosticProblems, lspLanguageFor, problemSummary } from './lsp';

const diagnostics: LspDiagnostic[] = [
  {
    range: { start: { line: 9, character: 4 }, end: { line: 9, character: 8 } },
    severity: 2,
    source: 'Pyright',
    message: 'Type is partially unknown',
    code: 'reportUnknownMemberType',
  },
  {
    range: { start: { line: 2, character: 0 }, end: { line: 2, character: 5 } },
    severity: 1,
    source: 'Pyright',
    message: 'Undefined name "missing"',
    code: { value: 'reportUndefinedVariable' },
  },
];

describe('LSP view helpers', () => {
  it('maps languages to supported servers', () => {
    expect(lspLanguageFor('python')).toBe('python');
    expect(lspLanguageFor('TypeScript')).toBe('typescript');
    expect(lspLanguageFor('javascript')).toBe('typescript');
    expect(lspLanguageFor('markdown')).toBeNull();
  });

  it('converts zero-based LSP diagnostics into one-based sorted problems and Monaco markers', () => {
    const problems = diagnosticProblems(diagnostics);
    expect(problems.map((problem) => [problem.line, problem.column, problem.severity, problem.message])).toEqual([
      [3, 1, 'error', 'Undefined name "missing"'],
      [10, 5, 'warning', 'Type is partially unknown'],
    ]);
    expect(problems[0].code).toBe('reportUndefinedVariable');
    expect(problemSummary(problems)).toBe('1 error, 1 warning');
    const markers = buildLspMarkers(diagnostics);
    expect(markers[0]).toMatchObject({ startLineNumber: 3, startColumn: 1, severity: 8 });
    expect(markers[1]).toMatchObject({ startLineNumber: 10, startColumn: 5, severity: 4 });
  });

  it('cleans markdown hover fences for the flat inspector block', () => {
    const cleaned = cleanHoverText('```python\nclass BinderError(*args: object)\n```\n---\nA user-facing binder error.\n');
    expect(cleaned).toBe('class BinderError(*args: object)\n\nA user-facing binder error.');
  });

  it('summarizes empty and single-severity problem lists', () => {
    expect(problemSummary([])).toBe('No problems');
    expect(problemSummary([diagnosticProblems([diagnostics[1]])[0]])).toBe('1 error');
    expect(problemSummary([diagnosticProblems([diagnostics[0]])[0]])).toBe('1 warning');
  });
});
