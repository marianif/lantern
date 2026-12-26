import { useId, type ReactNode } from 'react';
import type { AgentToolItem } from '../model/agent';
import {
  activityLiveLabel,
  activityToolBucket,
  type AgentActivityBucket,
  type AgentActivityGroup,
  type AgentActivityStep,
} from '../model/agentActivity';
import { Icon } from './Icon';

const TOOL_LABELS: Record<AgentActivityBucket, string> = {
  command: 'Execute',
  read: 'Read',
  edit: 'Edit',
  search: 'Search',
  web: 'Fetch',
  other: 'Tool',
};

function displayPath(path: string, repoPath: string): string {
  if (repoPath && path.startsWith(repoPath + '/')) return path.slice(repoPath.length + 1);
  return path;
}

function toolDetail(tool: AgentToolItem, repoPath: string): string {
  if (activityToolBucket(tool.toolKind) === 'command' && tool.command) return 'shell [command=' + tool.command + ']';
  if (tool.path) return displayPath(tool.path, repoPath);
  return tool.title || tool.toolKind;
}

function toolMeta(tool: AgentToolItem): string | null {
  if (typeof tool.outputLines !== 'number' || !Number.isFinite(tool.outputLines)) return null;
  const lines = Math.max(0, Math.floor(tool.outputLines));
  const command = activityToolBucket(tool.toolKind) === 'command';
  const count = lines + (lines === 1 ? ' line' : ' lines');
  if (command) return lines === 0 ? 'No output' : 'Output ' + count;
  return count;
}

function toolStatusTag(tool: AgentToolItem): string | null {
  if (tool.status === 'failed') return 'failed';
  if (tool.status === 'in_progress') return 'running';
  if (tool.status === 'pending') return 'pending';
  return null;
}

function renderThoughtText(text: string): ReactNode[] {
  return text.split(/(`[^`\n]+`)/g).map((part, index) => {
    if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) {
      return <code className="agent-activity-code" key={index}>{part.slice(1, -1)}</code>;
    }
    return <span key={index}>{part}</span>;
  });
}

export interface AgentActivityTraceProps {
  group: AgentActivityGroup;
  repoPath: string;
  open: boolean;
  live: boolean;
  onToggle: () => void;
}

export function AgentActivityTrace({ group, repoPath, open, live, onToggle }: AgentActivityTraceProps) {
  const bodyId = useId();
  const summary = group.summary;
  const label = live ? activityLiveLabel(group.steps, repoPath) : summary.text;
  return (
    <div className="agent-activity" data-activity-steps={group.steps.length}>
      <button
        type="button"
        className="agent-activity-head"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
        title={label}
      >
        <span className="agent-activity-chevron" aria-hidden="true"><Icon name="chevronDown" size={11} /></span>
        <span className="agent-activity-summary">
          {live && <span className="spinner small agent-activity-spinner" aria-hidden="true" />}
          <span className="agent-activity-summary-text">{label}</span>
        </span>
        <span className="agent-activity-right">
          {summary.failed > 0 && <span className="agent-activity-failed">{summary.failed} failed</span>}
          {live && (
            <span className="agent-activity-live-count">
              {group.steps.length === 1 ? '1 step' : group.steps.length + ' steps'}
            </span>
          )}
        </span>
      </button>
      <div className="agent-activity-body" id={bodyId} hidden={!open}>
        <div className="agent-activity-rail">
          {group.steps.map((step: AgentActivityStep, index: number) => {
            if (step.kind === 'thought') {
              return (
                <div className="agent-activity-step is-thought" key={step.id + ':' + index}>
                  <div className="agent-activity-step-label">Thinking</div>
                  <div className="agent-activity-thought">
                    {renderThoughtText(step.text)}
                    {step.streaming && <span className="agent-stream-cursor" aria-hidden="true" />}
                  </div>
                </div>
              );
            }
            const bucket = activityToolBucket(step.toolKind);
            const detail = toolDetail(step, repoPath);
            const meta = toolMeta(step);
            const tag = toolStatusTag(step);
            return (
              <div className={'agent-activity-step is-tool' + (step.status === 'failed' ? ' is-failed' : '')} key={step.id + ':' + index}>
                <div className="agent-activity-step-head">
                  <span className="agent-activity-step-label">{TOOL_LABELS[bucket]}</span>
                  {tag && <span className={'agent-activity-step-tag ' + tag}>{tag}</span>}
                </div>
                <div className="agent-activity-detail" title={detail}>{detail}</div>
                {meta && <div className="agent-activity-meta">{meta}</div>}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
