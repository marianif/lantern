import { useEffect, useState, type FormEvent } from 'react';
import { Icon } from './Icon';

export interface AgentFolderDialogProps {
  initialPath: string;
  onSubmit: (path: string) => Promise<string | null>;
  onClose: () => void;
}

/** Browser-preview fallback for the native working-folder picker (dev bridge and web preview have no native dialog). */
export function AgentFolderDialog({ initialPath, onSubmit, onClose }: AgentFolderDialogProps) {
  const [pathValue, setPathValue] = useState(initialPath);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const clean = pathValue.trim();
    if (!clean || busy) return;
    setBusy(true);
    setError(null);
    const message = await onSubmit(clean);
    if (message) {
      setError(message);
      setBusy(false);
    }
  };

  return (
    <div
      className="scrim folder-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <form className="folder-dialog" onSubmit={(event) => void submit(event)} role="dialog" aria-modal="true" aria-labelledby="agent-folder-dialog-title">
        <div className="fd-head">
          <h2 id="agent-folder-dialog-title">Choose a working folder</h2>
          <button type="button" className="st-close" onClick={onClose} aria-label="Close" title="Close" disabled={busy}>
            <Icon name="x" size={15} />
          </button>
        </div>
        <div className="fd-body">
          <p>
            The desktop app uses the native folder picker. In this browser preview, enter the path of a local folder the
            Agent should work in.
          </p>
          <label htmlFor="agent-folder-path">Folder path</label>
          <input
            id="agent-folder-path"
            type="text"
            value={pathValue}
            onChange={(event) => setPathValue(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            placeholder="/Users/you/notes"
            spellCheck={false}
            autoComplete="off"
            autoFocus
            disabled={busy}
          />
          <small>Threads started here read and write only inside this folder; the workbench repository stays unchanged.</small>
          {error && <p className="folder-dialog-error" role="alert">{error}</p>}
        </div>
        <div className="fd-foot">
          <button type="button" className="btn secondary small" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="btn primary small" disabled={!pathValue.trim() || busy}>
            {busy ? <span className="spinner small" aria-hidden="true" /> : <Icon name="folder" size={13} />}
            {busy ? 'Checking…' : 'Use folder'}
          </button>
        </div>
      </form>
    </div>
  );
}
