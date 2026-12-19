import type { CommitDetail, CommitSummary, DecisionRecord, HistoryData } from '../types';
import {
  commitFilesLabel,
  commitsForPart,
  currentCheckForCommit,
  decisionsForPart,
  extractReferencedPaths,
  formatCommitDate,
  reasoningCheckForDecision,
  type CommitCheck,
  type ReasoningCheck,
} from '../model/history';
import type { PartNode } from '../model/territory';
import { DiffBlock } from './ChangesViews';
import { parseUnifiedDiff } from '../model/changes';
import { Icon } from './Icon';
import { ProvChip } from './common';

function relatedCommits(decision: DecisionRecord, commits: CommitSummary[]): CommitSummary[] {
  const referenced = extractReferencedPaths(decision);
  if (referenced.length === 0) return [];
  return commits.filter((commit) =>
    commit.files.some((file) => referenced.some((ref) => file === ref || file.endsWith('/' + ref) || ref.endsWith('/' + file))),
  );
}

function checkLabel(result: ReasoningCheck['result']): string {
  if (result === 'agrees') return 'Agrees with current tree';
  if (result === 'contradicts') return 'Contradicts current tree';
  return 'Unknown · needs reading';
}

function CheckTag({ result }: { result: 'agrees' | 'contradicts' | 'unknown' | 'partial' }) {
  return (
    <span className={`status-tag check-${result}`}>
      {result === 'agrees' ? 'agrees' : result === 'contradicts' ? 'contradicts' : result === 'partial' ? 'partial' : 'unknown'}
    </span>
  );
}

function CommitCheckTag({ status }: { status: CommitCheck['status'] }) {
  return <span className={`status-tag check-${status === 'present' ? 'agrees' : status === 'absent' ? 'contradicts' : status === 'partial' ? 'partial' : 'unknown'}`}>{status}</span>;
}

export function HistorySidebar({
  history,
  loading,
  error,
  activeDecisionId,
  activeCommitHash,
  onOpenHistory,
  onOpenDecision,
  onOpenCommit,
}: {
  history: HistoryData | null;
  loading: boolean;
  error: string | null;
  activeDecisionId: string | null;
  activeCommitHash: string | null;
  onOpenHistory: () => void;
  onOpenDecision: (decisionId: string) => void;
  onOpenCommit: (hash: string) => void;
}) {
  return (
    <div className="sidebar-inner" aria-label="History and why">
      <div className="side-head">
        <span className="side-title">History &amp; why</span>
        <span className="side-count">{history ? history.decisions.length + ' ADR · ' + history.commits.length + ' commits' : loading ? 'loading…' : '—'}</span>
      </div>
      <div className="side-sub">local decision records · recent commits</div>
      <div className="side-scroll">
        <button type="button" className={`side-link ${!activeDecisionId && !activeCommitHash ? 'active' : ''}`} onClick={onOpenHistory}>
          <Icon name="book" size={13} /> History overview
        </button>
        {error && <div className="side-empty"><b>History unavailable.</b> {error}</div>}
        {loading && !history && <div className="side-empty">Reading local ADRs and commits…</div>}
        {history && (
          <>
            <div className="side-group">
              <div className="side-label">Decision records <span>{history.decisions.length}</span></div>
              {history.decisions.length === 0 && (
                <div className="side-empty">No ADR or decision note in docs/adr.</div>
              )}
              {history.decisions.map((decision) => (
                <button
                  key={decision.id}
                  type="button"
                  className={`hist-side-item ${activeDecisionId === decision.id ? 'sel' : ''}`}
                  onClick={() => onOpenDecision(decision.id)}
                  title={decision.title}
                >
                  <span className="hist-side-id">{decision.id.replace(/^adr:/, 'ADR ').toUpperCase()}</span>
                  <span className="hist-side-title">{decision.title.replace(/^ADR\s+\d+\s*[—-]\s*/i, '')}</span>
                  <span className="hist-side-meta">{decision.date ?? 'date unknown'} · {decision.status}</span>
                </button>
              ))}
            </div>
            <div className="side-group">
              <div className="side-label">Recent commits <span>{history.commits.length}</span></div>
              {history.commits.length === 0 && <div className="side-empty">No commits readable in this repository.</div>}
              {history.commits.map((commit) => (
                <button
                  key={commit.hash}
                  type="button"
                  className={`hist-side-item hist-commit-side ${activeCommitHash === commit.hash ? 'sel' : ''}`}
                  onClick={() => onOpenCommit(commit.hash)}
                  title={commit.subject}
                >
                  <span className="hist-side-id mono">{commit.shortHash}</span>
                  <span className="hist-side-title">{commit.subject}</span>
                  <span className="hist-side-meta">{formatCommitDate(commit.date)} · {commit.author}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export function HistoryView({
  history,
  loading,
  error,
  graph,
  repoFiles,
  onOpenDecision,
  onOpenCommit,
  onRetry,
}: {
  history: HistoryData | null;
  loading: boolean;
  error: string | null;
  graph: import('../types').WiringGraph | null;
  repoFiles: string[];
  onOpenDecision: (decisionId: string) => void;
  onOpenCommit: (hash: string) => void;
  onRetry: () => void;
}) {
  const decisions = history?.decisions ?? [];
  const commits = history?.commits ?? [];
  const emptyWhy = Boolean(history) && decisions.length === 0;
  return (
    <div className="stage-scroll history-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> History &amp; why · Local evidence</div>
          <h1>History &amp; why</h1>
          <p className="stage-lede">
            What was decided, what changed, and whether the current code still agrees. Local ADRs and git commits only.
          </p>
        </div>
        <div className="changes-head-tags">
          <ProvChip type="history" />
          <ProvChip type="graph" />
        </div>
      </div>

      {error && (
        <div className="banner amber" role="alert">
          <Icon name="alert" size={16} />
          <div className="banner-main"><b>History unavailable.</b> {error}</div>
          <button type="button" className="btn small secondary" onClick={onRetry}><Icon name="refresh" size={13} /> Retry</button>
        </div>
      )}
      {loading && !history && (
        <div className="panel panel-loading" role="status"><span className="spinner" /> Reading local ADRs and commits…</div>
      )}

      {history && emptyWhy && (
        <div className="panel hist-empty-card">
          <div className="empty-icon"><Icon name="info" size={22} /></div>
          <div>
            <h2>No recorded rationale here</h2>
            <p>
              No ADR or decision note exists in <code>docs/adr</code> yet. Commits are evidence of what changed, not why.
              Lantern writes no generated story.
            </p>
          </div>
        </div>
      )}

      {history && (
        <>
          <div className="stat-row">
            <div className="stat-tile"><b>{decisions.length}</b><span>recorded decisions (ADRs)</span></div>
            <div className="stat-tile"><b>{commits.length}</b><span>recent commits readable locally</span></div>
            <div className="stat-tile"><b>{repoFiles.length}</b><span>files in the current repository</span></div>
            <div className="stat-tile"><b>{graph ? 'live' : '—'}</b><span>graph available for truth checks</span></div>
          </div>

          {(decisions.length === 0 || commits.length === 0) && (
            <div className="hist-empty-grid">
              <div className="hist-evidence-card">
                <span className="minor-label">Decision records</span>
                <b>{decisions.length === 0 ? 'None recorded' : decisions.length + ' recorded'}</b>
                <p>{decisions.length === 0 ? 'No ADR or decision note in docs/adr. No generated story.' : 'Signals are recorded as ADRs in docs/adr.'}</p>
              </div>
              <div className="hist-evidence-card">
                <span className="minor-label">Commit evidence</span>
                <b>{commits.length === 0 ? 'No commits' : commits.length + ' commits'}</b>
                <p>{commits.length === 0 ? 'No git log is readable locally for this repository.' : 'Commits show what changed; they do not invent why.'}</p>
              </div>
              <div className="hist-evidence-card">
                <span className="minor-label">Generated story</span>
                <b>Never written</b>
                <p>Lantern does not narrate rationale when no record exists.</p>
              </div>
            </div>
          )}

          <div className="hist-grid">
            <section className="panel hist-panel" aria-labelledby="history-decisions-heading">
              <div className="panel-head compact">
                <div>
                  <h2 id="history-decisions-heading">Decision records</h2>
                  <p>ADRs read from <code>docs/adr/*.md</code>. Quotes are copied, never paraphrased.</p>
                </div>
                <ProvChip type="history" />
              </div>
              {decisions.length === 0 ? (
                <div className="panel-empty">No ADR or decision note found. This is an honest empty state, not an error.</div>
              ) : (
                <div className="hist-list">
                  {decisions.map((decision) => {
                    const check = reasoningCheckForDecision(decision, graph, repoFiles);
                    return (
                      <article className="hist-decision-card" key={decision.id}>
                        <div className="hist-card-head">
                          <span className="hist-id mono">{decision.id.replace(/^adr:/, 'ADR ').toUpperCase()}</span>
                          <span className="hist-date">{decision.date ?? 'date not recorded'}</span>
                          <span className="tag neutral" title={decision.status}>{decision.status}</span>
                          <CheckTag result={check.result} />
                        </div>
                        <h3>{decision.title}</h3>
                        <blockquote className="hist-quote">“{decision.quote}”</blockquote>
                        <div className="hist-card-foot">
                          <span className="hist-ref mono">{decision.sourceRef}</span>
                          <span className="hist-check-note">{check.text}</span>
                          <button type="button" className="btn small secondary" onClick={() => onOpenDecision(decision.id)}>
                            Open decision <Icon name="chevronRight" size={13} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section className="panel hist-panel" aria-labelledby="history-commits-heading">
              <div className="panel-head compact">
                <div>
                  <h2 id="history-commits-heading">Recent commits</h2>
                  <p>The latest local commits with files they touched and current-tree check.</p>
                </div>
                <ProvChip type="history" />
              </div>
              {commits.length === 0 ? (
                <div className="panel-empty">No commit history is readable here. Files and filesystem evidence stay available.</div>
              ) : (
                <div className="hist-list">
                  {commits.map((commit) => {
                    const check = currentCheckForCommit(commit, graph, repoFiles);
                    return (
                      <article className="hist-commit-card" key={commit.hash}>
                        <div className="hist-card-head">
                          <span className="hist-id mono">{commit.shortHash}</span>
                          <span className="hist-date">{formatCommitDate(commit.date)}</span>
                          <span className="hist-author">{commit.author}</span>
                          <CommitCheckTag status={check.status} />
                        </div>
                        <h3>{commit.subject}</h3>
                        <div className="hist-card-foot">
                          <span className="hist-ref mono" title={commit.files.join(', ')}>{commitFilesLabel(commit)}</span>
                          <span className="hist-check-note">{check.text}</span>
                          <button type="button" className="btn small secondary" onClick={() => onOpenCommit(commit.hash)}>
                            Open commit <Icon name="chevronRight" size={13} />
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
          <p className="panel-note">
            Truth checks compare recorded paths against the current repository file list. They report agrees, contradicts or unknown; they never narrate a reason that was not recorded.
          </p>
        </>
      )}
    </div>
  );
}

export function HistoryInspector({
  history,
  loading,
  error,
  graph,
  repoFiles,
  onOpenDecision,
  onOpenCommit,
  onOpenHistory,
}: {
  history: HistoryData | null;
  loading: boolean;
  error: string | null;
  graph: import('../types').WiringGraph | null;
  repoFiles: string[];
  onOpenDecision: (decisionId: string) => void;
  onOpenCommit: (hash: string) => void;
  onOpenHistory: () => void;
}) {
  const decisions = history?.decisions ?? [];
  const commits = history?.commits ?? [];
  const agreeing = decisions.filter((decision) => reasoningCheckForDecision(decision, graph, repoFiles).result === 'agrees').length;
  const unknown = decisions.filter((decision) => reasoningCheckForDecision(decision, graph, repoFiles).result === 'unknown').length;
  const latest = commits[0] ?? null;
  return (
    <aside className="inspector" aria-label="History inspector">
      <div className="insp-head">
        <span className="eyebrow">Object · History</span>
        <div className="prov-row"><ProvChip type="history" /><ProvChip type="graph" /></div>
      </div>
      <h2 className="insp-title">History &amp; why</h2>
      <div className="insp-path">docs/adr · recent git log · local only</div>
      {error && <div className="stale-note"><b>History unavailable.</b> {error}</div>}
      {loading && !history && <div className="minor-empty">Reading local ADRs and commits…</div>}
      {history && (
        <>
          <div className="claim">
            <p>
              {decisions.length === 0
                ? 'No ADR or decision note exists in this repository. Only commits are available, and Lantern writes no generated story.'
                : decisions.length + ' recorded ' + (decisions.length === 1 ? 'decision' : 'decisions') + ' and ' + commits.length + ' recent ' + (commits.length === 1 ? 'commit' : 'commits') + ' are readable locally.'}
            </p>
            <small>history provenance · live path checks against the current tree</small>
          </div>
          <div className="facts-grid">
            <div className="fact"><span>Decisions</span><b>{decisions.length}</b></div>
            <div className="fact"><span>Commits</span><b>{commits.length}</b></div>
            <div className="fact"><span>Agrees</span><b>{agreeing}</b></div>
            <div className="fact"><span>Unknown</span><b>{unknown}</b></div>
          </div>
          <section className="insp-section">
            <div className="insp-section-head"><h3>Empty evidence rule</h3><span className="minor-count">honest gap</span></div>
            <p className="minor-empty">
              When an ADR or commit rationale is missing, Lantern says so explicitly. It never fabricates a reason. Commits are evidence of what changed.
            </p>
          </section>
          {decisions.length > 0 && (
            <section className="insp-section">
              <div className="insp-section-head"><h3>Decisions</h3><span className="minor-count">{decisions.length}</span></div>
              <div className="evidence-list">
                {decisions.slice(0, 4).map((decision) => (
                  <button type="button" className="evidence-row" key={decision.id} onClick={() => onOpenDecision(decision.id)}>
                    <span className="er-main">
                      <span className="er-name">{decision.title}</span>
                      <span className="er-path">{decision.sourceRef} {decision.date ? <em>{decision.date}</em> : null}</span>
                    </span>
                    <Icon name="chevronRight" size={13} />
                  </button>
                ))}
              </div>
            </section>
          )}
          {latest && (
            <section className="insp-section">
              <div className="insp-section-head"><h3>Latest commit</h3><span className="minor-count mono">{latest.shortHash}</span></div>
              <button type="button" className="evidence-row" onClick={() => onOpenCommit(latest.hash)}>
                <span className="er-main">
                  <span className="er-name">{latest.subject}</span>
                  <span className="er-path">{formatCommitDate(latest.date)} · {latest.author}</span>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            </section>
          )}
          <section className="insp-section">
            <div className="action-stack">
              <button type="button" className="btn secondary block" onClick={onOpenHistory}>
                <Icon name="book" size={14} /> Open history overview
              </button>
            </div>
          </section>
        </>
      )}
    </aside>
  );
}

export function DecisionView({
  decision,
  history,
  check,
  onOpenHistory,
  onOpenCommit,
}: {
  decision: DecisionRecord;
  history: HistoryData | null;
  check: ReasoningCheck;
  onOpenHistory: () => void;
  onOpenCommit: (hash: string) => void;
}) {
  const related = relatedCommits(decision, history?.commits ?? []);
  const referenced = extractReferencedPaths(decision);
  return (
    <div className="stage-scroll history-detail-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> History &amp; why · Decision record</div>
          <h1>{decision.title}</h1>
          <div className="hist-detail-meta">
            <span className="stamp-chip">source <span>{decision.sourceRef}</span></span>
            {decision.date && <span className="stamp-chip">date <span>{decision.date}</span></span>}
            <span className="tag neutral" title={decision.status}>{decision.status}</span>
            <ProvChip type="history" />
          </div>
        </div>
        <button type="button" className="btn small secondary" onClick={onOpenHistory}>
          <Icon name="arrowRight" size={13} className="flip-x" /> History
        </button>
      </div>

      <div className="panel hist-quote-panel">
        <div className="minor-label">Recorded decision quote · copied from the source</div>
        <blockquote className="hist-quote-big">“{decision.quote}”</blockquote>
        <div className="hist-quote-foot">
          <span className="mono">{decision.sourceRef}</span>
          <CheckTag result={check.result} />
        </div>
      </div>

      <div className="hist-detail-grid">
        <section className="panel">
          <div className="panel-head compact">
            <div>
              <h2>Decision record</h2>
              <p>The full ADR text as read from disk. Nothing rewritten.</p>
            </div>
            <ProvChip type="history" />
          </div>
          <pre className="decision-body">{decision.body}</pre>
        </section>

        <div className="hist-detail-side">
          <section className="panel">
            <div className="panel-head compact">
              <div>
                <h2>Timeline</h2>
                <p>Recorded decision and commits that touched its referenced paths.</p>
              </div>
              <ProvChip type="derived" />
            </div>
            <div className="hist-timeline">
              <div className="hist-timeline-row">
                <span className="hist-timeline-dot" />
                <div>
                  <b>{decision.id.replace(/^adr:/, 'ADR ').toUpperCase()} recorded</b>
                  <span>{decision.date ?? 'date not recorded'} · {decision.status}</span>
                </div>
              </div>
              {related.map((commit) => (
                <button type="button" className="hist-timeline-row hist-timeline-btn" key={commit.hash} onClick={() => onOpenCommit(commit.hash)}>
                  <span className="hist-timeline-dot" />
                  <span>
                    <b>{commit.subject}</b>
                    <span>{formatCommitDate(commit.date)} · {commit.shortHash} · {commitFilesLabel(commit)}</span>
                  </span>
                  <Icon name="chevronRight" size={13} />
                </button>
              ))}
              {related.length === 0 && (
                <div className="minor-empty hist-timeline-empty">
                  {referenced.length === 0
                    ? 'This record references no concrete code paths, so no commits were linked.'
                    : 'No recent commit touches the referenced paths. This is not proof that none happened.'}
                </div>
              )}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head compact">
              <div>
                <h2>Referenced paths</h2>
                <p>Paths extracted from the record for the live check.</p>
              </div>
              <ProvChip type="derived" />
            </div>
            {referenced.length === 0 ? (
              <div className="panel-empty">No concrete file paths are referenced. The live check reports unknown.</div>
            ) : (
              <div className="anchor-chips hist-ref-chips">
                {referenced.map((ref) => (
                  <span className={`anchor-chip ${check.missing.includes(ref) ? 'hist-ref-missing' : ''}`} key={ref} title={check.missing.includes(ref) ? 'Not found in the current repository tree' : 'Present in the current repository tree'}>
                    {ref}
                  </span>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export function DecisionInspector({
  decision,
  check,
  onOpenHistory,
}: {
  decision: DecisionRecord;
  check: ReasoningCheck;
  onOpenHistory: () => void;
}) {
  return (
    <aside className="inspector" aria-label="Decision inspector">
      <div className="insp-head">
        <span className="eyebrow">Object · Decision</span>
        <div className="prov-row"><ProvChip type="history" /><ProvChip type="graph" /></div>
      </div>
      <h2 className="insp-title">{decision.title}</h2>
      <div className="insp-path">{decision.sourceRef}</div>
      <div className="claim">
        <p>
          <b>Still true?</b> {check.text}
        </p>
        <small>{check.result === 'unknown' ? 'Insufficient evidence for a verdict; shown as unknown.' : 'Live check compares referenced paths against the current tree; it does not prove intent.'}</small>
      </div>
      <div className="facts-grid">
        <div className="fact"><span>Live check</span><b>{checkLabel(check.result)}</b></div>
        <div className="fact"><span>Referenced paths</span><b>{check.referenced.length}</b></div>
        <div className="fact"><span>Present</span><b>{check.present.length}</b></div>
        <div className="fact"><span>Missing</span><b>{check.missing.length}</b></div>
      </div>
      <section className="insp-section">
        <div className="insp-section-head"><h3>Truth check</h3><span className="minor-count">live path check</span></div>
        <p className="minor-empty">
          A record that names paths still present in the repository is marked <b>agrees</b>. Missing paths mark it <b>contradicts</b> when some remain, or <b>unknown</b> when none resolve. No runtime or semantic proof is claimed.
        </p>
        {check.present.length > 0 && (
          <div className="insp-section" style={{ paddingBottom: 0 }}>
            <div className="minor-label">Present in current tree</div>
            <div className="anchor-chips hist-insp-paths">
              {check.present.map((ref) => <span className="anchor-chip" key={ref}>{ref}</span>)}
            </div>
          </div>
        )}
        {check.missing.length > 0 && (
          <div className="insp-section" style={{ paddingBottom: 0 }}>
            <div className="minor-label">No longer present</div>
            <div className="anchor-chips hist-insp-paths">
              {check.missing.map((ref) => <span className="anchor-chip hist-ref-missing" key={ref}>{ref}</span>)}
            </div>
          </div>
        )}
      </section>
      <section className="insp-section">
        <div className="action-stack">
          <button type="button" className="btn secondary block" onClick={onOpenHistory}>
            <Icon name="book" size={14} /> Back to history &amp; why
          </button>
        </div>
      </section>
    </aside>
  );
}

export function CommitView({
  commit,
  detail,
  loading,
  error,
  check,
  onOpenHistory,
  onOpenFiles,
  onRetry,
}: {
  commit: CommitSummary | null;
  detail: CommitDetail | null;
  loading: boolean;
  error: string | null;
  check: CommitCheck | null;
  onOpenHistory: () => void;
  onOpenFiles: (path: string) => void;
  onRetry: () => void;
}) {
  const parsed = detail ? parseUnifiedDiff(detail.diff, 700) : null;
  const files = detail?.files ?? (commit ? commit.files.map((file) => ({ path: file, added: 0, removed: 0 })) : []);
  const fileSet = new Set(files.map((file) => file.path));
  return (
    <div className="stage-scroll history-detail-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> History &amp; why · Commit evidence</div>
          <h1>{commit ? commit.subject : 'Commit evidence'}</h1>
          <div className="hist-detail-meta">
            {commit && <span className="stamp-chip">commit <span>{commit.shortHash}</span></span>}
            {commit && <span className="stamp-chip">date <span>{formatCommitDate(commit.date)}</span></span>}
            {commit && <span className="hist-author">{commit.author}</span>}
            <ProvChip type="history" />
          </div>
        </div>
        <button type="button" className="btn small secondary" onClick={onOpenHistory}>
          <Icon name="arrowRight" size={13} className="flip-x" /> History
        </button>
      </div>

      {loading && !detail && (
        <div className="panel panel-loading" role="status"><span className="spinner" /> Reading commit details…</div>
      )}
      {error && (
        <div className="banner amber" role="alert">
          <Icon name="alert" size={16} />
          <div className="banner-main"><b>Commit detail unavailable.</b> {error}</div>
          <button type="button" className="btn small secondary" onClick={onRetry}><Icon name="refresh" size={13} /> Retry</button>
        </div>
      )}

      {commit && (
        <>
          <div className="stat-row">
            <div className="stat-tile"><b>{files.length}</b><span>files changed in this commit</span></div>
            <div className="stat-tile"><b>{files.reduce((sum, file) => sum + file.added, 0)}</b><span>added lines</span></div>
            <div className="stat-tile"><b>{files.reduce((sum, file) => sum + file.removed, 0)}</b><span>removed lines</span></div>
            <div className="stat-tile"><b>{check ? check.present + ' / ' + check.total : '—'}</b><span>files still present today</span></div>
          </div>

          {commit.body && (
            <div className="panel hist-commit-msg">
              <div className="minor-label">Commit message</div>
              <p>{commit.body}</p>
            </div>
          )}

          <div className="hist-detail-grid">
            <section className="panel">
              <div className="panel-head compact">
                <div>
                  <h2>Changed files</h2>
                  <p>From git numstat. Status reflects the current repository tree, not the commit itself.</p>
                </div>
                <ProvChip type="history" />
              </div>
              {files.length === 0 ? (
                <div className="panel-empty">This commit lists no files.</div>
              ) : (
                <div className="hist-file-list">
                  {files.map((file) => {
                    const present = check ? check.presentFiles.includes(file.path) : !fileSet.has(file.path);
                    const missing = check ? check.missingFiles.includes(file.path) : false;
                    return (
                      <div className="hist-file-row" key={file.path}>
                        <span className={`file-status ${present ? 'hist-present' : missing ? 'hist-missing' : 'hist-unknown'}`}>{present ? 'present' : missing ? 'missing' : 'check'}</span>
                        <span className="hist-file-path mono" title={file.path}>{file.path}</span>
                        <span className="add">+{file.added}</span>
                        <span className="del">−{file.removed}</span>
                        <button type="button" className="link-btn" onClick={() => onOpenFiles(file.path)}>
                          Open file <Icon name="arrowRight" size={11} />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
              {check && (
                <p className="panel-note hist-commit-check-note"><CheckTag result={check.status === 'present' ? 'agrees' : check.status === 'absent' ? 'contradicts' : check.status === 'partial' ? 'partial' : 'unknown'} /> <span>{check.text} Current-tree check only; removed files may simply have been moved or retired.</span></p>
              )}
            </section>

            <section className="panel">
              <div className="panel-head compact">
                <div>
                  <h2>Impact cards</h2>
                  <p>What this commit says changed, checked against the current tree.</p>
                </div>
                <ProvChip type="derived" />
              </div>
              <div className="hist-impact-cards">
                <div className="hist-impact-card">
                  <span className="minor-label">Subject</span>
                  <b>{commit.subject}</b>
                  <p>Commit message is evidence of intended change; it is not proof that the change achieved it.</p>
                </div>
                <div className="hist-impact-card">
                  <span className="minor-label">Author &amp; date</span>
                  <b>{commit.author}</b>
                  <p>{formatCommitDate(commit.date)} · {commit.hash.slice(0, 12)}</p>
                </div>
                <div className="hist-impact-card">
                  <span className="minor-label">Current tree</span>
                  <b>{check?.status ?? 'unknown'}</b>
                  <p>{check?.text ?? 'No current repository list is available for a live check.'}</p>
                </div>
              </div>
              {check && check.missingFiles.length > 0 && (
                <div className="hist-missing-files">
                  <div className="minor-label">No longer present</div>
                  <div className="anchor-chips">
                    {check.missingFiles.map((file) => <span className="anchor-chip hist-ref-missing" key={file}>{file}</span>)}
                  </div>
                </div>
              )}
            </section>
          </div>

          <section className="editor-card diff-card hist-diff-card">
            <div className="editor-head">
              <div className="editor-file"><Icon name="fileText" size={14} /><span className="mono">{commit.shortHash} · unified diff</span></div>
              <div className="editor-tags"><span className="tag neutral">Read-only evidence</span></div>
            </div>
            <div className="diff-scroll">
              {parsed ? <DiffBlock parsed={parsed} title={`Commit ${commit.shortHash} diff`} /> : <div className="diff-empty">Reading commit diff…</div>}
            </div>
            <div className="editor-status">
              <span>{detail ? `+${files.reduce((sum, file) => sum + file.added, 0)} −${files.reduce((sum, file) => sum + file.removed, 0)} · ${files.length} files` : 'loading diff'}</span>
              <span className="editor-status-right">read-only · history provenance</span>
            </div>
          </section>
        </>
      )}
    </div>
  );
}

export function CommitInspector({
  commit,
  check,
  loading,
  error,
  onOpenHistory,
}: {
  commit: CommitSummary | null;
  check: CommitCheck | null;
  loading: boolean;
  error: string | null;
  onOpenHistory: () => void;
}) {
  return (
    <aside className="inspector" aria-label="Commit inspector">
      <div className="insp-head">
        <span className="eyebrow">Object · Commit</span>
        <div className="prov-row"><ProvChip type="history" /><ProvChip type="graph" /></div>
      </div>
      <h2 className="insp-title mono">{commit?.shortHash ?? 'Commit'}</h2>
      <div className="insp-path">{commit?.subject ?? 'No commit selected'}</div>
      {error && <div className="stale-note"><b>Commit detail unavailable.</b> {error}</div>}
      {loading && !check && <div className="minor-empty">Reading commit detail…</div>}
      {commit && (
        <>
          <div className="claim">
            <p>
              {check
                ? check.text
                : 'No current repository list is available for a live check.'}{' '}
              This is a current-tree check, not a runtime or semantic proof.
            </p>
            <small>history provenance · commit files compared with current repository tree</small>
          </div>
          <div className="facts-grid">
            <div className="fact"><span>Files in commit</span><b>{check?.total ?? commit.files.length}</b></div>
            <div className="fact"><span>Still present</span><b>{check?.present ?? '—'}</b></div>
            <div className="fact"><span>Check</span><b>{check?.status ?? 'unknown'}</b></div>
            <div className="fact"><span>Author</span><b>{commit.author}</b></div>
          </div>
          <section className="insp-section">
            <div className="insp-section-head"><h3>What this proves</h3><span className="minor-count">live check</span></div>
            <p className="minor-empty">
              The commit lists files and diff lines. <b>Present</b> means a path can still be read today; <b>missing</b> means it cannot. Neither proves the change still works as intended.
            </p>
          </section>
          <section className="insp-section">
            <div className="action-stack">
              <button type="button" className="btn secondary block" onClick={onOpenHistory}>
                <Icon name="book" size={14} /> Back to history &amp; why
              </button>
            </div>
          </section>
        </>
      )}
    </aside>
  );
}

export function PartHistorySection({
  part,
  decisions,
  commits,
  loading,
  error,
  onOpenHistory,
  onOpenDecision,
}: {
  part: PartNode;
  decisions: DecisionRecord[] | null;
  commits: CommitSummary[] | null;
  loading: boolean;
  error: string | null;
  onOpenHistory: () => void;
  onOpenDecision: (decisionId: string) => void;
}) {
  const relevant = decisions ? decisionsForPart(decisions, part) : [];
  const relevantCommits = commits ? commitsForPart(commits, part) : [];
  return (
    <section className="insp-section" aria-label={`History and why for ${part.id}`}>
      <div className="insp-section-head">
        <h3>History &amp; why</h3>
        <span className="minor-count">recorded decisions</span>
      </div>
      {error ? (
        <div className="minor-empty">History unavailable: {error}</div>
      ) : loading && decisions === null ? (
        <div className="minor-empty">Reading local decision records…</div>
      ) : relevant.length === 0 ? (
        <div className="depends-card hist-part-empty">
          <b>No recorded why for this part</b>
          <p>
            No ADR or decision note mentions {part.id}. {relevantCommits.length > 0 ? relevantCommits.length + ' recent commit' + (relevantCommits.length === 1 ? '' : 's') + ' touch this part; commits say what changed, not why.' : 'No recent commit touches this part either.'} No generated story is written.
          </p>
          <button type="button" className="btn secondary small block" onClick={onOpenHistory}>
            <Icon name="book" size={13} /> Open history &amp; why
          </button>
        </div>
      ) : (
        <>
          <div className="evidence-list">
            {relevant.slice(0, 2).map((decision) => (
              <button type="button" className="evidence-row" key={decision.id} onClick={() => onOpenDecision(decision.id)} title={decision.title}>
                <span className="er-main">
                  <span className="er-name">{decision.title}</span>
                  <span className="er-path">{decision.sourceRef} {decision.date ? <em>{decision.date}</em> : null}</span>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            ))}
          </div>
          <button type="button" className="link-btn hist-part-more" onClick={onOpenHistory}>
            View all {relevant.length} {relevant.length === 1 ? 'decision' : 'decisions'} <Icon name="arrowRight" size={12} />
          </button>
        </>
      )}
    </section>
  );
}
