import type { NativeBlockDocument, NativeBlockRow } from './plugins';

export interface GoverningDoc {
  path: string;
  text: string;
}

const MAX_SPECS = 8;
const MAX_ADRS = 6;

/** Pick the governing markdown files a repository exposes to the Spec visualizer. */
export function selectGoverningDocs(repoFiles: string[]): { specs: string[]; adrs: string[] } {
  const specs = repoFiles
    .filter((path) => /^specs\/[^/]+\.md$/i.test(path) && !/\/(readme|template)\.md$/i.test(path))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, MAX_SPECS);
  const adrs = repoFiles
    .filter((path) => /^docs\/adr\/[^/]+\.md$/i.test(path) && !/\/(readme|template)\.md$/i.test(path))
    .sort((a, b) => b.localeCompare(a))
    .slice(0, MAX_ADRS);
  return { specs, adrs };
}

function plainInline(value: string): string {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_]{1,3}([^*_]+)[*_]{1,3}/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  const cut = value.slice(0, max);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s.,;:—-]+$/, '') + '…';
}

function normalizeDocStatus(raw: string): string {
  const value = plainInline(raw).toLowerCase();
  if (!value) return '';
  if (value.includes('verified')) return 'Verified';
  if (value.includes('accepted')) return 'Accepted';
  if (value.includes('in progress') || value.includes('in-progress') || value.includes('active')) return 'In progress';
  if (value.includes('pending') || value.includes('draft') || value.includes('planned') || value.includes('proposed')) return 'Pending';
  if (value.includes('superseded')) return 'Superseded';
  if (value.includes('rejected')) return 'Rejected';
  const words = plainInline(raw).split(/\s+/).slice(0, 2).join(' ');
  return words.slice(0, 18);
}

function docTitle(path: string, text: string): string {
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith('# ')) {
      const title = plainInline(trimmed.slice(2));
      if (title) return truncate(title, 100);
    }
  }
  const base = (path.split('/').pop() ?? path).replace(/\.md$/i, '').replace(/[-_]+/g, ' ');
  return base.replace(/\b\w/g, (c) => c.toUpperCase());
}

function docStatus(text: string): string {
  const lines = text.split(/\r?\n/).slice(0, 40);
  for (const line of lines) {
    const stripped = line.replace(/[*_`]/g, '').trim();
    const match = stripped.match(/^(?:[-+]\s*)?status\s*[:\-–—]\s*(.+)$/i);
    if (match) {
      const status = normalizeDocStatus(match[1]);
      if (status) return status;
    }
  }
  return '';
}

function docSummary(text: string): string {
  const lines = text.split(/\r?\n/);
  const titleIndex = lines.findIndex((line) => line.trim().startsWith('# '));
  const start = titleIndex === -1 ? 0 : titleIndex + 1;
  const candidates: string[] = [];
  let inFence = false;
  for (let index = start; index < lines.length; index += 1) {
    const raw = lines[index].trim();
    if (raw.startsWith('```')) { inFence = !inFence; continue; }
    if (inFence || !raw) continue;
    if (/^#{1,6}\s/.test(raw) || raw.startsWith('|') || raw.startsWith('>') || /^[-=]{3,}$/.test(raw)) continue;
    const plain = plainInline(raw.replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, ''));
    if (plain.length < 12) continue;
    if (/^[A-Za-z][A-Za-z /-]{1,24}:\s/.test(plain)) continue;
    candidates.push(plain);
    if (plain.length >= 36) break;
  }
  const best = candidates.find((line) => line.length >= 36) ?? candidates[0] ?? '';
  return truncate(best, 160);
}

/** Turn one markdown document into a native-block row. */
export function parseGoverningDoc(path: string, text: string): NativeBlockRow {
  const status = docStatus(text);
  const row: NativeBlockRow = {
    ref: path,
    title: docTitle(path, text),
    text: docSummary(text) || 'No summary paragraph in this document yet — open the file to read it.',
    file: path,
  };
  if (status) row.status = status;
  return row;
}

export function buildSpecVisualizerDocument(repoName: string, specs: GoverningDoc[], adrs: GoverningDoc[]): NativeBlockDocument | null {
  const sections = [];
  if (specs.length) {
    sections.push({ heading: 'In force', rows: specs.map((doc) => parseGoverningDoc(doc.path, doc.text)) });
  }
  if (adrs.length) {
    sections.push({ heading: 'Decisions', rows: adrs.map((doc) => parseGoverningDoc(doc.path, doc.text)) });
  }
  if (!sections.length) return null;
  const stats: Array<[string, string]> = [];
  if (specs.length) stats.push([String(specs.length), specs.length === 1 ? 'spec' : 'specs']);
  if (adrs.length) stats.push([String(adrs.length), adrs.length === 1 ? 'ADR' : 'ADRs']);
  return {
    title: 'Governing docs',
    lede: 'What governs ' + repoName + ' right now, written in plain language before the code.',
    stats,
    sections,
  };
}
