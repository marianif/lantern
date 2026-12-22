import { lazy, Suspense, useEffect, useState } from 'react';
import type { RepoFile, ResolvedTheme } from '../types';
import { readRepoFile } from '../api/bridge';
import { baseName } from '../model/format';
import type { SystemArea, SystemAreasModel } from '../model/areas';
import {
  CHAPTER_STATUS_LABEL,
  continueChapterLabel,
  statusLabel,
  tourLabel,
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

function shortStatus(status: ChapterStatus): string {
  return status === 'needs_look' ? 'Needs a look' : CHAPTER_STATUS_LABEL[status];
}

function StatusDot({ status }: { status: ChapterStatus }) {
  return (
    <svg className={`sy-dot ${status}`} viewBox="0 0 12 12" width="11" height="11" aria-hidden="true">
      {status === 'read' && <circle cx="6" cy="6" r="4.4" fill="currentColor" />}
      {status === 'in_progress' && (
        <>
          <circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path d="M6 1.6a4.4 4.4 0 0 1 0 8.8Z" fill="currentColor" />
        </>
      )}
      {status === 'needs_look' && (
        <>
          <circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <circle cx="6" cy="6" r="1.7" fill="currentColor" />
        </>
      )}
      {status === 'not_started' && <circle cx="6" cy="6" r="4.4" fill="none" stroke="currentColor" strokeWidth="1.3" />}
    </svg>
  );
}

export function StatusPill({ status }: { status: ChapterStatus }) {
  return (
    <span className={`sy-status ${status}`}>
      <StatusDot status={status} />
      {statusLabel(status)}
    </span>
  );
}

function ProvenanceChip({ provenance }: { provenance: 'agent' | 'derived' }) {
  return <span className={`sy-prov ${provenance}`}>{provenance === 'agent' ? 'agent reading' : 'derived'}</span>;
}

function StaleBanner({ onReadAgain }: { onReadAgain: () => void }) {
  return (
    <div className="sy-notice amber" role="status">
      <span className="sy-notice-ico"><Icon name="alert" size={14} /></span>
      <div className="sy-notice-main">
        <b>Reading stale.</b> The code map changed since this reading. Narration is hidden until you read again; read
        chapters whose code changed need another look.
      </div>
      <button type="button" className="btn primary small" onClick={onReadAgain}>
        Read again
      </button>
    </div>
  );
}

function DerivedNotice({ overview, mode, missingNarration, onReadAgain, onReadAgent }: {
  overview: SyllabusOverview;
  mode: ProgrammeMode;
  missingNarration: boolean;
  onReadAgain: () => void;
  onReadAgent: () => void;
}) {
  if (mode === 'derived') {
    return (
      <div className="sy-notice">
        <div className="sy-notice-main">
          <b>Derived programme.</b> Built from code-map facts only — no narration, reduced tour to key files and symbols.
        </div>
        <button type="button" className="btn primary small" onClick={onReadAgent}>
          Read with agent
        </button>
      </div>
    );
  }
  if (mode === 'fresh' && missingNarration) {
    return (
      <div className="sy-notice">
        <div className="sy-notice-main">
          <b>Derived chapters.</b> {overview.derivedChapters} of {overview.total} chapters have no narration yet — read again to narrate them.
        </div>
        <button type="button" className="btn primary small" onClick={onReadAgain}>
          Read again
        </button>
      </div>
    );
  }
  return null;
}

/* ---------- sidebar: chapter list (Syllabus & Chapter views) ---------- */

export function SyllabusSidebar({
  overview,
  activeChapterId,
  mode,
  view,
  onOpenCoverage,
  onOpenIndex,
  onOpenChapter,
}: {
  overview: SyllabusOverview;
  activeChapterId: string | null;
  mode: ProgrammeMode;
  view: 'coverage' | 'syllabus' | 'chapter';
  onOpenCoverage: () => void;
  onOpenIndex: () => void;
  onOpenChapter: (chapterId: string) => void;
}) {
  const sub = mode === 'fresh' ? 'Orientation + ' + Math.max(0, overview.total - 1) + ' areas' : mode === 'derived' ? 'derived · code-map facts' : 'stale reading · graph facts';
  const foot = overview.read + ' of ' + overview.total + ' read' + (overview.needsLook > 0 ? ' · ' + overview.needsLook + ' needs a look' : '');
  const inSyllabus = view === 'syllabus' || view === 'chapter';
  return (
    <div className="sidebar-inner sy-section" aria-label="Coverage and syllabus">
      <div className="sy-side-head">
        <span className="sy-side-title">Coverage &amp; syllabus</span>
        <span className="sy-side-count">{overview.total} chapters</span>
      </div>
      <div className="sy-side-sub">{sub}</div>
      <div className="sy-side-nav" role="navigation" aria-label="Coverage and syllabus">
        <button
          type="button"
          className={`sy-side-link ${view === 'coverage' ? 'active' : ''}`}
          onClick={onOpenCoverage}
          aria-current={view === 'coverage' ? 'page' : undefined}
        >
          <Icon name="coverage" size={14} />
          <span>Coverage</span>
        </button>
        <button
          type="button"
          className={`sy-side-link ${inSyllabus ? 'active' : ''}`}
          onClick={onOpenIndex}
          aria-current={view === 'syllabus' ? 'page' : undefined}
        >
          <Icon name="book" size={14} />
          <span>Syllabus</span>
        </button>
      </div>
      <div className="sy-side-scroll">
        {overview.chapters.map((item) => (
          <button
            key={item.chapter.id}
            type="button"
            className={`sy-ch-item ${activeChapterId === item.chapter.id ? 'sel' : ''}`}
            onClick={() => onOpenChapter(item.chapter.id)}
            title={item.chapter.title}
            aria-current={activeChapterId === item.chapter.id ? 'true' : undefined}
          >
            <span className="sy-ch-num">{pad2(item.chapter.num)}</span>
            <span className="sy-ch-body">
              <span className="sy-ch-name">{item.chapter.short}</span>
              <span className="sy-ch-meta" title={statusLabel(item.status)}>
                {item.total} {item.total === 1 ? 'step' : 'steps'} · {shortStatus(item.status)}
              </span>
            </span>
            <StatusDot status={item.status} />
          </button>
        ))}
        {overview.chapters.length === 0 && <div className="sy-side-empty">Syllabus needs a readable code map.</div>}
      </div>
      <div className="sy-side-foot">
        <span>{foot}</span>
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
}: SyllabusNoticeActions & {
  overview: SyllabusOverview;
  mode: ProgrammeMode;
  missingNarration: boolean;
  onOpenChapter: (chapterId: string) => void;
}) {
  const lede =
    mode === 'fresh'
      ? 'Read the system, one chapter at a time. Narration comes from the system reading; every step is anchored to real code.'
      : mode === 'derived'
        ? 'One chapter per system area, derived from code-map facts — no narration and a reduced tour until you read with the agent.'
        : 'The code map changed after your reading. Chapters keep the graph facts; narrated text stays hidden until you read again.';
  const eyebrow = mode === 'derived' ? 'Coverage · Syllabus · derived' : 'Coverage · Syllabus';
  const counts: string[] = [];
  if (overview.inProgress > 0) counts.push(overview.inProgress + ' in progress');
  if (overview.needsLook > 0) counts.push(overview.needsLook + (overview.needsLook === 1 ? ' needs' : ' need') + ' another look');
  const note =
    mode === 'fresh'
      ? 'One chapter per area, in map order. Progress is local; anchors decide when a read chapter needs another look.'
      : mode === 'derived'
        ? 'Derived from code-map facts. Chapters follow the same order as the map; no agent narration is shown and the tour is reduced to key files and symbols.'
        : 'Read again restores the narrated programme. A chapter stays read only if the anchors it was read against did not change.';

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

  return (
    <div className="sy-view syllabus-view">
      <div className="sy-head">
        <div>
          <div className="eyebrow">{eyebrow}</div>
          <h1>Syllabus</h1>
          <p className="sy-lede">{lede}</p>
        </div>
      </div>
      {mode === 'stale' && <StaleBanner onReadAgain={onReadAgain} />}
      <DerivedNotice overview={overview} mode={mode} missingNarration={missingNarration} onReadAgain={onReadAgain} onReadAgent={onReadAgent} />
      <div className="sy-top">
        {overview.nextChapter && (
          <button type="button" className="btn primary lg" onClick={() => onOpenChapter(overview.nextChapter!.chapter.id)}>
            {continueChapterLabel(overview)} <Icon name="arrowRight" size={13} />
          </button>
        )}
        <span className="sy-counts">
          <b>{overview.read} of {overview.total}</b> read{counts.length > 0 ? ' · ' + counts.join(' · ') : ''}
        </span>
      </div>
      <div className="sy-list">
        {overview.chapters.map((item) => {
          const meta = [item.total + ' ' + (item.total === 1 ? 'step' : 'steps')];
          if (item.status === 'in_progress' || item.status === 'needs_look') meta.push(item.seenCount + ' of ' + item.total + ' seen');
          if (item.chapter.provenance === 'derived') meta.push('derived');
          return (
            <button key={item.chapter.id} type="button" className="sy-row" onClick={() => onOpenChapter(item.chapter.id)}>
              <span className="sy-num">{pad2(item.chapter.num)}</span>
              <span className="sy-main">
                <span className="sy-row-head">
                  <span className="sy-title">{item.chapter.title}</span>
                  {item.chapter.kind === 'area' && <span className="sy-role">{item.chapter.role}</span>}
                  <StatusPill status={item.status} />
                </span>
                <span className="sy-obj">{item.chapter.objective}</span>
                <span className="sy-meta">{meta.join(' · ')}</span>
              </span>
              <span className="sy-chev"><Icon name="chevronRight" size={13} /></span>
            </button>
          );
        })}
      </div>
      <p className="sy-note">{note}</p>
    </div>
  );
}

/* ---------- Chapter page ---------- */

export function ChapterView({
  item,
  totalChapters,
  mode,
  missingNarration,
  overview,
  onBack,
  onOpenStep,
  onStartTour,
  onMarkRead,
  onReadAgain,
  onReadAgent,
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
}) {
  const { chapter, status } = item;
  const eye = 'Chapter ' + pad2(chapter.num) + ' of ' + pad2(totalChapters) + ' · ' + chapter.role;
  const chapterDerived = chapter.provenance === 'derived';
  const narrated = mode === 'fresh' && !chapterDerived;
  const showDerivedNotice = mode === 'fresh' && chapterDerived;
  const label = tourLabel(status);
  const tourPrimary = narrated && status !== 'read';
  const note =
    mode === 'fresh'
      ? 'Steps become seen as their code appears in the tour. Mark chapter read clears “Needs another look” and is always available.'
      : mode === 'derived'
        ? 'Derived from code-map facts; no narration is invented. The reduced tour shows each key file and symbol with its span.'
        : 'No stale narration is shown. Read again restores the programme; a chapter stays read only if its recorded anchors are unchanged.';

  return (
    <div className="sy-view chapter-view">
      <button type="button" className="sy-back" onClick={onBack}>
        <Icon name="chevronRight" size={12} className="flip-x" /> Syllabus
      </button>
      <div className="sy-head">
        <div>
          <div className="eyebrow">{eye}</div>
          <h1>{chapter.title}</h1>
          <p className="sy-lede">{chapter.objective}</p>
          <div className="sy-prov-row">
            <ProvenanceChip provenance={chapter.provenance} />
            <StatusPill status={status} />
          </div>
        </div>
      </div>
      {mode === 'stale' && <StaleBanner onReadAgain={onReadAgain} />}
      {mode === 'derived' && (
        <DerivedNotice overview={overview} mode={mode} missingNarration={missingNarration} onReadAgain={onReadAgain} onReadAgent={onReadAgent} />
      )}
      {showDerivedNotice && (
        <div className="sy-notice">
          <div className="sy-notice-main">
            <b>Derived chapter.</b> No narration yet — the objective and steps come from code-map facts. Read again for the narrated chapter and full tour.
          </div>
          <button type="button" className="btn primary small" onClick={onReadAgain}>
            Read again
          </button>
        </div>
      )}
      {status === 'needs_look' && narrated && (
        <div className="sy-notice amber" role="status">
          <span className="sy-notice-ico"><Icon name="alert" size={14} /></span>
          <div className="sy-notice-main">
            <b>Needs another look.</b> You read an earlier version of this chapter and the code behind it changed. The steps below are current — read the tour again, or mark the chapter read.
          </div>
        </div>
      )}
      {narrated && chapter.intro && <p className="sy-intro">{chapter.intro}</p>}
      {narrated && chapter.understand && chapter.understand.length > 0 && (
        <section className="sy-panel">
          <span className="sy-label">What you’ll understand</span>
          <ul className="sy-understand">
            {chapter.understand.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </section>
      )}
      <section className="sy-panel sy-steps-panel">
        <div className="sy-steps-label">Steps</div>
        {item.steps.map((entry, index) => (
          <button
            key={entry.step.id}
            type="button"
            className="sy-step-row"
            onClick={() => onOpenStep(index)}
            title="Open this step in the tour"
          >
            <span className="sy-step-idx">{index + 1}</span>
            <span className="sy-step-title">{entry.step.title}</span>
            {entry.seen && (
              <span className="sy-step-seen" title="Seen">
                <Icon name="check" size={12} />
              </span>
            )}
            <span className="sy-step-files">
              {entry.step.refs.length} {entry.step.refs.length === 1 ? 'file' : 'files'}
            </span>
            <span className="sy-step-go"><Icon name="chevronRight" size={12} /></span>
          </button>
        ))}
      </section>
      <div className="sy-actions">
        {mode === 'stale' && (
          <button type="button" className="btn primary" onClick={onReadAgain}>Read again</button>
        )}
        {mode === 'derived' && (
          <button type="button" className="btn primary" onClick={onReadAgent}>Read with agent</button>
        )}
        <button type="button" className={`btn ${tourPrimary ? 'primary' : 'secondary'}`} onClick={onStartTour}>
          {label} <Icon name="arrowRight" size={13} />
        </button>
        {status !== 'read' ? (
          <button type="button" className="btn secondary" onClick={onMarkRead}>
            <Icon name="check" size={12} /> Mark chapter read
          </button>
        ) : (
          <span className="sy-read-done"><Icon name="check" size={12} /> Read</span>
        )}
      </div>
      <p className="sy-note">{note}</p>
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

/* ---------- Coverage dashboard (stage) ---------- */

export function CoverageDashboard({
  overview,
  areasModel,
  selectedAreaId,
  mode,
  missingNarration,
  onSelectArea,
  onOpenChapter,
  onOpenSyllabus,
  onReadAgain,
  onReadAgent,
}: SyllabusNoticeActions & {
  overview: SyllabusOverview;
  areasModel: SystemAreasModel | null;
  selectedAreaId: string | null;
  mode: ProgrammeMode;
  missingNarration: boolean;
  onSelectArea: (areaId: string) => void;
  onOpenChapter: (chapterId: string) => void;
  onOpenSyllabus: () => void;
}) {
  const visibleAreas = (areasModel?.areas ?? []).filter((area) => area.kind !== 'support');
  const roles = (areasModel?.roles ?? []).filter((role) => visibleAreas.some((area) => area.role === role));
  const lede =
    mode === 'fresh'
      ? 'What you have read, what needs another look, and where to go next. Each area card carries its chapter’s state — open it to read that chapter.'
      : mode === 'derived'
        ? 'The dashboard over the derived programme. No narration is shown; counts and states come from code-map facts and your local progress.'
        : 'The dashboard while the reading is stale. Counts and states come from the graph facts; Read again brings narration back.';
  const counts: string[] = [];
  if (overview.inProgress > 0) counts.push(overview.inProgress + ' in progress');
  if (overview.needsLook > 0) counts.push(overview.needsLook + (overview.needsLook === 1 ? ' needs' : ' need') + ' another look');
  if (overview.notStarted > 0) counts.push(overview.notStarted + ' not started');
  const countsLine = overview.read === overview.total && overview.total > 0 ? 'Every chapter read — replay any tour.' : counts.join(' · ');
  const note =
    mode === 'fresh'
      ? 'The System map is untouched. Each area card shows the state of its chapter; select one to open that chapter.'
      : mode === 'derived'
        ? 'Derived areas: summaries come from code-map facts. Read with the agent to get the narrated brief and the full tour.'
        : 'Stale reading: stale briefs are hidden. Read again to restore them; progress and needs-another-look states stay.';

  return (
    <div className="sy-view covd-view coverage-view">
      <div className="sy-head">
        <div>
          <div className="eyebrow">Coverage · Reading dashboard</div>
          <h1>Coverage</h1>
          <p className="sy-lede">{lede}</p>
        </div>
      </div>
      {mode === 'stale' && <StaleBanner onReadAgain={onReadAgain} />}
      <DerivedNotice overview={overview} mode={mode} missingNarration={missingNarration} onReadAgain={onReadAgain} onReadAgent={onReadAgent} />
      {overview.chapters.length === 0 ? (
        <div className="sy-empty">
          <span className="sy-empty-ico"><Icon name="coverage" size={18} /></span>
          <h2>No syllabus yet</h2>
          <p>A readable code map with system areas is needed to prepare the dashboard.</p>
        </div>
      ) : (
        <>
          <div className="covd-banner">
            <div className="covd-main">
              <span className="sy-label">Syllabus progress</span>
              <div className="covd-title">{overview.read} of {overview.total} chapters read</div>
              <div className="covd-counts">{countsLine}</div>
            </div>
            <div className="covd-actions">
              {overview.nextChapter && (
                <button type="button" className="btn primary" onClick={() => onOpenChapter(overview.nextChapter!.chapter.id)}>
                  {continueChapterLabel(overview)} <Icon name="arrowRight" size={13} />
                </button>
              )}
              <button type="button" className="btn secondary" onClick={onOpenSyllabus}>
                Open syllabus
              </button>
            </div>
          </div>
          <div className="covd-map" aria-label="Coverage by system area">
            {roles.map((role) => (
              <div className="covd-col" key={role}>
                <div className="covd-col-label">{role}</div>
                {visibleAreas.filter((area) => area.role === role).map((area) => (
                  <CoverageAreaCard
                    key={area.id}
                    area={area}
                    overview={overview}
                    mode={mode}
                    selected={selectedAreaId === area.id}
                    onSelectArea={onSelectArea}
                    onOpenChapter={onOpenChapter}
                  />
                ))}
              </div>
            ))}
          </div>
          <p className="sy-note">{note}</p>
        </>
      )}
    </div>
  );
}

function areaIcon(kind: SystemArea['kind']): 'code' | 'map' | 'fileText' | 'coverage' | 'folder' | 'shield' {
  if (kind === 'ui') return 'code';
  if (kind === 'api') return 'map';
  if (kind === 'state') return 'fileText';
  if (kind === 'engine') return 'coverage';
  if (kind === 'data') return 'folder';
  if (kind === 'support') return 'shield';
  return 'folder';
}

function CoverageAreaCard({
  area,
  overview,
  mode,
  selected,
  onSelectArea,
  onOpenChapter,
}: {
  area: SystemArea;
  overview: SyllabusOverview;
  mode: ProgrammeMode;
  selected: boolean;
  onSelectArea: (areaId: string) => void;
  onOpenChapter: (chapterId: string) => void;
}) {
  const chapter = overview.chapters.find((item) => item.chapter.areaId === area.id) ?? null;
  const status = chapter?.status ?? 'not_started';
  const sub = mode === 'fresh' ? area.summary : area.files.length + ' ' + (area.files.length === 1 ? 'file' : 'files') + ' · ' + area.role;
  return (
    <button
      type="button"
      className={`covd-card ${selected ? 'sel' : ''}`}
      onClick={() => (chapter ? onOpenChapter(chapter.chapter.id) : onSelectArea(area.id))}
      aria-pressed={selected}
      title={area.name + ' · ' + area.role + (chapter ? ' · open chapter ' + pad2(chapter.chapter.num) : '')}
    >
      <span className="covd-card-top">
        <span className="covd-ico"><Icon name={areaIcon(area.kind)} size={12} /></span>
        <span className="covd-card-name">{area.name}</span>
      </span>
      <span className="covd-card-sub">{sub}</span>
      <span className={`covd-card-state ${status}`}>
        <StatusDot status={status} />
        {statusLabel(status)}{chapter ? ' · ch. ' + pad2(chapter.chapter.num) : ''}
      </span>
    </button>
  );
}

/* ---------- Tour: guide (sidebar) ---------- */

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
    <div className="tg-root" aria-label="Tour guide">
      <div className="tg-head">
        <div className="tg-top">
          <span className="eyebrow">Tour · Chapter {pad2(chapter.num)}</span>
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
      </div>
      <div className="tg-scroll">
        {mode === 'stale' && (
          <div className="tg-notice amber" role="status">
            <b>Reading stale.</b> No stale narration is shown.
            <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
          </div>
        )}
        {mode === 'derived' && (
          <div className="tg-notice">
            <b>Derived</b> · code-map facts only, no narration.
            <button type="button" className="btn secondary small" onClick={onReadAgent}>Read with agent</button>
          </div>
        )}
        {mode === 'fresh' && chapter.provenance === 'derived' && (
          <div className="tg-notice">
            <b>Derived chapter</b> · no narration yet.
            <button type="button" className="btn secondary small" onClick={onReadAgain}>Read again</button>
          </div>
        )}
        {derivedContent ? (
          <>
            <div className="tg-kicker"><span className="sy-prov derived">derived</span></div>
            <h2 className="tg-title">{step.title}</h2>
            <div className="tg-fact-box">
              <span className="sy-label">From the code map</span>
              {step.fact ?? 'Derived from graph facts.'}
            </div>
          </>
        ) : (
          <>
            <h2 className="tg-title">{step.title}</h2>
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
          <span className="tg-lens-label">Lens</span>
          <div className="tg-lens-seg" role="group" aria-label="Lens">
            <button type="button" className={lens === 'point' ? 'on' : ''} aria-pressed={lens === 'point'} onClick={() => onLens('point')}>
              Point
            </button>
            <button type="button" className={lens === 'concept' ? 'on' : ''} aria-pressed={lens === 'concept'} onClick={() => onLens('concept')}>
              Concept
            </button>
          </div>
        </div>
        {lens === 'concept' && (
          <div className="tg-files-box">
            <div className="tg-files-label">Files in this concept</div>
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
        <div className="tg-nav">
          <button type="button" className="btn secondary" onClick={onPrev} disabled={index === 0}>
            <Icon name="chevronRight" size={12} className="flip-x" /> Prev
          </button>
          <button type="button" className="btn primary" onClick={onNext}>
            {last ? 'Finish chapter' : 'Next'} {last ? null : <Icon name="arrowRight" size={13} />}
          </button>
        </div>
        <div className="tg-under">
          <span>{item.seenCount} of {total} steps seen · local</span>
          <button type="button" className="sy-link" onClick={onExit}>Chapter page</button>
        </div>
      </div>
    </div>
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
    <div className="tour-view">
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
    </div>
  );
}