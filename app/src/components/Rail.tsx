import type { WorkbenchView } from '../types';
import type { BuiltinPluginId } from '../model/plugins';
import { Icon, type IconName } from './Icon';

export interface RailPluginItem {
  id: string;
  name: string;
  icon: IconName;
}

interface RailProps {
  view: WorkbenchView;
  changesCount: number;
  builtinsEnabled: Record<BuiltinPluginId, boolean>;
  plugins: RailPluginItem[];
  activePluginId: string | null;
  onOverview: () => void;
  onFiles: () => void;
  onChanges: () => void;
  onCoverage: () => void;
  onPlugins: () => void;
  onOpenPlugin: (id: string) => void;
  onSettings: () => void;
}

const GIT_VIEWS: WorkbenchView[] = ['changes', 'change-diff', 'history', 'history-decision', 'history-commit'];
const COVERAGE_VIEWS: WorkbenchView[] = ['coverage', 'syllabus', 'chapter', 'tour'];

/** Built-in surfaces and installed plugins share the rail; disabled plugins simply have no icon. */
export function Rail({
  view,
  changesCount,
  builtinsEnabled,
  plugins,
  activePluginId,
  onOverview,
  onFiles,
  onChanges,
  onCoverage,
  onPlugins,
  onOpenPlugin,
  onSettings,
}: RailProps) {
  const filesActive = view === 'files';
  const gitActive = GIT_VIEWS.includes(view);
  const coverageActive = COVERAGE_VIEWS.includes(view);
  const pluginsPageActive = view === 'plugins';
  const settingsActive = view === 'settings';
  const systemActive = !filesActive && !gitActive && !coverageActive && !pluginsPageActive && !settingsActive && view !== 'plugin';
  const topBuiltins = builtinsEnabled.system || builtinsEnabled.files || builtinsEnabled.git || builtinsEnabled.coverage;
  return (
    <nav className="rail" aria-label="Primary">
      {builtinsEnabled.system && (
        <button
          type="button"
          className={`rail-btn ${systemActive ? 'active' : ''}`}
          data-rail="system"
          onClick={onOverview}
          aria-label="System map"
          aria-current={systemActive ? 'page' : undefined}
          title="System map"
        >
          <Icon name="map" size={18} />
        </button>
      )}
      {builtinsEnabled.files && (
        <button
          type="button"
          className={`rail-btn ${filesActive ? 'active' : ''}`}
          data-rail="files"
          onClick={onFiles}
          aria-label="Files"
          aria-current={filesActive ? 'page' : undefined}
          title="Files"
        >
          <Icon name="files" size={18} />
        </button>
      )}
      {builtinsEnabled.git && (
        <button
          type="button"
          className={`rail-btn ${gitActive ? 'active' : ''}`}
          data-rail="git"
          onClick={onChanges}
          aria-label={`Git${changesCount > 0 ? ` · ${changesCount} working tree changes` : ''}`}
          aria-current={gitActive ? 'page' : undefined}
          title={`Git · changes, commits & decisions${changesCount > 0 ? ` · ${changesCount} working tree changes` : ''}`}
        >
          <Icon name="changes" size={18} />
          {changesCount > 0 && <span className="rail-badge">{changesCount > 99 ? '99+' : changesCount}</span>}
        </button>
      )}
      {builtinsEnabled.coverage && (
        <button
          type="button"
          className={`rail-btn ${coverageActive ? 'active' : ''}`}
          data-rail="coverage"
          onClick={onCoverage}
          aria-label="Coverage & syllabus"
          aria-current={coverageActive ? 'page' : undefined}
          title="Coverage & syllabus"
        >
          <Icon name="coverage" size={18} />
        </button>
      )}
      {topBuiltins && plugins.length > 0 && <div className="rail-sep" role="separator" />}
      {plugins.map((plugin) => {
        const active = view === 'plugin' && activePluginId === plugin.id;
        return (
          <button
            key={plugin.id}
            type="button"
            className={`rail-btn ${active ? 'active' : ''}`}
            data-rail-plugin={plugin.id}
            onClick={() => onOpenPlugin(plugin.id)}
            aria-label={plugin.name}
            aria-current={active ? 'page' : undefined}
            title={plugin.name}
          >
            <Icon name={plugin.icon} size={18} />
          </button>
        );
      })}
      <div className="rail-spacer" />
      <button
        type="button"
        className={`rail-btn ${pluginsPageActive ? 'active' : ''}`}
        data-rail="plugins"
        onClick={onPlugins}
        aria-label="Plugins & Marketplace"
        aria-current={pluginsPageActive ? 'page' : undefined}
        title="Plugins & Marketplace"
      >
        <Icon name="puzzle" size={18} />
      </button>
      <button
        type="button"
        className={`rail-btn ${settingsActive ? 'active' : ''}`}
        data-rail="settings"
        onClick={onSettings}
        aria-label="Settings"
        aria-current={settingsActive ? 'page' : undefined}
        title="Settings"
      >
        <Icon name="settings" size={18} />
      </button>
    </nav>
  );
}
