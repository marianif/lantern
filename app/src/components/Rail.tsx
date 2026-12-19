import type { WorkbenchView } from '../types';
import { Icon } from './Icon';

interface RailProps {
  view: WorkbenchView;
  changesCount: number;
  onOverview: () => void;
  onFiles: () => void;
  onPalette: () => void;
  onChanges: () => void;
  onCoverage: () => void;
  onSettings: () => void;
}

export function Rail({ view, changesCount, onOverview, onFiles, onPalette, onChanges, onCoverage, onSettings }: RailProps) {
  const systemActive = view !== 'files';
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
        className={`rail-btn ${view === 'files' ? 'active' : ''}`}
        onClick={onFiles}
        aria-label="Files"
        aria-current={view === 'files' ? 'page' : undefined}
        title="Files"
      >
        <Icon name="files" size={18} />
      </button>
      <button type="button" className="rail-btn" onClick={onPalette} aria-label="Search and commands" title="Search · Jump to… (⌘K)">
        <Icon name="search" size={18} />
      </button>
      <button
        type="button"
        className="rail-btn"
        onClick={onChanges}
        aria-label={`Change entry${changesCount > 0 ? ` · ${changesCount} working tree changes` : ''}`}
        title={`Change entry${changesCount > 0 ? ` · ${changesCount} working tree changes` : ''} · planned V2.2`}
      >
        <Icon name="changes" size={18} />
        {changesCount > 0 && <span className="rail-badge">{changesCount > 99 ? '99+' : changesCount}</span>}
      </button>
      <div className="rail-spacer" />
      <button type="button" className="rail-btn" onClick={onCoverage} aria-label="Coverage" title="Coverage · planned V2.2">
        <Icon name="coverage" size={18} />
      </button>
      <button type="button" className="rail-btn" onClick={onSettings} aria-label="Settings" title="Settings">
        <Icon name="settings" size={18} />
      </button>
    </nav>
  );
}
