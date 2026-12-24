import { useState } from 'react';
import type { AgentProviderInfo, AppState, ReadingDigest, ReadingRecord, RepoSnapshot, ThemePreference } from '../types';
import { codeMapDotClass, codeMapStatusLabel, formatNumber } from '../model/format';
import { Icon, type IconName } from './Icon';
import { BUILTIN_PLUGINS, type BuiltinPluginId } from '../model/plugins';
import { ReadingManifest, readingModelLabel, readingTimeAgo, type ReadingPhase } from './ReadingControl';

interface SettingsModalProps {
  appState: AppState;
  snapshot: RepoSnapshot;
  refreshing: boolean;
  onPatch: (patch: Partial<AppState>) => void;
  onRefresh: () => void;
  localAgents: string[] | null;
  provider: AgentProviderInfo | null;
  providerName?: string;
  providerProbing: boolean;
  agentReady: boolean;
  onProbe: () => void;
  onDetectAgents: () => Promise<void>;
  readingRecord: ReadingRecord | null;
  readingStale: boolean;
  readingPhase: ReadingPhase;
  readingError: string | null;
  readingDigest: ReadingDigest | null;
  onGenerateReading: () => void;
  pluginRows: Array<{
    id: string;
    name: string;
    icon: IconName;
    sub: string;
    updateLabel: string | null;
    enabled: boolean;
  }>;
  builtinsEnabled: Record<BuiltinPluginId, boolean>;
  onTogglePlugin: (id: string) => void;
  onAddLocalPlugin: () => void;
  onOpenPlugins: () => void;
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
  providerName = 'OpenCode',
  providerProbing,
  agentReady,
  onProbe,
  onDetectAgents,
  readingRecord,
  readingStale,
  readingPhase,
  readingError,
  readingDigest,
  onGenerateReading,
  pluginRows,
  builtinsEnabled,
  onTogglePlugin,
  onAddLocalPlugin,
  onOpenPlugins,
  onClose,
}: SettingsModalProps) {
  const [detecting, setDetecting] = useState(false);
  const [readingDigestOpen, setReadingDigestOpen] = useState(false);
  const readingBusy = readingPhase !== 'idle';
  const readingManifest = readingRecord?.digest ?? readingDigest?.manifest ?? null;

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
  const activeProviderName = providerName.trim() || provider?.name?.trim() || 'OpenCode';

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
                  <b>Coverage dashboard on open</b>
                  <small>Open repositories on the Coverage dashboard instead of the plain Overview.</small>
                </div>
                <Switch
                  checked={appState.coverageOverlayOnOpen}
                  label="Coverage dashboard on open"
                  onChange={(next) => onPatch({ coverageOverlayOnOpen: next })}
                />
              </div>
            </section>

            <section className="st-group st-reading-group">
              <div className="st-label">System reading</div>
              <div className="st-row">
                <div className="st-row-main">
                  <b>
                    <span className={`dot ${readingBusy ? 'amber' : readingRecord ? (readingStale ? 'amber' : 'blue') : 'gray'}`} />{' '}
                    {readingBusy
                      ? 'Reading the system via ' + activeProviderName + ' ACP…'
                      : readingRecord
                        ? readingStale
                          ? 'Reading is stale'
                          : 'Agent reading ready'
                        : agentReady
                          ? 'Derived areas — no agent reading yet'
                          : 'Derived areas — ' + activeProviderName + ' ACP is off'}
                  </b>
                  <small>
                    {readingRecord
                      ? `${readingModelLabel(readingRecord.model)} · generated ${readingTimeAgo(readingRecord.generatedAt)} · ${readingRecord.reading.areas.length} areas · ${readingRecord.reading.links.length} links`
                      : readingBusy && readingDigest
                        ? `Digest ready · ${formatNumber(readingDigest.manifest.chars)} chars · ${formatNumber(readingDigest.manifest.files)} files · ${readingDigest.manifest.summaries} cache outlines`
                        : readingBusy
                          ? 'Building the bounded Trail digest first.'
                          : agentReady
                            ? 'The Overview uses human-labelled derived areas until you generate a reading.'
                            : 'The Overview stays deterministic from the local code map.'}
                  </small>
                </div>
                <div className="st-reading-actions">
                  {readingManifest && (
                    <button
                      type="button"
                      className="btn secondary small"
                      aria-expanded={readingDigestOpen}
                      onClick={() => setReadingDigestOpen((value) => !value)}
                    >
                      <Icon name="chevronDown" size={12} /> Digest
                    </button>
                  )}
                  {readingRecord ? (
                    <button
                      type="button"
                      className="btn secondary small"
                      onClick={onGenerateReading}
                      disabled={!agentReady || readingBusy}
                      title={agentReady ? 'Ask ' + activeProviderName + ' ACP to read the Trail digest again' : activeProviderName + ' ACP is off'}
                    >
                      <Icon name="refresh" size={13} /> Read again
                    </button>
                  ) : agentReady ? (
                    <button type="button" className="btn primary small" onClick={onGenerateReading} disabled={readingBusy}>
                      <Icon name="book" size={13} /> Read system
                    </button>
                  ) : null}
                </div>
              </div>
              {readingStale && (
                <p className="st-reading-note amber">
                  <b>Reading is stale.</b> The code map changed since this reading was generated
                  {snapshot.codeMap.graphStamp ? ` (${readingRecord?.graphStamp} → ${snapshot.codeMap.graphStamp})` : ''}. Areas and links come from the older reading; graph facts are current. Use Read again to regenerate.
                </p>
              )}
              {readingBusy && (
                <p className="st-reading-note">
                  <span className="rb-spinner" aria-hidden="true" /> {readingDigest ? 'Digest ready — drafting the reading with ' + activeProviderName + ' ACP…' : 'Building the bounded Trail digest first…'}
                </p>
              )}
              {readingError && (
                <div className="reading-error" role="alert">
                  <div>
                    <b>Anchored reading unavailable.</b> {readingError}
                  </div>
                  <button type="button" className="btn small secondary" onClick={onGenerateReading} disabled={!agentReady || readingBusy}>
                    Try again
                  </button>
                </div>
              )}
              {readingDigestOpen && readingManifest && <ReadingManifest manifest={readingManifest} />}
            </section>

            <section className="st-group">
              <div className="st-label">Agent · {activeProviderName} ACP</div>
              <div className="st-agent">
                <div className="a-status">
                  <span className={`dot ${agentReady ? 'blue' : providerProbing ? 'amber' : 'gray'}`} />{' '}
                  {agentReady
                    ? `Agent ready · ${activeProviderName}${provider?.version ? ' ' + provider.version : ''}`
                    : checkingAgent || provider === null
                      ? 'Checking ' + activeProviderName + ' ACP…'
                      : provider.available && !provider.acp
                        ? activeProviderName + ' found · ACP unavailable'
                        : 'Agent off · ' + activeProviderName + ' ACP not found'}
                </div>
                <p>
                  {agentReady
                    ? activeProviderName + ' runs locally through ACP in plan mode. The Agent panel is read-only: reads and searches are allowed, while edit/execute permission requests are rejected and shown. ' + activeProviderName + ' uses your local configuration; Lantern stores no accounts or provider keys.'
                    : provider?.error
                      ? `${provider.error} The map, Flow, Stop/Proof, Coverage, the Git area (changes, commits, decisions) and Blast radius remain fully deterministic without an agent.`
                      : activeProviderName + ' ACP is not available on this machine. The map, Flow, Stop/Proof, Coverage, the Git area (changes, commits, decisions) and Blast radius remain fully deterministic without an agent.'}
                </p>
              </div>
              <div className="st-agent-actions">
                <button type="button" className="btn secondary small" onClick={() => void detect()} disabled={checkingAgent}>
                  <Icon name="search" size={13} />
                  {checkingAgent ? 'Checking ' + activeProviderName + ' ACP…' : 'Check agent'}
                </button>
                {localAgents !== null && (
                  <p className="st-detect-result">
                    {localAgents.length > 0
                      ? `Detected CLI names on this Mac: ${localAgents.join(', ')}. ${agentReady ? activeProviderName + ' ACP is the selected agent provider.' : activeProviderName + ' CLI with ACP support is needed for the agent.'}`
                      : 'No local CLI agent found on PATH.'}
                    {provider?.binary ? ` · ${provider.binary}` : ''}
                  </p>
                )}
              </div>
            </section>
          </div>

          <div>
            <section className="st-group st-plugin-group">
              <div className="st-label">Plugins</div>
              {pluginRows.length > 0 ? (
                pluginRows.map((row) => (
                  <div className="st-row st-plugin-row" key={row.id}>
                    <span className="pg-icon sm"><Icon name={row.icon} size={15} /></span>
                    <div className="st-row-main">
                      <b>
                        {row.name}
                        {row.updateLabel && <span className="st-update-chip">{row.updateLabel}</span>}
                      </b>
                      <small>{row.sub}</small>
                    </div>
                    <Switch checked={row.enabled} label={row.name} onChange={() => onTogglePlugin(row.id)} />
                  </div>
                ))
              ) : (
                <p className="st-plugins-empty">No third-party plugins yet. Add a local plugin or open Plugins & Marketplace.</p>
              )}
              <div className="st-sublabel">Built-in · can be disabled, not uninstalled</div>
              <div className="st-builtin-list">
                {BUILTIN_PLUGINS.map((builtin) => (
                  <div className="st-row st-builtin-row" key={builtin.id}>
                    <span className="st-builtin-ic"><Icon name={builtin.icon} size={14} /></span>
                    <div className="st-row-main"><b>{builtin.name}</b></div>
                    <Switch
                      checked={builtinsEnabled[builtin.id] !== false}
                      label={builtin.name}
                      onChange={() => onTogglePlugin(builtin.id)}
                    />
                  </div>
                ))}
              </div>
              <div className="st-plugins-actions">
                <button type="button" className="btn secondary small" onClick={onAddLocalPlugin}>
                  <Icon name="folderPlus" size={13} /> Add local plugin…
                </button>
                <button type="button" className="btn secondary small" onClick={onOpenPlugins}>
                  <Icon name="puzzle" size={13} /> Open Plugins &amp; Marketplace <Icon name="arrowRight" size={12} />
                </button>
              </div>
            </section>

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
          <small>Changes apply immediately · Lantern V2 · Read-only</small>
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
