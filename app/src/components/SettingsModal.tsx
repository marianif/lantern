import { useState } from 'react';
import type { AgentProviderInfo, AppState, RepoSnapshot, ThemePreference } from '../types';
import { codeMapDotClass, codeMapStatusLabel, formatNumber } from '../model/format';
import { Icon } from './Icon';

interface SettingsModalProps {
  appState: AppState;
  snapshot: RepoSnapshot;
  refreshing: boolean;
  onPatch: (patch: Partial<AppState>) => void;
  onRefresh: () => void;
  localAgents: string[] | null;
  provider: AgentProviderInfo | null;
  providerProbing: boolean;
  agentReady: boolean;
  onProbe: () => void;
  onDetectAgents: () => Promise<void>;
  onClose: () => void;
}

function Switch({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`switch ${checked ? 'on' : ''}`}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}

const THEME_OPTIONS: Array<{ value: ThemePreference; label: string }> = [
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
  { value: 'system', label: 'System' },
];

export function SettingsModal({
  appState,
  snapshot,
  refreshing,
  onPatch,
  onRefresh,
  localAgents,
  provider,
  providerProbing,
  agentReady,
  onProbe,
  onDetectAgents,
  onClose,
}: SettingsModalProps) {
  const [detecting, setDetecting] = useState(false);

  const detect = async () => {
    setDetecting(true);
    try {
      onProbe();
      await onDetectAgents();
    } finally {
      setDetecting(false);
    }
  };
  const checkingAgent = providerProbing || detecting;

  const status = snapshot.codeMap.status;
  const statusText = codeMapStatusLabel(status, refreshing);

  return (
    <div
      className="scrim settings-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-heading">
        <div className="st-head">
          <h2 id="settings-heading">Settings</h2>
          <button type="button" className="st-close" onClick={onClose} aria-label="Close settings" title="Close">
            <Icon name="x" size={15} />
          </button>
        </div>

        <div className="st-body">
          <div>
            <section className="st-group">
              <div className="st-label">Appearance</div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>Theme</b>
                  <small>Flat neutral surfaces. Dark is the default.</small>
                </div>
                <div className="st-seg" role="group" aria-label="Theme">
                  {THEME_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      className={appState.theme === option.value ? 'on' : ''}
                      aria-pressed={appState.theme === option.value}
                      onClick={() => onPatch({ theme: option.value })}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>Reduce motion</b>
                  <small>Disable non-essential transitions and progress animations.</small>
                </div>
                <Switch
                  checked={appState.reduceMotion}
                  label="Reduce motion"
                  onChange={(next) => onPatch({ reduceMotion: next })}
                />
              </div>
            </section>

            <section className="st-group">
              <div className="st-label">Reading</div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>Show support folders</b>
                  <small>Include tests and scripts, de-emphasized under Support.</small>
                </div>
                <Switch
                  checked={appState.showSupportFolders}
                  label="Show support folders"
                  onChange={(next) => onPatch({ showSupportFolders: next })}
                />
              </div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>Coverage overlay on open</b>
                  <small>Open repositories on the Coverage overlay instead of the plain Overview.</small>
                </div>
                <Switch
                  checked={appState.coverageOverlayOnOpen}
                  label="Coverage overlay on open"
                  onChange={(next) => onPatch({ coverageOverlayOnOpen: next })}
                />
              </div>
            </section>

            <section className="st-group">
              <div className="st-label">Agent · OpenCode ACP</div>
              <div className="st-agent">
                <div className="a-status">
                  <span className={`dot ${agentReady ? 'blue' : providerProbing ? 'amber' : 'gray'}`} />{' '}
                  {agentReady
                    ? `Agent ready · OpenCode${provider?.version ? ' ' + provider.version : ''}`
                    : checkingAgent || provider === null
                      ? 'Checking OpenCode ACP…'
                      : provider.available && !provider.acp
                        ? 'OpenCode found · ACP unavailable'
                        : 'Agent off · OpenCode ACP not found'}
                </div>
                <p>
                  {agentReady
                    ? 'OpenCode runs locally through ACP (opencode acp) in plan mode. The Agent tab and scoped Ask are read-only: reads and searches are allowed, while edit/execute permission requests are rejected and shown. OpenCode uses your local configuration (including OpenCode Go); Lantern stores no accounts or provider keys.'
                    : provider?.error
                      ? `${provider.error} The map, Flow, Stop/Proof, Coverage, Change entry, History and Blast radius remain fully deterministic without an agent.`
                      : 'OpenCode ACP is not available on this machine. The map, Flow, Stop/Proof, Coverage, Change entry, History and Blast radius remain fully deterministic without an agent.'}
                </p>
              </div>
              <div className="st-agent-actions">
                <button type="button" className="btn secondary small" onClick={() => void detect()} disabled={checkingAgent}>
                  <Icon name="search" size={13} />
                  {checkingAgent ? 'Checking OpenCode ACP…' : 'Check agent'}
                </button>
                {localAgents !== null && (
                  <p className="st-detect-result">
                    {localAgents.length > 0
                      ? `Detected CLI names on this Mac: ${localAgents.join(', ')}. ${agentReady ? 'OpenCode ACP is the primary agent provider.' : 'OpenCode CLI with ACP support is needed for the agent.'}`
                      : 'No local CLI agent found on PATH.'}
                    {provider?.binary ? ` · ${provider.binary}` : ''}
                  </p>
                )}
              </div>
            </section>
          </div>

          <div>
            <section className="st-group">
              <div className="st-label">Code map</div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>
                    <span className={`dot ${codeMapDotClass(status, refreshing)}`} /> Code map · {statusText}
                  </b>
                  <small>
                    {status === 'unavailable'
                      ? snapshot.codeMap.message ?? 'No readable Trail code map.'
                      : `${formatNumber(snapshot.codeMap.nodes)} nodes · ${formatNumber(snapshot.codeMap.edges)} edges · graph ${snapshot.codeMap.graphStamp ?? '—'}`}
                    {status === 'behind' ? ' · behind the working tree' : ''}
                  </small>
                </div>
                <button type="button" className="btn secondary small" onClick={onRefresh} disabled={refreshing}>
                  <Icon name="refresh" size={13} />
                  {refreshing ? 'Refreshing…' : 'Refresh now'}
                </button>
              </div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>Refresh on open</b>
                  <small>Run Trail build automatically when the code map is behind. Never edits your files.</small>
                </div>
                <Switch
                  checked={appState.refreshOnOpen}
                  label="Refresh on open"
                  onChange={(next) => onPatch({ refreshOnOpen: next })}
                />
              </div>
            </section>

            <section className="st-group">
              <div className="st-label">Local data</div>
              <div className="st-local">
                <p>
                  Settings and recent repositories are stored on this Mac only. Nothing syncs to an account or cloud.
                </p>
                <ul>
                  <li>
                    <span>App state</span>
                    <b>local JSON store</b>
                  </li>
                  <li>
                    <span>Repository files</span>
                    <b>read-only · never written</b>
                  </li>
                  <li>
                    <span>Network</span>
                    <b>none from the app</b>
                  </li>
                </ul>
              </div>
            </section>
          </div>
        </div>

        <div className="st-foot">
          <small>Changes apply immediately · Lantern V2.1b · Read-only</small>
          <div className="st-foot-actions">
            <button type="button" className="btn secondary small" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn primary small" onClick={onClose}>
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
