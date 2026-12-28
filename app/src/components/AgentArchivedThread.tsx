import { useEffect, useState } from 'react';
import { agentHistoryGet } from '../api/bridge';
import { normalizeAgentThread, type AgentItem } from '../model/agent';
import { errorMessage } from '../model/state';
import { threadDisplayTitle, type AgentWorkspaceThread } from '../model/agentWorkspace';
import { AgentTranscriptItems } from './AgentTranscriptItems';
import { Icon } from './Icon';

export interface AgentArchivedThreadProps {
  thread: AgentWorkspaceThread;
  titles: Record<string, string>;
  scopeKey: string | null;
  providerName: string;
  repoFiles: string[];
  onOpenFile: (path: string) => void;
}

/** Read-only transcript for an archived thread; the live AgentPanel is not mounted, so no ACP session or composer is started. */
export function AgentArchivedThread({ thread, titles, scopeKey, providerName, repoFiles, onOpenFile }: AgentArchivedThreadProps) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading');
  const [items, setItems] = useState<AgentItem[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    setLoadError(null);
    setItems([]);
    void agentHistoryGet(thread.folder, scopeKey, thread.conversationId)
      .then((raw) => {
        if (cancelled) return;
        if (!raw) {
          setStatus('error');
          setLoadError('This archived conversation is no longer in local history.');
          return;
        }
        const stored = normalizeAgentThread(raw, thread.folder, null);
        if (stored.items.length === 0) {
          setStatus('empty');
          return;
        }
        setItems(stored.items);
        setStatus('ready');
      })
      .catch((error) => {
        if (cancelled) return;
        setStatus('error');
        setLoadError(errorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [thread.id, thread.folder, thread.conversationId, scopeKey]);

  const title = threadDisplayTitle(thread, titles);
  return (
    <aside className="inspector agent-panel agent-archived" aria-label="Archived thread">
      <header className="agent-thread-head agent-archived-head">
        <div className="agent-thread-head-main">
          <h1 title={title}>{title}</h1>
          <div className="agent-thread-sub">
            <span className="agent-thread-folder"><Icon name="folder" size={11} /> {thread.folderName}</span>
            <span className="sep">/</span>
            <span className="agent-archived-tag"><Icon name="archive" size={11} /> Archived</span>
          </div>
        </div>
      </header>
      <div className="agent-transcript agent-archived-transcript scroll" role="log" aria-label="Archived conversation">
        {status === 'loading' && (
          <div className="agent-loading-row" role="status"><span className="spinner small" aria-hidden="true" /><span>Loading archived transcript…</span></div>
        )}
        {status === 'error' && (
          <div className="agent-session-error" role="alert"><div><b>Archived transcript unavailable</b><p>{loadError}</p></div></div>
        )}
        {status === 'empty' && (
          <div className="agent-empty">
            <span className="agent-off-icon"><Icon name="archive" size={19} /></span>
            <b>No saved transcript</b>
            <p>This archived thread has no stored messages to show.</p>
          </div>
        )}
        {status === 'ready' && (
          <AgentTranscriptItems
            items={items}
            context={{
              providerName,
              repoPath: thread.folder,
              repoFiles,
              onOpenFile,
              onAnswerQuestion: async () => undefined,
            }}
            running={false}
          />
        )}
        {status !== 'loading' && status !== 'error' && (
          <div className="agent-archived-note"><Icon name="info" size={13} /> Archived study · kept for reference.</div>
        )}
      </div>
      <div className="agent-composer agent-archived-composer">
        <div className="agent-archived-lock" aria-disabled="true"><Icon name="lock" size={13} /> This thread is archived — restore it to continue</div>
        <p className="agent-hint"><b>{providerName} ACP</b> · archived thread · read-only · restore from ⋯ to continue</p>
      </div>
    </aside>
  );
}
