import { useState } from 'react';
import { isTauriRuntime, pickPluginFolder, readLocalPluginManifest } from '../api/bridge';
import { errorMessage } from '../model/state';
import { parseLocalPluginManifest, type PluginDefinition, type PluginInstallScope } from '../model/plugins';
import { Icon } from './Icon';

export function PluginInstallModal({
  definition,
  repoPath,
  repoName,
  onCancel,
  onConfirm,
}: {
  definition: PluginDefinition;
  repoPath: string | null;
  repoName: string;
  onCancel: () => void;
  onConfirm: (scope: PluginInstallScope) => void;
}) {
  const hasNetwork = definition.permissions.network.length > 0;
  const [scope, setScope] = useState<PluginInstallScope>(repoPath ? 'project' : 'global');
  return (
    <div className="scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className="pg-modal" role="dialog" aria-modal="true" aria-labelledby="pg-install-title">
        <div className="pg-modal-head">
          <h2 id="pg-install-title">Install {definition.name}?</h2>
          <button type="button" className="pg-ibtn" aria-label="Close" onClick={onCancel}><Icon name="x" size={15} /></button>
        </div>
        <div className="pg-modal-body">
          <div className="pg-modal-id">
            <span className="pg-icon lg"><Icon name={definition.icon} size={22} /></span>
            <div>
              <div className="pg-name">{definition.name}</div>
              <div className="pg-sub">{definition.category} · by {definition.author} · v{definition.version}</div>
            </div>
          </div>
          <p className="pg-text">{definition.tagline}</p>
          <div className="pg-modal-label">It will be able to</div>
          <div className="pg-perm-list">
            {definition.permissions.repository && (
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="files" size={15} /></span>
                <div><b>Reads repository data</b><span>The snapshot, code map, reading and syllabus Lantern already holds. Read-only.</span></div>
              </div>
            )}
            {definition.permissions.storage && (
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="folder" size={15} /></span>
                <div><b>Keeps plugin data</b><span>Declared by the manifest. Plugin data lives inside the open repository in .lantern/plugin-data/.</span></div>
              </div>
            )}
            {definition.capabilities?.github && (
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="play" size={15} /></span>
                <div><b>Uses GitHub</b><span>Reads pull requests, issues, branches, runs, schedules and logs for the open repository, and can dispatch, re-run or cancel workflows through your gh CLI sign-in.</span></div>
              </div>
            )}
            {hasNetwork ? (
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="download" size={15} /></span>
                <div><b>Uses the network</b><span>Only to {definition.permissions.network.join(', ')}, as declared in the manifest.</span></div>
              </div>
            ) : (
              <div className="pg-perm">
                <span className="pg-perm-ic"><Icon name="ban" size={15} /></span>
                <div><b>No network access</b><span>It runs entirely on this Mac.</span></div>
              </div>
            )}
          </div>
          <div className="pg-modal-label">Install for</div>
          <div className="pg-scope-options" role="radiogroup" aria-label="Install scope">
            <label className={'pg-scope-option' + (scope === 'project' ? ' selected' : '')}>
              <input type="radio" name="pg-install-scope" value="project" checked={scope === 'project'} disabled={!repoPath} onChange={() => setScope('project')} />
              <span>
                <b>Only this project</b>
                <small>{repoPath ? 'Available only while ' + repoName + ' is open. Plugin data lives in ' + repoName + '/.lantern/.' : 'Open a repository to install for one project.'}</small>
              </span>
            </label>
            <label className={'pg-scope-option' + (scope === 'global' ? ' selected' : '')}>
              <input type="radio" name="pg-install-scope" value="global" checked={scope === 'global'} onChange={() => setScope('global')} />
              <span>
                <b>Every project (global)</b>
                <small>Available in every repository you open. Artifacts and plugin data still live in each repository’s .lantern/ folder.</small>
              </span>
            </label>
          </div>
          <p className="pg-fine">
            Installing adds it to your library — you can disable, move or uninstall it at any time. It cannot edit repository files outside .lantern/ or run arbitrary commands.
          </p>
        </div>
        <div className="pg-modal-foot">
          <button type="button" className="btn secondary small" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn primary small" onClick={() => onConfirm(scope)}><Icon name="download" size={14} /> Install plugin</button>
        </div>
      </div>
    </div>
  );
}

export function PluginUninstallModal({ definition, version, onCancel, onConfirm }: { definition: PluginDefinition; version: string; onCancel: () => void; onConfirm: () => void }) {
  const local = definition.source === 'local';
  return (
    <div className="scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className="pg-modal" role="dialog" aria-modal="true" aria-labelledby="pg-uninstall-title">
        <div className="pg-modal-head">
          <h2 id="pg-uninstall-title">Uninstall {definition.name}?</h2>
          <button type="button" className="pg-ibtn" aria-label="Close" onClick={onCancel}><Icon name="x" size={15} /></button>
        </div>
        <div className="pg-modal-body">
          <div className="pg-modal-id">
            <span className="pg-icon lg"><Icon name={definition.icon} size={22} /></span>
            <div>
              <div className="pg-name">{definition.name}</div>
              <div className="pg-sub">{local ? 'Local folder' : 'Bundled with Lantern'} · v{version}</div>
            </div>
          </div>
          <p className="pg-text">
            Uninstalling removes it from your library and from the rail. {local ? 'The folder on disk is left where it is; you can add it again later.' : 'You can install it again from the marketplace.'} Files in the repository are never touched; plugin data in .lantern/ stays there.
          </p>
          <p className="pg-fine">
            If you only want to hide it for now, switch it off instead: a disabled plugin stays installed with its data.
          </p>
        </div>
        <div className="pg-modal-foot">
          <button type="button" className="btn secondary small" onClick={onCancel}>Cancel</button>
          <button type="button" className="btn pg-danger small" onClick={onConfirm}><Icon name="trash" size={13} /> Uninstall plugin</button>
        </div>
      </div>
    </div>
  );
}

export function AddLocalPluginModal({
  repoPath,
  repoName,
  onCancel,
  onAdded,
}: {
  repoPath: string | null;
  repoName: string;
  onCancel: () => void;
  onAdded: (definition: PluginDefinition, path: string, scope: PluginInstallScope) => void;
}) {
  const [path, setPath] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [scope, setScope] = useState<PluginInstallScope>(repoPath ? 'project' : 'global');
  const desktop = isTauriRuntime();

  const choose = async () => {
    try {
      const chosen = await pickPluginFolder();
      if (chosen) {
        setPath(chosen);
        setError(null);
      }
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const confirm = async () => {
    const raw = path.trim();
    if (!raw) {
      setError('Enter a folder path or choose a folder.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const text = await readLocalPluginManifest(raw);
      const parsed = parseLocalPluginManifest(text);
      if (!parsed.plugin) {
        setError(parsed.error ?? 'The manifest is not valid.');
        return;
      }
      onAdded(parsed.plugin, raw.replace(/\/+$/, ''), scope);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="scrim" onMouseDown={(event) => { if (event.target === event.currentTarget) onCancel(); }}>
      <div className="pg-modal" role="dialog" aria-modal="true" aria-labelledby="pg-addlocal-title">
        <div className="pg-modal-head">
          <h2 id="pg-addlocal-title">Add a local plugin</h2>
          <button type="button" className="pg-ibtn" aria-label="Close" onClick={onCancel}><Icon name="x" size={15} /></button>
        </div>
        <div className="pg-modal-body">
          <p className="pg-text">
            Choose a folder with a <code>plugin.json</code> manifest. Lantern validates the manifest and adds the plugin to the rail; no files are copied. If the manifest names a JavaScript entry, its code runs in the separate extension host process. If it names a UI entry, its interface runs in a sandboxed surface with no network access. If it lists skill files, Lantern injects them only into that plugin's Agent chat.
          </p>
          <div className="pg-modal-label">Folder</div>
          <div className="pg-field-row">
            <label className="pg-field">
              <Icon name="folder" size={14} />
              <input
                id="plugin-folder-path"
                type="text"
                value={path}
                onChange={(event) => { setPath(event.target.value); if (error) setError(null); }}
                placeholder="~/Developer/my-plugin"
                spellCheck={false}
                aria-label="Plugin folder path"
                disabled={busy}
              />
            </label>
            {desktop && (
              <button type="button" className="btn secondary small" onClick={() => void choose()} disabled={busy}>Choose folder…</button>
            )}
          </div>
          {error && <div className="pg-modal-error" role="alert">{error}</div>}
          <div className="pg-modal-label">Install for</div>
          <div className="pg-scope-options" role="radiogroup" aria-label="Install scope">
            <label className={'pg-scope-option' + (scope === 'project' ? ' selected' : '')}>
              <input type="radio" name="pg-local-scope" value="project" checked={scope === 'project'} disabled={!repoPath} onChange={() => setScope('project')} />
              <span>
                <b>Only this project</b>
                <small>{repoPath ? 'Available only while ' + repoName + ' is open. Plugin data lives in ' + repoName + '/.lantern/.' : 'Open a repository to install for one project.'}</small>
              </span>
            </label>
            <label className={'pg-scope-option' + (scope === 'global' ? ' selected' : '')}>
              <input type="radio" name="pg-local-scope" value="global" checked={scope === 'global'} onChange={() => setScope('global')} />
              <span>
                <b>Every project (global)</b>
                <small>Available in every repository you open. Artifacts and plugin data still live in each repository’s .lantern/ folder.</small>
              </span>
            </label>
          </div>
          <div className="pg-callout">
            <Icon name="info" size={15} />
            <div><b>Local plugins are not reviewed.</b> Declared blocks are rendered natively; a JavaScript entry runs in the extension host with read-only access to tracked repository files; a UI entry runs in a sandboxed surface with no network access. A UI plugin can also declare plugin storage and a repository workspace (kept in .lantern/&lt;pluginId&gt;/ inside the open repository), a GitHub capability that reads pull requests, issues, branches, runs and workflows in the open repository and can dispatch, re-run or cancel workflows through your gh CLI sign-in, and skill files that Lantern injects into its own Agent chat only. Only add folders you trust; nothing from a repository is ever loaded automatically.</div>
          </div>
        </div>
        <div className="pg-modal-foot">
          <button type="button" className="btn secondary small" onClick={onCancel} disabled={busy}>Cancel</button>
          <button type="button" className="btn primary small" onClick={() => void confirm()} disabled={busy}>
            <Icon name="folderPlus" size={14} /> {busy ? 'Reading manifest…' : 'Add plugin'}
          </button>
        </div>
      </div>
    </div>
  );
}
