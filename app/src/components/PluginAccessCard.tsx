import { useEffect, useState } from 'react';
import {
  pluginStorageClear,
  pluginStorageList,
  pluginWorkspaceInfo,
  type PluginWorkspaceInfo,
} from '../api/bridge';
import { errorMessage } from '../model/state';
import type { PluginDefinition } from '../model/plugins';

/** Detail card for local plugin storage and the repository-scoped workspace. */
export function PluginAccessCard({ definition, repoPath }: { definition: PluginDefinition; repoPath: string | null }) {
  const capabilities = definition.capabilities;
  const hasStorage = Boolean(capabilities?.storage);
  const hasWorkspace = Boolean(capabilities?.workspace.read);
  const hasAgent = Boolean(capabilities?.agent);
  const hasGithub = Boolean(capabilities?.github);
  const [info, setInfo] = useState<PluginWorkspaceInfo | null>(null);
  const [keys, setKeys] = useState<string[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    if (!repoPath) {
      setInfo(null);
      setKeys(hasStorage ? [] : null);
      return;
    }
    void Promise.all([
      hasWorkspace ? pluginWorkspaceInfo(definition.id, repoPath) : Promise.resolve(null),
      hasStorage ? pluginStorageList(definition.id, repoPath) : Promise.resolve([] as string[]),
    ])
      .then(([workspace, storedKeys]) => {
        if (cancelled) return;
        setInfo(workspace);
        setKeys(storedKeys);
      })
      .catch((reason) => { if (!cancelled) setError(errorMessage(reason)); });
    return () => { cancelled = true; };
  }, [definition.id, hasStorage, hasWorkspace, repoPath]);

  const clearStorage = async () => {
    if (!repoPath) return;
    setBusy('clear');
    setError(null);
    try {
      await pluginStorageClear(definition.id, repoPath);
      setKeys(await pluginStorageList(definition.id, repoPath));
    } catch (reason) {
      setError(errorMessage(reason));
    } finally {
      setBusy(null);
    }
  };

  if (!hasStorage && !hasWorkspace && !hasAgent && !hasGithub) return null;
  return (
    <div className="pg-side-card pg-access-card">
      <h3>Plugin access</h3>
      {hasStorage && (
        <div className="pg-access-row">
          <div>
            <b>Plugin data</b>
            <span>
              {keys === null
                ? 'Loading…'
                : keys.length
                  ? keys.length + (keys.length === 1 ? ' key stored' : ' keys stored') + ' · up to 1 MB'
                  : 'No stored data · up to 1 MB'}
              {repoPath ? ' · in this repository (.lantern/plugin-data/)' : ' · open a repository'}
            </span>
          </div>
          <button type="button" className="btn secondary small" disabled={busy !== null || !repoPath || (keys !== null && keys.length === 0)} onClick={() => void clearStorage()}>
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
                <span className="pg-access-name">Repository workspace · {info.write ? 'Read & write' : 'Read only'}</span>
                <span className="pg-mono pg-access-path" title={info.path ?? undefined}>{info.path}</span>
                <span className="pg-access-agent-note">Lives inside the open repository in <code>.lantern/{definition.id}/</code>; scoped per project.</span>
                {capabilities?.workspace.agentFolder && (
                  <span className="pg-access-name">Agent writes only in <code>{capabilities.workspace.agentFolder}/</code></span>
                )}
              </>
            ) : !repoPath ? (
              <span>Open a repository to use this workspace.</span>
            ) : (
              <span>Resolving the repository workspace…</span>
            )}
          </div>
        </div>
      )}
      {hasGithub && (
        <div className="pg-access-row">
          <div>
            <b>GitHub Actions</b>
            <span>Runs, schedules and logs for the open repository, plus dispatch, re-run and cancel through your gh CLI sign-in — confirmed in the plugin before anything changes on GitHub.</span>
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
