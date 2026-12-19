import type { ResolvedTheme } from '../types';
import { LayerTop } from './common';

interface SyncingProps {
  repoName: string;
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
}

export function Syncing({ repoName, resolvedTheme, onToggleTheme }: SyncingProps) {
  return (
    <div className="full-layer syncing-layer">
      <LayerTop resolvedTheme={resolvedTheme} onToggle={onToggleTheme} />
      <main className="sync-wrap" role="status" aria-live="polite">
        <div className="sync-inner">
          <div className="w-eyebrow">Opening {repoName}</div>
          <h1 className="w-title">Syncing…</h1>
          <p className="w-lede">
            Reading the local repository and its Trail code map. Lantern draws nothing until the real snapshot
            is ready.
          </p>
          <div className="sync-card">
            <div className="sync-step active">
              <span className="sync-ico">01</span>
              <div className="sync-main">
                <div className="sync-title">
                  Repository files <span>reading</span>
                </div>
                <p className="sync-desc">Listing local files for the read-only tree.</p>
                <div className="sync-bar">
                  <i />
                </div>
              </div>
            </div>
            <div className="sync-step active">
              <span className="sync-ico">02</span>
              <div className="sync-main">
                <div className="sync-title">
                  Trail code map <span>reading</span>
                </div>
                <p className="sync-desc">Checking code-map freshness and loading the local wiring snapshot.</p>
                <div className="sync-bar">
                  <i style={{ animationDelay: '120ms' }} />
                </div>
              </div>
            </div>
            <div className="sync-step">
              <span className="sync-ico">03</span>
              <div className="sync-main">
                <div className="sync-title">
                  Territory overview <span>next</span>
                </div>
                <p className="sync-desc">Deriving parts, dependencies, entry candidates and hotspots from the graph.</p>
              </div>
            </div>
          </div>
          <p className="sync-foot">No fallback structure is invented while waiting.</p>
        </div>
      </main>
      <footer className="layer-foot">
        <span>Lantern V2.1a · Read-only</span>
        <span className="right">Local files only · Read-only</span>
      </footer>
    </div>
  );
}
