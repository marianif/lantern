import { Suspense, lazy } from 'react';
import type { ResolvedTheme } from '../types';
import { isTauriRuntime } from '../api/bridge';
import type { LspLoadState } from '../model/lsp';
import { diagnosticProblems, problemSummary } from '../model/lsp';
import { Icon } from './Icon';

export type BottomPanelKind = 'terminal' | 'problems';

const TerminalView = lazy(() => import('./TerminalView').then((module) => ({ default: module.TerminalView })));

function ProblemsPane({ activePath, lsp }: { activePath: string | null; lsp: LspLoadState }) {
  if (lsp.status === 'idle') {
    return <div className="bottom-empty">Open a readable file in Files or Stop/Proof to see language diagnostics here.</div>;
  }
  if (lsp.status === 'unsupported') {
    return <div className="bottom-empty">No language server is configured for {activePath ?? 'this file'}. Diagnostics are off for this file.</div>;
  }
  if (lsp.status === 'loading') {
    return (
      <div className="bottom-empty lsp-status" role="status">
        <span className="spinner small" aria-hidden="true" /> Starting local language server…
      </div>
    );
  }
  if (lsp.status === 'unavailable') {
    return (
      <div className="bottom-empty">
        <b>Language server unavailable.</b> {lsp.error ?? 'No local language server answered.'}
      </div>
    );
  }
  const problems = diagnosticProblems(lsp.diagnostics);
  return (
    <div className="problems-pane">
      <div className="problems-head">
        <span className="lsp-server">
          <span className="dot blue" /> {lsp.server ?? 'LSP'}
        </span>
        <span className="problems-file">{activePath ?? 'No active file'}</span>
        <span className="problems-count">{problemSummary(problems)}</span>
      </div>
      {problems.length === 0 ? (
        <div className="bottom-empty">
          {lsp.diagnosticsPublished ? 'No problems reported for this file.' : 'Waiting for the language server to publish diagnostics…'}
        </div>
      ) : (
        <div className="problem-list bottom-problems-list">
          {problems.map((problem, index) => (
            <div className={`problem-row sev-${problem.severity}`} key={`${problem.line}:${problem.column}:${index}`}>
              <span className="problem-sev">{problem.label}</span>
              <span className="problem-pos">
                Ln {problem.line}, Col {problem.column}
              </span>
              <span className="problem-msg">{problem.message}</span>
              <span className="problem-src">
                {problem.source ?? 'LSP'}
                {problem.code ? ` · ${problem.code}` : ''}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function BottomPanel({
  panel,
  repoPath,
  resolvedTheme,
  activePath,
  lsp,
  onSelect,
  onClose,
}: {
  panel: BottomPanelKind;
  repoPath: string;
  resolvedTheme: ResolvedTheme;
  activePath: string | null;
  lsp: LspLoadState;
  onSelect: (panel: BottomPanelKind) => void;
  onClose: () => void;
}) {
  return (
    <section className="bottom-panel" aria-label="Bottom panel">
      <div className="bottom-head">
        <div className="bottom-tabs" role="tablist" aria-label="Bottom panel views">
          <button
            type="button"
            role="tab"
            aria-selected={panel === 'terminal'}
            className={panel === 'terminal' ? 'on' : ''}
            onClick={() => onSelect('terminal')}
          >
            Terminal
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={panel === 'problems'}
            className={panel === 'problems' ? 'on' : ''}
            onClick={() => onSelect('problems')}
          >
            Problems
            {lsp.status === 'ready' && diagnosticProblems(lsp.diagnostics).length > 0 && (
              <span className="bottom-tab-count">{diagnosticProblems(lsp.diagnostics).length}</span>
            )}
          </button>
        </div>
        <span className="bottom-head-note">Local only · read-only code · terminal input is yours</span>
        <button type="button" className="st-close" onClick={onClose} aria-label="Close bottom panel" title="Close panel">
          <Icon name="x" size={14} />
        </button>
      </div>
      <div className="bottom-body">
        {panel === 'terminal' ? (
          isTauriRuntime() ? (
            <Suspense
              fallback={
                <div className="bottom-empty lsp-status">
                  <span className="spinner small" aria-hidden="true" /> Loading terminal…
                </div>
              }
            >
              <TerminalView repoPath={repoPath} theme={resolvedTheme} />
            </Suspense>
          ) : (
            <div className="bottom-empty">
              <b>Terminal needs the desktop PTY shell.</b> The browser dev preview cannot spawn a local shell. Open the app
              with <code>npm run tauri:dev</code> or the built desktop app to use the local terminal.
            </div>
          )
        ) : (
          <ProblemsPane activePath={activePath} lsp={lsp} />
        )}
      </div>
    </section>
  );
}
