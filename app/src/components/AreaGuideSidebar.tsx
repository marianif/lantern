import type { ReadingRecord } from '../types';
import { areaConnectsSentence } from '../model/journey';
import type { SystemArea, SystemAreasModel } from '../model/areas';
import {
  statusLabel,
  tourLabel,
  type ChapterStatus,
  type SyllabusChapterProgress,
  type SyllabusOverview,
} from '../model/syllabus';
import { Icon } from './Icon';
import { StatusPill } from './SyllabusViews';

export type AreaGuideMode = 'fresh' | 'derived' | 'stale';

interface AreaGuideSidebarProps {
  area: SystemArea | null;
  model: SystemAreasModel | null;
  readingRecord: ReadingRecord | null;
  overview: SyllabusOverview | null;
  mode: AreaGuideMode;
  repoName: string;
  onOpenSystemPath: () => void;
  onSelectArea: (areaId: string) => void;
  onOpenChapter: (chapterId: string) => void;
  onStartTour: (chapterId: string) => void;
  onReadAgain: () => void;
  onReadAgent: () => void;
  onAskArea: () => void;
  onClose: () => void;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function readingWords(status: ChapterStatus, seen: number, total: number): string {
  if (status === 'read') return seen >= total ? 'all ' + total + ' ' + (total === 1 ? 'step' : 'steps') + ' seen.' : 'read; ' + seen + ' of ' + total + ' new steps seen.';
  if (status === 'in_progress') return seen + ' of ' + total + ' steps seen — pick up where you left off.';
  if (status === 'needs_look') return 'you read it before the code changed. Read the tour again or mark it read.';
  return 'not started yet — ' + total + ' ' + (total === 1 ? 'step' : 'steps') + '.';
}

function CloseButton({ onClose }: { onClose: () => void }) {
  return (
    <button type="button" className="rg-close" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
      <Icon name="x" size={14} />
    </button>
  );
}

export function AreaGuideSidebar({
  area,
  model,
  readingRecord,
  overview,
  mode,
  repoName,
  onOpenSystemPath,
  onSelectArea,
  onOpenChapter,
  onStartTour,
  onReadAgain,
  onReadAgent,
  onAskArea,
  onClose,
}: AreaGuideSidebarProps) {
  if (!area) {
    const chapters = overview?.chapters ?? [];
    return (
      <div className="sidebar-inner rg-root" aria-label="System reading path">
        <div className="rg-head">
          <div className="rg-head-main">
            <div className="eyebrow">Syllabus</div>
            <div className="rg-role">{repoName} · system reading path · {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}</div>
          </div>
          <CloseButton onClose={onClose} />
        </div>
        <div className="rg-scroll">
          {chapters.length === 0 ? (
            <p className="rg-note">The reading path appears once the code map has system areas.</p>
          ) : (
            chapters.map((item) => {
              const click = () => {
                if (item.chapter.kind === 'area' && item.chapter.areaId) onSelectArea(item.chapter.areaId);
                else onOpenChapter(item.chapter.id);
              };
              const meta = item.chapter.kind === 'area'
                ? item.chapter.role + ' · ' + item.total + ' ' + (item.total === 1 ? 'step' : 'steps')
                : item.total + ' ' + (item.total === 1 ? 'step' : 'steps');
              return (
                <button key={item.chapter.id} type="button" className="rg-path-row" onClick={click}>
                  <span className="rg-path-num">{pad2(item.chapter.num)}</span>
                  <span className="rg-path-main">
                    <span className="rg-path-title">{item.chapter.title}</span>
                    <span className="rg-path-meta">{meta} · {statusLabel(item.status)}</span>
                  </span>
                  <StatusPill status={item.status} />
                </button>
              );
            })
          )}
          <p className="rg-note">Select an area on the map to open its Area guide. The guide updates only while this sidebar is open.</p>
        </div>
      </div>
    );
  }

  const chapterItem: SyllabusChapterProgress | null = overview?.chapters.find((item) => item.chapter.areaId === area.id) ?? null;
  const status: ChapterStatus = chapterItem?.status ?? 'not_started';
  const total = chapterItem?.total ?? 0;
  const seen = chapterItem?.seenCount ?? 0;
  const agent = mode === 'fresh' && area.source === 'agent';
  const readingArea = agent && readingRecord ? readingRecord.reading.areas.find((entry) => entry.id === area.id) ?? null : null;
  const brief = agent ? (readingArea?.description || area.description || '').trim() || null : null;
  const goodToKnow = agent ? readingArea?.goodToKnow?.trim() || null : null;
  const around = agent ? areaConnectsSentence(area, model) : null;
  const roleLine = area.role + ' · ' + (agent ? 'agent reading' : mode === 'stale' ? 'stale reading' : 'derived area');
  const fileCount = area.files.length;

  return (
    <div className="sidebar-inner rg-root" aria-label={`Area guide for ${area.name}`}>
      <div className="rg-head">
        <div className="rg-head-main">
          <div className="eyebrow">Area guide</div>
          <h2 className="rg-title">{area.name}</h2>
          <div className="rg-role">{roleLine}</div>
        </div>
        <CloseButton onClose={onClose} />
      </div>
      <div className="rg-scroll">
        <button type="button" className="rg-back" onClick={onOpenSystemPath}>← System path</button>
        {agent ? (
          <>
            <p className="rg-pitch">{area.summary}</p>
            {brief && <p className="rg-brief">{brief}</p>}
            {goodToKnow && (
              <div className="rg-good">
                <b>Good to know</b>
                {goodToKnow}
              </div>
            )}
            {around && (
              <div>
                <div className="sy-label">Around it</div>
                <p className="rg-sentence">{around}</p>
              </div>
            )}
          </>
        ) : (
          <div className="rg-fact">
            {fileCount} {fileCount === 1 ? 'file' : 'files'} · {area.role}
            <br />
            {chapterItem ? 'Chapter ' + pad2(chapterItem.chapter.num) + ' · ' + chapterItem.chapter.title : 'No chapter yet'}
          </div>
        )}
        {chapterItem && (
          <div className="rg-reading">
            <div className="rg-reading-top">
              <span className="sy-label">Your reading</span>
              <StatusPill status={status} />
            </div>
            <div className="rg-reading-chapter">
              <b>Chapter {pad2(chapterItem.chapter.num)} · {chapterItem.chapter.title}</b> — {readingWords(status, seen, total)}
            </div>
            <div className="rg-reading-steps">{seen} of {total} steps seen · local</div>
          </div>
        )}
      </div>
      <div className="rg-foot">
        {chapterItem && (
          <div className="rg-foot-row">
            <button type="button" className="btn secondary" onClick={() => onOpenChapter(chapterItem.chapter.id)}>
              Open chapter
            </button>
            <button type="button" className="btn primary" onClick={() => onStartTour(chapterItem.chapter.id)}>
              {tourLabel(status)}
            </button>
          </div>
        )}
        {mode === 'derived' && (
          <div className="rg-note">
            <b>Derived area.</b> Code-map facts only — no brief or narration.{' '}
            <button type="button" className="sy-link" onClick={onReadAgent}>Read with agent</button>
          </div>
        )}
        {mode === 'stale' && (
          <div className="rg-note amber">
            <b>Reading stale.</b> Brief hidden until you read again; facts and progress stay.{' '}
            <button type="button" className="sy-link" onClick={onReadAgain}>Read again</button>
          </div>
        )}
        <button type="button" className="rg-ask" onClick={onAskArea}>Ask about this area</button>
      </div>
    </div>
  );
}