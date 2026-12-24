import { useEffect, useState } from 'react';
import {
  isTauriRuntime,
  pickWorkspaceFolder,
  pluginStorageClear,
  pluginStorageList,
  pluginWorkspaceGrant,
  pluginWorkspaceInfo,
  pluginWorkspaceRevoke,
  type PluginWorkspaceInfo,
} from '../api/bridge';
import { errorMessage } from '../model/state';
import type { PluginDefinition } from '../model/plugins';
import { Icon } from './Icon';

/** Detail card for local plugin storage and workspace-folder grants. */
export function PluginAccessCard({ definition }: { definition: PluginDefinition }) {
  const capabilities = definition.capabilities;
  const hasStorage = Boolean(capabilities?.storage);
  const hasWorkspace = Boolean(capabilities?.workspace.read);
  const hasAgent = Boolean(capabilities?.agent);
  const [info, setInfo] = useState<PluginWorkspaceInfo | null>(null);
  const [keys, setKeys] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      hasWorkspace ? pluginWorkspaceInfo(definition.id) : Promise.resolve(null),
      hasStorage ? pluginStorageList(definition.id) : Promise.resolve([] as string[]),
    ])
      .then(([workspace, storedKeys]) => {
        if (cancelled) return;
        setInfo(workspace);
        setKeys(storedKeys);
      })
      .catch((reason) => { if (!cancelled) setError(errorMessage(reason)); });
    return () => { cancelled = true; };
  }, [definition.id, hasStorage, hasWorkspace]);

  const chooseFolder = async (): Promise<string | null> => {
    if (isTauriRuntime()) return pickWorkspaceFolder('Choose a folder for ' + definition.name);
    const answer = window.prompt('Folder path to share with ' + definition.name + ' (browser preview)');
    return answer && answer.trim() ? answer.trim() : null;
  };

  const grant = async () => {
    setBusy('grant');
    setError(null);
    try {
      const chosen = await chooseFolder();
      if (!chosen) return;
      const updated = await pluginWorkspaceGrant(definition.id, chosen, Boolean(capabilities?.workspace.write));
      setInfo(updated);
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(null);
    }
  };

  const revoke = async () => {
    setBusy('revoke');
    setError(null);
    try {
      setInfo(await pluginWorkspaceRevoke(definition.id));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(null);
    }
  };

  const clearStorage = async () => {
    setBusy('clear');
    setError(null);
    try {
      await pluginStorageClear(definition.id);
      setKeys(await pluginStorageList(definition.id));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(null);
    }
  };

  if (!hasStorage && !hasWorkspace && !hasAgent) return null;
  return (
    <div className="pg-side-card pg-access-card">
      <h3>Plugin access</h3>
      {hasStorage && (
        <div className="pg-access-row">
          <div>
            <b>Plugin data</b>
            <span>{keys === null ? 'Loading…' : keys.length ? keys.length + (keys.length === 1 ? ' key stored' : ' keys stored') + ' · up to 1 MB' : 'No stored data · up to 1 MB'}</span>
          </div>
          <button type="button" className="btn secondary small" disabled={busy !== null || keys !== null && keys.length === 0} onClick={() => void clearStorage()}>
            Clear data
          </button>
        </div>
      )}
      {hasWorkspace && (
        <div className="pg-access-row">
          <div className="pg-access-grow">
            <b>Workspace folder</b>
            {info?.granted ? (
              <>
                <span className="pg-access-name">{info.name}{info.write ? ' · Read & write' : ' · Read only'}</span>
                <span className="pg-mono pg-access-path" title={info.path ?? undefined}>{info.path}</span>
                {capabilities?.workspace.agentFolder && (
                  <span className="pg-access-name">Agent writes only in <code>{capabilities.workspace.agentFolder}/</code></span>
                )}
              </>
            ) : info?.missing ? (
              <>
                <span className="pg-access-name">Folder not available</span>
                <span className="pg-mono pg-access-path">{info.path}</span>
              </>
            ) : (
              <span>No folder shared</span>
            )}
          </div>
          <div className="pg-access-actions">
            {info?.granted || info?.missing ? (
              <button type="button" className="btn secondary small" disabled={busy !== null} onClick={() => void revoke()}>
                Revoke
              </button>
            ) : (
              <button type="button" className="btn secondary small" disabled={busy !== null} onClick={() => void grant()}>
                <Icon name="folder" size={12} /> Grant folder…
              </button>
            )}
            {info?.granted && (
              <button type="button" className="btn secondary small" disabled={busy !== null} onClick={() => void grant()}>
                Change…
              </button>
            )}
          </div>
        </div>
      )}
      {hasAgent && (
        <div className="pg-access-row">
          <div>
            <b>Agent context</b>
            <span>Can attach selected context to the native Agent composer; it cannot send the message for you.</span>
          </div>
        </div>
      )}
      {error && <div className="pg-access-error" role="alert">{error}</div>}
    </div>
  );
}
