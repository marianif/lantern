import { useEffect, useMemo, useState } from 'react';
import type { RepoSnapshot } from '../types';
import type { AgentAttachment } from '../model/agent';
import {
  BUILTIN_PLUGINS,
  PLUGIN_CATEGORIES,
  builtinById,
  builtinUpdateAvailable,
  builtinUpdates,
  builtinVersion,
  bundledById,
  installedDefinition,
  installedRecord,
  installedRecordsForRepo,
  localPluginKind,
  permissionSummary,
  pluginEnabledInRepo,
  pluginStatus,
  statusLabel,
  updateAvailableFor,
  normalizeHostDocument,
  type BuiltinPlugin,
  type BuiltinPluginId,
  type InstalledPlugin,
  type NativeBlockDocument,
  type NativeBlockRow,
  type PluginCategory,
  type PluginDefinition,
  type PluginInstallScope,
  type PluginsState,
  type PluginTab,
} from '../model/plugins';
import { buildSpecVisualizerDocument, selectGoverningDocs, type GoverningDoc } from '../model/specVisualizer';
import { readRepoFile, runLocalPluginSurface } from '../api/bridge';
import { errorMessage } from '../model/state';
import type { PluginUiPanel } from '../model/pluginUi';
import { Icon } from './Icon';
import { RichPluginSurface } from './RichPluginSurface';
import { PluginAccessCard } from './PluginAccessCard';

type CategoryFilter = 'all' | PluginCategory;

const TAB_LABEL: Record<PluginTab, string> = {
  discover: 'Marketplace',
  installed: 'Installed',
  updates: 'Updates',
  local: 'Local plugins',
};

function StateChip({ enabled }: { enabled: boolean }) {
  return enabled ? (
    <span className="pg-chip green">
      <Icon name="check" size={10} />
      Enabled
    </span>
  ) : (
    <span className="pg-chip">Disabled</span>
  );
}

function StatusChip({ status }: { status?: string }) {
  if (!status) return null;
  const lower = status.toLowerCase();
  const kind = lower.includes('verified') || lower.includes('accepted') ? ' green' : lower.includes('progress') || lower.includes('pending') ? ' amber' : '';
  return (
    <span className={'pg-chip' + kind}>
      {kind === ' green' && <Icon name="check" size={10} />}
      {status}
    </span>
  );
}

function PermissionsList({ definition }: { definition: PluginDefinition }) {
  const hasNetwork = definition.permissions.network.length > 0;
  return (
    <div className="pg-perm-list">
      {definition.permissions.repository && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="files" size={15} /></span>
          <div>
            <b>Reads repository data</b>
            <span>The snapshot, code map, reading and syllabus Lantern already holds. Read-only.</span>
          </div>
        </div>
      )}
      {definition.permissions.storage && !definition.capabilities?.storage && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="folder" size={15} /></span>
          <div>
            <b>Keeps local plugin data</b>
            <span>Declared by the manifest. Local plugin data lives inside the open repository in .lantern/plugin-data/.</span>
          </div>
        </div>
      )}
      {definition.capabilities?.storage && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="folder" size={15} /></span>
          <div>
            <b>Keeps plugin data</b>
            <span>Up to 1 MB of local JSON stored inside the open repository in .lantern/plugin-data/.</span>
          </div>
        </div>
      )}
      {definition.capabilities?.workspace.read && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="files" size={15} /></span>
          <div>
            <b>Repository workspace</b>
            <span>{definition.capabilities.workspace.write
              ? 'Can read and write files only inside .lantern/' + definition.id + '/ in the open repository; scoped per project.' + (definition.capabilities.workspace.agentFolder ? ' Its Agent chat can write only inside ' + definition.capabilities.workspace.agentFolder + '/ there.' : ' Its Agent chat can write only inside that folder.')
              : 'Can read files only inside .lantern/' + definition.id + '/ in the open repository; read-only and scoped per project.'}</span>
          </div>
        </div>
      )}
      {definition.capabilities?.github && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="play" size={15} /></span>
          <div>
            <b>Uses GitHub</b>
            <span>Reads pull requests, issues, branches, runs, schedules and log excerpts for the open repository, and can dispatch, re-run or cancel workflows through your GitHub CLI (gh) sign-in. Only with your confirmation; the host runs gh with a fixed allowlist.</span>
          </div>
        </div>
      )}
      {definition.skills && definition.skills.length > 0 && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="book" size={15} /></span>
          <div>
            <b>Adds agent instructions</b>
            <span>Injects {definition.skills.length === 1 ? 'this skill' : 'these ' + definition.skills.length + ' skills'} only into this plugin&apos;s Agent chat: {definition.skills.join(', ')}. Repository chats never receive them.</span>
          </div>
        </div>
      )}
      {definition.capabilities?.agent && (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="book" size={15} /></span>
          <div>
            <b>Shares context with the Agent</b>
            <span>Can attach a selected artifact or element as context in the native Agent composer; you still write and send the message yourself.</span>
          </div>
        </div>
      )}
      {hasNetwork ? (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="download" size={15} /></span>
          <div>
            <b>Uses the network</b>
            <span>{definition.permissions.network.includes('*')
              ? 'Its HTML artifacts can load external assets such as fonts, styles, images and scripts over the network, as declared in the manifest. The plugin interface itself stays offline.'
              : 'Only to ' + definition.permissions.network.join(', ') + ', as declared in the manifest.'}</span>
          </div>
        </div>
      ) : (
        <div className="pg-perm">
          <span className="pg-perm-ic"><Icon name="ban" size={15} /></span>
          <div>
            <b>No network access</b>
            <span>It runs entirely on this Mac.</span>
          </div>
        </div>
      )}
    </div>
  );
}

function AddList({ adds }: { adds: PluginDefinition['adds'] }) {
  if (!adds.length) return null;
  return (
    <div className="pg-adds">
      {adds.map((add) => (
        <div className="pg-add-row" key={add.title}>
          <span className="pg-add-ic"><Icon name={add.icon} size={15} /></span>
          <div>
            <b>{add.title}</b>
            <span>{add.text}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ---------- sidebar for the plugins page ---------- */

export interface PluginsSidebarProps {
  tab: PluginTab;
  state: PluginsState;
  category: CategoryFilter;
  catalog: PluginDefinition[];
  onTab: (tab: PluginTab) => void;
  onCategory: (category: CategoryFilter) => void;
  onAddLocal: () => void;
}

export function PluginsSidebar({ tab, state, category, catalog, onTab, onCategory, onAddLocal }: PluginsSidebarProps) {
  const updates =
    state.installed.filter((record) => {
      const def = installedDefinition(record);
      return def ? updateAvailableFor(state, def) : false;
    }).length + builtinUpdates(state).length;
  const local = state.installed.filter((record) => record.source === 'local').length;
  const installedCount = state.installed.length + BUILTIN_PLUGINS.length;
  return (
    <div className="sidebar-inner pg-side" aria-label="Plugins">
      <div className="pg-side-scroll">
        <div className="pg-side-head"><span className="pg-side-title">Plugins</span></div>
        <p className="pg-side-sub">Discover plugins, then manage them in Installed — built-in surfaces included.</p>
        <nav className="pg-side-nav" aria-label="Plugin sections">
          <button type="button" className={'pg-side-item' + (tab === 'discover' ? ' active' : '')} onClick={() => onTab('discover')} title="Marketplace — coming soon">
            <Icon name="puzzle" size={15} /><span>{TAB_LABEL.discover}</span><span className="pg-side-soon">Soon</span>
          </button>
          <button type="button" className={'pg-side-item' + (tab === 'installed' ? ' active' : '')} onClick={() => onTab('installed')}>
            <Icon name="shield" size={15} /><span>{TAB_LABEL.installed}</span><span className="pg-side-count">{installedCount}</span>
          </button>
          <button type="button" className={'pg-side-item' + (tab === 'updates' ? ' active' : '')} onClick={() => onTab('updates')}>
            <Icon name="refresh" size={15} /><span>{TAB_LABEL.updates}</span>
            {updates > 0 && <span className="pg-side-count amber">{updates}</span>}
          </button>
          <button type="button" className={'pg-side-item' + (tab === 'local' ? ' active' : '')} onClick={() => onTab('local')}>
            <Icon name="folder" size={15} /><span>{TAB_LABEL.local}</span>
            {local > 0 && <span className="pg-side-count">{local}</span>}
          </button>
        </nav>
        <div className="pg-side-section">Categories</div>
        <div className="pg-side-nav">
          <button type="button" className={'pg-side-item plain' + (category === 'all' ? ' active' : '')} onClick={() => onCategory('all')}>
            <span>All categories</span>
          </button>
          {PLUGIN_CATEGORIES.map((item) => (
            <button key={item} type="button" className={'pg-side-item plain' + (category === item ? ' active' : '')} onClick={() => onCategory(item)}>
              <span>{item}</span>
            </button>
          ))}
        </div>
        <div className="pg-side-foot">
          <p className="pg-side-note">
            Built-in plugins can be disabled and updated, not uninstalled. Local plugins are not reviewed by the marketplace.
            {catalog.length === 1 ? ' Marketplace is coming soon.' : ''}
          </p>
          <button type="button" className="btn ghost small" onClick={onAddLocal}>
            <Icon name="folderPlus" size={13} /> Add local plugin…
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- sidebar for an installed plugin's surface ---------- */

export function PluginSurfaceSidebar({
  definition,
  version,
  panel = null,
  onPanelSelect,
}: {
  definition: PluginDefinition;
  version: string;
  panel?: PluginUiPanel | null;
  onPanelSelect?: (id: string) => void;
}) {
  const richUi = definition.source === 'local' && Boolean(definition.ui);
  return (
    <div className="sidebar-inner pg-side" aria-label={definition.name}>
      <div className="pg-side-scroll">
        <div className="pg-side-head">
          <span className="pg-side-title">{definition.name}</span>
          <span className="pg-chip plain">{definition.source === 'local' ? 'Local' : 'v' + version}</span>
        </div>
        <p className="pg-side-sub">{definition.tagline}</p>
        {richUi ? (
          panel && panel.sections.length > 0 ? (
            panel.sections.map((section) => (
              <div key={section.heading}>
                <div className="pg-side-section">{section.heading}</div>
                <div className="pg-side-nav" role="group" aria-label={section.heading}>
                  {section.items.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={'pg-side-item' + (item.active ? ' active' : '')}
                      aria-current={item.active ? 'page' : undefined}
                      disabled={item.disabled}
                      onClick={() => onPanelSelect?.(item.id)}
                    >
                      <span>{item.label}</span>
                      {item.count !== undefined && <span className="pg-side-count">{item.count}</span>}
                    </button>
                  ))}
                </div>
              </div>
            ))
          ) : null
        ) : (
          <>
            <div className="pg-side-section">Surface</div>
            <div className="pg-side-nav">
              <div className="pg-side-item active"><span>Summary</span></div>
              {definition.id === 'spec-visualizer' ? (
                <>
                  <div className="pg-side-item"><span>In force</span></div>
                  <div className="pg-side-item"><span>Decisions</span></div>
                </>
              ) : (
                (definition.surface?.sections ?? []).map((section) => (
                  <div className="pg-side-item" key={section.heading}><span>{section.heading}</span></div>
                ))
              )}
            </div>
          </>
        )}
        <div className="pg-side-foot">
          {!(definition.source === 'local' && definition.ui) && (
            <p className="pg-side-note">
              Native blocks · rendered by Lantern{definition.source === 'local' ? ' · local plugin, unreviewed' : ''}
            </p>
          )}
          {definition.source === 'local' && definition.ui && (
            <p className="pg-side-note">Custom interface · sandboxed surface · no network · <code>{definition.ui}</code></p>
          )}
          {definition.source === 'local' && definition.entry && (
            <p className="pg-side-note">Runs in the extension host · entry <code>{definition.entry}</code> · read-only tracked files</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- blocks ---------- */

function BlockRows({ rows, onOpenFile }: { rows: NativeBlockRow[]; onOpenFile: (path: string) => void }) {
  return (
    <div className="pg-srows">
      {rows.map((row, index) => (
        <div className="pg-prow" key={(row.ref ?? '') + ':' + row.title + ':' + index}>
          <div className="pg-prow-main">
            {row.ref && <div className="pg-prow-ref">{row.ref}</div>}
            <div className="pg-prow-title">{row.title}</div>
            <div className="pg-prow-text">{row.text}</div>
          </div>
          {(row.status || row.file) && (
            <div className="pg-prow-side">
              <StatusChip status={row.status} />
              {row.file && (
                <button type="button" className="pg-prow-next" onClick={() => onOpenFile(row.file as string)}>
                  Open file <Icon name="chevronRight" size={11} />
                </button>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function NativeDocument({ doc, onOpenFile }: { doc: NativeBlockDocument; onOpenFile: (path: string) => void }) {
  return (
    <>
      {doc.stats && doc.stats.length > 0 && (
        <div className="pg-surface-stats">
          {doc.stats.map(([value, label]) => (
            <div className="pg-pstat" key={label}><b>{value}</b><span>{label}</span></div>
          ))}
        </div>
      )}
      {doc.sections.map((section) => (
        <div className="pg-sblock" key={section.heading}>
          <h2>{section.heading}</h2>
          <BlockRows rows={section.rows} onOpenFile={onOpenFile} />
        </div>
      ))}
    </>
  );
}

/* ---------- plugin surface stage (view === 'plugin') ---------- */

interface SurfaceProps {
  definition: PluginDefinition;
  record: InstalledPlugin | null;
  snapshot: RepoSnapshot;
  onOpenFile: (path: string) => void;
  onSurfaceTitle?: (title: string | null) => void;
  onAgentAttach?: (attachment: AgentAttachment) => void;
  onAgentClear?: (pluginId: string) => void;
  onAgentSkill?: (name: string | null) => void;
  onAgentReview?: (request: import('../model/pluginUi').VisualReviewRequest) => void;
  onWorkspaceChanged?: () => void;
  onPanel?: (panel: PluginUiPanel | null) => void;
  panelEvent?: { id: string; seq: number } | null;
  theme?: 'dark' | 'light';
}

function LocalPluginSurface({ definition, record, snapshot, onOpenFile }: { definition: PluginDefinition; record: InstalledPlugin; snapshot: RepoSnapshot; onOpenFile: (path: string) => void }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ phase: 'loading' | 'ready' | 'error'; doc: NativeBlockDocument | null; error: string | null }>({ phase: 'loading', doc: null, error: null });
  const entry = definition.entry ?? '';
  const pluginDir = record.path ?? '';
  useEffect(() => {
    let cancelled = false;
    if (!entry || !pluginDir) {
      setState({ phase: 'error', doc: null, error: 'The plugin folder is missing. Add it again from Local plugins.' });
      return;
    }
    setState({ phase: 'loading', doc: null, error: null });
    void runLocalPluginSurface({
      pluginDir,
      entry,
      repoPath: snapshot.repoPath,
      repoFiles: snapshot.repoFiles,
      repoName: snapshot.repoName,
    })
      .then((response) => {
        if (cancelled) return;
        if (!response.ok) {
          setState({ phase: 'error', doc: null, error: response.error ?? 'The plugin stopped.' });
          return;
        }
        const doc = normalizeHostDocument(response.document);
        if (!doc) {
          setState({ phase: 'error', doc: null, error: 'The plugin returned no valid blocks.' });
          return;
        }
        setState({ phase: 'ready', doc, error: null });
      })
      .catch((error) => {
        if (!cancelled) setState({ phase: 'error', doc: null, error: errorMessage(error) });
      });
    return () => { cancelled = true; };
  }, [definition.id, entry, pluginDir, snapshot.repoPath, snapshot.repoName, snapshot.repoFiles, attempt]);
  return (
    <div className="stage-scroll pg-surface">
      <div className="pg-surface-head">
        <div className="pg-eyebrow">
          <span className="pg-dot blue" />Plugin · {definition.category}
          <span className="pg-chip plain"><Icon name="folder" size={10} />Local · unreviewed</span>
          <span className="pg-chip plain"><Icon name="code" size={10} />Extension host</span>
        </div>
        <h1>{state.doc?.title ?? definition.name}</h1>
        <p className="stage-lede">{state.doc?.lede ?? definition.tagline}</p>
      </div>
      {state.phase === 'loading' && (
        <div className="pg-surface-state"><span className="spinner" aria-hidden="true" /> Running {definition.entry} in the extension host…</div>
      )}
      {state.phase === 'error' && (
        <div className="pg-empty">
          <Icon name="alert" size={16} />
          <div>
            <b>The plugin stopped</b>
            {state.error}
            <div className="pg-btn-row">
              <button type="button" className="btn secondary small" onClick={() => setAttempt((value) => value + 1)}>
                <Icon name="refresh" size={12} /> Try again
              </button>
            </div>
          </div>
        </div>
      )}
      {state.phase === 'ready' && state.doc && <NativeDocument doc={state.doc} onOpenFile={onOpenFile} />}
    </div>
  );
}

function SpecVisualizerSurface({ snapshot, onOpenFile, definition }: { snapshot: RepoSnapshot; onOpenFile: (path: string) => void; definition: PluginDefinition }) {
  const selection = useMemo(() => selectGoverningDocs(snapshot.repoFiles), [snapshot.repoFiles]);
  const [state, setState] = useState<{ phase: 'loading' | 'ready' | 'empty' | 'error'; doc: NativeBlockDocument | null; error: string | null }>({
    phase: 'loading',
    doc: null,
    error: null,
  });
  useEffect(() => {
    let cancelled = false;
    const specs = selection.specs;
    const adrs = selection.adrs;
    if (!specs.length && !adrs.length) {
      setState({ phase: 'empty', doc: null, error: null });
      return;
    }
    setState({ phase: 'loading', doc: null, error: null });
    const readAll = async (paths: string[]): Promise<GoverningDoc[]> => {
      const results = await Promise.all(
        paths.map(async (path) => {
          try {
            const file = await readRepoFile(snapshot.repoPath, path);
            return { path, text: file.text };
          } catch {
            return null;
          }
        }),
      );
      return results.filter((item): item is GoverningDoc => item !== null);
    };
    void Promise.all([readAll(specs), readAll(adrs)])
      .then(([specDocs, adrDocs]) => {
        if (cancelled) return;
        const doc = buildSpecVisualizerDocument(snapshot.repoName, specDocs, adrDocs);
        if (doc) setState({ phase: 'ready', doc, error: null });
        else setState({ phase: 'empty', doc: null, error: null });
      })
      .catch((error) => {
        if (!cancelled) setState({ phase: 'error', doc: null, error: errorMessage(error) });
      });
    return () => { cancelled = true; };
  }, [selection, snapshot.repoPath, snapshot.repoName]);

  return (
    <div className="stage-scroll pg-surface">
      <div className="pg-surface-head">
        <div className="pg-eyebrow"><span className="pg-dot blue" />Plugin · {definition.category}</div>
        <h1>Governing docs</h1>
        <p className="stage-lede">What governs {snapshot.repoName} right now, written in plain language before the code.</p>
      </div>
      {state.phase === 'loading' && (
        <div className="pg-surface-state"><span className="spinner" aria-hidden="true" /> Reading specs and ADRs…</div>
      )}
      {state.phase === 'empty' && (
        <div className="pg-empty">
          <Icon name="fileText" size={16} />
          <div>
            <b>No specs or ADRs found</b>
            Spec visualizer looks for markdown files in <code>specs/</code> and <code>docs/adr/</code>. Add one to the repository and open the plugin again.
          </div>
        </div>
      )}
      {state.phase === 'error' && (
        <div className="pg-empty">
          <Icon name="alert" size={16} />
          <div><b>Could not read the governing docs</b>{state.error}</div>
        </div>
      )}
      {state.phase === 'ready' && state.doc && <NativeDocument doc={state.doc} onOpenFile={onOpenFile} />}
    </div>
  );
}

export function PluginSurfaceStage({ definition, record, snapshot, onOpenFile, onSurfaceTitle, onAgentAttach, onAgentClear, onAgentSkill, onAgentReview, onWorkspaceChanged, onPanel, panelEvent, theme = 'dark' }: SurfaceProps) {
  if (definition.id === 'spec-visualizer') {
    return <SpecVisualizerSurface snapshot={snapshot} onOpenFile={onOpenFile} definition={definition} />;
  }
  if (definition.source === 'local' && definition.ui) {
    if (!record?.path) {
      return (
        <div className="stage-scroll pg-surface">
          <div className="pg-empty">
            <Icon name="alert" size={16} />
            <div><b>The plugin folder is missing</b>Add the folder again from Local plugins.</div>
          </div>
        </div>
      );
    }
    return <RichPluginSurface definition={definition} repoPath={snapshot.repoPath} record={record} onTitle={onSurfaceTitle} onAgentAttach={onAgentAttach} onAgentClear={onAgentClear} onAgentSkill={onAgentSkill} onAgentReview={onAgentReview} onWorkspaceChanged={onWorkspaceChanged} onPanel={onPanel} panelEvent={panelEvent} theme={theme} />;
  }
  if (definition.source === 'local' && definition.entry) {
    if (!record?.path) {
      return (
        <div className="stage-scroll pg-surface">
          <div className="pg-empty">
            <Icon name="alert" size={16} />
            <div><b>The plugin folder is missing</b>Add the folder again from Local plugins.</div>
          </div>
        </div>
      );
    }
    return <LocalPluginSurface definition={definition} record={record} snapshot={snapshot} onOpenFile={onOpenFile} />;
  }
  const doc = definition.surface;
  return (
    <div className="stage-scroll pg-surface">
      <div className="pg-surface-head">
        <div className="pg-eyebrow">
          <span className="pg-dot blue" />Plugin · {definition.category}
          {definition.source === 'local' && <span className="pg-chip plain"><Icon name="folder" size={10} />Local · unreviewed</span>}
        </div>
        <h1>{doc?.title ?? definition.name}</h1>
        <p className="stage-lede">{doc?.lede ?? definition.tagline}</p>
      </div>
      {doc ? (
        <NativeDocument doc={doc} onOpenFile={onOpenFile} />
      ) : (
        <div className="pg-empty">
          <Icon name="info" size={16} />
          <div><b>No surface blocks</b>This plugin does not return any blocks to render.</div>
        </div>
      )}
    </div>
  );
}

/* ---------- plugin detail ---------- */

interface DetailProps {
  definition: PluginDefinition;
  state: PluginsState;
  record: ReturnType<typeof installedRecord>;
  repoPath: string | null;
  repoName: string;
  onInstallRequest: (definition: PluginDefinition) => void;
  onUninstallRequest: (definition: PluginDefinition) => void;
  onToggle: (id: string) => void;
  onUpdate: (id: string) => void;
  onOpenPlugin: (id: string) => void;
  onReloadLocal: (id: string) => void;
  onScopeChange: (id: string, scope: PluginInstallScope) => void;
}

function PluginDetail({ definition, state, record, repoPath, repoName, onInstallRequest, onUninstallRequest, onToggle, onUpdate, onOpenPlugin, onReloadLocal, onScopeChange }: DetailProps) {
  const status = pluginStatus(state, definition.id);
  const installed = status !== 'not-installed';
  const enabled = status === 'installed-enabled';
  const local = definition.source === 'local';
  const version = record?.version ?? definition.version;
  const updatable = installed && updateAvailableFor(state, definition);
  const eyebrow = local ? 'Local plugin · unreviewed' : installed ? 'In your library · Bundled plugin' : 'Bundled with Lantern';
  return (
    <div className="stage-scroll pg-detail">
      <div className="pg-detail-head">
        <div className="pg-detail-intro">
          <div className="pg-eyebrow"><span className={'pg-dot' + (local ? '' : ' blue')} />{eyebrow} · {definition.category}</div>
          <div className="pg-detail-id">
            <span className={'pg-icon xl' + (definition.id === 'spec-visualizer' ? ' blue' : '')}><Icon name={definition.icon} size={24} /></span>
            <div>
              <div className="pg-title-row">
                <h1>{definition.name}</h1>
                {installed && <StateChip enabled={enabled} />}
                {installed && record && (
                  <span className="pg-chip plain">{record.scope === 'project' ? 'Project · ' + repoName : 'Global'}</span>
                )}
              </div>
              <div className="pg-sub">
                by {definition.author} · {installed ? 'v' + version + ' · Installed' : 'v' + version}
                {updatable && ' · update ' + definition.version + ' available'}
              </div>
            </div>
          </div>
          <p className="stage-lede">{definition.description}</p>
        </div>
        <div className="pg-detail-actions">
          {!installed && (
            <button type="button" className="btn primary small" onClick={() => onInstallRequest(definition)}>
              <Icon name="download" size={13} /> Install
            </button>
          )}
          {installed && updatable && (
            <button type="button" className="btn secondary small" onClick={() => onUpdate(definition.id)}>
              <Icon name="download" size={13} /> Update to {definition.version}
            </button>
          )}
          {installed && enabled && (
            <button type="button" className="btn primary small" onClick={() => onOpenPlugin(definition.id)}>
              <Icon name="play" size={12} /> Open
            </button>
          )}
          {installed && !enabled && (
            <button type="button" className="btn primary small" onClick={() => onToggle(definition.id)}>
              <Icon name="play" size={12} /> Enable
            </button>
          )}
        </div>
      </div>
      {(installed && !enabled) || local ? (
        <div className="pg-callout-stack">
          {installed && !enabled && (
            <div className="pg-callout">
              <Icon name="info" size={15} />
              <div><b>Installed, but disabled.</b> It stays in your library with its data, is hidden from the rail and can’t be opened. Turn it back on in Manage.</div>
            </div>
          )}
          {local && (
            <div className="pg-callout">
              <Icon name="info" size={15} />
              <div>
                <b>Local plugin · unreviewed.</b> Loaded from {record?.path ? <code>{record.path}</code> : 'a folder on this Mac'}.{' '}
                {localPluginKind(definition) === 'ui'
                  ? 'Its interface (' + definition.ui + ') runs in a sandboxed surface inside the workbench, with no network access.'
                  : localPluginKind(definition) === 'entry'
                    ? 'Its ' + definition.entry + ' runs in a separate extension host process with read-only access to tracked repository files.'
                    : 'It renders its declared blocks and nothing else.'}{' '}
                {definition.skills && definition.skills.length > 0 && ' Its skill files are injected only into its own Agent chat.'}{' '}
                Only add folders you trust.
              </div>
            </div>
          )}
        </div>
      ) : null}
      <div className="pg-detail-grid">
        <div>
          {definition.adds.length > 0 && (
            <section className="pg-section">
              <h2>What it adds</h2>
              <AddList adds={definition.adds} />
            </section>
          )}
          <section className="pg-section">
            <h2>Permissions</h2>
            <PermissionsList definition={definition} />
            <p className="pg-fine">
              Plugins can’t edit repository files or run arbitrary commands.
              {local
                ? localPluginKind(definition) === 'ui'
                  ? ' Local plugins with a UI run its interface in a sandboxed surface with no network access and are not reviewed by the marketplace.'
                  : localPluginKind(definition) === 'entry'
                    ? ' Local plugins run in the extension host process with read-only repository access and are not reviewed by the marketplace.'
                    : ' Local plugins are not reviewed by the marketplace.'
                : ''}
            </p>
          </section>
        </div>
        <aside className="pg-detail-aside">
          <div className="pg-side-card">
            <h3>Details</h3>
            <div className="pg-kv"><span>Version</span><b>{version}{updatable ? ' → ' + definition.version : ''}</b></div>
            {definition.license && <div className="pg-kv"><span>License</span><b>{definition.license}</b></div>}
            <div className="pg-kv"><span>Source</span><b>{local ? 'Local folder' : 'Bundled with Lantern'}</b></div>
            <div className="pg-kv"><span>Runtime</span><b>{local ? (localPluginKind(definition) === 'ui' ? 'Sandboxed UI' : localPluginKind(definition) === 'entry' ? 'Extension host' : 'Manifest blocks') : 'Lantern'}</b></div>
            <div className="pg-kv"><span>Plugin ID</span><b className="mono">{definition.id}</b></div>
          </div>
          {installed && (
            <div className="pg-side-card">
              <h3>Manage</h3>
              <div className="pg-mg-row">
                <div><b>Enabled</b><span>{enabled ? 'Shown in the rail' : 'Hidden from the rail · data kept'}</span></div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={definition.name}
                  className={'switch' + (enabled ? ' on' : '')}
                  onClick={() => onToggle(definition.id)}
                >
                  <span />
                </button>
              </div>
              {local ? (
                <div className="pg-mg-row">
                  <div><b>Folder</b><span className="pg-mono">{record?.path ?? '—'}</span></div>
                  <button type="button" className="btn secondary small" onClick={() => onReloadLocal(definition.id)}>
                    <Icon name="refresh" size={12} /> Reload
                  </button>
                </div>
              ) : (
                <div className="pg-mg-row">
                  <div><b>{updatable ? 'Update available' : 'Version'}</b><span>{updatable ? 'v' + version + ' → v' + definition.version : 'v' + version + ' · up to date'}</span></div>
                  {updatable ? (
                    <button type="button" className="btn secondary small" onClick={() => onUpdate(definition.id)}>Update</button>
                  ) : (
                    <Icon name="check" size={14} />
                  )}
                </div>
              )}
              {record && (
                <div className="pg-mg-row">
                  <div>
                    <b>Install scope</b>
                    <span>{record.scope === 'project' ? 'Only this project · ' + repoName : 'Every project (global)'}</span>
                  </div>
                  {record.scope === 'project' ? (
                    <button type="button" className="btn secondary small" disabled={!repoPath} onClick={() => onScopeChange(definition.id, 'global')}>Make global</button>
                  ) : (
                    <button type="button" className="btn secondary small" disabled={!repoPath} title={repoName ? 'Limit to ' + repoName : undefined} onClick={() => onScopeChange(definition.id, 'project')}>Only this project</button>
                  )}
                </div>
              )}
              <div className="pg-mg-row">
                <div><b>Uninstall</b><span>Removes it{record?.scope === 'project' ? ' from this project' : ''}; files in .lantern/ stay in the repository</span></div>
                <button type="button" className="btn pg-danger small" onClick={() => onUninstallRequest(definition)}>
                  <Icon name="trash" size={12} /> Uninstall…
                </button>
              </div>
            </div>
          )}
          {local && installed && <PluginAccessCard definition={definition} repoPath={repoPath} />}
          <div className="pg-side-card">
            <h3>Review</h3>
            <p>
              {local
                ? localPluginKind(definition) === 'ui'
                  ? 'Local plugins are not reviewed. The manifest is validated and its interface runs in a sandboxed surface with no network access.'
                  : localPluginKind(definition) === 'entry'
                    ? 'Local plugins are not reviewed. The manifest is validated and its entry runs in the extension host with read-only access to tracked repository files.'
                    : 'Local plugins are not reviewed. Their manifest is validated, then its blocks are rendered as native blocks.'
                : 'Bundled with Lantern for now. When the online marketplace opens, plugins installed from it will be reviewed the same way.'}
              {local && definition.skills && definition.skills.length > 0 && ' Adds agent instructions injected only into this plugin\'s chat.'}
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---------- built-in detail ---------- */

function BuiltinDetail({ builtin, enabled, installedVersion, updatable, onOpenBuiltin, onToggle, onUpdate }: { builtin: BuiltinPlugin; enabled: boolean; installedVersion: string; updatable: boolean; onOpenBuiltin: (id: BuiltinPluginId) => void; onToggle: (id: string) => void; onUpdate: (id: string) => void }) {
  return (
    <div className="stage-scroll pg-detail">
      <div className="pg-detail-head">
        <div className="pg-detail-intro">
          <div className="pg-eyebrow"><span className="pg-dot" />Built-in plugin · first-party</div>
          <div className="pg-detail-id">
            <span className={'pg-icon xl' + (enabled ? ' blue' : '')}><Icon name={builtin.icon} size={24} /></span>
            <div>
              <div className="pg-title-row">
                <h1>{builtin.name}</h1>
                <StateChip enabled={enabled} />
              </div>
              <div className="pg-sub">Ships with Lantern · v{builtin.version} · always installed · can’t be uninstalled{updatable ? ' · update available' : ''}</div>
            </div>
          </div>
          <p className="stage-lede">{builtin.description}</p>
        </div>
        <div className="pg-detail-actions">
          {updatable && (
            <button type="button" className="btn secondary small" onClick={() => onUpdate(builtin.id)}>
              <Icon name="download" size={13} /> Update to {builtin.version}
            </button>
          )}
          <button
            type="button"
            className="btn primary small"
            disabled={!enabled}
            title={enabled ? 'Open ' + builtin.name : 'Enable the plugin first'}
            onClick={() => onOpenBuiltin(builtin.id)}
          >
            <Icon name="play" size={12} /> Open
          </button>
        </div>
      </div>
      <div className="pg-callout-stack">
        {updatable && (
          <div className="pg-callout">
            <Icon name="download" size={15} />
            <div>
              <b>Update available · v{installedVersion} → v{builtin.version}.</b>{' '}
              {builtin.releaseNote ? builtin.releaseNote + ' ' : ''}Built-ins ship with Lantern, so there is nothing to download — updating
              records the version in this build and keeps your enabled state and reading data.
            </div>
          </div>
        )}
        <div className="pg-callout">
          <Icon name="info" size={15} />
          {enabled ? (
            <div><b>Built-in plugin.</b> It is always installed. You can switch it off to hide it from the rail; it can’t be uninstalled.</div>
          ) : (
            <div><b>Disabled.</b> It stays installed — built-in plugins can’t be uninstalled — and is hidden from the rail. Turn it back on in Manage.</div>
          )}
        </div>
      </div>
      <div className="pg-detail-grid">
        <div>
          <section className="pg-section">
            <h2>What it adds</h2>
            <AddList adds={builtin.adds} />
          </section>
          <section className="pg-section">
            <h2>Permissions &amp; limits</h2>
            <div className="pg-perm-list">
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="files" size={15} /></span>
                <div><b>Reads repository data</b><span>The snapshot, code map, reading and syllabus Lantern already holds. Read-only.</span></div>
              </div>
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="ban" size={15} /></span>
                <div><b>No network access</b><span>It runs entirely on this Mac.</span></div>
              </div>
            </div>
            <p className="pg-fine">Built-in plugins are part of Lantern. They can’t edit repository files or run arbitrary commands.</p>
          </section>
        </div>
        <aside className="pg-detail-aside">
          <div className="pg-side-card">
            <h3>Details</h3>
            <div className="pg-kv"><span>Version</span><b>{updatable ? 'v' + installedVersion + ' installed · v' + builtin.version + ' available' : 'v' + builtin.version + ' · up to date'}</b></div>
            <div className="pg-kv"><span>Source</span><b>Built-in · first-party</b></div>
            <div className="pg-kv"><span>Uninstall</span><b>Not available</b></div>
            <div className="pg-kv"><span>Network</span><b>None</b></div>
          </div>
          <div className="pg-side-card">
            <h3>Manage</h3>
            {updatable && (
              <div className="pg-mg-row">
                <div><b>Update available</b><span>v{installedVersion} → v{builtin.version}</span></div>
                <button type="button" className="btn secondary small" onClick={() => onUpdate(builtin.id)}>
                  <Icon name="download" size={12} /> Update
                </button>
              </div>
            )}
            <div className="pg-mg-row">
              <div><b>Enabled</b><span>{enabled ? 'Shown in the rail' : 'Hidden from the rail · data kept'}</span></div>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                aria-label={builtin.name}
                className={'switch' + (enabled ? ' on' : '')}
                onClick={() => onToggle(builtin.id)}
              >
                <span />
              </button>
            </div>
            <p className="pg-manage-note">Built-in plugins update with Lantern and can be disabled, not uninstalled. Disabling hides the icon from the rail and keeps all your reading data.</p>
          </div>
        </aside>
      </div>
    </div>
  );
}

/* ---------- installed rows ---------- */

interface RowProps {
  definition: PluginDefinition;
  state: PluginsState;
  repoName: string;
  onDetail: (id: string) => void;
  onToggle: (id: string) => void;
  onUninstallRequest: (definition: PluginDefinition) => void;
  onUpdate: (id: string) => void;
  onOpenPlugin: (id: string) => void;
  onReloadLocal: (id: string) => void;
}

function InstalledRow({ definition, state, repoName, onDetail, onToggle, onUninstallRequest, onUpdate, onOpenPlugin, onReloadLocal }: RowProps) {
  const record = installedRecord(state, definition.id);
  const status = pluginStatus(state, definition.id);
  const enabled = status === 'installed-enabled';
  const local = definition.source === 'local';
  const updatable = updateAvailableFor(state, definition);
  const meta = (local ? record?.path ?? 'Local folder' : 'Bundled with Lantern') + ' · v' + (record?.version ?? definition.version) + ' · ' + permissionSummary(definition);
  return (
    <div className={'pg-inst-row' + (enabled ? '' : ' off')}>
      <span className="pg-icon"><Icon name={definition.icon} size={18} /></span>
      <div className="pg-inst-main">
        <div className="pg-inst-title">
          <button type="button" className="pg-link-btn" onClick={() => onDetail(definition.id)}>{definition.name}</button>
          <StateChip enabled={enabled} />
          {updatable && <span className="pg-chip amber">Update {definition.version}</span>}
          {local && <span className="pg-chip plain"><Icon name="folder" size={10} />Local · unreviewed</span>}
          <span className="pg-chip plain">{record?.scope === 'project' ? 'Project · ' + repoName : 'Global'}</span>
        </div>
        <div className="pg-text">{definition.tagline}</div>
        <div className="pg-perms">{meta}</div>
      </div>
      <div className="pg-inst-actions">
        {updatable && (
          <button type="button" className="btn secondary small" onClick={() => onUpdate(definition.id)}>Update</button>
        )}
        {local && (
          <button type="button" className="btn secondary small" title="Reload manifest from folder" onClick={() => onReloadLocal(definition.id)}>
            <Icon name="refresh" size={12} /> Reload
          </button>
        )}
        <button type="button" className="btn secondary small" disabled={!enabled} onClick={() => onOpenPlugin(definition.id)}>
          <Icon name="play" size={12} /> Open
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={definition.name}
          className={'switch' + (enabled ? ' on' : '')}
          onClick={() => onToggle(definition.id)}
        >
          <span />
        </button>
        <button
          type="button"
          className="pg-ibtn"
          aria-label={'Uninstall ' + definition.name}
          title="Uninstall plugin"
          onClick={() => onUninstallRequest(definition)}
        >
          <Icon name="trash" size={14} />
        </button>
      </div>
    </div>
  );
}

function BuiltinRow({ builtin, enabled, updatable, onDetail, onToggle, onUpdate, onOpenBuiltin }: { builtin: BuiltinPlugin; enabled: boolean; updatable: boolean; onDetail: (id: string) => void; onToggle: (id: string) => void; onUpdate: (id: string) => void; onOpenBuiltin: (id: BuiltinPluginId) => void }) {
  return (
    <div className={'pg-inst-row' + (enabled ? '' : ' off')}>
      <span className="pg-icon"><Icon name={builtin.icon} size={18} /></span>
      <div className="pg-inst-main">
        <div className="pg-inst-title">
          <button type="button" className="pg-link-btn" onClick={() => onDetail(builtin.id)}>{builtin.name}</button>
          <StateChip enabled={enabled} />
          <span className="pg-chip plain">Built-in</span>
          {updatable && <span className="pg-chip amber">Update {builtin.version}</span>}
        </div>
        <div className="pg-text">{builtin.role}</div>
        <div className="pg-perms">Built-in · v{builtin.version} · always installed · can’t be uninstalled</div>
      </div>
      <div className="pg-inst-actions">
        {updatable && (
          <button type="button" className="btn secondary small" onClick={() => onUpdate(builtin.id)}>
            <Icon name="download" size={12} /> Update
          </button>
        )}
        <button type="button" className="btn secondary small" disabled={!enabled} onClick={() => onOpenBuiltin(builtin.id)}>
          <Icon name="play" size={12} /> Open
        </button>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-label={builtin.name}
          className={'switch' + (enabled ? ' on' : '')}
          onClick={() => onToggle(builtin.id)}
        >
          <span />
        </button>
      </div>
    </div>
  );
}

/* ---------- stage ---------- */

export interface PluginsStageProps {
  state: PluginsState;
  /** Open repository: filters installed plugins and scopes project-only ones. */
  repoPath: string | null;
  repoName: string;
  catalog: PluginDefinition[];
  tab: PluginTab;
  detail: string | null;
  category: CategoryFilter;
  onTab: (tab: PluginTab) => void;
  onDetail: (id: string | null) => void;
  onCategory: (category: CategoryFilter) => void;
  onInstallRequest: (definition: PluginDefinition) => void;
  onUninstallRequest: (definition: PluginDefinition) => void;
  onToggle: (id: string) => void;
  onUpdate: (id: string) => void;
  onOpenPlugin: (id: string) => void;
  onOpenBuiltin: (id: BuiltinPluginId) => void;
  onAddLocal: () => void;
  onReloadLocal: (id: string) => void;
  onOpenFile: (path: string) => void;
  onScopeChange: (id: string, scope: PluginInstallScope) => void;
}

export function PluginsStage(props: PluginsStageProps) {
  const { state: rawState, repoPath, repoName, catalog, tab, detail, category, onTab, onDetail, onCategory, onInstallRequest, onUninstallRequest, onToggle, onUpdate, onOpenPlugin, onOpenBuiltin, onAddLocal, onReloadLocal, onScopeChange } = props;
  const [query, setQuery] = useState('');
  const availableInstalled = installedRecordsForRepo(rawState, repoPath)
    .map((record) => ({ ...record, enabled: repoPath === undefined ? record.enabled : pluginEnabledInRepo(record, repoPath) }));
  const state: PluginsState = { ...rawState, installed: availableInstalled };

  const localDefinitions = state.installed
    .filter((record) => record.source === 'local')
    .map((record) => record.manifest)
    .filter((def): def is PluginDefinition => Boolean(def));
  const definitions = [...catalog, ...localDefinitions];

  // Detail takes over the stage, whatever tab it was opened from.
  if (detail) {
    const builtin = builtinById(detail);
    if (builtin) {
      return (
        <main className="stage pg-stage" aria-label={builtin.name + ' plugin'}>
          <BuiltinDetail
            builtin={builtin}
            enabled={state.builtins[builtin.id] !== false}
            installedVersion={builtinVersion(state, builtin.id)}
            updatable={builtinUpdateAvailable(state, builtin)}
            onOpenBuiltin={onOpenBuiltin}
            onToggle={onToggle}
            onUpdate={onUpdate}
          />
        </main>
      );
    }
    const definition = definitions.find((def) => def.id === detail) ?? bundledById(detail);
    if (definition) {
      return (
        <main className="stage pg-stage" aria-label={definition.name + ' plugin'}>
          <PluginDetail
            definition={definition}
            state={state}
            record={installedRecord(state, definition.id)}
            repoPath={repoPath}
            repoName={repoName}
            onInstallRequest={onInstallRequest}
            onUninstallRequest={onUninstallRequest}
            onToggle={onToggle}
            onUpdate={onUpdate}
            onOpenPlugin={onOpenPlugin}
            onReloadLocal={onReloadLocal}
            onScopeChange={onScopeChange}
          />
        </main>
      );
    }
  }

  if (tab === 'installed') {
    const bundled = state.installed
      .filter((record) => record.source === 'bundled')
      .map((record) => installedDefinition(record))
      .filter((def): def is PluginDefinition => Boolean(def));
    const local = localDefinitions;
    const updatable = bundled.some((def) => updateAvailableFor(state, def));
    const builtinUpdatable = builtinUpdates(state);
    return (
      <main className="stage pg-stage" aria-label="Installed plugins">
        <div className="stage-scroll pg-scroll">
          <div className="stage-header">
            <div>
              <div className="pg-eyebrow"><span className="pg-dot blue" />Plugins &amp; marketplace</div>
              <h1>Installed</h1>
              <p className="stage-lede">
                Everything installed in Lantern. <b>Enabled</b> plugins appear in the rail; <b>disabled</b> plugins stay installed with their data but stay out of the rail; <b>uninstalling</b> removes a third-party plugin while its .lantern/ data stays in the repository. Built-in plugins can be disabled and updated with Lantern, never uninstalled.
              </p>
            </div>
            <div className="stage-tools">
              <button type="button" className="btn secondary small" onClick={() => onTab('discover')}>
                <Icon name="puzzle" size={13} /> Browse marketplace
              </button>
            </div>
          </div>
          <div className="pg-sec-row"><h2>From the marketplace</h2><span>{bundled.length} installed{updatable ? ' · update available' : ''}</span></div>
          {bundled.length ? (
            <div className="pg-inst-list">
              {bundled.map((def) => (
                <InstalledRow key={def.id} definition={def} state={state} repoName={repoName} onDetail={onDetail} onToggle={onToggle} onUninstallRequest={onUninstallRequest} onUpdate={onUpdate} onOpenPlugin={onOpenPlugin} onReloadLocal={onReloadLocal} />
              ))}
            </div>
          ) : (
            <div className="pg-empty">
              <Icon name="shield" size={16} />
              <div>
                <b>Nothing installed from the marketplace yet</b>
                Install a bundled plugin from the marketplace; it lands here and gets an icon in the rail once enabled.
                <div className="pg-btn-row"><button type="button" className="btn secondary small" onClick={() => onTab('discover')}>Browse marketplace</button></div>
              </div>
            </div>
          )}
          <div className="pg-sec-row"><h2>Local plugins</h2><span>{local.length} installed from a folder</span></div>
          {local.length ? (
            <div className="pg-inst-list">
              {local.map((def) => (
                <InstalledRow key={def.id} definition={def} state={state} repoName={repoName} onDetail={onDetail} onToggle={onToggle} onUninstallRequest={onUninstallRequest} onUpdate={onUpdate} onOpenPlugin={onOpenPlugin} onReloadLocal={onReloadLocal} />
              ))}
            </div>
          ) : (
            <div className="pg-empty">
              <Icon name="folder" size={16} />
              <div>
                <b>No local plugins installed</b>
                Add a plugin from a folder on this Mac. It stays unreviewed and installs like any other plugin.
                <div className="pg-btn-row"><button type="button" className="btn secondary small" onClick={onAddLocal}><Icon name="folderPlus" size={13} /> Add local plugin…</button></div>
              </div>
            </div>
          )}
          <div className="pg-sec-row">
            <h2>Built in</h2>
            <span>
              Can be disabled · not uninstalled · {BUILTIN_PLUGINS.length} surfaces
              {builtinUpdatable.length ? ' · ' + builtinUpdatable.length + ' update' + (builtinUpdatable.length === 1 ? '' : 's') + ' available' : ''}
            </span>
          </div>
          <div className="pg-inst-list">
            {BUILTIN_PLUGINS.map((builtin) => (
              <BuiltinRow
                key={builtin.id}
                builtin={builtin}
                enabled={state.builtins[builtin.id] !== false}
                updatable={builtinUpdateAvailable(state, builtin)}
                onDetail={onDetail}
                onToggle={onToggle}
                onUpdate={onUpdate}
                onOpenBuiltin={onOpenBuiltin}
              />
            ))}
          </div>
        </div>
      </main>
    );
  }

  if (tab === 'updates') {
    const updatable = state.installed
      .filter((record) => record.source === 'bundled')
      .map((record) => installedDefinition(record))
      .filter((def): def is PluginDefinition => Boolean(def) && updateAvailableFor(state, def as PluginDefinition)) as PluginDefinition[];
    const builtinPending = builtinUpdates(state);
    return (
      <main className="stage pg-stage" aria-label="Plugin updates">
        <div className="stage-scroll pg-scroll">
          <div className="stage-header">
            <div>
              <div className="pg-eyebrow"><span className="pg-dot blue" />Plugins &amp; marketplace</div>
              <h1>Updates</h1>
              <p className="stage-lede">New versions of bundled plugins you installed and of built-in surfaces shipping with Lantern. You choose when to update; nothing downloads on its own.</p>
            </div>
          </div>
          {updatable.length || builtinPending.length ? (
            <div className="pg-inst-list">
              {builtinPending.map((builtin) => {
                const installedVersion = builtinVersion(state, builtin.id);
                return (
                  <div className="pg-inst-row" key={builtin.id}>
                    <span className="pg-icon"><Icon name={builtin.icon} size={18} /></span>
                    <div className="pg-inst-main">
                      <div className="pg-inst-title">
                        <b>{builtin.name}</b>
                        <span className="pg-chip plain">Built-in</span>
                        <span className="pg-chip amber">{installedVersion} → {builtin.version}</span>
                      </div>
                      <div className="pg-text">{builtin.role}</div>
                      {builtin.releaseNote && <div className="pg-perms">{builtin.releaseNote}</div>}
                    </div>
                    <div className="pg-inst-actions">
                      <button type="button" className="btn primary small" onClick={() => onUpdate(builtin.id)}>
                        <Icon name="download" size={13} /> Update to {builtin.version}
                      </button>
                    </div>
                  </div>
                );
              })}
              {updatable.map((def) => {
                const record = installedRecord(state, def.id);
                return (
                  <div className="pg-inst-row" key={def.id}>
                    <span className="pg-icon"><Icon name={def.icon} size={18} /></span>
                    <div className="pg-inst-main">
                      <div className="pg-inst-title">
                        <b>{def.name}</b>
                        <span className="pg-chip amber">{record?.version ?? def.version} → {def.version}</span>
                      </div>
                      <div className="pg-text">{def.tagline}</div>
                    </div>
                    <div className="pg-inst-actions">
                      <button type="button" className="btn primary small" onClick={() => onUpdate(def.id)}>
                        <Icon name="download" size={13} /> Update to {def.version}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="pg-empty">
              <Icon name="check" size={16} />
              <div><b>You’re up to date</b>When an installed plugin or a built-in surface has a newer version, it appears here. Nothing updates on its own.</div>
            </div>
          )}
        </div>
      </main>
    );
  }

  if (tab === 'local') {
    return (
      <main className="stage pg-stage" aria-label="Local plugins">
        <div className="stage-scroll pg-scroll">
          <div className="stage-header">
            <div>
              <div className="pg-eyebrow"><span className="pg-dot blue" />Plugins &amp; marketplace</div>
              <h1>Local plugins</h1>
              <p className="stage-lede">Plugins installed from a folder on this Mac. Declarative plugins render the blocks in their <code>plugin.json</code>; plugins with a JavaScript entry run in the separate extension host process; plugins with a UI entry run their interface in a sandboxed surface. Nobody reviews them first.</p>
            </div>
            <div className="stage-tools">
              <button type="button" className="btn primary small" onClick={onAddLocal}><Icon name="folderPlus" size={13} /> Add local plugin</button>
            </div>
          </div>
          <div className="pg-callout">
            <Icon name="info" size={15} />
            <div><b>Local plugins are not reviewed.</b> Their manifest is validated in Lantern. Plugins without an entry render their declared blocks; plugins with a JavaScript entry run in a separate extension host process with read-only access to tracked repository files; plugins with a UI entry run their interface in a sandboxed surface with no network access. Nothing from a repository is ever loaded automatically.</div>
          </div>
          <div className="pg-sec-row"><h2>Installed from folders</h2><span>{localDefinitions.length} local</span></div>
          {localDefinitions.length ? (
            <div className="pg-inst-list">
              {localDefinitions.map((def) => (
                <InstalledRow key={def.id} definition={def} state={state} repoName={repoName} onDetail={onDetail} onToggle={onToggle} onUninstallRequest={onUninstallRequest} onUpdate={onUpdate} onOpenPlugin={onOpenPlugin} onReloadLocal={onReloadLocal} />
              ))}
            </div>
          ) : (
            <div className="pg-empty">
              <Icon name="folder" size={16} />
              <div>
                <b>No local plugins installed</b>
                Choose a folder with a <code>plugin.json</code> manifest. Nothing is copied and nothing from a repository is ever loaded automatically.
                <div className="pg-btn-row"><button type="button" className="btn secondary small" onClick={onAddLocal}><Icon name="folderPlus" size={13} /> Add local plugin…</button></div>
              </div>
            </div>
          )}
        </div>
      </main>
    );
  }

  // Discover
  const trimmed = query.trim().toLowerCase();
  const visible = catalog.filter(
    (def) =>
      (category === 'all' || def.category === category) &&
      (!trimmed || (def.name + ' ' + def.tagline + ' ' + def.author + ' ' + def.category).toLowerCase().includes(trimmed)),
  );
  const featured = visible[0] ?? null;
  const rest = visible.slice(1);
  const clearFilters = () => { setQuery(''); onCategory('all'); };
  return (
    <main className="stage pg-stage" aria-label="Plugins and marketplace">
      <div className="stage-scroll pg-scroll">
        <div className="stage-header">
          <div>
            <div className="pg-eyebrow"><span className="pg-dot blue" />Plugins &amp; marketplace <span className="pg-chip plain">Marketplace · coming soon</span></div>
            <h1>Discover plugins</h1>
            <p className="stage-lede">Extra surfaces that read your code map and explain it in Lantern’s native blocks. The online marketplace isn’t connected yet; the plugins below ship with Lantern and install the same way.</p>
          </div>
          <div className="stage-tools">
            <label className="pg-search">
              <Icon name="search" size={13} />
              <input
                type="search"
                placeholder="Search plugins"
                aria-label="Search plugins"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
          </div>
        </div>
        <div className="pg-cat-row">
          <button type="button" className={'pg-chip btnlike' + (category === 'all' ? ' on' : '')} onClick={() => onCategory('all')}>All</button>
          {PLUGIN_CATEGORIES.map((item) => (
            <button key={item} type="button" className={'pg-chip btnlike' + (category === item ? ' on' : '')} onClick={() => onCategory(item)}>{item}</button>
          ))}
        </div>
        {!visible.length ? (
          <div className="pg-empty">
            <Icon name="search" size={16} />
            <div>
              <b>No plugins match</b>
              Nothing in {category === 'all' ? 'the catalog' : category} matches “{query.trim() || 'these filters'}”.
              <div className="pg-btn-row"><button type="button" className="btn secondary small" onClick={clearFilters}>Clear filters</button></div>
            </div>
          </div>
        ) : (
          <>
            {featured && (
              <>
                <div className="pg-sec-row"><h2>Featured</h2><span>Bundled with Lantern</span></div>
                <article className="pg-featured">
                  <div className="pg-fv-main">
                    <div className="pg-fv-top">
                      <span className="pg-icon lg blue"><Icon name={featured.icon} size={22} /></span>
                      <div>
                        <div className="pg-name">{featured.name}</div>
                        <div className="pg-sub">{featured.category} · by {featured.author} · {statusLabel(pluginStatus(state, featured.id))}</div>
                      </div>
                    </div>
                    <p className="pg-fv-text">{featured.tagline} {featured.adds[0]?.text}</p>
                    <div className="pg-perms">{permissionSummary(featured)}</div>
                  </div>
                  <div className="pg-fv-side">
                    {pluginStatus(state, featured.id) !== 'not-installed' ? (
                      <StateChip enabled={pluginStatus(state, featured.id) === 'installed-enabled'} />
                    ) : (
                      <span className="pg-chip">Bundled</span>
                    )}
                    <div className="pg-btn-row">
                      <button type="button" className="btn secondary small" onClick={() => onDetail(featured.id)}>Details</button>
                      {pluginStatus(state, featured.id) === 'not-installed' && (
                        <button type="button" className="btn primary small" onClick={() => onInstallRequest(featured)}>
                          <Icon name="download" size={13} /> Install
                        </button>
                      )}
                      {pluginStatus(state, featured.id) === 'installed-enabled' && (
                        <button type="button" className="btn primary small" onClick={() => onOpenPlugin(featured.id)}>
                          <Icon name="play" size={12} /> Open
                        </button>
                      )}
                      {pluginStatus(state, featured.id) === 'installed-disabled' && (
                        <button type="button" className="btn primary small" onClick={() => onToggle(featured.id)}>
                          <Icon name="play" size={12} /> Enable
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              </>
            )}
            {rest.length > 0 && (
              <>
                <div className="pg-sec-row"><h2>{category === 'all' ? 'All plugins' : category}</h2><span>{visible.length} {visible.length === 1 ? 'plugin' : 'plugins'}</span></div>
                <div className="pg-grid">
                  {rest.map((def) => {
                    const status = pluginStatus(state, def.id);
                    return (
                      <article className="pg-card" key={def.id} onClick={() => onDetail(def.id)}>
                        <div className="pg-card-top">
                          <span className="pg-icon"><Icon name={def.icon} size={18} /></span>
                          <div className="pg-card-body">
                            <button type="button" className="pg-link-btn pg-name" onClick={(event) => { event.stopPropagation(); onDetail(def.id); }}>{def.name}</button>
                            <div className="pg-sub">by {def.author} · v{def.version}</div>
                          </div>
                          <span className="pg-chip plain">{def.category}</span>
                        </div>
                        <p className="pg-card-desc">{def.tagline}</p>
                        <div className="pg-card-foot">
                          <div className="pg-perms">{status === 'not-installed' ? permissionSummary(def) : statusLabel(status)}</div>
                          <div className="pg-btn-row">
                            {status === 'not-installed' && (
                              <button type="button" className="btn secondary small" onClick={(event) => { event.stopPropagation(); onInstallRequest(def); }}>
                                <Icon name="download" size={12} /> Install
                              </button>
                            )}
                            {status === 'installed-enabled' && (
                              <button type="button" className="btn secondary small" onClick={(event) => { event.stopPropagation(); onOpenPlugin(def.id); }}>
                                <Icon name="play" size={12} /> Open
                              </button>
                            )}
                            {status === 'installed-disabled' && (
                              <button type="button" className="btn secondary small" onClick={(event) => { event.stopPropagation(); onToggle(def.id); }}>
                                <Icon name="play" size={12} /> Enable
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </>
            )}
            <div className="pg-callout pg-catalog-note">
              <Icon name="info" size={15} />
              <div>
                <b>Marketplace · coming soon.</b> The online marketplace isn’t connected yet — {catalog.length === 1 ? 'Spec visualizer ships' : 'these plugins ship'} with Lantern for now and install{rest.length === 0 && catalog.length === 1 ? 's' : ''} like a marketplace plugin will. Local plugins can be added from a folder in <a className="pg-inline-link" href="#" onClick={(event) => { event.preventDefault(); onTab('local'); }}>Local plugins</a>.
              </div>
            </div>
          </>
        )}
      </div>
    </main>
  );
}

