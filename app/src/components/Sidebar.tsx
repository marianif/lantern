import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CodeMapStatus } from '../types';
import { formatNumber } from '../model/format';
import { PART_LAYER_ORDER, type PartNode, type TerritoryModel } from '../model/territory';
import { buildFileGroups } from '../model/files';
import { partIdForPath } from '../model/support';
import { Icon } from './Icon';

export function SystemSidebar({
  model,
  repoName,
  status,
  selectedPartId,
  showSupport,
  onSelectPart,
}: {
  model: TerritoryModel;
  repoName: string;
  status: CodeMapStatus;
  selectedPartId: string | null;
  showSupport: boolean;
  onSelectPart: (partId: string) => void;
}) {
  const visibleCount = model.parts.filter((part) => showSupport || part.kind !== 'support').length;
  return (
    <div className="sidebar-inner" aria-label="System tree">
      <div className="side-head">
        <span className="side-title">System</span>
        <span className="side-count">{visibleCount} parts</span>
      </div>
      <div className="side-sub">
        {repoName} · {status === 'in_sync' ? 'in sync' : status}
      </div>
      <div className="side-scroll">
        {PART_LAYER_ORDER.map((layer) => {
          const parts = model.parts.filter(
            (part) => part.layer === layer && (showSupport || part.kind !== 'support'),
          );
          if (parts.length === 0) return null;
          return (
            <div className="side-group" key={layer}>
              <div className="side-label">
                {layer}
                {layer === 'Support' && <span>outside the map</span>}
              </div>
              {parts.map((part: PartNode) => (
                <button
                  key={part.id}
                  type="button"
                  className={`side-part ${selectedPartId === part.id ? 'sel' : ''} ${part.kind === 'support' ? 'dim' : ''}`}
                  onClick={() => onSelectPart(part.id)}
                  aria-current={selectedPartId === part.id ? 'true' : undefined}
                  title={`${part.id} · ${part.fileCount} files · ${part.nodeCount} nodes`}
                >
                  <span className={`dot ${part.kind === 'support' ? 'gray' : 'blue'}`} />
                  <span className="sp-name">{part.id}</span>
                  <span className="sp-count">{part.fileCount}</span>
                </button>
              ))}
            </div>
          );
        })}
        {!showSupport && (
          <div className="side-empty">
            Support folders (tests, scripts) are hidden. Enable them in Settings → Reading.
          </div>
        )}
      </div>
    </div>
  );
}

export function FilesSidebar({
  repoFiles,
  activePath,
  showSupport,
  onOpenFile,
}: {
  repoFiles: string[];
  activePath: string | null;
  showSupport: boolean;
  onOpenFile: (filePath: string) => void;
}) {
  const groups = useMemo(() => buildFileGroups(repoFiles, showSupport), [repoFiles, showSupport]);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!activePath) return;
    const groupId = partIdForPath(activePath);
    setExpanded((current) => {
      if (current.has(groupId)) return current;
      const next = new Set(current);
      next.add(groupId);
      return next;
    });
  }, [activePath]);

  const toggle = (id: string) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  let supportHeaderShown = false;
  const rows: ReactNode[] = [];
  for (const group of groups) {
    if (group.isSupport && !supportHeaderShown) {
      supportHeaderShown = true;
      rows.push(
        <div className="side-label support-label" key="support-label">
          Support <span>tests &amp; scripts · read only</span>
        </div>,
      );
    }
    const open = expanded.has(group.id);
    rows.push(
      <div className="tree-group" key={group.id}>
        <button
          type="button"
          className={`tree-dir ${group.isSupport ? 'dim' : ''}`}
          onClick={() => toggle(group.id)}
          aria-expanded={open}
        >
          <Icon name={open ? 'chevronDown' : 'chevronRight'} size={13} />
          <Icon name="folder" size={14} />
          <span className="td-name">{group.label}</span>
          <span className="td-count">{group.files.length}</span>
        </button>
        {open && (
          <div className="tree-files">
            {group.files.map((file) => (
              <button
                key={file.path}
                type="button"
                className={`side-tree-file ${activePath === file.path ? 'sel' : ''} ${group.isSupport ? 'dim' : ''}`}
                onClick={() => onOpenFile(file.path)}
                title={file.path}
                aria-current={activePath === file.path ? 'true' : undefined}
              >
                <Icon name="fileText" size={12} />
                <span className="tf-text">
                  {file.relative && <span className="tf-dir">{file.relative}/</span>}
                  <span className="tf-name">{file.name}</span>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>,
    );
  }

  return (
    <div className="sidebar-inner" aria-label="Files tree">
      <div className="side-head">
        <span className="side-title">Files</span>
        <span className="side-count">{formatNumber(repoFiles.length)} files</span>
      </div>
      <div className="side-sub">Read-only · local repository</div>
      <div className="side-scroll">
        {rows.length === 0 ? <div className="side-empty">No readable text files found in this repository.</div> : rows}
      </div>
    </div>
  );
}
