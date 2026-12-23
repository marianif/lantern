import type { CommitSummary, DecisionRecord, WiringGraph } from '../types';
import type { PartNode } from './territory';

export interface ReasoningCheck {
  result: 'agrees' | 'contradicts' | 'unknown';
  referenced: string[];
  present: string[];
  missing: string[];
  text: string;
}

export interface CommitCheck {
  present: number;
  total: number;
  status: 'present' | 'partial' | 'absent' | 'unknown';
  presentFiles: string[];
  missingFiles: string[];
  text: string;
}

const CODE_PATH = /(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:py|tsx|ts|jsx|js|json|md|toml|yaml|yml)/g;
const TECH_NAME_EXTENSION = /^(next|node|nuxt|vue|deno|bun|alpine|three|d3|chart|react|solid|astro|express|angular)\.js$/i;

export function extractReferencedPaths(decision: DecisionRecord): string[] {
  const text = [decision.title, decision.quote, decision.body].join('\n');
  const found = text.match(CODE_PATH) ?? [];
  return [
    ...new Set(
      found
        .map((item) => item.replace(/^\.\//, ''))
        .filter((item) => item.length > 2 && !TECH_NAME_EXTENSION.test(item)),
    ),
  ].sort();
}

export function decisionRelevantToPart(decision: DecisionRecord, part: PartNode): boolean {
  const haystack = [decision.title, decision.quote, decision.body, decision.sourceRef].join('\n').toLowerCase();
  const needles = new Set<string>();
  needles.add(part.id.toLowerCase());
  for (const file of part.files.slice(0, 20)) {
    const name = (file.path.split('/').pop() ?? '').toLowerCase();
    const stem = name.replace(/\.[a-z0-9]+$/, '');
    if (stem.length >= 4) needles.add(stem);
  }
  for (const language of part.languages) {
    if (language.length >= 5) needles.add(language);
  }
  for (const needle of needles) {
    if (haystack.includes(needle)) return true;
  }
  return false;
}

export function decisionsForPart(decisions: DecisionRecord[], part: PartNode | null): DecisionRecord[] {
  if (!part) return [];
  return decisions.filter((decision) => decisionRelevantToPart(decision, part));
}

export function commitsForPart(commits: CommitSummary[], part: PartNode | null): CommitSummary[] {
  if (!part) return [];
  const prefix = part.id + '/';
  return commits.filter((commit) => commit.files.some((file) => file.startsWith(prefix)));
}

export function buildKnownPaths(graph: WiringGraph | null, repoFiles: string[] | null): Set<string> {
  const known = new Set<string>();
  for (const file of repoFiles ?? []) known.add(file);
  if (graph) for (const node of graph.nodes) if (node && node.path) known.add(node.path);
  return known;
}

export function reasoningCheckForDecision(
  decision: DecisionRecord,
  graph: WiringGraph | null,
  repoFiles: string[] | null,
  knownOverride?: Set<string>,
): ReasoningCheck {
  const referenced = extractReferencedPaths(decision);
  if (referenced.length === 0) {
    return {
      result: 'unknown',
      referenced: [],
      present: [],
      missing: [],
      text: 'No code paths are referenced in this record. A live truth check needs reading the current code.',
    };
  }
  const known = knownOverride ?? buildKnownPaths(graph, repoFiles);
  if (known.size === 0) {
    return {
      result: 'unknown',
      referenced,
      present: [],
      missing: [],
      text: 'No current repository file list is available for a live check.',
    };
  }
  const present = referenced.filter((path) => known.has(path) || [...known].some((file) => file.endsWith('/' + path)));
  const missing = referenced.filter((path) => !present.includes(path));
  if (missing.length === 0) {
    return {
      result: 'agrees',
      referenced,
      present,
      missing,
      text: 'Current tree still contains ' + present.length + ' of ' + referenced.length + ' referenced ' + (referenced.length === 1 ? 'path' : 'paths') + '.',
    };
  }
  return {
    result: missing.length === referenced.length ? 'unknown' : 'contradicts',
    referenced,
    present,
    missing,
    text: present.length === 0
      ? 'None of the ' + referenced.length + ' referenced paths resolve in the current tree; the record may point at old locations or retired files.'
      : missing.length + ' of ' + referenced.length + ' referenced paths are no longer present in the current tree; ' + present.length + ' remain.',
  };
}

export function currentCheckForCommit(commit: { files: Array<{ path: string } | string> }, graph: WiringGraph | null, repoFiles: string[] | null): CommitCheck {
  const paths = commit.files.map((file) => (typeof file === 'string' ? file : file.path));
  const total = paths.length;
  if (total === 0) {
    return { present: 0, total: 0, status: 'unknown', presentFiles: [], missingFiles: [], text: 'This commit lists no files.' };
  }
  const known = new Set<string>();
  for (const file of repoFiles ?? []) known.add(file);
  if (graph) for (const node of graph.nodes) if (node && node.path) known.add(node.path);
  if (known.size === 0) {
    return { present: 0, total, status: 'unknown', presentFiles: [], missingFiles: paths, text: 'No current repository file list is available for a live check.' };
  }
  const presentFiles = paths.filter((path) => known.has(path));
  const missingFiles = paths.filter((path) => !known.has(path));
  const status: CommitCheck['status'] = presentFiles.length === 0 ? 'absent' : missingFiles.length === 0 ? 'present' : 'partial';
  const text = presentFiles.length + ' of ' + total + ' files from this commit ' + (total === 1 ? 'is' : 'are') + ' still present in the repository.';
  return { present: presentFiles.length, total, status, presentFiles, missingFiles, text };
}

export function formatCommitDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10) || 'date unknown';
  return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
}

export function commitFilesLabel(commit: CommitSummary): string {
  if (commit.files.length === 0) return 'no files listed';
  if (commit.files.length === 1) return commit.files[0];
  return commit.files.slice(0, 2).join(', ') + ' +' + (commit.files.length - 2);
}
