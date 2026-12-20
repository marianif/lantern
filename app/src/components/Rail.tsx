import type { WorkbenchView } from '../types';
import { Icon } from './Icon';

interface RailProps {
  view: WorkbenchView;
  changesCount: number;
  onOverview: () => void;
  onFiles: () => void;
  onChanges: () => void;
  onCoverage: () => void;
  onSettings: () => void;
}

const GIT_VIEWS: WorkbenchView[] = ['changes', 'change-diff', 'history', 'history-decision', 'history-commit'];
const COVERAGE_VIEWS: WorkbenchView[] = ['coverage', 'syllabus', 'chapter'];

export function Rail({ view, changesCount, onOverview, onFiles, onChanges, onCoverage, onSettings }: RailProps) {
  const filesActive = view === 'files';
  const gitActive = GIT_VIEWS.includes(view);
  const coverageActive = COVERAGE_VIEWS.includes(view);
  const systemActive = !filesActive && !gitActive && !coverageActive;
  return (
    <nav className="rail" aria-label="Primary">
      <button
        type="button"
        className={`rail-btn ${systemActive ? 'active' : ''}`}
        onClick={onOverview}
        aria-label="System map"
        aria-current={systemActive ? 'page' : undefined}
        title="System map"
      >
        <Icon name="map" size={18} />
      </button>
      <button
        type="button"
        className={`rail-btn ${filesActive ? 'active' : ''}`}
        onClick={onFiles}
        aria-label="Files"
        aria-current={filesActive ? 'page' : undefined}
        title="Files"
      >
        <Icon name="files" size={18} />
      </button>
      <button
        type="button"
        className={`rail-btn ${gitActive ? 'active' : ''}`}
        onClick={onChanges}
        aria-label={`Git${changesCount > 0 ? ` · ${changesCount} working tree changes` : ''}`}
        aria-current={gitActive ? 'page' : undefined}
        title={`Git · changes, commits & decisions${changesCount > 0 ? ` · ${changesCount} working tree changes` : ''}`}
      >
        <Icon name="changes" size={18} />
        {changesCount > 0 && <span className="rail-badge">{changesCount > 99 ? '99+' : changesCount}</span>}
      </button>
      <div className="rail-spacer" />
      <button
        type="button"
        className={`rail-btn ${coverageActive ? 'active' : ''}`}
        onClick={onCoverage}
        aria-label="Coverage"
        aria-current={coverageActive ? 'page' : undefined}
        title="Coverage & territory syllabus (⌘3)"
      >
        <Icon name="coverage" size={18} />
      </button>
      <button type="button" className="rail-btn" onClick={onSettings} aria-label="Settings" title="Settings">
        <Icon name="settings" size={18} />
      </button>
    </nav>
  );
}
