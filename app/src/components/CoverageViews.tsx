import {
  statusLabel,
  type ChapterProgress,
  type ChapterStatus,
  type CoverageOverview,
  type SyllabusConcept,
  type SyllabusModel,
} from '../model/coverage';
import { Icon } from './Icon';
import { ProvChip } from './common';

function formatCount(value: number, singular: string, plural = singular + 's'): string {
  return value + ' ' + (value === 1 ? singular : plural);
}

function chapterTitle(overview: CoverageOverview, chapterId: string): string {
  return overview.chapters.find((item) => item.chapter.id === chapterId)?.chapter.title ?? chapterId;
}

function StatusTag({ status }: { status: ChapterStatus }) {
  return <span className={`status-tag status-${status}`}>{statusLabel(status)}</span>;
}

function progressPercent(overview: CoverageOverview): number {
  const total = overview.chapters.reduce((sum, item) => sum + item.concepts.length, 0);
  const done = overview.chapters.reduce((sum, item) => sum + item.progressCount, 0);
  return total === 0 ? 0 : Math.round((done / total) * 100);
}

export function SyllabusSidebar({
  overview,
  activeChapterId,
  onOpenSyllabus,
  onOpenChapter,
}: {
  overview: CoverageOverview;
  activeChapterId: string | null;
  onOpenSyllabus: () => void;
  onOpenChapter: (chapterId: string) => void;
}) {
  return (
    <div className="sidebar-inner" aria-label="Syllabus chapters">
      <div className="side-head">
        <span className="side-title">Syllabus</span>
        <span className="side-count">{formatCount(overview.chapters.length, 'chapter')}</span>
      </div>
      <div className="side-sub">ordered coverage · prerequisites advisory</div>
      <div className="side-scroll">
        <button type="button" className="side-link" onClick={onOpenSyllabus}>
          <Icon name="book" size={13} /> Syllabus overview
        </button>
        {overview.chapters.map((item) => (
          <button
            key={item.chapter.id}
            type="button"
            className={`syl-side-item ${activeChapterId === item.chapter.id ? 'sel' : ''}`}
            onClick={() => onOpenChapter(item.chapter.id)}
          >
            <span className="syl-side-num">{String(item.chapter.order).padStart(2, '0')}</span>
            <span className="syl-side-main">
              <span className="syl-side-title">{item.chapter.title}</span>
              <span className="syl-side-meta">
                {item.staleCount > 0
                  ? item.coveredCount + ' covered · ' + item.staleCount + ' stale'
                  : item.coveredCount + '/' + item.chapter.concepts.length + ' concepts · ' + statusLabel(item.status)}
              </span>
            </span>
            <span className={`cov-mini cov-${item.status}`} />
          </button>
        ))}
        {overview.chapters.length === 0 && <div className="side-empty">Syllabus needs a readable code map.</div>}
      </div>
    </div>
  );
}

export function CoverageInspector({
  syllabus,
  overview,
  onOpenSyllabus,
  onOpenChapter,
}: {
  syllabus: SyllabusModel | null;
  overview: CoverageOverview;
  onOpenSyllabus: () => void;
  onOpenChapter: (chapterId: string) => void;
}) {
  const next = overview.nextChapter;
  return (
    <aside className="inspector" aria-label="Coverage inspector">
      <div className="insp-head">
        <span className="eyebrow">Coverage · Overlay</span>
        <div className="prov-row">
          <ProvChip type="derived" />
        </div>
      </div>
      <h2 className="insp-title">Coverage &amp; syllabus</h2>
      <div className="insp-path">Whole system · local progress</div>

      <div className="claim">
        <p>
          Coverage is derived from local visits and anchor hashes. A covered concept turns stale when its anchor span or
          body hash changes; progress is never reset silently and prerequisites never lock a chapter.
        </p>
        <small>{syllabus?.rule ?? 'No code map is loaded; coverage stays empty.'}</small>
      </div>

      <div className="facts-grid">
        <div className="fact">
          <span>Covered chapters</span>
          <b>{overview.coveredChapters} / {overview.chapters.length}</b>
        </div>
        <div className="fact">
          <span>Stale</span>
          <b>{overview.staleChapters}</b>
        </div>
        <div className="fact">
          <span>In progress</span>
          <b>{overview.inProgressChapters}</b>
        </div>
        <div className="fact">
          <span>Not started</span>
          <b>{overview.notStartedChapters}</b>
        </div>
        <div className="fact">
          <span>Concepts covered</span>
          <b>{overview.coveredConcepts} / {overview.totalConcepts}</b>
        </div>
        <div className="fact">
          <span>Stale concepts</span>
          <b>{overview.staleConcepts}</b>
        </div>
      </div>

      {next ? (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>{next.status === 'stale' ? 'Needs revalidation' : 'Next up'}</h3>
            <span className="minor-count">chapter {String(next.chapter.order).padStart(2, '0')}</span>
          </div>
          <button type="button" className="evidence-row" onClick={() => onOpenChapter(next.chapter.id)}>
            <span className="er-main">
              <span className="er-name">{next.chapter.title}</span>
              <span className="er-path">{statusLabel(next.status)} · {next.progressCount}/{next.chapter.concepts.length} concepts</span>
            </span>
            <Icon name="chevronRight" size={13} />
          </button>
          <div className="action-stack" style={{ marginTop: 8 }}>
            <button type="button" className="btn primary block" onClick={() => onOpenChapter(next.chapter.id)}>
              <Icon name="book" size={14} /> {next.status === 'stale' ? 'Revisit chapter' : 'Open chapter'} {String(next.chapter.order).padStart(2, '0')}
            </button>
          </div>
        </section>
      ) : (
        <div className="minor-empty">All chapters are covered and fresh. Re-read any chapter from the Syllabus list.</div>
      )}

      <section className="insp-section">
        <div className="action-stack">
          <button type="button" className="btn secondary block" onClick={onOpenSyllabus}>
            <Icon name="book" size={14} /> Open territory syllabus
          </button>
        </div>
        <p className="minor-empty" style={{ marginTop: 7 }}>
          Progress is stored only on this Mac. Stale chapters stay in place until re-read or refreshed.
        </p>
      </section>
    </aside>
  );
}

export function SyllabusInspector({
  syllabus,
  overview,
  onOpenChapter,
}: {
  syllabus: SyllabusModel | null;
  overview: CoverageOverview;
  onOpenChapter: (chapterId: string) => void;
}) {
  const next = overview.nextChapter;
  return (
    <aside className="inspector" aria-label="Syllabus inspector">
      <div className="insp-head">
        <span className="eyebrow">Coverage · Syllabus</span>
        <div className="prov-row">
          <ProvChip type="derived" />
        </div>
      </div>
      <h2 className="insp-title">Territory syllabus</h2>
      <div className="insp-path">{overview.chapters.length} ordered chapters · anchors from the code map</div>
      <div className="claim">
        <p>
          Chapters follow the system from orientation to one resolved path, one concept at a time. Prerequisites are
          advisory; any chapter can be opened in any order.
        </p>
        <small>{syllabus?.rule}</small>
      </div>
      <div className="facts-grid">
        <div className="fact">
          <span>Chapters</span>
          <b>{overview.chapters.length}</b>
        </div>
        <div className="fact">
          <span>Covered</span>
          <b>{overview.coveredChapters}</b>
        </div>
        <div className="fact">
          <span>Stale</span>
          <b>{overview.staleChapters}</b>
        </div>
        <div className="fact">
          <span>Concepts</span>
          <b>{overview.coveredConcepts}/{overview.totalConcepts}</b>
        </div>
      </div>
      {next && (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>{next.status === 'stale' ? 'Revisit first' : 'Continue'}</h3>
            <span className="minor-count">chapter {String(next.chapter.order).padStart(2, '0')}</span>
          </div>
          <button type="button" className="evidence-row" onClick={() => onOpenChapter(next.chapter.id)}>
            <span className="er-main">
              <span className="er-name">{next.chapter.title}</span>
              <span className="er-path">{statusLabel(next.status)} · {next.chapter.concepts.length} concepts</span>
            </span>
            <Icon name="chevronRight" size={13} />
          </button>
        </section>
      )}
      {overview.staleChapters > 0 && (
        <div className="insp-section">
          <div className="heading-note">Stale chapters keep their progress and stay visible until re-read or refreshed.</div>
        </div>
      )}
    </aside>
  );
}

export function SyllabusView({
  overview,
  onOpenChapter,
}: {
  overview: CoverageOverview;
  onOpenChapter: (chapterId: string) => void;
}) {
  const percent = progressPercent(overview);
  return (
    <div className="stage-scroll syllabus-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow">
            <span className="dot blue" /> Coverage · Territory syllabus
          </div>
          <h1>Coverage &amp; territory syllabus</h1>
          <p className="stage-lede">
            Ordered chapters over the current system. Each concept is anchored in the Trail code map; staleness is derived
            from anchor hashes, never guessed.
          </p>
        </div>
        <div className="stamp-chip">
          graph <span>{overview.chapters.length > 0 ? percent + '%' : '—'}</span>
        </div>
      </div>

      <div className="panel syl-summary">
        <div className="syl-summary-top">
          <div>
            <div className="minor-label">Local progress</div>
            <div className="syl-progress-number">{overview.coveredConcepts + overview.staleConcepts} of {overview.totalConcepts} concepts visited</div>
          </div>
          <div className="syl-summary-tags">
            <span className="status-tag status-covered">{overview.coveredChapters} covered</span>
            <span className="status-tag status-stale">{overview.staleChapters} stale</span>
            <span className="status-tag status-in_progress">{overview.inProgressChapters} in progress</span>
            <span className="status-tag status-not_started">{overview.notStartedChapters} not started</span>
          </div>
        </div>
        <div className="progress-track" aria-label={`Syllabus progress ${percent}%`}>
          <i style={{ width: `${percent}%` }} />
        </div>
        {overview.staleChapters > 0 && (
          <div className="syl-stale-line">
            <Icon name="alert" size={13} /> {overview.staleChapters} covered {overview.staleChapters === 1 ? 'chapter is' : 'chapters are'} stale because covered anchors changed. Nothing was reset.
          </div>
        )}
      </div>

      {overview.chapters.length === 0 ? (
        <div className="panel empty-card">
          <div className="empty-icon">
            <Icon name="book" size={22} />
          </div>
          <h2>No syllabus yet</h2>
          <p>A readable Trail code map with areas is needed to derive ordered chapters. Refresh the code map or open another repository.</p>
        </div>
      ) : (
        <div className="syl-list">
          {overview.chapters.map((item) => (
            <button
              key={item.chapter.id}
              type="button"
              className={`syl-row status-${item.status}`}
              onClick={() => onOpenChapter(item.chapter.id)}
            >
              <span className="syl-num">{String(item.chapter.order).padStart(2, '0')}</span>
              <span className="syl-main">
                <span className="syl-row-head">
                  <span className="syl-title">{item.chapter.title}</span>
                  <StatusTag status={item.status} />
                </span>
                <span className="syl-goal">{item.chapter.goal}</span>
                <span className="syl-meta">
                  {item.coveredCount}/{item.chapter.concepts.length} concepts covered
                  {item.staleCount > 0 ? ` · ${item.staleCount} stale` : ''}
                  {item.chapter.prerequisites.length > 0 ? ' · prerequisites advisory' : ''}
                </span>
              </span>
              <Icon name="chevronRight" size={14} />
            </button>
          ))}
        </div>
      )}
      <p className="panel-note">
        Derived deterministically from human areas (or derived path groups when no reading exists), entry candidates,
        hotspots and the top resolved path. Progress is local only and prerequisites never lock a chapter.
      </p>
    </div>
  );
}

export function ChapterView({
  item,
  overview,
  onOpenSyllabus,
  onOpenChapter,
  onOpenAnchor,
  onMarkConcept,
  onMarkChapter,
}: {
  item: ChapterProgress;
  overview: CoverageOverview;
  onOpenSyllabus: () => void;
  onOpenChapter: (chapterId: string) => void;
  onOpenAnchor: (filePath: string) => void;
  onMarkConcept: (concept: SyllabusConcept) => void;
  onMarkChapter: () => void;
}) {
  const { chapter } = item;
  const staleConcepts = item.concepts.filter((concept) => concept.status === 'stale');
  const nextId = chapter.unlocks[0] ?? null;
  const prerequisites = chapter.prerequisites.map((id) => chapterTitle(overview, id));
  const percent = chapter.concepts.length === 0 ? 0 : Math.round((item.progressCount / chapter.concepts.length) * 100);
  return (
    <div className="stage-scroll chapter-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow">
            <span className="dot blue" /> Chapter {String(chapter.order).padStart(2, '0')} of {String(overview.chapters.length).padStart(2, '0')} · Syllabus
          </div>
          <h1>{chapter.title}</h1>
          <p className="stage-lede">{chapter.goal}</p>
        </div>
        <button type="button" className="btn small secondary" onClick={onOpenSyllabus}>
          <Icon name="arrowRight" size={13} className="flip-x" /> Syllabus
        </button>
      </div>

      {item.status === 'stale' && (
        <div className="banner amber" role="status">
          <Icon name="alert" size={16} />
          <div className="banner-main">
            <b>Code changed after this chapter was covered.</b> Expired {staleConcepts.length === 1 ? 'concept' : 'concepts'}:{' '}
            {staleConcepts.map((concept) => concept.concept.title).join(', ')}. Progress was not reset; refresh or re-read this chapter to revalidate it.
            <div className="banner-details">Stale anchors keep their covered history; prerequisites stay advisory.</div>
          </div>
          <button type="button" className="btn small secondary" onClick={onMarkChapter}>
            <Icon name="refresh" size={13} /> Refresh chapter
          </button>
        </div>
      )}

      <div className="panel chap-summary">
        <div className="chap-summary-head">
          <div className="chap-progress-main">
            <StatusTag status={item.status} />
            <span className="chap-progress-text">
              {item.coveredCount} of {chapter.concepts.length} concepts covered{item.staleCount > 0 ? ` · ${item.staleCount} stale` : ''}
            </span>
          </div>
          <span className="stamp-chip">visited <span>{percent}%</span></span>
        </div>
        <div className="progress-track">
          <i style={{ width: `${percent}%` }} />
        </div>
        <div className="chap-meta">
          <span>
            <b>Prerequisites (advisory):</b> {prerequisites.length > 0 ? prerequisites.join(', ') : 'none'}
          </span>
          {chapter.unlocks.length > 0 && (
            <span>
              <b>Unlocks:</b> {chapter.unlocks.map((id) => chapterTitle(overview, id)).join(', ')}
            </span>
          )}
        </div>
      </div>

      <div className="concept-list">
        {item.concepts.map((conceptItem) => {
          const concept = conceptItem.concept;
          return (
            <article className={`concept-card ${conceptItem.status === 'stale' ? 'stale' : conceptItem.status === 'covered' ? 'covered' : ''}`} key={concept.id}>
              <div className="concept-head">
                <span className="concept-num">{concept.order}</span>
                <div className="concept-title-main">
                  <div className="concept-title">
                    {concept.title} <span className="kind-tag">{concept.kind}</span>
                  </div>
                  <p className="concept-desc">{concept.description}</p>
                </div>
                <span className={`status-tag status-${conceptItem.status === 'covered' ? 'covered' : conceptItem.status === 'stale' ? 'stale' : 'not_started'}`}>
                  {conceptItem.status.replace('_', ' ')}
                </span>
              </div>
              <div className="concept-anchors">
                <span className="minor-label">Anchors</span>
                <div className="anchor-chips">
                  {concept.anchors.map((anchor) => (
                    <button
                      type="button"
                      className="anchor-chip anchor-chip-btn"
                      key={anchor.nodeId}
                      title={`Open ${anchor.path} in Files`}
                      onClick={() => onOpenAnchor(anchor.path)}
                    >
                      {anchor.label}
                    </button>
                  ))}
                </div>
              </div>
              {conceptItem.status === 'stale' && (
                <div className="concept-stale-note">
                  <b>Anchor changed since covered.</b> {conceptItem.entry?.visitedAt ? 'Covered earlier; ' : ''}the recorded hash no longer matches the current span/body hash. Progress stays counted until refreshed.
                </div>
              )}
              <div className="concept-foot">
                <button type="button" className="btn small secondary" onClick={() => onMarkConcept(concept)}>
                  <Icon name={conceptItem.status === 'not_started' ? 'check' : 'refresh'} size={13} />
                  {conceptItem.status === 'covered' ? 'Mark covered again' : conceptItem.status === 'stale' ? 'Refresh anchor' : 'Mark covered'}
                </button>
              </div>
            </article>
          );
        })}
      </div>

      <div className="chapter-actions">
        {item.status !== 'covered' && (
          <button type="button" className="btn primary" onClick={onMarkChapter}>
            <Icon name={item.status === 'stale' ? 'refresh' : 'check'} size={14} />
            {item.status === 'stale' ? 'Refresh chapter (mark covered)' : 'Mark chapter covered'}
          </button>
        )}
        {nextId && (
          <button type="button" className="btn secondary" onClick={() => onOpenChapter(nextId)}>
            Open next chapter <Icon name="arrowRight" size={13} />
          </button>
        )}
      </div>
      <p className="panel-note">
        Stale-if: {chapter.staleIf.join('; ')}.
      </p>
    </div>
  );
}

export function ChapterInspector({
  item,
  overview,
  onMarkChapter,
  onOpenChapter,
  onOpenSyllabus,
}: {
  item: ChapterProgress | null;
  overview: CoverageOverview;
  onMarkChapter: () => void;
  onOpenChapter: (chapterId: string) => void;
  onOpenSyllabus: () => void;
}) {
  if (!item) {
    return (
      <aside className="inspector">
        <div className="insp-head">
          <span className="eyebrow">Chapter · Syllabus</span>
        </div>
        <div className="insp-empty">
          <p>Select a chapter in the syllabus to inspect its coverage rules.</p>
        </div>
      </aside>
    );
  }
  const { chapter } = item;
  const nextId = chapter.unlocks[0] ?? null;
  return (
    <aside className="inspector" aria-label="Chapter inspector">
      <div className="insp-head">
        <span className="eyebrow">Chapter · Syllabus</span>
        <div className="prov-row">
          <ProvChip type="derived" />
          <ProvChip type="graph" />
        </div>
      </div>
      <h2 className="insp-title">{chapter.title}</h2>
      <div className="insp-path">chapter {String(chapter.order).padStart(2, '0')} · {chapter.kind}</div>
      <div className="claim">
        <p>
          {item.status === 'stale'
            ? 'A covered anchor changed, so this chapter is stale. Its progress stays counted until you refresh the anchor or chapter.'
            : item.status === 'covered'
              ? 'Every concept in this chapter is covered and its anchor hashes match the current code map.'
              : 'Coverage is counted when you mark a concept covered. Prerequisites are advice, not locks.'}
        </p>
        <small>{chapter.staleIf.join('; ')}</small>
      </div>
      <div className="facts-grid">
        <div className="fact">
          <span>Concepts</span>
          <b>{item.coveredCount}/{chapter.concepts.length} covered</b>
        </div>
        <div className="fact">
          <span>Stale</span>
          <b>{item.staleCount}</b>
        </div>
        <div className="fact">
          <span>Prerequisites</span>
          <b>{chapter.prerequisites.map((id) => chapterTitle(overview, id)).join(', ') || 'none'}</b>
        </div>
        <div className="fact">
          <span>Unlocks</span>
          <b>{chapter.unlocks.map((id) => chapterTitle(overview, id)).join(', ') || 'none'}</b>
        </div>
      </div>
      <section className="insp-section">
        <div className="action-stack">
          {item.status !== 'covered' && (
            <button type="button" className="btn primary block" onClick={onMarkChapter}>
              <Icon name={item.status === 'stale' ? 'refresh' : 'check'} size={14} />
              {item.status === 'stale' ? 'Refresh chapter' : 'Mark chapter covered'}
            </button>
          )}
          {nextId && (
            <button type="button" className="btn secondary block" onClick={() => onOpenChapter(nextId)}>
              <Icon name="arrowRight" size={13} /> Open next chapter
            </button>
          )}
          <button type="button" className="btn secondary block" onClick={onOpenSyllabus}>
            <Icon name="book" size={14} /> Back to syllabus
          </button>
        </div>
        <p className="minor-empty" style={{ marginTop: 7 }}>
          Prerequisites are advisory; no chapter locks another. Progress stays on this Mac.
        </p>
      </section>
    </aside>
  );
}
