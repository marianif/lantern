import type { RepoSnapshot, ResolvedTheme } from '../types';
import { codeMapDotClass, codeMapStatusLabel, formatNumber } from '../model/format';
import { BrandMark, Icon } from './Icon';
import { ThemeButton } from './common';

interface TopBarProps {
  snapshot: RepoSnapshot;
  view: 'overview' | 'files';
  selectedPartId: string | null;
  activeFilePath: string | null;
  refreshing: boolean;
  resolvedTheme: ResolvedTheme;
  onOverview: () => void;
  onPalette: () => void;
  onCoverage: () => void;
  onSettings: () => void;
  onToggleTheme: () => void;
}

export function TopBar({
  snapshot,
  view,
  selectedPartId,
  activeFilePath,
  refreshing,
  resolvedTheme,
  onOverview,
  onPalette,
  onCoverage,
  onSettings,
  onToggleTheme,
}: TopBarProps) {
  const status = snapshot.codeMap.status;
  const statusText = codeMapStatusLabel(status, refreshing);
  const statusTitle =
    status === 'unavailable'
      ? snapshot.codeMap.message ?? 'Code map unavailable'
      : `${formatNumber(snapshot.codeMap.nodes)} nodes · ${formatNumber(snapshot.codeMap.edges)} edges${snapshot.codeMap.graphStamp ? ' · ' + snapshot.codeMap.graphStamp : ''}`;

  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark size={22} />
        <span>Lantern</span>
      </div>

      <div className="repo-pill" title={snapshot.repoPath}>
        <Icon name="folder" size={13} />
        <span className="repo-name">{snapshot.repoName}</span>
        {snapshot.branch && (
          <>
            <span className="repo-sep">/</span>
            <span className="repo-branch">
              <Icon name="changes" size={11} />
              {snapshot.branch}
            </span>
          </>
        )}
      </div>

      <div className="v-divider" />

      <div className={`sync-pill status-${refreshing ? 'syncing' : status}`} title={statusTitle}>
        <span className={`dot ${codeMapDotClass(status, refreshing)}`} />
        <span>Code map · {statusText}</span>
      </div>

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <button type="button" className="crumb link" onClick={onOverview}>
          System
        </button>
        <span className="crumb-sep">›</span>
        {view === 'overview' ? (
          <>
            <button type="button" className="crumb link" onClick={onOverview}>
              {snapshot.repoName}
            </button>
            {selectedPartId && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{selectedPartId}</span>
              </>
            )}
          </>
        ) : (
          <>
            <span className="crumb">Files</span>
            {activeFilePath && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current" title={activeFilePath}>
                  {activeFilePath}
                </span>
              </>
            )}
          </>
        )}
      </nav>

      <div className="top-actions">
        <button type="button" className="pill-btn" onClick={onCoverage} title="Coverage is planned for V2.2">
          <Icon name="coverage" size={14} />
          <span>Coverage</span>
        </button>
        <button type="button" className="search-trigger" onClick={onPalette} aria-label="Open command palette" title="Command palette">
          <Icon name="search" size={14} />
          <span>Jump to…</span>
          <kbd className="kbd">⌘K</kbd>
        </button>
        <ThemeButton resolvedTheme={resolvedTheme} onToggle={onToggleTheme} />
        <button type="button" className="icon-btn" onClick={onSettings} aria-label="Open settings" title="Settings">
          <Icon name="settings" size={16} />
        </button>
      </div>
    </header>
  );
}
