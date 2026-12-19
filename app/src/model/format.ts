import type { CodeMapStatus, ResolvedTheme, ThemePreference } from '../types';

const numberFormat = new Intl.NumberFormat('en-US');

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function baseName(filePath: string): string {
  const clean = filePath.replace(/\/+$/, '');
  const index = clean.lastIndexOf('/');
  return index === -1 ? clean : clean.slice(index + 1);
}

export function dirName(filePath: string): string {
  const index = filePath.lastIndexOf('/');
  return index === -1 ? '' : filePath.slice(0, index);
}

export function formatRelativeTime(timestamp: number, now: number = Date.now()): string {
  const diff = Math.max(0, now - timestamp);
  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;
  if (diff < minute) return 'just now';
  if (diff < hour) return `${Math.floor(diff / minute)}m ago`;
  if (diff < day) return `${Math.floor(diff / hour)}h ago`;
  if (diff < 7 * day) return `${Math.floor(diff / day)}d ago`;
  return new Date(timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

export function codeMapStatusLabel(status: CodeMapStatus, refreshing = false): string {
  if (refreshing) return 'Syncing';
  if (status === 'in_sync') return 'In sync';
  if (status === 'behind') return 'Behind';
  return 'Unavailable';
}

export function codeMapDotClass(status: CodeMapStatus, refreshing = false): string {
  if (refreshing) return 'blue pulse';
  if (status === 'in_sync') return 'blue';
  if (status === 'behind') return 'amber';
  return 'red';
}

export function languageLabel(language: string): string {
  const labels: Record<string, string> = {
    python: 'Python',
    typescript: 'TypeScript',
    javascript: 'JavaScript',
    json: 'JSON',
    markdown: 'Markdown',
    css: 'CSS',
    scss: 'SCSS',
    html: 'HTML',
    yaml: 'YAML',
    toml: 'TOML',
    shell: 'Shell',
    sql: 'SQL',
    rust: 'Rust',
    plaintext: 'Plain text',
  };
  return labels[language] ?? language;
}
