import type { RepoSnapshot, ResolvedTheme, WorkbenchView } from '../types';
import type { FlowProposal } from '../model/flow';
import { codeMapDotClass, codeMapStatusLabel, formatNumber } from '../model/format';
import { BrandMark, Icon } from './Icon';
import { ThemeButton } from './common';

interface TopBarProps {
  snapshot: RepoSnapshot;
  view: WorkbenchView;
  selectedPartId: string | null;
  activeFilePath: string | null;
  activeFlow: FlowProposal | null;
  selectedStepIndex: number;
  refreshing: boolean;
  resolvedTheme: ResolvedTheme;
  onOverview: () => void;
  onOpenComponent: (partId: string) => void;
  onOpenFlow: () => void;
  onPalette: () => void;
  onCoverage: () => void;
  onSettings: () => void;
  onToggleTheme: () => void;
  onOpenSyllabus?: () => void;
  onOpenChanges?: () => void;
  onOpenHistory?: () => void;
  onOpenBlastRadius?: () => void;
  chapterLabel?: string | null;
  changePath?: string | null;
  decisionLabel?: string | null;
  commitLabel?: string | null;
  scenarioLabel?: string | null;
  blastAnchorName?: string | null;
}

export function TopBar({
  snapshot,
  view,
  selectedPartId,
  activeFilePath,
  activeFlow,
  selectedStepIndex,
  refreshing,
  resolvedTheme,
  onOverview,
  onOpenComponent,
  onOpenFlow,
  onPalette,
  onCoverage,
  onSettings,
  onToggleTheme,
  onOpenSyllabus,
  onOpenChanges,
  onOpenHistory,
  onOpenBlastRadius,
  chapterLabel = null,
  changePath = null,
  decisionLabel = null,
  commitLabel = null,
  scenarioLabel = null,
  blastAnchorName = null,
}: TopBarProps) {
  const status = snapshot.codeMap.status;
  const statusText = codeMapStatusLabel(status, refreshing);
  const statusTitle =
    status === 'unavailable'
      ? snapshot.codeMap.message ?? 'Code map unavailable'
      : `${formatNumber(snapshot.codeMap.nodes)} nodes · ${formatNumber(snapshot.codeMap.edges)} edges${snapshot.codeMap.graphStamp ? ' · ' + snapshot.codeMap.graphStamp : ''}`;

  const flowPartId = activeFlow?.steps[0]?.partId ?? selectedPartId;
  const flowStart = activeFlow?.steps[0];
  const stopIndex = activeFlow ? Math.max(0, Math.min(selectedStepIndex, activeFlow.steps.length - 1)) : 0;
  const stopStep = activeFlow?.steps[stopIndex];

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

            {view === 'component' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{selectedPartId}</span>
              </>
            )}

            {view === 'flow' && (
              <>
                {flowPartId && activeFlow && (
                  <>
                    <span className="crumb-sep">›</span>
                    <button type="button" className="crumb link" onClick={() => onOpenComponent(flowPartId)}>
                      {flowPartId}
                    </button>
                  </>
                )}
                <span className="crumb-sep">›</span>
                <span className="crumb current">{flowStart ? `Flow · ${flowStart.name}` : 'Flow'}</span>
              </>
            )}

            {view === 'stop' && (
              <>
                {flowPartId && activeFlow && (
                  <>
                    <span className="crumb-sep">›</span>
                    <button type="button" className="crumb link" onClick={() => onOpenComponent(flowPartId)}>
                      {flowPartId}
                    </button>
                  </>
                )}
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

            {view === 'syllabus' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Territory syllabus</span>
              </>
            )}

            {view === 'chapter' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenSyllabus}>
                  Territory syllabus
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{chapterLabel ?? 'Chapter'}</span>
              </>
            )}

            {view === 'changes' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">Change entry</span>
              </>
            )}

            {view === 'change-diff' && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenChanges}>
                  Change entry
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current" title={changePath ?? undefined}>{changePath ?? 'Diff proof'}</span>
              </>
            )}

            {view === 'history' && (
              <>
                <span className="crumb-sep">›</span>
                <span className="crumb current">History &amp; why</span>
              </>
            )}

            {(view === 'history-decision' || view === 'history-commit') && (
              <>
                <span className="crumb-sep">›</span>
                <button type="button" className="crumb link" onClick={onOpenHistory}>
                  History &amp; why
                </button>
                <span className="crumb-sep">›</span>
                <span className="crumb current">{view === 'history-decision' ? decisionLabel ?? 'Decision' : commitLabel ?? 'Commit'}</span>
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
          </>
        )}
      </nav>

      <div className="top-actions">
        <button
          type="button"
          className={`pill-btn ${view === 'coverage' || view === 'syllabus' || view === 'chapter' ? 'active' : ''}`}
          onClick={onCoverage}
          title="Coverage overlay · territory syllabus (⌘3)"
        >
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
