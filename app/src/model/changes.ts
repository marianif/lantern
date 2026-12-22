import type { ChangeSet, ChangedFile, WiringGraph } from '../types';
import { baseName } from './format';
import { isSupportPath, partIdForPath, partKind, parseSpan } from './support';

export type ChangeUnitKind = 'new_boundary' | 'state_shape' | 'consumer' | 'fix';
export type ChangeUnitProvenance = 'derived' | 'narrated';

export interface ChangeUnitFile extends ChangedFile {
  mapped: boolean;
  noise: boolean;
  reason: string | null;
  graphSpan: string | null;
}

export interface ChangeUnit {
  id: string;
  order: number;
  kind: ChangeUnitKind;
  title: string;
  description: string;
  partId: string;
  files: ChangeUnitFile[];
  added: number;
  removed: number;
  anchors: Array<{ path: string; label: string }>;
  provenance: ChangeUnitProvenance;
}

export interface ChangeEntryModel {
  branch: string | null;
  units: ChangeUnit[];
  noiseFiles: ChangeUnitFile[];
  stats: { files: number; added: number; removed: number; parts: number; units: number; noise: number };
  mappedFiles: number;
  rule: string;
}

export interface DiffLine {
  type: 'add' | 'remove' | 'context' | 'hunk' | 'meta';
  text: string;
  oldLine: number | null;
  newLine: number | null;
}

export interface ParsedDiff {
  lines: DiffLine[];
  additions: number;
  deletions: number;
  truncated: boolean;
  hasHunks: boolean;
}

const UNIT_KIND_ORDER: Record<ChangeUnitKind, number> = {
  new_boundary: 0,
  state_shape: 1,
  consumer: 2,
  fix: 3,
};

function unitKindFor(partId: string, files: ChangeUnitFile[]): ChangeUnitKind {
  if (files.length > 0 && files.every((file) => file.status === 'added' || file.status === 'untracked')) return 'new_boundary';
  if (partKind(partId) === 'package') return 'state_shape';
  if (partKind(partId) === 'app') return 'consumer';
  return 'fix';
}

function unitTitle(kind: ChangeUnitKind, partId: string): string {
  if (kind === 'new_boundary') return 'New files in ' + partId;
  if (kind === 'state_shape') return 'State & library · ' + partId;
  if (kind === 'consumer') return 'Consumer surface · ' + partId;
  return 'Focused changes · ' + partId;
}

function noiseReason(file: ChangedFile, graphFiles: Map<string, string>, graphParts: Set<string>): string | null {
  if (isSupportPath(file.path)) return 'support file (tests / scripts)';
  if (/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|.*\.lock)$/.test(file.path)) return 'lockfile';
  if (/(^|\/)(dist|build|coverage|out)\//.test(file.path)) return 'generated output';
  if (graphFiles.has(file.path)) return null;
  // A brand-new file inside a part that already exists in the code map is a new boundary,
  // not noise. Files whose path prefix has no mapped part remain safe to skim.
  if (graphParts.has(partIdForPath(file.path))) return null;
  return 'not in the code map';
}

export function deriveChangeEntry(changeSet: ChangeSet | null, graph: WiringGraph | null): ChangeEntryModel {
  const empty: ChangeEntryModel = {
    branch: null,
    units: [],
    noiseFiles: [],
    stats: { files: 0, added: 0, removed: 0, parts: 0, units: 0, noise: 0 },
    mappedFiles: 0,
    rule: 'mapped files grouped by path-prefix part; new files → new boundary, packages → state shape, apps → consumer, small edits → focused fix; files outside the code map/tests/scripts/lockfiles → safe to skim',
  };
  if (!changeSet) return empty;
  const graphFiles = new Map<string, string>();
  const graphParts = new Set<string>();
  if (graph) {
    for (const node of graph.nodes) {
      if (node && node.kind === 'file' && typeof node.path === 'string') {
        const range = parseSpan(node.span);
        graphFiles.set(node.path, range ? 'L' + range.start + '–L' + range.end : node.span || '');
        graphParts.add(partIdForPath(node.path));
      }
    }
  }
  const buckets = new Map<string, ChangeUnitFile[]>();
  const noiseFiles: ChangeUnitFile[] = [];
  let mappedFiles = 0;
  for (const raw of changeSet.files) {
    const reason = noiseReason(raw, graphFiles, graphParts);
    const file: ChangeUnitFile = {
      ...raw,
      mapped: reason === null,
      noise: reason !== null,
      reason,
      graphSpan: graphFiles.get(raw.path) ?? null,
    };
    if (reason !== null) {
      noiseFiles.push(file);
      continue;
    }
    mappedFiles += 1;
    const partId = partIdForPath(raw.path);
    if (!buckets.has(partId)) buckets.set(partId, []);
    buckets.get(partId)!.push(file);
  }
  const units: ChangeUnit[] = [...buckets.entries()].map(([partId, files]) => {
    const kind = unitKindFor(partId, files);
    const added = files.reduce((sum, file) => sum + file.added, 0);
    const removed = files.reduce((sum, file) => sum + file.removed, 0);
    const anchors: ChangeUnit['anchors'] = [];
    for (const file of files) {
      if (!file.graphSpan) continue;
      if (anchors.some((anchor) => anchor.path === file.path)) continue;
      anchors.push({ path: file.path, label: baseName(file.path) + ' ' + file.graphSpan });
    }
    return {
      id: 'change-unit:' + partId,
      order: 0,
      kind,
      title: unitTitle(kind, partId),
      description:
        files.length +
        ' ' +
        (files.length === 1 ? 'file' : 'files') +
        ' in ' +
        partId +
        ' · +' +
        added +
        ' −' +
        removed +
        '. Derived from path grouping and resolved code-map membership.',
      partId,
      files: [...files].sort((a, b) => a.path.localeCompare(b.path)),
      added,
      removed,
      anchors,
      provenance: 'derived',
    };
  });
  units.sort((a, b) => {
    const kindDiff = UNIT_KIND_ORDER[a.kind] - UNIT_KIND_ORDER[b.kind];
    if (kindDiff !== 0) return kindDiff;
    return a.partId.localeCompare(b.partId);
  });
  units.forEach((unit, index) => {
    unit.order = index + 1;
  });
  noiseFiles.sort((a, b) => a.path.localeCompare(b.path));
  const added = changeSet.files.reduce((sum, file) => sum + file.added, 0);
  const removed = changeSet.files.reduce((sum, file) => sum + file.removed, 0);
  return {
    branch: changeSet.branch,
    units,
    noiseFiles,
    stats: {
      files: changeSet.files.length,
      added,
      removed,
      parts: units.length,
      units: units.length,
      noise: noiseFiles.length,
    },
    mappedFiles,
    rule: empty.rule,
  };
}

export function parseUnifiedDiff(diff: string, maxLines = 400): ParsedDiff {
  const lines: DiffLine[] = [];
  let additions = 0;
  let deletions = 0;
  let truncated = false;
  let hasHunks = false;
  let oldLine = 0;
  let newLine = 0;
  const rawLines = diff.replace(/\r\n/g, '\n').split('\n');
  for (const raw of rawLines) {
    if (raw.startsWith('diff --git ') || raw.startsWith('index ') || raw.startsWith('--- ') || raw.startsWith('+++ ') || raw.startsWith('new file mode') || raw.startsWith('deleted file mode') || raw.startsWith('similarity index') || raw.startsWith('rename from') || raw.startsWith('rename to')) {
      continue;
    }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw);
    if (hunk) {
      hasHunks = true;
      oldLine = Number(hunk[1]);
      newLine = Number(hunk[2]);
      if (lines.length >= maxLines) {
        truncated = true;
        break;
      }
      lines.push({ type: 'hunk', text: raw, oldLine: null, newLine: null });
      continue;
    }
    if (raw.startsWith('\\ No newline')) continue;
    if (raw === '' && lines.length === 0) continue;
    let type: DiffLine['type'];
    let item: DiffLine;
    if (raw.startsWith('+')) {
      type = 'add';
      item = { type, text: raw.slice(1), oldLine: null, newLine };
      newLine += 1;
      additions += 1;
    } else if (raw.startsWith('-')) {
      type = 'remove';
      item = { type, text: raw.slice(1), oldLine, newLine: null };
      oldLine += 1;
      deletions += 1;
    } else if (raw.startsWith(' ')) {
      type = 'context';
      item = { type, text: raw.slice(1), oldLine, newLine };
      oldLine += 1;
      newLine += 1;
    } else if (raw === '') {
      continue;
    } else {
      type = 'meta';
      item = { type, text: raw, oldLine: null, newLine: null };
    }
    if (lines.length >= maxLines) {
      truncated = true;
      break;
    }
    lines.push(item);
  }
  return { lines, additions, deletions, truncated, hasHunks };
}
