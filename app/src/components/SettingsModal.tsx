import type { AppState } from '../types';
import { Icon } from './Icon';
import { SettingsRow, Switch, ThemeSegmented } from './settings/controls';

interface SettingsModalProps {
  appState: AppState;
  onPatch: (patch: Partial<AppState>) => void;
  onOpenAll: () => void;
  onClose: () => void;
}

/** Quick settings: the few top-level preferences that do not need the full settings page. */
export function SettingsModal({ appState, onPatch, onOpenAll, onClose }: SettingsModalProps) {
  return (
    <div
      className="scrim settings-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="settings-modal quick-settings" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
        <div className="st-head">
          <h2 id="settings-heading">Quick settings</h2>
          <button type="button" className="st-close" onClick={onClose} aria-label="Close quick settings" title="Close">
            <Icon name="x" size={15} />
          </button>
        </div>

        <div className="st-body st-quick-body">
          <section className="st-group">
            <div className="st-label">Appearance</div>
            <SettingsRow title="Theme" description="Flat neutral surfaces. Dark is the default.">
              <ThemeSegmented value={appState.theme} onChange={(theme) => onPatch({ theme })} />
            </SettingsRow>
            <SettingsRow title="Reduce motion" description="Disable non-essential transitions and progress animations.">
              <Switch
                checked={appState.reduceMotion}
                label="Reduce motion"
                onChange={(next) => onPatch({ reduceMotion: next })}
              />
            </SettingsRow>
          </section>

          <section className="st-group">
            <div className="st-label">Reading</div>
            <SettingsRow title="Show support folders" description="Include tests and scripts, de-emphasized under Support.">
              <Switch
                checked={appState.showSupportFolders}
                label="Show support folders"
                onChange={(next) => onPatch({ showSupportFolders: next })}
              />
            </SettingsRow>
            <SettingsRow
              title="Coverage dashboard on open"
              description="Open repositories on the Coverage dashboard instead of the plain Overview."
            >
              <Switch
                checked={appState.coverageOverlayOnOpen}
                label="Coverage dashboard on open"
                onChange={(next) => onPatch({ coverageOverlayOnOpen: next })}
              />
            </SettingsRow>
          </section>
        </div>

        <div className="st-foot st-quick-foot">
          <button type="button" className="btn secondary small st-open-all" onClick={onOpenAll}>
            Open all settings <Icon name="arrowRight" size={12} />
          </button>
          <span className="st-quick-hint" aria-hidden="true">
            <kbd className="kbd">⌘,</kbd>
          </span>
          <div className="st-foot-actions">
            <button type="button" className="btn primary small" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
