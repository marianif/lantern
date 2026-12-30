import { useState } from 'react';
import type {
  AgentProviderInfo,
  AppState,
  ReadingDigest,
  ReadingRecord,
  RepoSnapshot,
  SettingsSectionId,
} from '../types';
import { codeMapDotClass, codeMapStatusLabel, formatNumber } from '../model/format';
import { Icon, type IconName } from './Icon';
import { ReadingManifest, readingModelLabel, readingTimeAgo, type ReadingPhase } from './ReadingControl';
import { SettingsRow, Switch, ThemeSegmented } from './settings/controls';

interface SettingsSectionMeta {
  id: SettingsSectionId;
  label: string;
  blurb: string;
  icon: IconName;
}

export const SETTINGS_SECTIONS: SettingsSectionMeta[] = [
  { id: 'appearance', label: 'Appearance', blurb: 'Theme and motion for the whole workbench.', icon: 'sun' },
  { id: 'reading', label: 'Reading', blurb: 'How repositories open, and the stored system reading.', icon: 'book' },
  { id: 'agent', label: 'Agent', blurb: 'The local agent provider running through ACP.', icon: 'sparkle' },
  { id: 'code-map', label: 'Code map', blurb: 'Local Trail code map status and refresh behaviour.', icon: 'map' },
  { id: 'plugins', label: 'Plugins', blurb: 'Where plugins and built-in surfaces are managed.', icon: 'puzzle' },
  { id: 'data', label: 'Data & about', blurb: 'What stays on this Mac and how changes apply.', icon: 'shield' },
];

/* ---------- sidebar ---------- */

export interface SettingsSidebarProps {
  section: SettingsSectionId;
  onSection: (section: SettingsSectionId) => void;
}

export function SettingsSidebar({ section, onSection }: SettingsSidebarProps) {
  return (
    <div className="sidebar-inner pg-side set-side" aria-label="Settings">
      <div className="pg-side-scroll">
        <div className="pg-side-head">
          <span className="pg-side-title">Settings</span>
        </div>
        <p className="pg-side-sub">Preferences, providers and local data for this Mac.</p>
        <nav className="pg-side-nav" aria-label="Settings sections">
          {SETTINGS_SECTIONS.map((item) => {
            const active = item.id === section;
            return (
              <button
                key={item.id}
                type="button"
                className={'pg-side-item' + (active ? ' active' : '')}
                data-settings-section={item.id}
                aria-current={active ? 'page' : undefined}
                onClick={() => onSection(item.id)}
              >
                <Icon name={item.icon} size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
        <div className="pg-side-foot">
          <p className="pg-side-note">
            Quick settings (theme, motion, reading toggles): the gear in the top bar or <kbd className="kbd">⌘,</kbd>.
          </p>
        </div>
      </div>
    </div>
  );
}

/* ---------- stage ---------- */

export interface SettingsStageProps {
  section: SettingsSectionId;
  appState: AppState;
  snapshot: RepoSnapshot;
  refreshing: boolean;
  onPatch: (patch: Partial<AppState>) => void;
  onRefresh: () => void;
  localAgents: string[] | null;
  provider: AgentProviderInfo | null;
  providerName?: string;
  providerChosen?: boolean;
  providerProbing: boolean;
  agentReady: boolean;
  onProbe: () => void;
  onChooseProvider: () => void;
  onDetectAgents: () => Promise<void>;
  readingRecord: ReadingRecord | null;
  readingStale: boolean;
  readingPhase: ReadingPhase;
  readingError: string | null;
  readingDigest: ReadingDigest | null;
  onGenerateReading: () => void;
  readGrants?: string[];
  onRevokeReadGrant?: (folder: string) => void;
  onOpenPlugins: () => void;
}

export function SettingsStage({
  section,
  appState,
  snapshot,
  refreshing,
  onPatch,
  onRefresh,
  localAgents,
  provider,
  providerName = 'OpenCode',
  providerChosen = true,
  providerProbing,
  agentReady,
  onProbe,
  onChooseProvider,
  onDetectAgents,
  readingRecord,
  readingStale,
  readingPhase,
  readingError,
  readingDigest,
  onGenerateReading,
  readGrants = [],
  onRevokeReadGrant,
  onOpenPlugins,
}: SettingsStageProps) {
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
  const meta = SETTINGS_SECTIONS.find((item) => item.id === section) ?? SETTINGS_SECTIONS[0];

  return (
    <main className="stage pg-stage set-stage" aria-label="Settings">
      <div className="stage-scroll pg-scroll set-scroll">
        <div className="set-wrap">
          <div className="stage-header">
            <div>
              <div className="pg-eyebrow"><span className="pg-dot blue" />Settings</div>
              <h1>{meta.label}</h1>
              <p className="stage-lede">{meta.blurb}</p>
            </div>
          </div>

          {section === 'appearance' && (
            <section className="st-group set-card">
              <div className="st-label">Theme &amp; motion</div>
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
          )}

          {section === 'reading' && (
            <>
              <section className="st-group set-card">
                <div className="st-label">Overview</div>
                <SettingsRow title="Show support folders" description="Include tests and scripts, de-emphasized under Support.">
                  <Switch
                    checked={appState.showSupportFolders}
                    label="Show support folders"
                    onChange={(next) => onPatch({ showSupportFolders: next })}
                  />
                </SettingsRow>
                <SettingsRow
                  title="Open Syllabus on open"
                  description="Open repositories on the Syllabus index instead of the plain Overview."
                >
                  <Switch
                    checked={appState.coverageOverlayOnOpen}
                    label="Open Syllabus on open"
                    onChange={(next) => onPatch({ coverageOverlayOnOpen: next })}
                  />
                </SettingsRow>
              </section>

              <section className="st-group set-card st-reading-group">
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
            </>
          )}

          {section === 'agent' && (
            <section className="st-group set-card">
              <div className="st-label">{providerChosen ? 'Agent · ' + activeProviderName + ' ACP' : 'Agent'}</div>
              <div className="st-agent">
                <div className="a-status">
                  <span className={`dot ${agentReady ? 'blue' : providerProbing && providerChosen ? 'amber' : 'gray'}`} />{' '}
                  {!providerChosen
                    ? providerProbing
                      ? 'Checking local agent providers…'
                      : 'No agent provider selected'
                    : agentReady
                      ? `Agent ready · ${activeProviderName}${provider?.version ? ' ' + provider.version : ''}`
                      : checkingAgent || provider === null
                        ? 'Checking ' + activeProviderName + ' ACP…'
                        : provider.available && !provider.acp
                          ? activeProviderName + ' found · ACP unavailable'
                          : provider.present
                            ? activeProviderName + ' found · ACP adapter not ready'
                            : 'Agent off · ' + activeProviderName + ' ACP not found'}
                </div>
                <p>
                  {!providerChosen
                    ? 'Choose the local agent provider Lantern should use. It checks which agent CLIs are installed on this Mac and asks you before using one; you can change it again at any time from here or from the Agent panel.'
                    : agentReady
                      ? activeProviderName + ' runs locally through ACP. Plan is read-only; Build edits inside the open folder. Reading folders outside a chat\'s scope and edits attempted in Plan ask you first. ' + activeProviderName + ' uses your local configuration; Lantern stores no accounts or provider keys.'
                      : provider?.error
                        ? `${provider.error} The map, Flow, Stop/Proof, Coverage, the Git area (changes, commits, decisions) and Blast radius remain fully deterministic without an agent.`
                        : activeProviderName + ' ACP is not available on this machine. The map, Flow, Stop/Proof, Coverage, the Git area (changes, commits, decisions) and Blast radius remain fully deterministic without an agent.'}
                </p>
              </div>
              <div className="st-agent-actions">
                <button type="button" className="btn secondary small" onClick={onChooseProvider}>
                  <Icon name="sparkle" size={13} />
                  {providerChosen ? 'Change provider…' : 'Choose provider…'}
                </button>
                {providerChosen && (
                  <button type="button" className="btn secondary small" onClick={() => void detect()} disabled={checkingAgent}>
                    <Icon name="search" size={13} />
                    {checkingAgent ? 'Checking ' + activeProviderName + ' ACP…' : 'Check agent'}
                  </button>
                )}
                {localAgents !== null && (
                  <p className="st-detect-result">
                    {localAgents.length > 0
                      ? `Local CLIs found on this Mac: ${localAgents.join(', ')}.`
                      : 'No local CLI agent found on PATH.'}
                    {providerChosen && agentReady ? ` ${activeProviderName} ACP is the selected agent provider.` : ''}
                    {provider?.binary ? ` · ${provider.binary}` : ''}
                  </p>
                )}
              </div>
              {readGrants.length > 0 && (
                <div className="st-grant-block">
                  <div className="st-label">Allowed read folders</div>
                  <p className="st-grant-note">
                    Folders you let the Agent read outside a chat's scope with “Always allow this folder”. Remove one to be asked again.
                  </p>
                  <ul className="st-grant-list" aria-label="Allowed read folders">
                    {readGrants.map((folder) => (
                      <li key={folder} className="st-grant-row">
                        <code>{folder}</code>
                        {onRevokeReadGrant && (
                          <button type="button" className="btn ghost small" onClick={() => onRevokeReadGrant(folder)}>
                            Remove
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}

          {section === 'code-map' && (
            <section className="st-group set-card">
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
              <SettingsRow
                title="Refresh on open"
                description="Run Trail build automatically when the code map is behind. Never edits your files."
              >
                <Switch
                  checked={appState.refreshOnOpen}
                  label="Refresh on open"
                  onChange={(next) => onPatch({ refreshOnOpen: next })}
                />
              </SettingsRow>
            </section>
          )}

          {section === 'plugins' && (
            <section className="st-group set-card">
              <div className="st-label">Plugins &amp; Marketplace</div>
              <p className="set-prose">
                Installed plugins, built-in surfaces and local plugins are managed on the Plugins &amp; Marketplace page.
                Enable or disable them in <b>Installed</b>; disabled plugins stay installed with their data and leave the rail.
                Built-in surfaces can be disabled, never uninstalled.
              </p>
              <div className="set-actions">
                <button type="button" className="btn secondary small" onClick={onOpenPlugins}>
                  <Icon name="puzzle" size={13} /> Open Plugins &amp; Marketplace <Icon name="arrowRight" size={12} />
                </button>
              </div>
            </section>
          )}

          {section === 'data' && (
            <>
              <section className="st-group set-card">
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

              <section className="st-group set-card">
                <div className="st-label">Changes</div>
                <SettingsRow
                  title="Changes apply immediately"
                  description="Preferences and provider checks are saved on this Mac as soon as you make them. There is no Apply button."
                >
                  <span className="set-tag">Saved locally</span>
                </SettingsRow>
              </section>
            </>
          )}

          <p className="set-foot">Changes apply immediately · Lantern V2 · Read-only</p>
        </div>
      </div>
    </main>
  );
}
