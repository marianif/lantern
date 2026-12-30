import { useEffect, useRef, useState } from 'react';
import type { AgentPermissionDecision } from '../api/bridge';
import type { AgentPermissionItem } from '../model/agent';
import { errorMessage } from '../model/state';
import { Icon } from './Icon';

export interface AgentPermissionCardProps {
  item: AgentPermissionItem;
  providerName: string;
  subagentLabel?: string | null;
  busy?: boolean;
  onSubmit: (requestId: string, decision: AgentPermissionDecision) => Promise<void>;
}

function promptPaths(item: AgentPermissionItem): string[] {
  if (item.promptKind === 'read') return item.folders?.length ? item.folders : item.targets ?? [];
  return item.targets?.length ? item.targets : item.folders ?? [];
}

export function AgentPermissionCard({
  item,
  providerName,
  subagentLabel = null,
  busy = false,
  onSubmit,
}: AgentPermissionCardProps) {
  const [pendingDecision, setPendingDecision] = useState<AgentPermissionDecision | null>(null);
  const [error, setError] = useState<string | null>(null);
  const firstButtonRef = useRef<HTMLButtonElement | null>(null);
  const requestId = item.requestId ?? null;
  const promptKind = item.promptKind ?? 'other';
  const active = busy || pendingDecision !== null;
  const paths = promptPaths(item);

  useEffect(() => {
    setPendingDecision(null);
    setError(null);
  }, [requestId]);

  useEffect(() => {
    const raf = requestAnimationFrame(() => firstButtonRef.current?.focus());
    return () => cancelAnimationFrame(raf);
  }, [requestId]);

  const respond = async (decision: AgentPermissionDecision) => {
    if (!requestId || active) return;
    setError(null);
    setPendingDecision(decision);
    try {
      await onSubmit(requestId, decision);
    } catch (caught) {
      setError(errorMessage(caught));
      setPendingDecision(null);
    }
  };

  const heading = promptKind === 'read'
    ? 'Read a folder outside this chat?'
    : promptKind === 'plan_edit'
      ? 'Allow this edit and switch to Build?'
      : 'Allow this action?';
  const copy = promptKind === 'read'
    ? 'This chat can only read inside its own scope. Allowing opens the folder below for this chat; always allowing also keeps it readable in future chats.'
    : promptKind === 'plan_edit'
      ? 'This chat is in Plan (read-only). Allowing switches it to Build and runs this edit inside the chat’s workspace; later edits there won’t ask. Denying keeps Plan.'
      : 'The agent asked for a permission Lantern does not grant on its own. Nothing runs until you decide.';

  return (
    <div className="agent-permission-dock-card">
      <div className="apd-card">
        <div className="apd-head">
          <span className="apd-kicker">Permission · {providerName}{subagentLabel ? ' · ' + subagentLabel : ''}</span>
          <span className="apd-badge">Needs your decision</span>
        </div>
        <div className="apd-title">{heading}</div>
        <p className="apd-copy">{copy}</p>
        <div className="apd-tool"><Icon name="shield" size={12} /> <span>{item.title}</span></div>
        {paths.length > 0 && (
          <ul className="apd-paths" aria-label={promptKind === 'read' ? 'Folders requested' : 'Files requested'}>
            {paths.map((path) => (
              <li key={path}><code>{path}</code></li>
            ))}
          </ul>
        )}
        {error && <div className="apd-error" role="alert">{error}</div>}
      </div>
      <div className="apd-foot">
        <button
          type="button"
          ref={firstButtonRef}
          className="btn ghost small"
          onClick={() => void respond('deny')}
          disabled={active}
        >
          {pendingDecision === 'deny' ? 'Denying…' : 'Deny'}
        </button>
        <div className="apd-actions">
          {promptKind === 'read' && (
            <>
              <button
                type="button"
                className="btn secondary small"
                onClick={() => void respond('allow_once')}
                disabled={active}
              >
                {pendingDecision === 'allow_once' ? 'Allowing…' : 'Allow once'}
              </button>
              <button
                type="button"
                className="btn primary small"
                onClick={() => void respond('allow_always')}
                disabled={active}
              >
                {pendingDecision === 'allow_always' ? 'Allowing…' : 'Always allow this folder'}
              </button>
            </>
          )}
          {promptKind === 'plan_edit' && (
            <button
              type="button"
              className="btn primary small"
              onClick={() => void respond('allow_once')}
              disabled={active}
            >
              {pendingDecision === 'allow_once' ? 'Switching to Build…' : 'Allow and switch to Build'}
            </button>
          )}
          {(promptKind === 'other' || !requestId) && (
            <button
              type="button"
              className="btn primary small"
              onClick={() => void respond('allow_once')}
              disabled={active || !requestId}
            >
              {pendingDecision === 'allow_once' ? 'Allowing…' : 'Allow once'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
