import type { ReactNode } from 'react';
import type { RepoFile, RepoSnapshot, ResolvedTheme } from '../types';
import type { LspMarker } from '../model/lsp';
import { baseName, formatBytes, formatNumber, languageLabel } from '../model/format';
import type { TerritoryModel } from '../model/territory';
import { MonacoCode, type CursorPosition } from './MonacoCode';
import { Icon } from './Icon';
import { FileInspector } from './Inspector';

interface FilesViewProps {
  snapshot: RepoSnapshot;
  model: TerritoryModel | null;
  tabs: string[];
  activePath: string | null;
  file: RepoFile | null;
  loading: boolean;
  error: string | null;
  theme: ResolvedTheme;
  cursor: CursorPosition;
  onCursor: (position: CursorPosition) => void;
  markers: LspMarker[];
  askSlot?: ReactNode;
  lspSlot?: ReactNode;
  onOpenFile: (filePath: string) => void;
  onCloseTab: (filePath: string) => void;
  onShowInMap: (partId: string) => void;
  onOpenSettings: () => void;
  onOpenFlowFromFile: (filePath: string) => void;
  onPlanned: (label: string, version: string) => void;
}

export function FilesView({
  snapshot,
  model,
  tabs,
  activePath,
  file,
  loading,
  error,
  theme,
  cursor,
  onCursor,
  markers,
  askSlot,
  lspSlot,
  onOpenFile,
  onCloseTab,
  onShowInMap,
  onOpenSettings,
  onOpenFlowFromFile,
  onPlanned,
}: FilesViewProps) {

  return (
    <div className="files-layout">
      <div className="files-main">
        {activePath ? (
          <div className="files-view">
            <div className="tab-bar" role="tablist" aria-label="Open files">
              {tabs.map((tabPath) => {
                const active = tabPath === activePath;
                return (
                  <div className={`file-tab ${active ? 'active' : ''}`} key={tabPath}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className="tab-main"
                      onClick={() => onOpenFile(tabPath)}
                      title={tabPath}
                    >
                      <Icon name="fileText" size={12} />
                      <span>{baseName(tabPath)}</span>
                    </button>
                    <button
                      type="button"
                      className="tab-close"
                      onClick={() => onCloseTab(tabPath)}
                      aria-label={`Close ${tabPath}`}
                      title="Close tab"
                    >
                      <Icon name="x" size={11} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="editor-card">
              <div className="editor-head">
                <div className="editor-file">
                  <Icon name="fileText" size={14} />
                  <span className="mono" title={activePath}>
                    {activePath}
                  </span>
                </div>
                <div className="editor-tags">
                  {file && <span className="tag neutral">{languageLabel(file.language)}</span>}
                  <span className="tag dim">Read-only</span>
                </div>
              </div>

              <div className="editor-wrap">
                {loading && !file && (
                  <div className="editor-state">
                    <span className="spinner" aria-hidden="true" />
                    <p>Reading {baseName(activePath)}…</p>
                  </div>
                )}
                {error && !loading && (
                  <div className="editor-state error">
                    <span className="empty-icon small">
                      <Icon name="alert" size={16} />
                    </span>
                    <h3>Could not read this file</h3>
                    <p>{error}</p>
                    <button type="button" className="btn secondary small" onClick={() => onOpenFile(activePath)}>
                      <Icon name="refresh" size={13} />
                      Try again
                    </button>
                  </div>
                )}
                {file && !error && (
                  <MonacoCode
                    key={file.path}
                    value={file.text}
                    filePath={file.path}
                    language={file.language}
                    theme={theme}
                    markers={markers}
                    onCursor={onCursor}
                  />
                )}
              </div>

              <div className="editor-status">
                <span>
                  Ln {cursor.line}, Col {cursor.column}
                </span>
                <span className="editor-status-right">
                  {file ? (
                    <>
                      {formatNumber(file.lineCount)} lines · {formatBytes(file.bytes)} · {languageLabel(file.language)} · Monaco
                      · read-only
                    </>
                  ) : (
                    'Monaco · read-only'
                  )}
                </span>
              </div>
            </div>
          </div>
        ) : (
          <div className="files-empty-wrap">
            <div className="panel empty-card files-empty">
              <div className="empty-icon">
                <Icon name="files" size={22} />
              </div>
              <h2>Read a file from the tree</h2>
              <p>
                Choose a file in the sidebar. Monaco opens it read-only{snapshot.codeMap.status === 'unavailable'
                  ? '; the code map is unavailable, so facts come from the file itself.'
                  : ' and the inspector shows whether the code map tracks it.'}
              </p>
              <button type="button" className="btn secondary" onClick={() => onPlanned('Full-repo search', 'a later milestone')}>
                <Icon name="search" size={14} />
                Search files
              </button>
            </div>
          </div>
        )}
      </div>

      <FileInspector
        snapshot={snapshot}
        model={model}
        activePath={activePath}
        file={file}
        loading={loading}
        error={error}
        onShowInMap={onShowInMap}
        onOpenSettings={onOpenSettings}
        onOpenFlow={onOpenFlowFromFile}
        askSlot={askSlot}
        lspSlot={lspSlot}
      />
    </div>
  );
}
