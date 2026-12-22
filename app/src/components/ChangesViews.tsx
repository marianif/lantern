import type { ChangeEntryModel, ChangeUnit, ChangeUnitFile, ParsedDiff } from '../model/changes';
import { baseName } from '../model/format';
import { Icon } from './Icon';
import { ProvChip } from './common';

export const KIND_LABEL: Record<ChangeUnit['kind'], string> = {
  new_boundary: 'New boundary',
  state_shape: 'State shape',
  consumer: 'Consumer',
  fix: 'Fix / small',
};

export function DiffBlock({
  parsed,
  title,
  emptyText,
  truncatedText,
}: {
  parsed: ParsedDiff;
  title?: string;
  emptyText?: string;
  truncatedText?: string;
}) {
  if (parsed.lines.length === 0) {
    return <div className="diff-empty">{emptyText ?? 'No textual diff hunk is available for this file in the working tree.'}</div>;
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
      {parsed.truncated && (
        <div className="diff-truncated">
          {truncatedText ?? 'Diff is long; preview truncated. Open the file for the full text.'}
        </div>
      )}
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
    const dirty = entry.stats.files > 0;
    const narrated = entry.units.some((unit) => unit.provenance === 'narrated');
    return (
      <aside className="inspector" aria-label="Working tree inspector">
        <div className="insp-head">
          <span className="eyebrow">Object · Working tree</span>
          <div className="prov-row"><ProvChip type="diff" />{narrated && <ProvChip type="narrated" label="narrated" />}</div>
        </div>
        <h2 className="insp-title">{dirty ? entry.stats.files + ' changed ' + (entry.stats.files === 1 ? 'file' : 'files') : 'Clean tree'}</h2>
        <div className="insp-path">branch {entry.branch ?? 'unknown'} · vs HEAD · local only</div>
        <div className="facts-grid">
          <div className="fact"><span>Units</span><b>{entry.stats.units}</b></div>
          <div className="fact"><span>Parts touched</span><b>{entry.stats.parts}</b></div>
          <div className="fact"><span>Safe to skim</span><b>{entry.stats.noise}</b></div>
          <div className="fact"><span>Diff size</span><b>{dirty ? '+' + entry.stats.added + ' −' + entry.stats.removed : '—'}</b></div>
        </div>
        {dirty && entry.units.length > 0 && (
          <section className="insp-section">
            <div className="insp-section-head"><h3>Narration</h3><span className="minor-count">{narrated ? 'narrated' : 'derived'}</span></div>
            <p className="minor-empty">
              {narrated
                ? 'Titles and descriptions come from the agent. Files, spans, order and counts stay derived from the code map.'
                : 'Titles and descriptions come from path grouping. Narrate changes to let the agent explain the real diffs.'}
            </p>
          </section>
        )}
        <section className="insp-section">
          <div className="insp-section-head"><h3>Scope</h3><span className="minor-count">read-only</span></div>
          <p className="minor-empty">
            {dirty
              ? 'Local working-tree changes only. Files outside the code map are grouped as Safe to skim; nothing is staged, merged or applied here.'
              : 'Nothing is modified in the working tree. Commits and decisions remain available in the Git sidebar.'}
          </p>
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
                ? 'Outside the derived units (' + (file.reason ?? 'noise') + '). The diff is still evidence, but it does not represent a system unit.'
                : unit
                  ? 'Mapped change in ' + unit.partId + ' · ' + KIND_LABEL[unit.kind] + '. ' + file.added + ' added and ' + file.removed + ' removed lines against HEAD.'
                  : 'Working-tree diff for ' + file.path + '.'}
            </p>
          </div>
          <div className="facts-grid">
            <div className="fact"><span>Status</span><b>{file.status}</b></div>
            <div className="fact"><span>Lines</span><b>+{file.added} −{file.removed}</b></div>
            <div className="fact"><span>Hunk lines</span><b>{parsed ? parsed.lines.length : 0}</b></div>
            <div className="fact"><span>Group</span><b>{file.noise ? 'Safe to skim' : unit?.partId ?? 'mapped'}</b></div>
          </div>
          <section className="insp-section">
            <div className="insp-section-head"><h3>Files</h3><span className="minor-count">read-only</span></div>
            <div className="action-stack">
              <button
                type="button"
                className="btn secondary block"
                onClick={() => onOpenFiles(file.path)}
                disabled={!canOpenFile}
                title={canOpenFile ? 'Open the current file in Files, not a snapshot' : 'File is not available in the current tree'}
              >
                <Icon name="files" size={14} /> Open current file
              </button>
            </div>
            <p className="minor-empty" style={{ marginTop: 7 }}>This diff is from the working tree; nothing is edited, reverted or merged here.</p>
          </section>
        </>
      )}
    </aside>
  );
}