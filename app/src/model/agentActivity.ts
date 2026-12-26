import type { AgentItem, AgentThoughtItem, AgentToolItem } from './agent';

export type AgentActivityStep = AgentThoughtItem | AgentToolItem;

export type AgentActivityBucket = 'command' | 'read' | 'search' | 'edit' | 'web' | 'other';

export interface AgentActivitySummary {
  text: string;
  failed: number;
  steps: number;
  commands: number;
  reads: number;
  searches: number;
  edits: number;
  webs: number;
  others: number;
  thoughts: number;
}

export interface AgentActivityGroup {
  kind: 'activity';
  id: string;
  steps: AgentActivityStep[];
  summary: AgentActivitySummary;
}

export interface AgentTranscriptItemEntry {
  kind: 'item';
  item: Exclude<AgentItem, AgentActivityStep>;
}

export type AgentTranscriptEntry = AgentTranscriptItemEntry | AgentActivityGroup;

const COMMAND_KINDS = new Set(['execute', 'shell', 'terminal', 'bash']);
const READ_KINDS = new Set(['read']);
const SEARCH_KINDS = new Set(['search']);
const EDIT_KINDS = new Set(['edit', 'write', 'patch', 'delete', 'move']);
const WEB_KINDS = new Set(['fetch', 'web', 'webfetch', 'websearch', 'web_search', 'browse']);

export function activityToolBucket(toolKind: string): AgentActivityBucket {
  const kind = toolKind.trim().toLowerCase();
  if (COMMAND_KINDS.has(kind)) return 'command';
  if (READ_KINDS.has(kind)) return 'read';
  if (SEARCH_KINDS.has(kind)) return 'search';
  if (EDIT_KINDS.has(kind)) return 'edit';
  if (WEB_KINDS.has(kind)) return 'web';
  return 'other';
}

function countLabel(count: number, one: string, many?: string): string {
  return count + ' ' + (count === 1 ? one : many ?? one + 's');
}

export function summarizeActivity(steps: AgentActivityStep[]): AgentActivitySummary {
  let commands = 0;
  let reads = 0;
  let searches = 0;
  let edits = 0;
  let webs = 0;
  let others = 0;
  let thoughts = 0;
  let failed = 0;
  for (const step of steps) {
    if (step.kind === 'thought') {
      thoughts += 1;
      continue;
    }
    if (step.status === 'failed') failed += 1;
    switch (activityToolBucket(step.toolKind)) {
      case 'command': commands += 1; break;
      case 'read': reads += 1; break;
      case 'search': searches += 1; break;
      case 'edit': edits += 1; break;
      case 'web': webs += 1; break;
      default: others += 1;
    }
  }
  const tools = commands + reads + searches + edits + webs + others;
  let text: string;
  if (tools === 0) {
    text = thoughts > 1 ? countLabel(thoughts, 'thought') : 'Thinking';
  } else if (commands === tools) {
    text = (failed > 0 ? 'Ran ' : 'Executed ') + countLabel(commands, 'command');
    if (thoughts > 0) text += ' · thinking';
  } else {
    const parts: string[] = [];
    if (commands) parts.push(countLabel(commands, 'command'));
    if (reads) parts.push(countLabel(reads, 'read'));
    if (searches) parts.push(countLabel(searches, 'search', 'searches'));
    if (edits) parts.push(countLabel(edits, 'edit'));
    if (webs) parts.push(countLabel(webs, 'web call'));
    if (others) parts.push(countLabel(others, 'action'));
    if (thoughts) parts.push('thinking');
    text = parts.join(' · ');
  }
  return {
    text,
    failed,
    steps: steps.length,
    commands,
    reads,
    searches,
    edits,
    webs,
    others,
    thoughts,
  };
}

function displayPath(path: string, repoPath: string): string {
  if (repoPath && path.startsWith(repoPath + '/')) return path.slice(repoPath.length + 1);
  return path;
}

export function activityLiveLabel(steps: AgentActivityStep[], repoPath = ''): string {
  const last = steps[steps.length - 1];
  if (!last) return 'Working';
  if (last.kind === 'thought') return 'Thinking';
  if (last.status !== 'pending' && last.status !== 'in_progress') return 'Working';
  const path = last.path ? displayPath(last.path, repoPath) : '';
  switch (activityToolBucket(last.toolKind)) {
    case 'command':
      return last.command ? 'Running shell [command=' + last.command + ']' : 'Running command';
    case 'read':
      return path ? 'Reading ' + path : 'Reading file';
    case 'edit':
      return path ? 'Editing ' + path : 'Editing';
    case 'search':
      return 'Searching';
    case 'web':
      return 'Fetching';
    default:
      return last.title ? 'Running ' + last.title : 'Running tool';
  }
}

/** Folds consecutive thought and tool items into collapsible activity groups; every other item stays top-level. */
export function groupAgentActivity(items: AgentItem[]): AgentTranscriptEntry[] {
  const entries: AgentTranscriptEntry[] = [];
  let run: AgentActivityStep[] = [];
  const flush = () => {
    if (!run.length) return;
    entries.push({ kind: 'activity', id: 'activity:' + run[0].id, steps: run, summary: summarizeActivity(run) });
    run = [];
  };
  for (const item of items) {
    if (item.kind === 'thought' || item.kind === 'tool') {
      run.push(item);
    } else {
      flush();
      entries.push({ kind: 'item', item });
    }
  }
  flush();
  return entries;
}
