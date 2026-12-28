import { lazy, Suspense, useEffect, useState } from 'react';
import type { RepoFile, ResolvedTheme } from '../types';
import { readRepoFile } from '../api/bridge';
import { baseName } from '../model/format';
import {
  continueChapterLabel,
  statusLabel,
  tourLabel,
  tourStartStep,
  type ChapterStatus,
  type SyllabusChapterProgress,
  type SyllabusOverview,
  type SyllabusStep,
  type TourLens,
} from '../model/syllabus';
import { Icon } from './Icon';

const MonacoCode = lazy(() => import('./MonacoCode').then((module) => ({ default: module.MonacoCode })));

type ProgrammeMode = 'fresh' | 'derived' | 'stale';

export interface SyllabusNoticeActions {
  onReadAgain: () => void;
  onReadAgent: () => void;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function dirTail(filePath: string): string {
  const parts = filePath.split('/');
  return parts.length > 1 ? parts[parts.length - 2] : '';
}

function RouteGlyph({ status }: { status: ChapterStatus }) {
  if (status === 'read') return <Icon name="check" size={10} />;
  if (status === 'in_progress' || status === 'needs_look') return <span className="route-fill" />;
  return null;
}

export function StatusPill({ status }: { status: ChapterStatus }) {
  return (
    <span className={`status-pill ${status}`}>
      {statusLabel(status)}
    </span>
  );
}

type ProvenanceKind = 'narrated' | 'derived' | 'stale';

function provenanceForMode(mode: ProgrammeMode): { kind: ProvenanceKind; label: string } {
  if (mode === 'stale') return { kind: 'stale', label: 'stale reading' };
  if (mode === 'derived') return { kind: 'derived', label: 'derived' };
  return { kind: 'narrated', label: 'agent reading' };
}

function provenanceForChapter(mode: ProgrammeMode, item: SyllabusChapterProgress): { kind: ProvenanceKind; label: string } {
  if (mode === 'stale') return { kind: 'stale', label: 'stale reading' };
  if (item.chapter.provenance === 'agent') return { kind: 'narrated', label: 'agent reading' };
  return { kind: 'derived', label: 'derived' };
}

function ProvenanceChip({ provenance }: { provenance: { kind: ProvenanceKind; label: string } }) {
  return (
    <span className={`prov-chip ${provenance.kind}`}>
      <i className="dot" />
      {provenance.label}
    </span>
  );
}

interface ChapterGroup {
  name: string;
  items: SyllabusChapterProgress[];
}

/** Chapters keep programme order (Orientation first, then area roles as they appear in the map). */
function groupChapters(chapters: SyllabusChapterProgress[]): ChapterGroup[] {
  const groups: ChapterGroup[] = [];
  for (const item of chapters) {
    const name = item.chapter.kind === 'orientation' ? 'Orientation' : item.chapter.role;
    let group = groups.find((entry) => entry.name === name);
    if (!group) {
      group = { name, items: [] };
      groups.push(group);
    }
    group.items.push(item);
  }
  return groups;
}

function stepsLabel(total: number): string {
  return total + (total === 1 ? ' step' : ' steps');
}

/* ---------- sidebar: chapter list (Syllabus, Chapter and Tour) ---------- */

export function SyllabusSidebar({
  overview,
  activeChapterId,
  mode,
  view,
  onOpenIndex,
  onOpenChapter,
}: {
  overview: SyllabusOverview;
  activeChapterId: string | null;
  mode: ProgrammeMode;
  view: 'syllabus' | 'chapter' | 'tour';
  onOpenIndex: () => void;
  onOpenChapter: (chapterId: string) => void;
}) {
  const source = mode === 'fresh' ? 'from agent reading' : 'from code-map facts';
  const programme = mode === 'fresh' ? 'Reading programme' : mode === 'stale' ? 'Stale reading · code-map facts' : 'Derived programme';
  const onChapter = view === 'chapter' || view === 'tour';
  return (
    <div className="sidebar-inner sy-section" aria-label="Coverage and syllabus">
      <div className="sy-side-head">
        <div className="sy-side-eyebrow eyebrow">
          <span className="dot amber" /> Coverage &amp; syllabus
        </div>
      </div>
      <div className="sy-side-title">Syllabus</div>
      <div className="sy-side-sub">
        {programme} · {overview.total} {overview.total === 1 ? 'chapter' : 'chapters'}
      </div>
      <div className="sy-side-nav" role="navigation" aria-label="Coverage and syllabus">
        <button
          type="button"
          className={`sy-side-link ${view === 'syllabus' ? 'active' : ''}`}
          onClick={onOpenIndex}
          aria-current={view === 'syllabus' ? 'page' : undefined}
        >
          <Icon name="book" size={13} />
          <span>Syllabus</span>
          <span className="sy-side-count">
            {overview.read} of {overview.total}
          </span>
        </button>
      </div>
      <div className="sy-side-section">
        <div className="sy-side-secline">
          <span className="eyebrow">Chapters</span>
          <span className="sy-side-src">{source}</span>
        </div>
        <div className="sy-side-scroll">
          {overview.chapters.map((item) => (
            <button
              key={item.chapter.id}
              type="button"
              className={`side-chapter ${onChapter && activeChapterId === item.chapter.id ? 'current' : ''}`}
              onClick={() => onOpenChapter(item.chapter.id)}
              title={item.chapter.title}
              aria-current={onChapter && activeChapterId === item.chapter.id ? 'true' : undefined}
            >
              <span className="side-ch-num">{pad2(item.chapter.num)}</span>
              <span className="side-ch-main">
                <span className="side-ch-title">{item.chapter.title}</span>
                <span className="side-ch-meta">
                  {stepsLabel(item.total)} · {statusLabel(item.status)}
                </span>
              </span>
              <span className={`side-ch-dot ${item.status}`} aria-hidden="true" />
            </button>
          ))}
          {overview.chapters.length === 0 && <div className="sy-side-empty">Syllabus needs a readable code map.</div>}
        </div>
      </div>
      <div className="sy-side-foot">
        <span>Progress is local · anchors decide “Needs another look”</span>
      </div>
    </div>
  );
}

/* ---------- Syllabus index ---------- */

export function SyllabusView({
  overview,
  mode,
  missingNarration,
  onOpenChapter,
  onReadAgain,
  onReadAgent,
  onOpenMap,
}: SyllabusNoticeActions & {
  overview: SyllabusOverview;
  mode: ProgrammeMode;
  missingNarration: boolean;
  onOpenChapter: (chapterId: string) => void;
  onOpenMap: () => void;
}) {
  const provenance = provenanceForMode(mode);
  const stale = mode === 'stale';
  const derivedMode = mode !== 'fresh';
  const lede = stale
    ? 'The code map changed after your reading. The programme falls back to code-map facts — no stale narration is shown until you read again.'
    : mode === 'derived'
      ? 'One chapter per area, derived from code-map facts — no narration and a reduced tour until you read with the agent.'
      : 'Read the system one chapter at a time. Narration comes from the system reading; every step is anchored to real code.';
  const eyebrow = stale
    ? 'Coverage & syllabus · Reading stale'
    : derivedMode
      ? 'Coverage & syllabus · Derived programme'
      : 'Coverage & syllabus · Reading programme';

  if (overview.chapters.length === 0) {
    return (
      <div className="sy-view">
        <div className="sy-empty">
          <span className="sy-empty-ico"><Icon name="book" size={20} /></span>
          <h2>No syllabus yet</h2>
          <p>A readable code map with system areas is needed to build the syllabus. Refresh the code map or open another repository.</p>
        </div>
      </div>
    );
  }

  const next = overview.nextChapter;
  const nextId = next?.chapter.id ?? null;
  const groups = groupChapters(overview.chapters);
  const counts: { label: string; value: number; cls: ChapterStatus }[] = [
    { label: 'Read', value: overview.read, cls: 'read' },
    { label: 'In progress', value: overview.inProgress, cls: 'in_progress' },
    { label: 'Needs another look', value: overview.needsLook, cls: 'needs_look' },
    { label: 'Not started', value: overview.notStarted, cls: 'not_started' },
  ];
  const footNote = stale
    ? 'The programme shows graph facts while the reading is stale. Read again restores narrated chapters; a chapter stays read only if its recorded anchors are unchanged.'
    : derivedMode
      ? 'Derived from code-map facts. Chapters follow the same order as the map; no narration is shown and the tour is reduced to key files and symbols.'
      : 'One chapter per area, in map order. Progress is local; anchors decide when a read chapter needs another look.';
  const pickupMeta = next
    ? [
        'Chapter ' + pad2(next.chapter.num),
        next.chapter.role,
        next.status === 'in_progress' || next.status === 'needs_look'
          ? next.seenCount + ' of ' + next.total + ' steps seen'
          : stepsLabel(next.total),
      ].join(' · ')
    : '';

  return (
    <div className="itin-page" id="sylPage">
      <div className="itin-inner">
        <header className="itin-head">
          <div className="itin-head-main">
            <div className="eyebrow">
              <span className="dot amber" /> {eyebrow}
            </div>
            <h1 id="sylTitle" tabIndex={-1}>Syllabus</h1>
            <p className="itin-lede">{lede}</p>
          </div>
          <div className="itin-head-meta">
            <ProvenanceChip provenance={provenance} />
            <button type="button" className="quiet-link" onClick={onOpenMap}>
              <Icon name="map" size={12} /> Open system map
            </button>
          </div>
        </header>

        {stale && (
          <div className="itin-banner amber" role="status">
            <Icon name="alert" size={14} />
            <div>
              <b>Reading stale.</b> No stale narration is shown. Read again restores the programme; a chapter stays read only if its recorded anchors are unchanged.
            </div>
            <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
          </div>
        )}
        {mode === 'derived' && (
          <div className="itin-banner" role="status">
            <Icon name="sparkle" size={14} />
            <div>
              <b>Derived programme.</b> Chapters follow code-map facts: objective and steps come from real files; no agent narration is shown.
            </div>
            <button type="button" className="btn secondary small" onClick={onReadAgent}>Read with the agent</button>
          </div>
        )}
        {mode === 'fresh' && missingNarration && (
          <div className="itin-banner" role="status">
            <Icon name="sparkle" size={14} />
            <div>
              <b>Derived chapters.</b> {overview.derivedChapters} of {overview.total} chapters have no narration yet — read again to narrate them.
            </div>
            <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
          </div>
        )}

        <div className="itin-grid">
          <div className="itin-main">
            {next && (
              <section className="pickup" aria-labelledby="pickup-title">
                <div className="pickup-main">
                  <div className="eyebrow">
                    <span className="dot amber" /> Pick up here
                  </div>
                  <div className="pickup-title-row">
                    <h2 id="pickup-title">{next.chapter.title}</h2>
                    <StatusPill status={next.status} />
                  </div>
                  <div className="pickup-meta">{pickupMeta}</div>
                  <p>{next.chapter.objective}</p>
                </div>
                <div className="pickup-actions">
                  <button type="button" className="btn primary lg" onClick={() => onOpenChapter(next.chapter.id)}>
                    {continueChapterLabel(overview)} <Icon name="arrowRight" size={13} />
                  </button>
                </div>
              </section>
            )}

            <div className="route-groups">
              {groups.map((group) => {
                const totalSteps = group.items.reduce((sum, item) => sum + item.total, 0);
                return (
                  <section className="route-group" key={group.name} aria-label={group.name}>
                    <div className="route-group-head">
                      <span className="route-role">{group.name}</span>
                      <span className="route-meta">
                        {group.items.length} {group.items.length === 1 ? 'chapter' : 'chapters'} · {stepsLabel(totalSteps)}
                      </span>
                    </div>
                    <ol className="route-list">
                      {group.items.map((item) => {
                        const isNext = nextId === item.chapter.id;
                        const metaParts = [stepsLabel(item.total)];
                        if (item.status === 'in_progress' || item.status === 'needs_look') {
                          metaParts.push(item.seenCount + ' of ' + item.total + ' seen');
                        }
                        if (derivedMode || item.chapter.provenance === 'derived') metaParts.push('derived');
                        return (
                          <li className={`route-item${isNext ? ' next' : ''}`} key={item.chapter.id}>
                            <button type="button" className="route-row" onClick={() => onOpenChapter(item.chapter.id)}>
                              <span className="route-track" aria-hidden="true">
                                <span className={`route-dot ${item.status}`}><RouteGlyph status={item.status} /></span>
                              </span>
                              <span className="route-num">{pad2(item.chapter.num)}</span>
                              <span className="route-main">
                                <span className="route-title-line">
                                  <span className="route-title">{item.chapter.title}</span>
                                  {isNext && <span className="next-tag">Next</span>}
                                  <StatusPill status={item.status} />
                                </span>
                                <span className="route-obj">{item.chapter.objective}</span>
                                <span className="route-meta">{metaParts.join(' · ')}</span>
                              </span>
                              <span className="route-chev" aria-hidden="true"><Icon name="arrowRight" size={13} /></span>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </section>
                );
              })}
            </div>
            <p className="itin-foot">{footNote}</p>
          </div>

          <aside className="itin-rail" aria-label="Reading progress">
            <div className="mini-label">Progress</div>
            <div className="progress-strip" role="img" aria-label={`${overview.read} of ${overview.total} chapters read`}>
              {overview.chapters.map((item) => (
                <i key={item.chapter.id} className={item.status} title={item.chapter.title + ' · ' + statusLabel(item.status)} />
              ))}
            </div>
            <div className="itin-count-list">
              {counts.map((count) => (
                <div className={`itin-count ${count.cls}`} key={count.cls}>
                  <span className="itin-count-label"><i className="dot" />{count.label}</span>
                  <b>{count.value}</b>
                </div>
              ))}
            </div>
            <div className="itin-sep" />
            <div className="mini-label">The map, in order</div>
            <p className="rail-note">One chapter per area, in map order. Read chapters turn amber only when the code behind them moved.</p>
            <button type="button" className="btn secondary small itin-rail-btn" onClick={onOpenMap}>
              <Icon name="map" size={12} /> Open system map
            </button>
            <div className="itin-sep" />
            <div className="mini-label">Reading</div>
            <ProvenanceChip provenance={provenance} />
            <p className="rail-note">Progress is local. A step counts as seen when its code appears in the tour.</p>
          </aside>
        </div>
      </div>
    </div>
  );
}

/* ---------- Chapter page ---------- */

export function ChapterView({
  item,
  totalChapters,
  mode,
  onBack,
  onOpenStep,
  onStartTour,
  onMarkRead,
  onReadAgain,
  onReadAgent,
  onOpenMap,
  onAskAgent,
}: SyllabusNoticeActions & {
  item: SyllabusChapterProgress;
  totalChapters: number;
  mode: ProgrammeMode;
  missingNarration: boolean;
  overview: SyllabusOverview;
  onBack: () => void;
  onOpenStep: (stepIndex: number) => void;
  onStartTour: () => void;
  onMarkRead: () => void;
  onOpenMap: (areaId: string | null) => void;
  onAskAgent: () => void;
}) {
  const { chapter, status } = item;
  const eye = 'Chapter ' + pad2(chapter.num) + ' of ' + pad2(totalChapters) + ' · ' + chapter.role;
  const chapterDerived = chapter.provenance === 'derived';
  const narrated = mode === 'fresh' && !chapterDerived;
  const showDerivedNotice = mode === 'fresh' && chapterDerived;
  const provenance = provenanceForChapter(mode, item);
  const tourLabelText = tourLabel(status);
  const currentStep = tourStartStep(item);
  const hasModeAction = mode !== 'fresh';
  const mapAreaId = chapter.kind === 'area' ? chapter.areaId : null;
  const mapLabel = chapter.kind === 'area' ? chapter.short + ' on the map' : 'Open system map';
  const modeNote = mode === 'stale'
    ? 'No stale narration is shown. Read again restores the programme; a chapter stays read only if its recorded anchors are unchanged.'
    : mode === 'derived'
      ? 'Derived from code-map facts; no narration is invented. The reduced tour shows each key file and symbol with its span.'
      : 'Steps become seen as their code appears in the tour. Mark chapter read clears “Needs another look” and is always available.';
  const railNote = mode === 'fresh'
    ? 'Narration from the system reading. Progress is local; anchors decide when a read chapter needs another look.'
    : 'Code-map facts only in this reading state.';

  const modeAction = mode === 'stale'
    ? <button type="button" className="btn primary" onClick={onReadAgain}>Read again</button>
    : mode === 'derived'
      ? <button type="button" className="btn primary" onClick={onReadAgent}>Read with the agent</button>
      : null;
  const tourButton = (
    <button type="button" className={`btn ${hasModeAction ? 'secondary' : 'primary'}`} onClick={onStartTour}>
      {tourLabelText} <Icon name="arrowRight" size={13} />
    </button>
  );
  const markButton = status !== 'read'
    ? (
        <button type="button" className="btn secondary" onClick={onMarkRead}>
          <Icon name="check" size={12} /> Mark chapter read
        </button>
      )
    : (
        <span className="ch-read-done"><Icon name="check" size={12} /> Read</span>
      );
  const needsLook = narrated && status === 'needs_look';

  return (
    <div className="ch-page" id="chapterPage">
      <div className="ch-inner">
        <div className="ch-top">
          <button type="button" className="back-link" onClick={onBack}>
            <Icon name="arrowLeft" size={13} /> Syllabus
          </button>
          <div className="ch-top-actions">
            <button type="button" className="quiet-link" onClick={onAskAgent}>
              <Icon name="sparkle" size={12} /> Ask about this chapter
            </button>
            <button type="button" className="quiet-link" onClick={() => onOpenMap(mapAreaId)}>
              <Icon name="map" size={12} /> {mapLabel}
            </button>
          </div>
        </div>

        <div className="ch-layout">
          <article className="ch-article">
            <header className="ch-head">
              <div className="eyebrow">
                <span className="dot blue" /> {eye}
              </div>
              <h1 id="chapterTitle" tabIndex={-1}>{chapter.title}</h1>
              <p className="ch-lede">{chapter.objective}</p>
              <div className="ch-meta">
                <ProvenanceChip provenance={provenance} />
                <StatusPill status={status} />
              </div>
              <div className="ch-mobile-actions">
                {modeAction}
                {tourButton}
                {markButton}
              </div>
            </header>

            {mode === 'stale' && (
              <div className="itin-banner amber" role="status">
                <Icon name="alert" size={14} />
                <div>
                  <b>Reading stale.</b> Stale narration is hidden; this chapter shows code-map facts only. Read again restores the narrated programme.
                </div>
              </div>
            )}
            {mode === 'derived' && (
              <div className="itin-banner" role="status">
                <Icon name="sparkle" size={14} />
                <div>
                  <b>Derived chapter.</b> No narration yet — the objective and steps come from code-map facts. Read with the agent for the narrated chapter and full tour.
                </div>
              </div>
            )}
            {showDerivedNotice && (
              <div className="itin-banner" role="status">
                <Icon name="sparkle" size={14} />
                <div>
                  <b>Derived chapter.</b> No narration yet — the objective and steps come from code-map facts. Read again for the narrated chapter and full tour.
                </div>
                <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
              </div>
            )}
            {needsLook && (
              <div className="itin-banner amber" role="status">
                <Icon name="alert" size={14} />
                <div>
                  <b>Needs another look.</b> You read an earlier version of this chapter and the code behind it changed. The steps below are current — read the tour again, or mark the chapter read.
                </div>
              </div>
            )}

            {narrated && chapter.intro && <p className="ch-intro">{chapter.intro}</p>}

            {narrated && chapter.understand && chapter.understand.length > 0 && (
              <section className="ch-understand" aria-labelledby="understand-title">
                <h2 id="understand-title">What you’ll understand</h2>
                <ul className="understand-list">
                  {chapter.understand.map((line) => (
                    <li key={line}>
                      <Icon name="check" size={12} />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="ch-steps-section" aria-labelledby="steps-title">
              <div className="ch-section-line">
                <h2 id="steps-title">Steps</h2>
                <span className="ch-section-meta">{item.seenCount} of {item.total} seen</span>
              </div>
              <ol className="cstep-list">
                {item.steps.map((entry, index) => (
                  <li className="cstep-item" key={entry.step.id}>
                    <button
                      type="button"
                      className="cstep-row"
                      onClick={() => onOpenStep(index)}
                      title="Open this step in the tour"
                    >
                      <span className={`cstep-track${entry.seen ? ' seen' : ''}`} aria-hidden="true">
                        {entry.seen && <Icon name="check" size={11} />}
                      </span>
                      <span className="cstep-num">{pad2(index + 1)}</span>
                      <span className="cstep-main">
                        <span className="cstep-title">{entry.step.title}</span>
                        {narrated && entry.step.ess && <span className="cstep-note">{entry.step.ess}</span>}
                      </span>
                      <span className="cstep-files">
                        {entry.step.refs.length} {entry.step.refs.length === 1 ? 'file' : 'files'}
                      </span>
                      <span className="cstep-chev" aria-hidden="true"><Icon name="chevronRight" size={12} /></span>
                    </button>
                  </li>
                ))}
              </ol>
            </section>

            <p className="ch-foot">{modeNote}</p>
          </article>

          <aside className="ch-rail" aria-label="Chapter actions">
            <div className="mini-label">In this chapter</div>
            <div className="ch-ticks" aria-hidden="true">
              {item.steps.map((entry, index) => (
                <i
                  key={entry.step.id}
                  className={`${entry.seen ? 'seen' : ''}${index === currentStep && status !== 'read' ? ' current' : ''}`}
                />
              ))}
            </div>
            <p className="rail-note"><b>{item.seenCount} of {item.total}</b> steps seen · local</p>
            <div className="itin-sep" />
            {modeAction}
            {tourButton}
            {markButton}
            <div className="itin-sep" />
            <button type="button" className="quiet-link" onClick={() => onOpenMap(mapAreaId)}>
              <Icon name="map" size={12} /> {mapLabel}
            </button>
            <p className="rail-note">{railNote}</p>
          </aside>
        </div>
      </div>
    </div>
  );
}

export function ChapterEmptyState({ onOpenSyllabus, onOverview }: { onOpenSyllabus: () => void; onOverview: () => void }) {
  return (
    <div className="sy-view">
      <div className="sy-empty">
        <span className="sy-empty-ico"><Icon name="book" size={20} /></span>
        <h2>No chapter selected</h2>
        <p>The syllabus needs a readable code map with areas. Refresh the code map or open another repository.</p>
        <div className="sy-empty-actions">
          <button type="button" className="btn primary" onClick={onOpenSyllabus}>Open syllabus</button>
          <button type="button" className="btn secondary" onClick={onOverview}>Back to Overview</button>
        </div>
      </div>
    </div>
  );
}

/* ---------- Tour: guide (left column of the reading room) ---------- */

export function TourGuide({
  item,
  stepIndex,
  lens,
  activeRef,
  deepOpen,
  mode,
  onLens,
  onRef,
  onToggleDeep,
  onPrev,
  onNext,
  onExit,
  onReadAgain,
  onReadAgent,
}: SyllabusNoticeActions & {
  item: SyllabusChapterProgress;
  stepIndex: number;
  lens: TourLens;
  activeRef: number;
  deepOpen: boolean;
  mode: ProgrammeMode;
  missingNarration: boolean;
  onLens: (lens: TourLens) => void;
  onRef: (index: number) => void;
  onToggleDeep: () => void;
  onPrev: () => void;
  onNext: () => void;
  onExit: () => void;
}) {
  const { chapter } = item;
  const total = chapter.steps.length;
  const index = Math.max(0, Math.min(stepIndex, total - 1));
  const entry = item.steps[index] ?? item.steps[0];
  const step = entry.step;
  const effectiveRef = lens === 'concept' ? Math.max(0, Math.min(activeRef, step.refs.length - 1)) : 0;
  const derivedContent = chapter.provenance === 'derived' || mode !== 'fresh';
  const last = index === total - 1;

  return (
    <aside className="tg-root" aria-label="Tour guide">
      <div className="tg-scroll">
        <div className="tg-top">
          <span className="eyebrow"><span className="dot amber" /> Tour · Chapter {pad2(chapter.num)}</span>
          <button type="button" className="tg-exit" onClick={onExit}>Exit</button>
        </div>
        <div className="tg-chapter">{chapter.title}</div>
        <div className="tg-progress">
          <span className="tg-step-count">Step {index + 1} of {total}</span>
          <div className="tg-bars" aria-hidden="true">
            {item.steps.map((stepItem, barIndex) => (
              <i key={stepItem.step.id} className={barIndex === index ? 'current' : stepItem.seen ? 'seen' : ''} />
            ))}
          </div>
        </div>

        {mode === 'stale' && (
          <div className="tg-notice amber" role="status">
            <b>Reading stale.</b> No stale narration is shown; this step shows the code and its span.
            <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
          </div>
        )}
        {mode === 'derived' && (
          <div className="tg-notice" role="status">
            <b>Derived</b> · code-map facts only, no narration.
            <button type="button" className="btn secondary small" onClick={onReadAgent}>Read with the agent</button>
          </div>
        )}
        {mode === 'fresh' && chapter.provenance === 'derived' && (
          <div className="tg-notice" role="status">
            <b>Derived chapter</b> · no narration yet.
            <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
          </div>
        )}

        {derivedContent ? (
          <>
            <div className="tg-kicker"><span className="sy-prov derived">derived</span></div>
            <h1 id="tourStepTitle" tabIndex={-1} className="tg-title">{step.title}</h1>
            <div className="tg-fact-box">
              <span className="sy-label">From the code map</span>
              {step.fact ?? 'Reduced tour · code-map facts only. The code and spans are current; no narration is shown in this state.'}
            </div>
          </>
        ) : (
          <>
            <h1 id="tourStepTitle" tabIndex={-1} className="tg-title">{step.title}</h1>
            <p className="tg-ess">{step.ess}</p>
            {step.deep && (
              <>
                <button
                  type="button"
                  className={`tg-deep-toggle ${deepOpen ? 'open' : ''}`}
                  onClick={onToggleDeep}
                  aria-expanded={deepOpen}
                >
                  <span className="tg-chev"><Icon name="chevronRight" size={12} /></span>
                  Go deeper
                </button>
                {deepOpen && (
                  <div className="tg-deep-box">
                    <span className="sy-label">A little further</span>
                    {step.deep}
                  </div>
                )}
              </>
            )}
          </>
        )}

        <div className="tg-lens-row">
          <span className="mini-label tg-lens-label">Lens</span>
          <div className="seg-control" role="group" aria-label="Lens">
            <button type="button" aria-pressed={lens === 'point'} onClick={() => onLens('point')}>
              Point
            </button>
            <button type="button" aria-pressed={lens === 'concept'} onClick={() => onLens('concept')}>
              Concept
            </button>
          </div>
        </div>
        {lens === 'concept' && (
          <div className="tg-files-box">
            <div className="mini-label">Files in this concept</div>
            {step.refs.map((ref, refIndex) => (
              <button
                key={ref.path + ':' + refIndex}
                type="button"
                className={`tg-file-row ${refIndex === effectiveRef ? 'active' : ''}`}
                onClick={() => onRef(refIndex)}
                title={ref.path}
              >
                <span className="tg-file-idx">{refIndex + 1}</span>
                <span className="tg-file-name">{baseName(ref.path)}</span>
                <span className="tg-file-span">L{ref.startLine}–L{ref.endLine}</span>
                {refIndex === effectiveRef && <span className="tg-file-shown">shown</span>}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="tg-foot">
        <div className="tg-under">
          <span>{item.seenCount} of {total} steps seen · local</span>
        </div>
        <div className="tg-nav">
          <button type="button" className="btn secondary" onClick={onPrev} disabled={index === 0}>
            <Icon name="arrowLeft" size={12} /> Back
          </button>
          <button type="button" className="btn primary" onClick={onNext}>
            {last ? 'Finish chapter' : 'Next'} {last ? <Icon name="check" size={12} /> : <Icon name="arrowRight" size={13} />}
          </button>
        </div>
        <button type="button" className="sy-link tg-chapter-link" onClick={onExit}>Chapter page</button>
      </div>
    </aside>
  );
}

/* ---------- Tour: stage (file tabs + read-only Monaco with span highlight) ---------- */

export function TourStage({
  repoPath,
  step,
  lens,
  activeRef,
  theme,
  onSelectRef,
}: {
  repoPath: string;
  step: SyllabusStep;
  lens: TourLens;
  activeRef: number;
  theme: ResolvedTheme;
  onSelectRef: (index: number) => void;
}) {
  const visibleRefs = lens === 'concept' ? step.refs : [step.refs[0]];
  const activeOffset = lens === 'concept' ? Math.max(0, Math.min(activeRef, step.refs.length - 1)) : 0;
  const ref = step.refs[activeOffset] ?? step.refs[0];
  const [files, setFiles] = useState<Record<string, RepoFile>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tryTick, setTryTick] = useState(0);
  const path = ref?.path ?? '';

  useEffect(() => {
    if (!path || files[path]) {
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    readRepoFile(repoPath, path)
      .then((file) => {
        if (cancelled) return;
        setFiles((prev) => ({ ...prev, [path]: file }));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        setError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repoPath, path, tryTick]);

  const file = path ? files[path] ?? null : null;

  return (
    <section className="tour-view" aria-label="Code">
      <div className="tour-tabs" role="tablist" aria-label="Files in this step">
        {visibleRefs.map((tabRef, tabIndex) => {
          const active = tabIndex === activeOffset;
          return (
            <button
              key={tabRef.path + ':' + tabIndex}
              type="button"
              role="tab"
              aria-selected={active}
              className={`tour-tab ${active ? 'active' : ''}`}
              title={tabRef.path}
              onClick={() => onSelectRef(lens === 'concept' ? tabIndex : 0)}
            >
              <span className="tour-tab-ext" aria-hidden="true" />
              <span>{baseName(tabRef.path)}</span>
              <span className="tour-tab-dir">{dirTail(tabRef.path)}</span>
            </button>
          );
        })}
      </div>
      {ref && (
        <div className="tour-meta">
          <span className="tour-meta-path">{ref.path}</span>
          <span className="tour-meta-span">L{ref.startLine}–L{ref.endLine}</span>
          <span className="tour-readonly">read-only</span>
        </div>
      )}
      <div className="tour-code">
        {loading && (
          <div className="tour-state">
            <span className="spinner" aria-hidden="true" /> Loading {baseName(path)}…
          </div>
        )}
        {error && !loading && (
          <div className="tour-state error">
            <p>Could not read this file</p>
            <span>{error}</span>
            <button type="button" className="btn secondary small" onClick={() => setTryTick((tick) => tick + 1)}>
              Try again
            </button>
          </div>
        )}
        {file && !error && !loading && ref && (
          <Suspense fallback={<div className="monaco-loading">Loading Monaco editor…</div>}>
            <MonacoCode
              key={file.path}
              value={file.text}
              filePath={file.path}
              language={file.language}
              theme={theme}
              highlight={{ startLine: ref.startLine, endLine: ref.endLine }}
              selectSpan={false}
            />
          </Suspense>
        )}
      </div>
    </section>
  );
}
