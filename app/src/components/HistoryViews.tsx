import type { CommitSummary, DecisionRecord, HistoryData } from '../types';
import {
  commitFilesLabel,
  commitsForPart,
  decisionsForPart,
  extractReferencedPaths,
  formatCommitDate,
  type ReasoningCheck,
} from '../model/history';
import type { PartNode } from '../model/territory';
import { Icon } from './Icon';
import { ProvChip } from './common';

function relatedCommits(decision: DecisionRecord, commits: CommitSummary[]): CommitSummary[] {
  const referenced = extractReferencedPaths(decision);
  if (referenced.length === 0) return [];
  return commits.filter((commit) =>
    commit.files.some((file) => referenced.some((ref) => file === ref || file.endsWith('/' + ref) || ref.endsWith('/' + file))),
  );
}

export function CheckTag({ result }: { result: 'agrees' | 'contradicts' | 'unknown' | 'partial' }) {
  return (
    <span className={`status-tag check-${result}`}>
      {result === 'agrees' ? 'agrees' : result === 'contradicts' ? 'contradicts' : result === 'partial' ? 'partial' : 'unknown'}
    </span>
  );
}

export function DecisionView({
  decision,
  history,
  check,
  onOpenCommit,
}: {
  decision: DecisionRecord;
  history: HistoryData | null;
  check: ReasoningCheck;
  onOpenCommit: (hash: string) => void;
}) {
  const related = relatedCommits(decision, history?.commits ?? []);
  const referenced = extractReferencedPaths(decision);
  return (
    <div className="stage-scroll history-detail-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow"><span className="dot amber" /> Git · Decision record</div>
          <h1>{decision.title}</h1>
          <div className="hist-detail-meta">
            <span className="stamp-chip">source <span>{decision.sourceRef}</span></span>
            {decision.date && <span className="stamp-chip">date <span>{decision.date}</span></span>}
            <span className="tag neutral" title={decision.status}>{decision.status}</span>
            <CheckTag result={check.result} />
            <ProvChip type="history" />
          </div>
        </div>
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
                  <b>{decision.id.replace(/^adr:/i, 'ADR ').toUpperCase()} recorded</b>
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
      <p className="panel-note">
        Truth checks compare recorded paths against the current repository file list. They report agrees, contradicts or unknown; they never narrate a reason that was not recorded.
      </p>
    </div>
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