import type { ChangeSet } from '../types';
import type { ChangeEntryModel, ChangeUnit, ChangeUnitFile, ParsedDiff } from '../model/changes';
import { baseName } from '../model/format';
import { Icon } from './Icon';
import { ProvChip } from './common';

const KIND_LABEL: Record<ChangeUnit['kind'], string> = {
  new_boundary: 'New boundary',
  state_shape: 'State shape',
  consumer: 'Consumer',
  fix: 'Fix / small',
};

export function DiffBlock({ parsed, title }: { parsed: ParsedDiff; title?: string }) {
  if (parsed.lines.length === 0) {
    return <div className="diff-empty">No textual diff hunk is available for this file in the working tree.</div>;
  }
  return (
    <div className="diff-block">
      {title && <div className="diff-title">{title}</div>}
      <div className="diff-lines" role="region" aria-label="Unified diff">
        {parsed.lines.map((line, index) => (
          <div className={`dl dl-${line.type}`} key={index}>
            <span className="dl-num">{line.oldLine ?? ''}</span>
            <span className="dl-num">{line.newLine ?? ''}</span>
            <span className="dl-sign">
              {line.type === 'add' ? '+' : line.type === 'remove' ? '−' : line.type === 'context' ? ' ' : ''}
            </span>
            <span className="dl-text">{line.text || ' '}</span>
          </div>
        ))}
      </div>
      {parsed.truncated && <div className="diff-truncated">Diff is long; preview truncated. Open the file for the full text.</div>}
    </div>
  );
}

export function ChangesSidebar({
  entry,
  loading,
  error,
  selectedPath,
  inDiff,
  onOpenEntry,
  onOpenDiff,
}: {
  entry: ChangeEntryModel | null;
  loading: boolean;
  error: string | null;
  selectedPath: string | null;
  inDiff: boolean;
  onOpenEntry: () => void;
  onOpenDiff: (filePath: string) => void;
}) {
  return (
    <div className="sidebar-inner" aria-label="Changes">
      <div className="side-head">
        <span className="side-title">Changes</span>
        <span className="side-count">{entry ? entry.stats.files + ' files' : loading ? 'loading…' : '—'}</span>
      </div>
      <div className="side-sub">{entry?.branch ? 'working tree · ' + entry.branch : 'working tree · read-only'}</div>
      <div className="side-scroll">
        {error && <div className="side-empty"><b>Changes unavailable.</b> {error}</div>}
        {loading && !entry && <div className="side-empty">Reading local git changes…</div>}
        {!loading && !error && !entry && <div className="side-empty">No change set loaded.</div>}
        {entry && entry.stats.files === 0 && (
          <div className="side-empty">Clean working tree. No changes to group into units.</div>
        )}
        {entry && entry.stats.files > 0 && (
          <>
            <button type="button" className={`side-link ${!inDiff ? 'active' : ''}`} onClick={onOpenEntry}>
              <Icon name="changes" size={13} /> Change entry overview
            </button>
            {entry.units.map((unit) => (
              <div className="chg-group" key={unit.id}>
                <div className="chg-label">
                  {String(unit.order).padStart(2, '0')} · {KIND_LABEL[unit.kind]}
                </div>
                <div className="chg-unit-title">{unit.title}</div>
                {unit.files.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    className={`chg-file ${selectedPath === file.path ? 'sel' : ''}`}
                    onClick={() => onOpenDiff(file.path)}
                    title={file.path}
                  >
                    <span className="dotf" />
                    <span className="nm">{baseName(file.path)}</span>
                    <span className="add">+{file.added}</span>
                    <span className="del">−{file.removed}</span>
                  </button>
                ))}
              </div>
            ))}
            {entry.noiseFiles.length > 0 && (
              <div className="chg-group chg-noise">
                <div className="chg-label">Safe to skim</div>
                {entry.noiseFiles.map((file) => (
                  <button
                    key={file.path}
                    type="button"
                    className={`chg-file dim ${selectedPath === file.path ? 'sel' : ''}`}
                    onClick={() => onOpenDiff(file.path)}
                    title={file.path + ' · ' + (file.reason ?? 'noise')}
                  >
                    <span className="dotf" />
                    <span className="nm">{baseName(file.path)}</span>
                    <span className="add">+{file.added}</span>
                    <span className="del">−{file.removed}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export function ChangeEntryView({
  entry,
  changeSet,
  loading,
  error,
  onOpenDiff,
  onRetry,
}: {
  entry: ChangeEntryModel;
  changeSet: ChangeSet | null;
  loading: boolean;
  error: string | null;
  onOpenDiff: (filePath: string) => void;
  onRetry: () => void;
}) {
  const files = changeSet?.files ?? [];
  const hasChanges = entry.stats.files > 0;
  return (
    <div className="stage-scroll changes-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow">
            <span className="dot amber" /> Change entry · Working tree
          </div>
          <h1>What changed, as units of understanding</h1>
          <p className="stage-lede">
            Local working-tree changes grouped by mapped part. Diff lines are evidence, not instructions.
          </p>
        </div>
        <div className="changes-head-tags">
          {entry.branch && <span className="stamp-chip">branch <span>{entry.branch}</span></span>}
          <ProvChip type="derived" />
          <ProvChip type="diff" />
        </div>
      </div>

      {error && (
        <div className="banner amber" role="alert">
          <Icon name="alert" size={16} />
          <div className="banner-main"><b>Changes unavailable.</b> {error}</div>
          <button type="button" className="btn small secondary" onClick={onRetry}><Icon name="refresh" size={13} /> Retry</button>
        </div>
      )}
      {loading && !changeSet && (
        <div className="panel panel-loading" role="status"><span className="spinner" /> Reading local git working-tree changes…</div>
      )}

      {!error && !loading && changeSet && !hasChanges && (
        <div className="panel empty-card">
          <div className="empty-icon"><Icon name="check" size={22} /></div>
          <h2>Clean working tree</h2>
          <p>No uncommitted or untracked changes are present. Lantern draws a calm empty state instead of a fabricated change unit.</p>
        </div>
      )}

      {hasChanges && (
        <>
          <div className="stat-row">
            <div className="stat-tile"><b>{entry.stats.files}</b><span>changed files in the working tree</span></div>
            <div className="stat-tile"><b><span className="stat-add">+{entry.stats.added}</span> <span className="stat-del">−{entry.stats.removed}</span></b><span>diff lines across all files</span></div>
            <div className="stat-tile"><b>{entry.stats.parts}</b><span>derived units / parts touched</span></div>
            <div className="stat-tile"><b>{entry.stats.noise}</b><span>safe to skim (outside map / support)</span></div>
          </div>

          <div className="ce-section-head">
            <span className="ce-section-title">Units of system understanding</span>
            <span className="ce-section-note">{entry.units.length} derived from path grouping</span>
          </div>
          {entry.units.length === 0 ? (
            <div className="panel panel-empty-note">
              No mapped code unit matches this change set. All changed files are in <b>Safe to skim</b>; open any file to read its real diff.
            </div>
          ) : (
            <div className="ce-units">
              {entry.units.map((unit) => (
                <article className="ce-unit-card" key={unit.id}>
                  <div className="ce-unit-head">
                    <span className="ce-unit-num">{String(unit.order).padStart(2, '0')}</span>
                    <div className="ce-unit-main">
                      <div className="ce-unit-title">{unit.title}</div>
                      <div className="ce-unit-desc">{unit.description}</div>
                    </div>
                    <div className="ce-unit-kinds">
                      <span className="tag amber">{KIND_LABEL[unit.kind]}</span>
                      <span className="tag neutral">{unit.partId}</span>
                    </div>
                  </div>
                  <div className="ce-unit-files">
                    {unit.files.map((file) => (
                      <button key={file.path} type="button" className="ce-file-row" onClick={() => onOpenDiff(file.path)} title={`Open diff proof for ${file.path}`}>
                        <span className={`file-status status-${file.status}`}>{file.status}</span>
                        <span className="ce-file-path">{file.path}</span>
                        {file.graphSpan && <span className="ce-file-span">{file.graphSpan}</span>}
                        <span className="add">+{file.added}</span>
                        <span className="del">−{file.removed}</span>
                        <span className="ce-open">Diff proof <Icon name="chevronRight" size={12} /></span>
                      </button>
                    ))}
                  </div>
                  {unit.anchors.length > 0 && (
                    <div className="ce-unit-anchors">
                      <span className="minor-label">Code-map anchors</span>
                      <div className="anchor-chips">
                        {unit.anchors.map((anchor) => (
                          <span className="anchor-chip" key={anchor.path} title={anchor.path}>{anchor.label}</span>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          {entry.noiseFiles.length > 0 && (
            <div className="panel ce-noise-panel">
              <div className="panel-head compact">
                <div>
                  <h2>Safe to skim</h2>
                  <p>Outside the code map, support files or generated output. Still readable as evidence; never counted as system units.</p>
                </div>
                <span className="tag dim">{entry.noiseFiles.length} files</span>
              </div>
              <div className="ce-noise-list">
                {entry.noiseFiles.map((file) => (
                  <button key={file.path} type="button" className="ce-file-row dim" onClick={() => onOpenDiff(file.path)}>
                    <span className={`file-status status-${file.status}`}>{file.status}</span>
                    <span className="ce-file-path">{file.path}</span>
                    <span className="ce-file-reason">{file.reason ?? 'noise'}</span>
                    <span className="add">+{file.added}</span>
                    <span className="del">−{file.removed}</span>
                    <span className="ce-open">Diff proof <Icon name="chevronRight" size={12} /></span>
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="info-strip single ce-rule-strip">
            <div className="info-strip-item">
              <span className="info-icon"><Icon name="info" size={14} /></span>
              <div>
                <b>Derived, read-only</b>
                <p>{entry.rule}.</p>
              </div>
            </div>
            <div className="info-strip-item">
              <span className="info-icon"><Icon name="shield" size={14} /></span>
              <div>
                <b>No approve, merge or edit controls</b>
                <p>Change entry reads the local working tree only; Trail refresh and commits stay outside this surface.</p>
              </div>
            </div>
          </div>
          {files.length === 0 && <span className="visually-hidden">no files</span>}
        </>
      )}
    </div>
  );
}

export function ChangeDiffView({
  file,
  entry,
  parsed,
  canOpenFile,
  onBack,
  onOpenFiles,
}: {
  file: ChangeUnitFile | null;
  entry: ChangeEntryModel;
  parsed: ParsedDiff | null;
  canOpenFile: boolean;
  onBack: () => void;
  onOpenFiles: (filePath: string) => void;
}) {
  const unit = file ? entry.units.find((item) => item.files.some((candidate) => candidate.path === file.path)) ?? null : null;
  if (!file) {
    return (
      <div className="stage-scroll change-diff-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow"><span className="dot amber" /> Change entry · Diff proof</div>
            <h1>Diff proof</h1>
          </div>
        </div>
        <div className="panel empty-card">
          <div className="empty-icon"><Icon name="fileText" size={22} /></div>
          <h2>No file selected</h2>
          <p>Select a changed file in the Changes sidebar to read its real unified diff.</p>
          <div className="empty-actions"><button type="button" className="btn primary" onClick={onBack}>Back to change entry</button></div>
        </div>
      </div>
    );
  }
  return (
    <div className="stage-scroll change-diff-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> Change entry · Diff proof</div>
          <h1 className="diff-file-title">{baseName(file.path)} <span className={`file-status status-${file.status}`}>{file.status}</span></h1>
          <div className="diff-file-meta">
            <code>{file.path}</code>
            <span className="add">+{file.added}</span>
            <span className="del">−{file.removed}</span>
            {file.noise ? <span className="tag dim">Safe to skim · {file.reason}</span> : unit ? <span className="tag amber">{KIND_LABEL[unit.kind]}</span> : null}
            {file.graphSpan && <span className="range-chip">map {file.graphSpan}</span>}
          </div>
        </div>
        <div className="diff-head-actions">
          <button type="button" className="btn small secondary" onClick={onBack}><Icon name="arrowRight" size={13} className="flip-x" /> Changes</button>
          <button type="button" className="btn small secondary" onClick={() => onOpenFiles(file.path)} disabled={!canOpenFile} title={canOpenFile ? 'Open this file read-only in Files' : 'File is not available in the tree (deleted or unreadable)'}>
            <Icon name="files" size={13} /> Open file
          </button>
        </div>
      </div>

      <div className="diff-note-box">
        <Icon name="info" size={14} />
        <div>
          <b>Added lines are evidence, not instructions.</b> {unit ? unit.description : 'This file is outside the derived units and belongs to the safe-to-skim group.'}
        </div>
      </div>

      <div className="editor-card diff-card">
        <div className="editor-head">
          <div className="editor-file"><Icon name="fileText" size={14} /><span className="mono">{file.path}</span></div>
          <div className="editor-tags">
            <span className="tag neutral">Unified diff</span>
            <span className="tag dim">Read-only</span>
          </div>
        </div>
        <div className="diff-scroll">
          {parsed ? <DiffBlock parsed={parsed} /> : <div className="diff-empty">No parsed diff is available for this file.</div>}
        </div>
        <div className="editor-status">
          <span>+{file.added} −{file.removed} · working tree diff vs HEAD</span>
          <span className="editor-status-right">{file.noise ? 'safe to skim' : 'mapped evidence'} · read-only · no apply/merge</span>
        </div>
      </div>
    </div>
  );
}

export function ChangeInspector({
  mode,
  entry,
  file,
  parsed,
  canOpenFile,
  onOpenFiles,
}: {
  mode: 'entry' | 'diff';
  entry: ChangeEntryModel;
  file: ChangeUnitFile | null;
  parsed: ParsedDiff | null;
  canOpenFile: boolean;
  onOpenFiles: (filePath: string) => void;
}) {
  if (mode === 'entry') {
    return (
      <aside className="inspector" aria-label="Change entry inspector">
        <div className="insp-head">
          <span className="eyebrow">Object · Change set</span>
          <div className="prov-row"><ProvChip type="derived" /><ProvChip type="diff" /></div>
        </div>
        <h2 className="insp-title">Working tree changes</h2>
        <div className="insp-path">{entry.branch ? 'branch ' + entry.branch : 'detached / unknown HEAD'} · local git</div>
        <div className="claim">
          <p>
            {entry.stats.files === 0
              ? 'The working tree is clean. No units are fabricated.'
              : entry.stats.files + ' changed ' + (entry.stats.files === 1 ? 'file' : 'files') + ' across ' + entry.stats.parts + ' derived ' + (entry.stats.parts === 1 ? 'unit' : 'units') + '. ' + entry.stats.noise + ' in safe to skim.'}
          </p>
          <small>{entry.rule}</small>
        </div>
        <div className="facts-grid">
          <div className="fact"><span>Files</span><b>{entry.stats.files}</b></div>
          <div className="fact"><span>Diff lines</span><b>+{entry.stats.added} −{entry.stats.removed}</b></div>
          <div className="fact"><span>Units</span><b>{entry.stats.units}</b></div>
          <div className="fact"><span>Mapped</span><b>{entry.mappedFiles}</b></div>
        </div>
        <section className="insp-section">
          <div className="insp-section-head"><h3>Reading rule</h3><span className="minor-count">derived</span></div>
          <p className="minor-empty">Read unit by unit, open a real diff proof, and keep in mind that no approve/merge/edit action exists in this read-only phase.</p>
        </section>
      </aside>
    );
  }
  const unit = file ? entry.units.find((item) => item.files.some((candidate) => candidate.path === file.path)) ?? null : null;
  return (
    <aside className="inspector" aria-label="Diff proof inspector">
      <div className="insp-head">
        <span className="eyebrow">Object · Diff proof</span>
        <div className="prov-row"><ProvChip type="diff" />{file && !file.noise && <ProvChip type="derived" />}</div>
      </div>
      <h2 className="insp-title">{file ? baseName(file.path) : 'Diff proof'}</h2>
      <div className="insp-path">{file?.path ?? 'No file selected'}</div>
      {file && (
        <>
          <div className="claim">
            <p>
              {file.noise
                ? 'This file is outside the derived units (' + (file.reason ?? 'noise') + '). Its diff is still evidence, but it does not represent a system unit.'
                : unit
                  ? 'Mapped change in ' + unit.partId + ' · ' + KIND_LABEL[unit.kind] + '. The diff shows ' + file.added + ' added and ' + file.removed + ' removed lines against HEAD.'
                  : 'Working-tree diff for ' + file.path + '.'}
            </p>
            <small>provenance diff{file.graphSpan ? ' · graph span ' + file.graphSpan : ' · outside the code map'}</small>
          </div>
          <div className="facts-grid">
            <div className="fact"><span>Status</span><b>{file.status}</b></div>
            <div className="fact"><span>Lines</span><b>+{file.added} −{file.removed}</b></div>
            <div className="fact"><span>Hunk lines</span><b>{parsed ? parsed.lines.length : 0}</b></div>
            <div className="fact"><span>Group</span><b>{file.noise ? 'Safe to skim' : unit?.partId ?? 'mapped'}</b></div>
          </div>
          <section className="insp-section">
            <div className="insp-section-head"><h3>Actions</h3><span className="minor-count">read-only</span></div>
            <div className="action-stack">
              <button type="button" className="btn secondary block" onClick={() => onOpenFiles(file.path)} disabled={!canOpenFile} title={canOpenFile ? 'Open the full file in Files' : 'File not available in the read-only tree'}>
                <Icon name="files" size={14} /> Open file in Files
              </button>
            </div>
            <p className="minor-empty" style={{ marginTop: 7 }}>No approve, merge, revert or edit controls exist in the read-only phase.</p>
          </section>
        </>
      )}
    </aside>
  );
}
