import type { WiringNode } from '../types';

export function parseSpan(span: string | null | undefined): { start: number; end: number } | null {
  if (!span) return null;
  const match = /^L(\d+)(?:-L(\d+))?$/.exec(span.trim());
  if (!match) return null;
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : start;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 1 || end < start) return null;
  return { start, end };
}

export function languageForPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  const name = lower.split('/').pop() ?? lower;
  if (name === 'dockerfile') return 'plaintext';
  if (name === 'makefile') return 'plaintext';
  const ext = lower.includes('.') ? lower.slice(lower.lastIndexOf('.') + 1) : '';
  const map: Record<string, string> = {
    py: 'python',
    pyi: 'python',
    ts: 'typescript',
    tsx: 'typescript',
    mts: 'typescript',
    cts: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    json: 'json',
    jsonl: 'json',
    md: 'markdown',
    mdx: 'markdown',
    css: 'css',
    scss: 'scss',
    less: 'css',
    html: 'html',
    htm: 'html',
    xml: 'html',
    svg: 'html',
    yml: 'yaml',
    yaml: 'yaml',
    toml: 'toml',
    ini: 'ini',
    cfg: 'ini',
    sh: 'shell',
    bash: 'shell',
    zsh: 'shell',
    sql: 'sql',
    rs: 'rust',
    go: 'go',
    txt: 'plaintext',
  };
  return map[ext] ?? 'plaintext';
}

export function isSupportPath(filePath: string): boolean {
  const clean = filePath.replace(/^\.\//, '');
  if (clean.startsWith('tests/') || clean.startsWith('test/') || clean.startsWith('scripts/')) return true;
  const name = clean.split('/').pop() ?? '';
  return /\.(test|spec)\.[cm]?[jt]sx?$/.test(name) || /^test_.*\.py$/.test(name) || /_test\.py$/.test(name);
}

export type PartKind = 'app' | 'package' | 'support' | 'other';
export type PartLayer = 'Applications' | 'Packages' | 'Support' | 'Other';

export function partIdForPath(filePath: string): string {
  const segments = filePath.replace(/^\.\//, '').split('/').filter(Boolean);
  if (segments.length === 0) return '(root)';
  const first = segments[0];
  if ((first === 'apps' || first === 'packages') && segments.length > 1) {
    const second = segments[1];
    // packages/__init__.py or apps/foo.py belong to the parent container, not a child part.
    if (!second.includes('.') && !isSupportPath(`${first}/${second}/x`)) {
      return `${first}/${second}`;
    }
    return first;
  }
  if (segments.length === 1) return '(root)';
  return first;
}

export function partKind(partId: string): PartKind {
  if (partId === 'tests' || partId === 'scripts' || partId === 'test') return 'support';
  if (partId.startsWith('apps/')) return 'app';
  if (partId.startsWith('packages/')) return 'package';
  if (partId === 'apps' || partId === 'packages') return 'package';
  return 'other';
}

export function partLayer(kind: PartKind): PartLayer {
  if (kind === 'app') return 'Applications';
  if (kind === 'package') return 'Packages';
  if (kind === 'support') return 'Support';
  return 'Other';
}

export function isFileNode(node: WiringNode): boolean {
  return node.kind === 'file';
}
