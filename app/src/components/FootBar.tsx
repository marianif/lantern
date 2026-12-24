import type { RepoSnapshot } from '../types';
import { codeMapStatusLabel, formatNumber } from '../model/format';
import type { BottomPanelKind } from './BottomPanel';

interface FootBarProps {
  snapshot: RepoSnapshot;
  refreshing: boolean;
  panel: BottomPanelKind | null;
  agentReady: boolean;
  providerName?: string;
  problemsCount: number;
  onTogglePanel: (panel: BottomPanelKind) => void;
  onPlanned: (label: string, version: string) => void;
}

export function FootBar({ snapshot, refreshing, panel, agentReady, providerName = 'OpenCode', problemsCount, onTogglePanel, onPlanned }: FootBarProps) {
  const status = snapshot.codeMap.status;
  return (
    <footer className="footbar">
      <div className="foot-tabs">
        <button
          type="button"
          className={`foot-tab ${panel === 'terminal' ? 'active' : ''}`}
          onClick={() => onTogglePanel('terminal')}
          aria-pressed={panel === 'terminal'}
          title="Local PTY terminal"
        >
          Terminal
        </button>
        <button
          type="button"
          className={`foot-tab ${panel === 'problems' ? 'active' : ''}`}
          onClick={() => onTogglePanel('problems')}
          aria-pressed={panel === 'problems'}
          title="Language-server diagnostics for the active file"
        >
          Problems
          {problemsCount > 0 && <span className="foot-tab-count">{problemsCount}</span>}
        </button>
        <button type="button" className="foot-tab" onClick={() => onPlanned('Output', 'a later milestone')} title="Output channel · not built yet">
          Output
        </button>
      </div>
      <div className="foot-meta">
        <span className="foot-item" title={snapshot.codeMap.message ?? 'Local Trail code map'}>
          Code map · {formatNumber(snapshot.codeMap.nodes)} nodes · {codeMapStatusLabel(status, refreshing)}
        </span>
        <span className="foot-item" title={agentReady ? providerName + ' ACP is available in read-only plan mode for the Agent panel' : providerName + ' ACP agent is not available'}>
          <span className={`dot ${agentReady ? 'blue' : 'amber'}`} /> Agent · {agentReady ? providerName + ' ready' : 'off'}
        </span>
        <span className="foot-item foot-readonly">Read-only</span>
      </div>
    </footer>
  );
}
