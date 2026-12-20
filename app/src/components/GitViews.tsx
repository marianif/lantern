import { useMemo, type ReactNode } from 'react';
import type {
  ChangeSet,
  CommitDetail,
  CommitFileDiff,
  CommitSummary,
  DecisionRecord,
  HistoryData,
  WiringGraph,
} from '../types';
import type { ChangeEntryModel, ChangeUnitFile, ParsedDiff } from '../model/changes';
import { parseUnifiedDiff } from '../model/changes';
import { baseName } from '../model/format';
import {
  formatCommitDate,
  reasoningCheckForDecision,
  type CommitCheck,
} from '../model/history';
import { buildCommitGraph, describeCommitRef, type CommitGraph } from '../model/commitGraph';
import { DiffBlock, KIND_LABEL } from './ChangesViews';
import { Icon } from './Icon';
import { ProvChip } from './common';

export type GitTab = 'changes' | 'commits' | 'decisions';

function statusLetter(status: string): string {
  if (status === 'added' || status === 'untracked') return 'A';
  if (status === 'deleted') return 'D';
  if (status === 'renamed') return 'R';
  return 'M';
}

function commitFileStatusLabel(status: string): string {
  if (status === 'A') return 'added in this commit';
  if (status === 'D') return 'deleted in this commit';
  if (status === 'R') return 'renamed in this commit';
  return 'modified in this commit';
}

function decisionCode(id: string): string {
  const leading = /^adr:(\d{4})/i.exec(id);
  if (leading) return leading[1];
  return id.replace(/^adr:/i, '').toUpperCase().slice(0, 12);
}

function decisionHeading(decision: DecisionRecord): string {
  return decision.title.replace(/^ADR\s+\d+\s*[—-]\s*/i, '');
}

function CommitGraphSvg({ commit, graph }: { commit: CommitSummary; graph: CommitGraph }) {
  const g = graph.info[commit.hash];
  if (!g) return null;
  const laneWidth = 11;
  const height = 46;
  const width = Math.max(30, graph.maxLanes * laneWidth + 8);
  const x = (lane: number) => 8 + lane * laneWidth;
  const cy = height / 2;
  const color = (lane: number) => `var(--lane-${lane % 4})`;
  const parts: ReactNode[] = [];
  let key = 0;
  const inKeys = g.entering.map((hash, index) => (hash !== null ? index : -1)).filter((index) => index !== -1 && index !== g.lane);
  const afterKeys = g.after.map((hash, index) => (hash !== null ? index : -1)).filter((index) => index !== -1 && index !== g.lane);
  for (const index of inKeys) {
    if (g.after[index] != null) {
      parts.push(
        <line key={key++} x1={x(index)} y1="0" x2={x(index)} y2={height} stroke={color(index)} strokeOpacity=".55" strokeWidth="1.4" />,
      );
    }
  }
  for (const index of afterKeys) {
    if (g.entering[index] == null) {
      parts.push(
        <line key={key++} x1={x(index)} y1={cy} x2={x(index)} y2={height} stroke={color(index)} strokeOpacity=".55" strokeWidth="1.4" />,
      );
    }
  }
  if (!g.tip) {
    parts.push(
      <line key={key++} x1={x(g.lane)} y1="0" x2={x(g.lane)} y2={cy} stroke={color(g.lane)} strokeWidth="1.5" />,
    );
  }
  if (g.after[g.lane] != null) {
    parts.push(
      <line key={key++} x1={x(g.lane)} y1={cy} x2={x(g.lane)} y2={height} stroke={color(g.lane)} strokeWidth="1.5" />,
    );
  }
  for (const [from, to] of g.curves) {
    if (from !== g.lane || to === g.lane) continue;
    const x1 = x(g.lane);
    const x2 = x(to);
    const bend = cy + (height - cy) * 0.55;
    parts.push(
      <path
        key={key++}
        d={`M${x1} ${cy} C${x1} ${bend} ${x2} ${bend + 2} ${x2} ${height}`}
        fill="none"
        stroke={color(to)}
        strokeWidth="1.5"
        strokeLinecap="round"
      />,
    );
  }
  const isMerge = commit.parents.length > 1;
  parts.push(
    <circle key={key++} cx={x(g.lane)} cy={cy} r={isMerge ? 3.6 : 3} fill="var(--canvas)" stroke={color(g.lane)} strokeWidth="1.7" />,
  );
  if (commit.refs.some((ref) => ref.startsWith('HEAD'))) {
    parts.push(<circle key={key++} cx={x(g.lane)} cy={cy} r="1.6" fill={color(g.lane)} />);
  }
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
      {parts}
    </svg>
  );
}

export function GitSidebar({
  tab,
  branch,
  changeCount,
  changeLoading,
  changeError,
  changeEntry,
  history,
  historyLoading,
  historyError,
  selectedChangePath,
  inChangeDiff,
  activeCommitHash,
  activeDecisionId,
  codeGraph,
  repoFiles,
  onSelectTab,
  onOpenEntry,
  onOpenDiff,
  onOpenCommit,
  onOpenDecision,
  onClose,
}: {
  tab: GitTab;
  branch: string | null;
  changeCount: number;
  changeLoading: boolean;
  changeError: string | null;
  changeEntry: ChangeEntryModel;
  history: HistoryData | null;
  historyLoading: boolean;
  historyError: string | null;
  selectedChangePath: string | null;
  inChangeDiff: boolean;
  activeCommitHash: string | null;
  activeDecisionId: string | null;
  codeGraph: WiringGraph | null;
  repoFiles: string[];
  onSelectTab: (tab: GitTab) => void;
  onOpenEntry: () => void;
  onOpenDiff: (filePath: string) => void;
  onOpenCommit: (hash: string) => void;
  onOpenDecision: (decisionId: string) => void;
  onClose: () => void;
}) {
  const commits = history?.commits;
  const decisions = history?.decisions;
  const graph = useMemo(() => buildCommitGraph(commits ?? []), [commits]);
  const wtLabel = changeLoading && changeCount === 0 ? 'reading…' : changeCount === 0 ? 'clean' : changeCount + (changeCount === 1 ? ' change' : ' changes');

  const renderSideFile = (file: ChangeUnitFile, dim: boolean) => (
    <button
      key={file.path}
      type="button"
      className={`git-sfile ${dim ? 'dim' : ''} ${inChangeDiff && selectedChangePath === file.path ? 'sel' : ''}`}
      onClick={() => onOpenDiff(file.path)}
      title={file.path + (file.reason ? ' · ' + file.reason : '')}
    >
      <span className="git-file-dot" />
      <span className="git-sfile-name">{baseName(file.path)}</span>
      <span className="git-sfile-stats"><span className="add">+{file.added}</span><span className="del">−{file.removed}</span></span>
    </button>
  );

  let panel: ReactNode;
  if (tab === 'changes') {
    if (changeError) {
      panel = <div className="side-empty"><b>Changes unavailable.</b> {changeError}</div>;
    } else if (changeLoading && changeCount === 0) {
      panel = <div className="side-empty">Reading local git changes…</div>;
    } else if (changeCount === 0) {
      panel = (
        <>
          <div className="git-empty"><b>Working tree clean</b>Nothing uncommitted on <span className="mono">{branch ?? 'HEAD'}</span>. The commit tree still shows what changed.</div>
          <button type="button" className="git-overview-row" onClick={() => onSelectTab('commits')}>
            <Icon name="changes" size={13} />
            <span className="git-overview-label">Browse commits</span>
            {commits && commits.length > 0 && <span className="git-count">{commits.length}</span>}
          </button>
        </>
      );
    } else {
      panel = (
        <>
          <button type="button" className={`git-overview-row ${!inChangeDiff ? 'sel' : ''}`} onClick={onOpenEntry}>
            <Icon name="changes" size={13} />
            <span className="git-overview-label">Change entry overview</span>
          </button>
          {changeEntry.units.map((unit) => (
            <div className="git-unit-block" key={unit.id}>
              <div className="git-group-label"><span>{String(unit.order).padStart(2, '0')} · {KIND_LABEL[unit.kind]}</span></div>
              <div className="git-unit-title">{unit.title}</div>
              {unit.files.map((file) => renderSideFile(file, false))}
            </div>
          ))}
          {changeEntry.noiseFiles.length > 0 && (
            <>
              <div className="git-group-label git-group-label-split"><span>Safe to skim</span><span>outside derived units</span></div>
              {changeEntry.noiseFiles.map((file) => renderSideFile(file, true))}
            </>
          )}
          <p className="git-snote">{changeCount} changed {changeCount === 1 ? 'file' : 'files'} in the working tree. Diff lines are evidence, not instructions.</p>
        </>
      );
    }
  } else if (tab === 'commits') {
    if (historyError) {
      panel = <div className="side-empty"><b>History unavailable.</b> {historyError}</div>;
    } else if (historyLoading && !history) {
      panel = <div className="side-empty">Reading local ADRs and commits…</div>;
    } else if (!commits || commits.length === 0) {
      panel = <div className="side-empty">No commits readable in this repository.</div>;
    } else {
      panel = (
        <>
          <div className="git-group-label git-group-label-split"><span>Commit tree</span><span>local branches &amp; tags</span></div>
          <div className="git-tree">
            {commits.map((commit) => (
              <button
                key={commit.hash}
                type="button"
                className={`git-commit-row ${activeCommitHash === commit.hash ? 'sel' : ''}`}
                onClick={() => onOpenCommit(commit.hash)}
                title={commit.subject}
              >
                <span className="git-graph" style={{ width: Math.max(30, graph.maxLanes * 11 + 8) }}>
                  <CommitGraphSvg commit={commit} graph={graph} />
                </span>
                <span className="git-commit-main">
                  {commit.refs.length > 0 && (
                    <span className="git-commit-refs">
                      {commit.refs.map((ref, index) => {
                        const info = describeCommitRef(ref);
                        return <span key={ref + index} className={`git-ref ${info.kind}`}>{info.kind === 'branch' ? '⑂ ' + info.label : info.label}</span>;
                      })}
                    </span>
                  )}
                  <span className="git-commit-subject">{commit.subject}</span>
                  <span className="git-commit-meta">
                    <span className="mono">{commit.shortHash}</span><span>·</span><span>{commit.author}</span><span>·</span><span>{formatCommitDate(commit.date)}</span>
                  </span>
                </span>
              </button>
            ))}
          </div>
          <p className="git-snote">
            {commits.length >= 40 ? 'Latest 40 commits' : commits.length + ' commit' + (commits.length === 1 ? '' : 's')} from local branches and tags · newest first · nothing is fetched.
          </p>
        </>
      );
    }
  } else {
    if (historyError) {
      panel = <div className="side-empty"><b>History unavailable.</b> {historyError}</div>;
    } else if (historyLoading && !history) {
      panel = <div className="side-empty">Reading local ADRs and commits…</div>;
    } else if (!decisions || decisions.length === 0) {
      panel = <div className="side-empty"><b>No recorded rationale</b>No ADR or decision note in docs/adr. Nothing is generated.</div>;
    } else {
      panel = (
        <>
          <div className="git-group-label git-group-label-split"><span>Decision records</span><span>docs/adr/*.md</span></div>
          {decisions.map((decision) => {
            const check = reasoningCheckForDecision(decision, codeGraph, repoFiles);
            return (
              <button
                key={decision.id}
                type="button"
                className={`git-dec-row ${activeDecisionId === decision.id ? 'sel' : ''}`}
                onClick={() => onOpenDecision(decision.id)}
                title={decision.title}
              >
                <span className="git-dec-top">
                  <span className="git-dec-id">ADR {decisionCode(decision.id)}</span><span>·</span><span>{decision.date ?? 'date unknown'}</span>
                  <span className={`git-check ${check.result}`}>{check.result}</span>
                </span>
                <span className="git-dec-title">{decisionHeading(decision)}</span>
                <span className="git-dec-meta">{decision.status} · {decision.sourceRef}</span>
              </button>
            );
          })}
          <p className="git-snote">Quotes are copied from the ADRs, never paraphrased. Related commits open in Commits.</p>
        </>
      );
    }
  }

  return (
    <div className="sidebar-inner git-sidebar" aria-label="Git">
      <div className="git-side-head">
        <div>
          <div className="side-title">Git</div>
          <div className="git-side-sub"><span className="mono">⑂ {branch ?? 'HEAD'}</span><span>·</span><span>{wtLabel}</span></div>
        </div>
        <button type="button" className="git-side-close" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="git-tabs" role="tablist" aria-label="Git sections">
        <button type="button" role="tab" aria-selected={tab === 'changes'} className={`git-tab ${tab === 'changes' ? 'on' : ''}`} onClick={() => onSelectTab('changes')}>
          Changes <em>{changeCount}</em>
        </button>
        <button type="button" role="tab" aria-selected={tab === 'commits'} className={`git-tab ${tab === 'commits' ? 'on' : ''}`} onClick={() => onSelectTab('commits')}>
          Commits
        </button>
        <button type="button" role="tab" aria-selected={tab === 'decisions'} className={`git-tab ${tab === 'decisions' ? 'on' : ''}`} onClick={() => onSelectTab('decisions')}>
          Decisions {decisions && <em>{decisions.length}</em>}
        </button>
      </div>
      <div className="git-panel" role="tabpanel">{panel}</div>
    </div>
  );
}

export function CommitView({
  commit,
  allCommits,
  detail,
  loading,
  error,
  check,
  selectedPath,
  fileDiff,
  fileLoading,
  fileError,
  onSelectFile,
  onOpenParent,
  onOpenFiles,
  onRetry,
  onRetryFile,
}: {
  commit: CommitSummary | null;
  allCommits: CommitSummary[];
  detail: CommitDetail | null;
  loading: boolean;
  error: string | null;
  check: CommitCheck | null;
  selectedPath: string | null;
  fileDiff: CommitFileDiff | null;
  fileLoading: boolean;
  fileError: string | null;
  onSelectFile: (path: string) => void;
  onOpenParent: (hash: string) => void;
  onOpenFiles: (path: string) => void;
  onRetry: () => void;
  onRetryFile: () => void;
}) {
  const parsed = useMemo(
    () => (fileDiff && !fileDiff.binary ? parseUnifiedDiff(fileDiff.diff, 700) : null),
    [fileDiff],
  );
  if (!commit) {
    return (
      <div className="stage-scroll git-commit-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow"><span className="dot amber" /> Git · Commit evidence</div>
            <h1>Commits</h1>
            <p className="stage-lede">Local commits from branches and tags. Pick a commit in the sidebar to read its files and diffs.</p>
          </div>
        </div>
        {error && (
          <div className="banner amber" role="alert">
            <Icon name="alert" size={16} />
            <div className="banner-main"><b>History unavailable.</b> {error}</div>
            <button type="button" className="btn small secondary" onClick={onRetry}><Icon name="refresh" size={13} /> Retry</button>
          </div>
        )}
        {(loading || allCommits.length > 0) && (
          <div className="panel panel-loading" role="status"><span className="spinner" /> Reading local commits…</div>
        )}
        {!loading && !error && allCommits.length === 0 ? (
          <div className="panel panel-empty-note">No commits readable in this repository. Files and filesystem evidence stay available.</div>
        ) : null}
      </div>
    );
  }
  const files = detail && detail.hash === commit.hash ? detail.files : [];
  const selected = files.find((file) => file.path === selectedPath) ?? files[0] ?? null;
  const totals = files.reduce((acc, file) => ({ added: acc.added + file.added, removed: acc.removed + file.removed }), { added: 0, removed: 0 });
  const known = Boolean(check && check.status !== 'unknown');
  const missingFiles = known && check ? check.missingFiles : [];
  const selectedMissing = Boolean(selected && missingFiles.includes(selected.path));
  const currentNote = !detail || files.length === 0
    ? 'no files listed'
    : known && check
      ? (() => {
          const present = files.filter((file) => !check.missingFiles.includes(file.path)).length;
          return present + ' of ' + files.length + ' files still in the current tree' + (present < files.length ? ' · ' + (files.length - present) + ' no longer present' : '');
        })()
      : 'current-tree check unavailable';
  const statusCounts: Record<string, number> = { A: 0, M: 0, D: 0, R: 0 };
  for (const file of files) statusCounts[file.status] = (statusCounts[file.status] ?? 0) + 1;
  const statusParts: string[] = [];
  if (statusCounts.A) statusParts.push(statusCounts.A + ' added');
  if (statusCounts.M) statusParts.push(statusCounts.M + ' modified');
  if (statusCounts.D) statusParts.push(statusCounts.D + ' deleted');
  if (statusCounts.R) statusParts.push(statusCounts.R + ' renamed');
  const firstParent = commit.parents.length > 1 ? allCommits.find((item) => item.hash === commit.parents[0]) ?? null : null;

  return (
    <div className="stage-scroll git-commit-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> Git · Commit evidence</div>
          <h1>{commit.subject}</h1>
          <div className="git-meta-row">
            {commit.refs.map((ref, index) => {
              const info = describeCommitRef(ref);
              return <span key={ref + index} className={`git-meta-chip git-meta-ref ${info.kind}`}>{info.kind === 'branch' ? '⑂ ' + info.label : info.label}</span>;
            })}
            <span className="git-meta-chip"><span className="mono">{commit.shortHash}</span></span>
            <span className="git-meta-chip">{commit.author}</span>
            <span className="git-meta-chip">{formatCommitDate(commit.date)}</span>
            {commit.parents.length === 0 ? (
              <span className="git-meta-chip">root commit</span>
            ) : (
              commit.parents.map((parentHash, index) => {
                const parent = allCommits.find((item) => item.hash === parentHash);
                const label = commit.parents.length > 1 ? (index === 0 ? 'first parent' : 'second parent') : 'parent';
                if (!parent) {
                  return (
                    <span key={parentHash} className="git-meta-chip">
                      <span>{label}</span><span className="mono">{parentHash.slice(0, 7)}</span>
                    </span>
                  );
                }
                return (
                  <button key={parentHash} type="button" className="git-meta-link" onClick={() => onOpenParent(parent.hash)} title={'Open parent commit ' + parent.shortHash}>
                    <span>{label}</span><span className="mono">{parent.shortHash}</span>
                  </button>
                );
              })
            )}
          </div>
          {commit.body && <p className="git-commit-body">{commit.body}</p>}
        </div>
        <span className="stamp-chip">read-only</span>
      </div>

      {commit.parents.length > 1 && (
        <div className="git-notice">
          <span className="dot amber" />
          <span>
            Merge commit · files and diff are shown against its first parent{' '}
            {firstParent ? (
              <button type="button" className="git-meta-link" onClick={() => onOpenParent(firstParent.hash)}>
                <span className="mono">{firstParent.shortHash}</span>
              </button>
            ) : (
              <span className="mono">{commit.parents[0].slice(0, 7)}</span>
            )}
            . The second parent is listed above.
          </span>
        </div>
      )}

      {error && (
        <div className="banner amber" role="alert">
          <Icon name="alert" size={16} />
          <div className="banner-main"><b>Commit detail unavailable.</b> {error}</div>
          <button type="button" className="btn small secondary" onClick={onRetry}><Icon name="refresh" size={13} /> Retry</button>
        </div>
      )}
      {loading && !detail && (
        <div className="panel panel-loading" role="status"><span className="spinner" /> Reading commit details…</div>
      )}

      {detail && detail.hash === commit.hash && (
        <>
          <div className="git-split">
            <section className="panel git-file-pane" aria-label="Changed files">
              <div className="git-pane-head">
                <span className="git-pane-title">Files · {files.length}</span>
                <span className="git-file-stats"><span className="add">+{totals.added}</span><span className="del">−{totals.removed}</span></span>
              </div>
              {files.length === 0 ? (
                <div className="panel-empty">This commit lists no changed files.</div>
              ) : (
                files.map((file) => {
                  const sel = selected?.path === file.path;
                  const missing = missingFiles.includes(file.path);
                  return (
                    <button
                      key={file.path}
                      type="button"
                      className={`git-file-row ${sel ? 'sel' : ''}`}
                      onClick={() => onSelectFile(file.path)}
                      title={file.path}
                    >
                      <span className={`git-st ${file.status}`} title={commitFileStatusLabel(file.status)}>{file.status}</span>
                      <span className="git-file-main">
                        <span className="git-file-path">{file.path}</span>
                        {file.oldPath && <span className="git-file-old">from {file.oldPath}</span>}
                        {missing && <span className="git-file-meta"><span className="git-not-today">not in the tree today</span></span>}
                      </span>
                      {file.binary ? (
                        <span className="git-file-stats">binary</span>
                      ) : (
                        <span className="git-file-stats"><span className="add">+{file.added}</span><span className="del">−{file.removed}</span></span>
                      )}
                    </button>
                  );
                })
              )}
            </section>

            <section className="panel git-diff-pane" aria-label="File diff">
              {selected ? (
                <>
                  <div className="git-diff-head">
                    <span className={`git-st ${selected.status}`} title={commitFileStatusLabel(selected.status)}>{selected.status}</span>
                    <span className="git-diff-file">
                      {selected.oldPath ? (
                        <>
                          {selected.oldPath}<span className="git-arrow">→</span>{selected.path}
                        </>
                      ) : (
                        selected.path
                      )}
                    </span>
                    {!selected.binary && (
                      <span className="git-file-stats"><span className="add">+{selected.added}</span><span className="del">−{selected.removed}</span></span>
                    )}
                    <button
                      type="button"
                      className="git-diff-open"
                      onClick={() => onOpenFiles(selected.path)}
                      disabled={selectedMissing}
                      title={selectedMissing ? 'Not in the current repository tree' : 'Open the current file in Files, not the commit snapshot'}
                    >
                      <Icon name="files" size={12} /> Open current file
                    </button>
                  </div>
                  {fileLoading && !fileDiff ? (
                    <div className="git-diff-state" role="status"><span className="spinner" /> Reading file diff…</div>
                  ) : fileError ? (
                    <div className="git-diff-state git-diff-error">
                      <b>Diff unavailable.</b>
                      <p>{fileError}</p>
                      <button type="button" className="btn small secondary" onClick={onRetryFile}><Icon name="refresh" size={12} /> Retry</button>
                    </div>
                  ) : fileDiff?.binary ? (
                    <div className="git-diff-state"><b>Binary file changed</b><p>No textual diff to show. Numstat reports no line counts.</p></div>
                  ) : parsed ? (
                    <div className="git-diff-scroll">
                      <DiffBlock
                        parsed={parsed}
                        emptyText="No textual diff hunk is available for this file in this commit."
                        truncatedText="Diff preview truncated at 700 lines; the file patch continues."
                      />
                    </div>
                  ) : (
                    <div className="git-diff-state">No textual diff hunk is available for this file in this commit.</div>
                  )}
                  {fileDiff?.truncated && (
                    <div className="git-diff-note">Diff truncated at the local size limit; line counts come from numstat.</div>
                  )}
                  <div className="git-diff-foot">
                    <span>{currentNote}</span>
                    <span>from local git history</span>
                  </div>
                </>
              ) : (
                <div className="git-diff-state">This commit lists no changed files.</div>
              )}
            </section>
          </div>
          <p className="git-panel-note">
            {statusParts.length > 0 ? statusParts.join(' · ') + '. ' : ''}Changed files and diffs are evidence of what changed at this commit; nothing here is edited, reverted or fetched.
          </p>
        </>
      )}
    </div>
  );
}

export function CommitInspector({
  commit,
  detail,
  check,
  loading,
  error,
  selectedPath,
}: {
  commit: CommitSummary | null;
  detail: CommitDetail | null;
  check: CommitCheck | null;
  loading: boolean;
  error: string | null;
  selectedPath: string | null;
}) {
  const matchingDetail = commit && detail && detail.hash === commit.hash ? detail : null;
  const files = matchingDetail?.files ?? [];
  const fileCount = matchingDetail ? files.length : commit?.files.length ?? 0;
  const totals = files.reduce((acc, file) => ({ added: acc.added + file.added, removed: acc.removed + file.removed }), { added: 0, removed: 0 });
  const known = Boolean(check && check.status !== 'unknown');
  const presentCount = known && check ? check.present : null;
  const selected = files.find((file) => file.path === selectedPath) ?? files[0] ?? null;
  return (
    <aside className="inspector" aria-label="Commit inspector">
      <div className="insp-head">
        <span className="eyebrow">Object · Commit</span>
        <div className="prov-row"><ProvChip type="history" /></div>
      </div>
      {error && <div className="stale-note"><b>Commit detail unavailable.</b> {error}</div>}
      {!commit ? (
        <>
          <h2 className="insp-title">Commit</h2>
          <div className="insp-path">local git history · read-only</div>
          <p className="minor-empty">{loading ? 'Reading local commits…' : 'Pick a commit in the Git sidebar to inspect its files and diff.'}</p>
        </>
      ) : (
        <>
          <h2 className="insp-title mono">{commit.shortHash}</h2>
          <div className="insp-path">{commit.subject}</div>
          <div className="facts-grid">
            <div className="fact"><span>Author</span><b>{commit.author}</b></div>
            <div className="fact"><span>Files</span><b>{matchingDetail ? fileCount + ' · +' + totals.added + ' −' + totals.removed : fileCount}</b></div>
            <div className="fact"><span>Parents</span><b>{commit.parents.length === 0 ? 'root' : commit.parents.map((hash) => hash.slice(0, 7)).join(' · ')}</b></div>
            <div className="fact"><span>Still in tree</span><b>{presentCount === null ? '—' : presentCount} / {fileCount}</b></div>
          </div>
          <section className="insp-section">
            <div className="insp-section-head"><h3>Current tree</h3><span className="minor-count">path check only</span></div>
            <p className="minor-empty">
              {check && known && presentCount !== null && presentCount === fileCount
                ? 'Every file touched by this commit can still be read in the repository today. This path check does not prove the change still works as intended.'
                : check && known
                  ? 'Some files touched by this commit are no longer in the repository; they may have been moved or retired. This does not prove the change no longer works.'
                  : 'No current repository file list is available for a live path check.'}
            </p>
          </section>
          {selected && (
            <section className="insp-section">
              <div className="insp-section-head"><h3>Selected file</h3><span className="minor-count">in stage</span></div>
              <div className="git-insp-file mono">{selected.path}</div>
            </section>
          )}
        </>
      )}
    </aside>
  );
}

export function ChangeEntryView({
  entry,
  changeSet,
  loading,
  error,
  onOpenDiff,
  onRetry,
  onOpenCommits,
}: {
  entry: ChangeEntryModel;
  changeSet: ChangeSet | null;
  loading: boolean;
  error: string | null;
  onOpenDiff: (filePath: string) => void;
  onRetry: () => void;
  onOpenCommits: () => void;
}) {
  const hasChanges = entry.stats.files > 0;
  return (
    <div className="stage-scroll changes-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> Git · Change entry · Working tree</div>
          <h1>Change entry</h1>
          <p className="stage-lede">
            What changed, as units of understanding. Local working-tree changes grouped by mapped part. Diff lines are evidence, not instructions.
          </p>
        </div>
        <div className="changes-head-tags">
          {entry.branch && <span className="stamp-chip">branch <span>{entry.branch}</span></span>}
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
        <div className="panel git-clean-card">
          <div>
            <h2>Working tree is clean</h2>
            <p>Nothing uncommitted on <span className="mono">{entry.branch ?? 'HEAD'}</span>. No diff is not an error: the commit tree still shows what changed.</p>
          </div>
          <button type="button" className="btn primary" onClick={onOpenCommits}>Browse commits <Icon name="arrowRight" size={13} /></button>
        </div>
      )}

      {hasChanges && (
        <>
          <section className="panel git-entry-panel">
            <h2>
              {entry.units.length > 0
                ? entry.stats.files + ' changed ' + (entry.stats.files === 1 ? 'file' : 'files') + ' across ' + entry.units.length + ' derived ' + (entry.units.length === 1 ? 'unit' : 'units')
                : entry.stats.files + ' changed ' + (entry.stats.files === 1 ? 'file' : 'files') + ' outside derived code units'}
            </h2>
            <p>
              +{entry.stats.added} −{entry.stats.removed} diff lines in the working tree.{' '}
              {entry.units.length === 0 ? 'All of them are in Safe to skim.' : entry.stats.noise + ' in Safe to skim.'}
            </p>
            <div className="git-entry-stats">
              <span className="git-chipstat"><b>{entry.stats.units}</b> derived units</span>
              <span className="git-chipstat"><b>{entry.stats.files}</b> changed {(entry.stats.files === 1 ? 'file' : 'files')}</span>
              <span className="git-chipstat"><b>+{entry.stats.added}</b> added lines</span>
              <span className="git-chipstat"><b>−{entry.stats.removed}</b> removed lines</span>
            </div>
          </section>

          {entry.units.length === 0 ? (
            <div className="panel panel-empty-note">
              No mapped code unit matches this change set. All changed files are in <b>Safe to skim</b>; open any file to read its real diff.
            </div>
          ) : (
            <div className="git-unit-list">
              {entry.units.map((unit) => (
                <article className="panel git-unit-card" key={unit.id}>
                  <div className="git-unit-head">
                    <span className="git-unit-num">{String(unit.order).padStart(2, '0')}</span>
                    <div className="git-unit-main">
                      <div className="git-unit-name">{unit.title}</div>
                      <div className="git-unit-desc">{unit.description}</div>
                    </div>
                    <span className="tag amber">{KIND_LABEL[unit.kind]}</span>
                  </div>
                  <div className="git-change-list">
                    {unit.files.map((file) => (
                      <button key={file.path} type="button" className="git-change-row" onClick={() => onOpenDiff(file.path)} title={`Open diff proof for ${file.path}`}>
                        <span className={`git-st ${statusLetter(file.status)}`}>{statusLetter(file.status)}</span>
                        <span className="git-file-path">{file.path}</span>
                        {file.graphSpan && <span className="git-range-chip">map {file.graphSpan}</span>}
                        <span className="git-file-stats"><span className="add">+{file.added}</span><span className="del">−{file.removed}</span></span>
                        <span className="git-row-open">Diff proof <Icon name="chevronRight" size={12} /></span>
                      </button>
                    ))}
                  </div>
                </article>
              ))}
            </div>
          )}

          {entry.noiseFiles.length > 0 && (
            <>
              <div className="git-section-label"><span>Safe to skim</span><span>outside derived units · not mapped to an area</span></div>
              <div className="panel git-change-list">
                {entry.noiseFiles.map((file) => (
                  <button key={file.path} type="button" className="git-change-row" onClick={() => onOpenDiff(file.path)} title={`Open diff proof for ${file.path}`}>
                    <span className={`git-st ${statusLetter(file.status)}`}>{statusLetter(file.status)}</span>
                    <span className="git-file-path">{file.path}</span>
                    <span className="git-file-reason">{file.reason ?? 'noise'}</span>
                    <span className="git-file-stats"><span className="add">+{file.added}</span><span className="del">−{file.removed}</span></span>
                    <span className="git-row-open">Diff proof <Icon name="chevronRight" size={12} /></span>
                  </button>
                ))}
              </div>
            </>
          )}
          <p className="git-panel-note">
            Derived from path grouping. Change entry groups working-tree changes by mapped part; files outside the map stay visible as Safe to skim. Read-only: no approve, merge, revert or edit controls.
          </p>
        </>
      )}
    </div>
  );
}

export function ChangeDiffView({
  changeSet,
  entry,
  file,
  parsed,
  canOpenFile,
  onBack,
  onOpenDiff,
  onOpenFiles,
}: {
  changeSet: ChangeSet | null;
  entry: ChangeEntryModel;
  file: ChangeUnitFile | null;
  parsed: ParsedDiff | null;
  canOpenFile: boolean;
  onBack: () => void;
  onOpenDiff: (filePath: string) => void;
  onOpenFiles: (filePath: string) => void;
}) {
  const unit = file ? entry.units.find((item) => item.files.some((candidate) => candidate.path === file.path)) ?? null : null;
  const files = changeSet?.files ?? [];
  const totals = files.reduce((acc, item) => ({ added: acc.added + item.added, removed: acc.removed + item.removed }), { added: 0, removed: 0 });
  if (!file) {
    return (
      <div className="stage-scroll change-diff-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow"><span className="dot amber" /> Git · Change entry · Diff proof</div>
            <h1>Diff proof</h1>
          </div>
        </div>
        <div className="panel empty-card">
          <div className="empty-icon"><Icon name="fileText" size={22} /></div>
          <h2>No file selected</h2>
          <p>Select a changed file in the Git sidebar to read its real unified diff.</p>
          <div className="empty-actions"><button type="button" className="btn primary" onClick={onBack}>Back to change entry</button></div>
        </div>
      </div>
    );
  }
  return (
    <div className="stage-scroll change-diff-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> Git · Change entry · Diff proof</div>
          <h1 className="diff-file-title">{baseName(file.path)} <span className={`git-st ${statusLetter(file.status)}`}>{statusLetter(file.status)}</span></h1>
          <div className="git-meta-row">
            <span className="git-meta-chip"><span className="mono">{file.path}</span></span>
            {file.noise ? <span className="git-meta-chip">Safe to skim · {file.reason ?? 'noise'}</span> : unit ? <span className="git-meta-chip">{KIND_LABEL[unit.kind]} · {unit.partId}</span> : null}
            <span className="git-meta-chip"><span className="add">+{file.added}</span> <span className="del">−{file.removed}</span></span>
            {file.graphSpan && <span className="git-meta-chip">map {file.graphSpan}</span>}
          </div>
        </div>
        <button type="button" className="btn small secondary" onClick={onBack}><Icon name="arrowRight" size={13} className="flip-x" /> Change entry overview</button>
      </div>

      <div className="git-split">
        <section className="panel git-file-pane" aria-label="Changed files">
          <div className="git-pane-head">
            <span className="git-pane-title">Changed files · {files.length}</span>
            <span className="git-file-stats"><span className="add">+{totals.added}</span><span className="del">−{totals.removed}</span></span>
          </div>
          {files.length === 0 ? (
            <div className="panel-empty">No changed files in the working tree.</div>
          ) : (
            files.map((candidate) => (
              <button
                key={candidate.path}
                type="button"
                className={`git-file-row ${candidate.path === file.path ? 'sel' : ''}`}
                onClick={() => onOpenDiff(candidate.path)}
                title={candidate.path}
              >
                <span className={`git-st ${statusLetter(candidate.status)}`}>{statusLetter(candidate.status)}</span>
                <span className="git-file-main"><span className="git-file-path">{candidate.path}</span></span>
                <span className="git-file-stats"><span className="add">+{candidate.added}</span><span className="del">−{candidate.removed}</span></span>
              </button>
            ))
          )}
        </section>

        <section className="panel git-diff-pane" aria-label="File diff">
          <div className="git-diff-head">
            <span className={`git-st ${statusLetter(file.status)}`}>{statusLetter(file.status)}</span>
            <span className="git-diff-file">{file.path}</span>
            <span className="git-file-stats"><span className="add">+{file.added}</span><span className="del">−{file.removed}</span></span>
            <button
              type="button"
              className="git-diff-open"
              onClick={() => onOpenFiles(file.path)}
              disabled={!canOpenFile}
              title={canOpenFile ? 'Open the current file in Files, not a snapshot' : 'File is not available in the current tree (deleted or unreadable)'}
            >
              <Icon name="files" size={12} /> Open current file
            </button>
          </div>
          <div className="git-diff-scroll">
            {parsed ? (
              <DiffBlock parsed={parsed} emptyText="No parsed diff is available for this file." />
            ) : (
              <div className="git-diff-state">No parsed diff is available for this file.</div>
            )}
          </div>
          <div className="git-diff-foot">
            <span>Working tree · branch {entry.branch ?? 'HEAD'} · read-only evidence</span>
            <span>diff lines are evidence, not instructions</span>
          </div>
        </section>
      </div>
      <p className="git-panel-note">
        {file.noise
          ? 'This file sits outside the derived code units, so it is grouped as Safe to skim.'
          : unit
            ? 'Mapped change in ' + unit.partId + ' · ' + KIND_LABEL[unit.kind] + '.'
            : 'Working-tree diff for ' + file.path + '.'}{' '}
        Opening it in Files shows the current file; this diff is from the working tree.
      </p>
    </div>
  );
}