import type { RepoSnapshot } from '../types';
import { codeMapStatusLabel, formatNumber } from '../model/format';
import type { BottomPanelKind } from './BottomPanel';

interface FootBarProps {
  snapshot: RepoSnapshot;
  refreshing: boolean;
  panel: BottomPanelKind | null;
  guideReady: boolean;
  problemsCount: number;
  onTogglePanel: (panel: BottomPanelKind) => void;
  onPlanned: (label: string, version: string) => void;
}

export function FootBar({ snapshot, refreshing, panel, guideReady, problemsCount, onTogglePanel, onPlanned }: FootBarProps) {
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
        <span className="foot-item" title={guideReady ? 'Codex CLI read-only sandbox is available for scoped anchored answers' : 'No supported local guide agent found'}>
          <span className={`dot ${guideReady ? 'blue' : 'amber'}`} /> Local guide · {guideReady ? 'ready' : 'off'}
        </span>
        <span className="foot-item foot-readonly">Read-only</span>
      </div>
    </footer>
  );
}
