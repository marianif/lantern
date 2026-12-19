import { baseName, dirName } from './format';
import { isSupportPath, partIdForPath } from './support';

export interface FileGroup {
  id: string;
  label: string;
  isSupport: boolean;
  files: Array<{ path: string; name: string; relative: string }>;
}

export function buildFileGroups(repoFiles: string[], showSupport: boolean): FileGroup[] {
  const groups = new Map<string, FileGroup>();
  for (const filePath of repoFiles) {
    const support = isSupportPath(filePath);
    if (support && !showSupport) continue;
    const id = partIdForPath(filePath);
    let group = groups.get(id);
    if (!group) {
      group = { id, label: id, isSupport: support, files: [] };
      groups.set(id, group);
    }
    const folder = dirName(filePath);
    const relative = id !== '(root)' && folder.startsWith(id) ? folder.slice(id.length).replace(/^\//, '') : '';
    group.files.push({ path: filePath, name: baseName(filePath), relative });
  }
  for (const group of groups.values()) {
    group.files.sort((a, b) => {
      const dirDiff = a.relative.localeCompare(b.relative);
      return dirDiff !== 0 ? dirDiff : a.name.localeCompare(b.name);
    });
  }
  return [...groups.values()].sort((a, b) => {
    if (a.isSupport !== b.isSupport) return a.isSupport ? 1 : -1;
    if (a.id === '(root)') return 1;
    if (b.id === '(root)') return -1;
    return a.id.localeCompare(b.id);
  });
}

export function supportFileCount(repoFiles: string[]): number {
  return repoFiles.filter((filePath) => isSupportPath(filePath)).length;
}
