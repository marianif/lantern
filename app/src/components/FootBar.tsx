import type { RepoSnapshot } from '../types';
import { codeMapStatusLabel, formatNumber } from '../model/format';

interface FootBarProps {
  snapshot: RepoSnapshot;
  refreshing: boolean;
  onPlanned: (label: string, version: string) => void;
}

export function FootBar({ snapshot, refreshing, onPlanned }: FootBarProps) {
  const status = snapshot.codeMap.status;
  return (
    <footer className="footbar">
      <div className="foot-tabs">
        <button type="button" className="foot-tab" onClick={() => onPlanned('Terminal', 'V2.1')}>
          Terminal
        </button>
        <button type="button" className="foot-tab" onClick={() => onPlanned('Problems', 'V2.1')}>
          Problems
        </button>
        <button type="button" className="foot-tab" onClick={() => onPlanned('Output', 'V2.1')}>
          Output
        </button>
      </div>
      <div className="foot-meta">
        <span className="foot-item" title={snapshot.codeMap.message ?? 'Local Trail code map'}>
          Code map · {formatNumber(snapshot.codeMap.nodes)} nodes · {codeMapStatusLabel(status, refreshing)}
        </span>
        <span className="foot-item">
          <span className="dot amber" /> Local guide · off
        </span>
        <span className="foot-item foot-readonly">Read-only</span>
      </div>
    </footer>
  );
}
