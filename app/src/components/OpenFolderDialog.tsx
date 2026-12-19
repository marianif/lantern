import { useState, type FormEvent } from 'react';
import { Icon } from './Icon';

export function OpenFolderDialog({
  onOpen,
  onClose,
}: {
  onOpen: (path: string) => void;
  onClose: () => void;
}) {
  const [pathValue, setPathValue] = useState('~/Developer/storyroom');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const clean = pathValue.trim();
    if (clean) onOpen(clean);
  };

  return (
    <div
      className="scrim folder-scrim"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <form className="folder-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="folder-dialog-title">
        <div className="fd-head">
          <h2 id="folder-dialog-title">Open local folder</h2>
          <button type="button" className="st-close" onClick={onClose} aria-label="Close" title="Close">
            <Icon name="x" size={15} />
          </button>
        </div>
        <div className="fd-body">
          <p>
            The desktop app uses the native folder picker. In this browser preview, enter the path of a local
            repository on this Mac.
          </p>
          <label htmlFor="folder-path">Repository path</label>
          <input
            id="folder-path"
            type="text"
            value={pathValue}
            onChange={(event) => setPathValue(event.target.value)}
            onFocus={(event) => event.currentTarget.select()}
            placeholder="~/Developer/storyroom"
            spellCheck={false}
            autoFocus
          />
          <small>Read-only: Lantern only reads files and the local Trail code map.</small>
        </div>
        <div className="fd-foot">
          <button type="button" className="btn secondary small" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn primary small" disabled={!pathValue.trim()}>
            <Icon name="folder" size={13} />
            Open repository
          </button>
        </div>
      </form>
    </div>
  );
}
