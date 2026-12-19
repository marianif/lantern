import type { LspActionState, LspLoadState } from '../model/lsp';
import { diagnosticProblems, problemSummary } from '../model/lsp';
import type { CursorPosition } from './MonacoCode';
import { Icon } from './Icon';

export function LspSection({
  lsp,
  languageName,
  cursor,
  action,
  onHover,
  onDefinition,
}: {
  lsp: LspLoadState;
  languageName: string;
  cursor: CursorPosition;
  action: LspActionState;
  onHover: () => void;
  onDefinition: () => void;
}) {
  const problems = diagnosticProblems(lsp.diagnostics);
  const busy = lsp.status === 'loading' || action?.status === 'loading';
  const canQuery = lsp.status === 'ready';

  return (
    <section className="insp-section lsp-section" aria-labelledby="lsp-heading">
      <div className="insp-section-head">
        <h3 id="lsp-heading">Language intelligence</h3>
        {lsp.status === 'ready' && <span className="minor-count">{problemSummary(problems)}</span>}
      </div>

      {lsp.status === 'idle' && <p className="minor-empty">Open a readable file to start a local language server.</p>}

      {lsp.status === 'unsupported' && (
        <p className="minor-empty">
          No language server is configured for {languageName}. Diagnostics, hover and definition stay off for this
          file; read-only code and graph facts remain available.
        </p>
      )}

      {lsp.status === 'loading' && (
        <div className="lsp-status" role="status">
          <span className="spinner small" aria-hidden="true" />
          Starting {languageName} language server…
        </div>
      )}

      {lsp.status === 'unavailable' && (
        <div className="lsp-note">
          <b>Language server unavailable.</b> {lsp.error ?? 'No local language server answered.'}
        </div>
      )}

      {canQuery && (
        <>
          <div className="lsp-server">
            <span className="dot blue" />
            <span className="lsp-server-name">{lsp.server ?? 'LSP'}</span>
            <span className="lsp-server-meta">
              {lsp.diagnosticsPublished ? problemSummary(problems) : 'awaiting diagnostics…'}
            </span>
          </div>

          {problems.length > 0 && (
            <div className="problem-list" aria-label="Diagnostics for this file">
              {problems.slice(0, 8).map((problem, index) => (
                <div className={`problem-row sev-${problem.severity}`} key={`${problem.line}:${problem.column}:${index}`}>
                  <span className={`problem-sev`}>{problem.label}</span>
                  <span className="problem-main">
                    <span className="problem-line">
                      Ln {problem.line}, Col {problem.column}
                      {problem.source ? ` · ${problem.source}` : ''}
                    </span>
                    <span className="problem-msg">{problem.message}</span>
                  </span>
                </div>
              ))}
              {problems.length > 8 && (
                <p className="minor-empty">Showing 8 of {problems.length} diagnostics. Open Problems for the list.</p>
              )}
            </div>
          )}
          {problems.length === 0 && lsp.diagnosticsPublished && (
            <p className="minor-empty">No diagnostics reported for this file.</p>
          )}

          <div className="lsp-actions">
            <button
              type="button"
              className="btn secondary small"
              onClick={onHover}
              disabled={busy}
              title="Ask the language server for hover information at the caret"
            >
              <Icon name="info" size={12} />
              Hover at Ln {cursor.line}, Col {cursor.column}
            </button>
            <button
              type="button"
              className="btn secondary small"
              onClick={onDefinition}
              disabled={busy}
              title="Ask the language server where the symbol at the caret is defined"
            >
              <Icon name="code" size={12} />
              Definition
            </button>
          </div>

          {action && (
            <div className={`lsp-result ${action.status}`} role="status" aria-live="polite">
              {action.status === 'loading' && (
                <span className="lsp-status">
                  <span className="spinner small" aria-hidden="true" />
                  Querying {action.kind === 'hover' ? 'hover' : 'definition'} at Ln {cursor.line}, Col {cursor.column}…
                </span>
              )}
              {action.status === 'error' && (
                <div className="lsp-note">
                  <b>{action.kind === 'hover' ? 'Hover' : 'Definition'} failed.</b> {action.error}
                </div>
              )}
              {action.status === 'done' && action.kind === 'hover' && (
                action.text ? (
                  <div className="lsp-hover">
                    <div className="minor-label">Hover</div>
                    <pre>{action.text}</pre>
                  </div>
                ) : (
                  <p className="minor-empty">No hover information returned at this position.</p>
                )
              )}
              {action.status === 'done' && action.kind === 'definition' && (
                (action.locations?.length ?? 0) > 0 ? (
                  <div className="lsp-locations">
                    <div className="minor-label">Definition</div>
                    {action.locations!.map((location, index) => (
                      <div className="lsp-location" key={`${location.path}:${location.line}:${location.column}:${index}`}>
                        <span className="lsp-loc-path">{location.path}</span>
                        <span className="lsp-loc-pos">
                          Ln {location.line}, Col {location.column}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="minor-empty">No definition found at this position.</p>
                )
              )}
            </div>
          )}

          <p className="minor-empty lsp-note-foot">
            Diagnostics, hover and definition come from the local language server and never alter files.
          </p>
        </>
      )}
    </section>
  );
}
