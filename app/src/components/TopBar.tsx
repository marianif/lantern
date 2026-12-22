import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { RecentRepo, RepoSnapshot, ResolvedTheme, WorkbenchView } from '../types';
import type { FlowProposal } from '../model/flow';
import { codeMapDotClass, codeMapStatusLabel, formatNumber, formatRelativeTime } from '../model/format';
import { BrandMark, Icon } from './Icon';
import { ThemeButton } from './common';
import { LanguageIcons } from './LanguageIcons';

interface TopBarProps {
  snapshot: RepoSnapshot;
  view: WorkbenchView;
  activeFilePath: string | null;
  activeFlow: FlowProposal | null;
  selectedStepIndex: number;
  refreshing: boolean;
  resolvedTheme: ResolvedTheme;
  onOverview: () => void;
  onOpenFlow: () => void;
  onPalette: () => void;
  onCoverage: () => void;
  onSettings: () => void;
  onToggleTheme: () => void;
  languages?: string[];
  readingSlot?: ReactNode;
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  agentOpen: boolean;
  onToggleAgent: () => void;
  recentRepos: RecentRepo[];
  onSwitchRepo: (path: string) => void;
  onOpenFolder: () => void;
  onOpenSyllabus?: () => void;
  onOpenChapter?: () => void;
  onOpenChanges?: () => void;
  onOpenHistory?: () => void;
  onOpenBlastRadius?: () => void;
  chapterLabel?: string | null;
  areaLabel?: string | null;
  changePath?: string | null;
  decisionLabel?: string | null;
  commitLabel?: string | null;
  scenarioLabel?: string | null;
  blastAnchorName?: string | null;
  pluginTitle?: string | null;
  onOpenPlugins?: () => void;
}

export function TopBar({
  snapshot,
  view,
  activeFilePath,
  activeFlow,
  selectedStepIndex,
  refreshing,
  resolvedTheme,
  onOverview,
  onOpenFlow,
  onPalette,
  onCoverage,
  onSettings,
  onToggleTheme,
  languages = [],
  readingSlot = null,
  sidebarOpen,
  onToggleSidebar,
  agentOpen,
  onToggleAgent,
  recentRepos,
  onSwitchRepo,
  onOpenFolder,
  onOpenSyllabus,
  onOpenChapter,
  onOpenChanges,
  onOpenBlastRadius,
  chapterLabel = null,
  changePath = null,
  decisionLabel = null,
  commitLabel = null,
  scenarioLabel = null,
  blastAnchorName = null,
  areaLabel = null,
  pluginTitle = null,
  onOpenPlugins,
}: TopBarProps) {
  const status = snapshot.codeMap.status;
  const statusText = codeMapStatusLabel(status, refreshing);
  const statusTitle =
    status === 'unavailable'
      ? snapshot.codeMap.message ?? 'Code map unavailable'
      : `${formatNumber(snapshot.codeMap.nodes)} nodes · ${formatNumber(snapshot.codeMap.edges)} edges${snapshot.codeMap.graphStamp ? ' · ' + snapshot.codeMap.graphStamp : ''}`;

  const [repoOpen, setRepoOpen] = useState(false);
  const repoWrapRef = useRef<HTMLDivElement | null>(null);
  const recent = [...recentRepos].sort((a, b) => b.lastOpenedAt - a.lastOpenedAt).slice(0, 5);

  useEffect(() => {
    if (!repoOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (repoWrapRef.current && !repoWrapRef.current.contains(event.target as Node)) setRepoOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRepoOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [repoOpen]);

  const flowStart = activeFlow?.steps[0];
  const stopIndex = activeFlow ? Math.max(0, Math.min(selectedStepIndex, activeFlow.steps.length - 1)) : 0;
  const stopStep = activeFlow?.steps[stopIndex];

  return (
    <header className="topbar">
      <div className="brand">
        <BrandMark size={22} />
        <span>Lantern</span>
      </div>

      <button
        type="button"
        className={`icon-btn sidebar-toggle ${sidebarOpen ? 'active' : ''}`}
        onClick={onToggleSidebar}
        aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
        aria-pressed={sidebarOpen}
        title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
      >
        <Icon name="panelLeft" size={16} />
      </button>

      <div className="repo-wrap" ref={repoWrapRef}>
        <button
          type="button"
          className="repo-pill"
          onClick={() => setRepoOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={repoOpen}
          aria-controls="repo-switcher"
          title={`${snapshot.repoPath}${languages.length ? ' · languages: ' + languages.join(', ') : ''} · switch repository`}
        >
          <Icon name="folder" size={13} />
          <span className="repo-name">{snapshot.repoName}</span>
          <LanguageIcons languages={languages} />
          {snapshot.branch && (
            <>
              <span className="repo-sep">/</span>
              <span className="repo-branch">
                <Icon name="changes" size={11} />
                {snapshot.branch}
              </span>
            </>
          )}
          <span className="repo-caret" aria-hidden="true">
            <Icon name="chevronDown" size={12} />
          </span>
        </button>
        {repoOpen && (
          <div className="repo-switcher" id="repo-switcher" role="menu" aria-label="Switch repository">
            <div className="rs-head">
              <span className="rs-title">Switch repository</span>
              <span className="rs-meta">recent on this Mac</span>
            </div>
            {recent.length === 0 && <p className="rs-empty">No recent repositories yet.</p>}
            {recent.map((repo) => {
              const current = repo.path === snapshot.repoPath;
              return (
                <button
                  key={repo.path}
                  type="button"
                  role="menuitem"
                  className={`rs-item ${current ? 'current' : ''}`}
                  onClick={() => {
                    setRepoOpen(false);
                    if (!current) onSwitchRepo(repo.path);
                  }}
                >
                  <span className="rs-main">
                    <b>{repo.name}</b>
                    <small>{repo.path}</small>
                  </span>
                  {current ? (
                    <span className="rs-check" aria-label="Current repository">
                      <Icon name="check" size={13} />
                    </span>
                  ) : (
                    <span className="rs-meta">{formatRelativeTime(repo.lastOpenedAt)}</span>
                  )}
                </button>
              );
            })}
            <div className="rs-sep" />
            <button
              type="button"
              role="menuitem"
              className="rs-open"
              onClick={() => {
                setRepoOpen(false);
                onOpenFolder();
              }}
            >
              <Icon name="folder" size={14} /> Open folder…
            </button>
            <p className="rs-note">
              Native folder picker on desktop; path dialog in browser preview. Choosing a repository reloads snapshot, reading and coverage.
            </p>
          </div>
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

        {view === 'files' ? (
          <>
            <span className={activeFilePath ? 'crumb' : 'crumb current'}>Files</span>
            {activeFilePath && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current" title={activeFilePath}>
                  {activeFilePath}
                </span>
              </>
            )}
          </>
        ) : (
          <>
            <button type="button" className="crumb link" onClick={onOverview}>
              {snapshot.repoName}
            </button>

            {view === 'flow' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{flowStart ? `Flow · ${flowStart.name}` : 'Flow'}</span>
              </>
            )}

            {view === 'stop' && (
              <>
                {activeFlow && (
                  <>
                    <span className="crumb-sep">›</span>
                    <button type="button" className="crumb link" onClick={onOpenFlow} title={activeFlow.title}>
                      Flow · {flowStart?.name}
                    </button>
                  </>
                )}
                <span className="crumb-sep">›</span>
                <span className="crumb current">
                  {stopStep ? `Stop ${stopStep.order} of ${activeFlow?.steps.length}` : 'Stop'}
                </span>
              </>
            )}

            {view === 'coverage' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Coverage overlay</span>
              </>
            )}

            {view === 'area' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current" title={areaLabel ?? undefined}>
                  {areaLabel ?? 'Area'}
                </span>
              </>
            )}

            {view === 'syllabus' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Syllabus</span>
              </>
            )}

            {view === 'chapter' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenSyllabus}>
                  Syllabus
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{chapterLabel ?? 'Chapter'}</span>
              </>
            )}

            {view === 'tour' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenSyllabus}>
                  Syllabus
                </button>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenChapter}>
                  {chapterLabel ?? 'Chapter'}
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Tour</span>
              </>
            )}

            {view === 'changes' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Git · Changes</span>
              </>
            )}

            {view === 'change-diff' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenChanges}>
                  Git · Changes
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current" title={changePath ?? undefined}>{changePath ?? 'Diff proof'}</span>
              </>
            )}

            {view === 'history' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Git · Commits</span>
              </>
            )}

            {view === 'history-commit' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb">Git · Commits</span>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{commitLabel ?? 'Commit'}</span>
              </>
            )}

            {view === 'history-decision' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb">Git · Decisions</span>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{decisionLabel ?? 'Decision'}</span>
              </>
            )}

            {view === 'blast-radius' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Blast radius{blastAnchorName ? ' · ' + blastAnchorName : ''}</span>
              </>
            )}

            {view === 'blast-scenario' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenBlastRadius}>
                  Blast radius{blastAnchorName ? ' · ' + blastAnchorName : ''}
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{scenarioLabel ?? 'Scenario'}</span>
              </>
            )}

            {view === 'plugins' && (
              <>
                <span className="crumb-sep">›</span>
                {pluginTitle ? (
                  <>
                    <button type="button" className="crumb link" onClick={onOpenPlugins}>Plugins</button>
                    <span className="crumb-sep">›</span>
                    <span className="crumb current" title={pluginTitle}>{pluginTitle}</span>
                  </>
                ) : (
                  <span className="crumb current">Plugins &amp; Marketplace</span>
                )}
              </>
            )}

            {view === 'plugin' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenPlugins}>Plugins</button>
                <span className="crumb-sep">›</span>
                <span className="crumb current" title={pluginTitle ?? undefined}>{pluginTitle ?? 'Plugin'}</span>
              </>
            )}
          </>
        )}
      </nav>

      <div className="top-actions">
        {readingSlot}
        <button
          type="button"
          className={`pill-btn ${view === 'coverage' || view === 'syllabus' || view === 'chapter' || view === 'tour' ? 'active' : ''}`}
          onClick={onCoverage}
          title="Coverage dashboard · syllabus (⌘3)"
        >
          <Icon name="coverage" size={14} />
          <span>Coverage</span>
        </button>
        <button type="button" className="search-trigger" onClick={onPalette} aria-label="Open command palette" title="Command palette">
          <Icon name="search" size={14} />
          <span>Jump to…</span>
          <kbd className="kbd">⌘K</kbd>
        </button>
        <button
          type="button"
          className={`icon-btn dock-toggle ${agentOpen ? 'active' : ''}`}
          onClick={onToggleAgent}
          aria-label={agentOpen ? 'Close agent panel' : 'Open agent panel'}
          aria-pressed={agentOpen}
          title="Agent panel (⌘I)"
        >
          <Icon name="panelRight" size={16} />
        </button>
        <ThemeButton resolvedTheme={resolvedTheme} onToggle={onToggleTheme} />
        <button type="button" className="icon-btn" onClick={onSettings} aria-label="Open settings" title="Settings">
          <Icon name="settings" size={16} />
        </button>
      </div>
    </header>
  );
}
