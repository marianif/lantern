import type { RecentRepo, ResolvedTheme } from '../types';
import { formatRelativeTime } from '../model/format';
import { Icon } from './Icon';
import { LayerTop } from './common';

interface WelcomeProps {
  recentRepos: RecentRepo[];
  resolvedTheme: ResolvedTheme;
  onToggleTheme: () => void;
  onOpenFolder: () => void;
  onOpenRecent: (path: string) => void;
  busy: boolean;
}

export function Welcome({ recentRepos, resolvedTheme, onToggleTheme, onOpenFolder, onOpenRecent, busy }: WelcomeProps) {
  const sorted = [...recentRepos].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
  return (
    <div className="full-layer welcome-layer">
      <LayerTop resolvedTheme={resolvedTheme} onToggle={onToggleTheme}>
        <span className="layer-badge">Local-first</span>
      </LayerTop>
      <main className="welcome-wrap">
        <div className="welcome-inner">
          <div className="w-eyebrow">Plugin-first local workbench</div>
          <h1 className="w-title">See the whole system before you change it.</h1>
          <p className="w-lede">
            Lantern reads a local repository&apos;s code map and opens it as a plugin surface: the
            System map, Files, Git and Coverage ship as plugins, and any local plugin you add shares
            the same Agent dock. Everything stays on this Mac.
          </p>
          <div className="w-actions">
            <button type="button" className="btn primary lg" onClick={onOpenFolder} disabled={busy}>
              <Icon name="folder" size={16} />
              Open folder…
            </button>
            <span className="w-hint">Repository stays read-only · plugin edits need a grant</span>
          </div>

          <div className="w-label">Recent on this Mac</div>
          {sorted.length === 0 ? (
            <div className="w-recent-empty">
              No recent repositories yet. Open a folder to read its local Trail code map.
            </div>
          ) : (
            <div className="w-recent" aria-label="Recent repositories">
              {sorted.map((repo) => (
                <button
                  key={repo.path}
                  type="button"
                  className="w-repo"
                  onClick={() => onOpenRecent(repo.path)}
                  disabled={busy}
                >
                  <span className="repo-ico">
                    <Icon name="folder" size={14} />
                  </span>
                  <span className="r-main">
                    <span className="r-name">{repo.name}</span>
                    <span className="r-path">{repo.path}</span>
                  </span>
                  <span className="r-meta">{formatRelativeTime(repo.lastOpenedAt)}</span>
                  <span className="r-open">
                    Open <Icon name="arrowRight" size={12} />
                  </span>
                </button>
              ))}
            </div>
          )}
          <p className="w-footnote">
            No account, no cloud sync, no provider keys. Opening a repository only reads files and the local
            Trail code map.
          </p>
        </div>
      </main>
      <footer className="layer-foot">
        <span>Lantern V2.1b · Read-only</span>
        <span className="right">No account · No cloud · Local files only</span>
      </footer>
    </div>
  );
}
