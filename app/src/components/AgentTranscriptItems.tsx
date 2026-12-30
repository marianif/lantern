import { useMemo, useState } from 'react';
import type { AgentElicitationAction } from '../api/bridge';
import type { AgentItem, AgentQuestionItem, AgentSubagentItem, AgentSubagentState } from '../model/agent';
import { collectPendingPermissions, collectPendingQuestions } from '../model/agent';
import { groupAgentActivity } from '../model/agentActivity';
import { AgentActivityTrace } from './AgentActivityTrace';
import { AgentMarkdown } from './AgentMarkdown';
import { AgentQuestionCard } from './AgentQuestionCard';
import { CopyButton } from './CopyButton';
import { Icon } from './Icon';

export interface AgentTranscriptContext {
  providerName: string;
  repoPath: string;
  repoFiles: string[];
  onOpenFile: (path: string) => void;
  onAnswerQuestion: (requestId: string, action: AgentElicitationAction, content?: Record<string, unknown> | null) => Promise<void>;
}

function permissionLabel(toolKind: string): string {
  switch (toolKind) {
    case 'edit':
      return 'Write allowed';
    case 'execute':
    case 'shell':
    case 'terminal':
      return 'Shell allowed in Build';
    case 'fetch':
    case 'web':
    case 'webfetch':
      return 'Web access allowed in Build';
    case 'read':
    case 'search':
    case 'think':
      return 'Read allowed';
    default:
      return 'Permission allowed';
  }
}

function subagentStateLabel(state: AgentSubagentState): string {
  if (state === 'requires_action') return 'needs answer';
  return state;
}

function QuestionRecord({
  item,
  context,
  subagentLabel,
}: {
  item: AgentQuestionItem;
  context: AgentTranscriptContext;
  subagentLabel?: string | null;
}) {
  return (
    <AgentQuestionCard
      item={item}
      providerName={context.providerName}
      subagentLabel={subagentLabel ?? null}
      variant="record"
      onSubmit={context.onAnswerQuestion}
    />
  );
}

function SubagentCard({
  item,
  context,
  depth,
  subagentLabel,
}: {
  item: AgentSubagentItem;
  context: AgentTranscriptContext;
  depth: number;
  subagentLabel?: string | null;
}) {
  const [expanded, setExpanded] = useState(true);
  const pendingCount = useMemo(
    () => collectPendingQuestions(item.items, [item.title]).length + collectPendingPermissions(item.items, [item.title]).length,
    [item.items, item.title],
  );
  const label = subagentLabel ? subagentLabel + ' / ' + item.title : item.title;
  return (
    <div className={'agent-subagent-card state-' + item.state} data-subagent-id={item.subagentId} style={depth > 1 ? { marginLeft: Math.min(14, (depth - 1) * 7) } : undefined}>
      <button
        type="button"
        className="agent-subagent-head"
        aria-expanded={expanded}
        onClick={() => setExpanded((value) => !value)}
      >
        <span className="agent-subagent-chevron" aria-hidden="true"><Icon name="chevronDown" size={11} /></span>
        <span className="agent-subagent-main">
          <span className="agent-subagent-kicker">Subagent · {context.providerName}{item.depth > 1 ? ' · nested' : ''}</span>
          <span className="agent-subagent-title">{item.title}</span>
          {item.description && <span className="agent-subagent-description">{item.description}</span>}
        </span>
        <span className={'agent-subagent-state state-' + item.state}>
          {item.state === 'running' && <span className="spinner small" aria-hidden="true" />}
          {subagentStateLabel(item.state)}
        </span>
      </button>
      {expanded && (
        <div className="agent-subagent-body">
          {item.items.length > 0 ? (
            <div className="agent-subagent-items">
              <AgentTranscriptItems
                items={item.items}
                depth={depth + 1}
                context={context}
                subagentLabel={label}
                running={item.state === 'running' || item.state === 'requires_action'}
              />
            </div>
          ) : (
            <p className="agent-subagent-empty">{item.state === 'running' ? 'Working…' : 'No details reported.'}</p>
          )}
          {pendingCount > 0 && <p className="agent-subagent-waiting">Waiting for your answer below.</p>}
        </div>
      )}
    </div>
  );
}

export function AgentTranscriptItems({
  items,
  context,
  depth = 1,
  subagentLabel = null,
  running = false,
}: {
  items: AgentItem[];
  context: AgentTranscriptContext;
  depth?: number;
  subagentLabel?: string | null;
  running?: boolean;
}) {
  const entries = useMemo(() => groupAgentActivity(items), [items]);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const toggleGroup = (id: string) => setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  return (
    <>
      {entries.map((entry, index) => {
        if (entry.kind === 'activity') {
          return (
            <AgentActivityTrace
              key={entry.id}
              group={entry}
              repoPath={context.repoPath}
              open={Boolean(openGroups[entry.id])}
              live={running && index === entries.length - 1}
              onToggle={() => toggleGroup(entry.id)}
            />
          );
        }
        const item = entry.item;
        if (item.kind === 'user') {
          return (
            <div className={'agent-msg-user' + (item.command ? ' command' : '')} key={item.id}>
              {item.command && (
                <span className="agent-msg-command">
                  <Icon name="command" size={10} /> {context.providerName} command
                </span>
              )}
              {item.auto && (
                <span className="agent-msg-command">
                  <Icon name="sparkle" size={10} /> Visual review · automatic
                </span>
              )}
              <p>{item.text}</p>
              {item.contextLabel && <span className="agent-ctx-chip" title={item.contextLabel}>⌖ Context · {item.contextLabel}</span>}
              <div className="agent-msg-user-actions">
                <CopyButton text={item.text} label="Copy message" className="agent-msg-copy" />
              </div>
            </div>
          );
        }
        if (item.kind === 'assistant') {
          return (
            <div className="agent-msg-assistant" key={item.id}>
              <div className="agent-msg-who">
                <span className="dot blue" /> <b>{context.providerName}</b>
                {subagentLabel ? (
                  <>
                    <span>· subagent</span>
                    <span className="agent-subagent-who" title={subagentLabel}>{subagentLabel}</span>
                  </>
                ) : (
                  <span>· agent session</span>
                )}
                <CopyButton text={item.text} label="Copy message" className="agent-msg-copy" />
              </div>
              <AgentMarkdown text={item.text} repoFiles={context.repoFiles} onOpenFile={context.onOpenFile} />
              {item.streaming && <span className="agent-stream-cursor" aria-hidden="true" />}
            </div>
          );
        }
        if (item.kind === 'permission') {
          const status = item.status ?? (item.allowed ? 'allowed' : 'denied');
          const userPrompt = Boolean(item.requestId) || item.byUser === true;
          const waiting = status === 'pending';
          const title = waiting
            ? 'Waiting for your permission'
            : status === 'allowed'
              ? (userPrompt ? 'Allowed by you' : permissionLabel(item.toolKind))
              : status === 'cancelled'
                ? 'Permission request cancelled'
                : (userPrompt ? 'Denied by you' : 'Blocked by permission policy');
          const detail = waiting
            ? item.title + ' · Answer below.'
            : item.title + ' · ' + item.reason;
          const tone = status === 'allowed' ? 'allowed' : status === 'pending' ? 'pending' : status === 'cancelled' ? 'cancelled' : 'denied';
          const tag = status === 'allowed' ? 'allowed' : status === 'pending' ? 'waiting' : status === 'cancelled' ? 'cancelled' : 'denied';
          return (
            <div className={'agent-permission-row ' + tone} key={item.id} role="status" data-permission-status={status}>
              <span className="agent-permission-icon"><Icon name="shield" size={13} /></span>
              <span className="agent-permission-main">
                <b>{title}</b>
                <small>{detail}</small>
              </span>
              <span className={'agent-permission-tag ' + tone}>{tag}</span>
            </div>
          );
        }
        if (item.kind === 'question') {
          return <QuestionRecord key={item.id} item={item} context={context} subagentLabel={subagentLabel} />;
        }
        if (item.kind === 'subagent') {
          return <SubagentCard key={item.id} item={item} context={context} depth={Math.min(depth, item.depth)} subagentLabel={subagentLabel} />;
        }
        return (
          <div className={'agent-notice ' + item.tone} key={item.id} role={item.tone === 'error' ? 'alert' : 'status'}>
            {item.text}
          </div>
        );
      })}
    </>
  );
}
