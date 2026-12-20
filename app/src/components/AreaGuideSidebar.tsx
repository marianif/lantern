import type { ReadingRecord, ReadingStartStep } from '../types';
import { statusLabel, type ChapterProgress, type CoverageOverview } from '../model/coverage';
import type { SystemArea, SystemAreasModel } from '../model/areas';
import type { FlowProposal } from '../model/flow';
import { languageForPath } from '../model/support';
import { formatNumber } from '../model/format';
import { Icon } from './Icon';
import { LanguageGlyph, languageDisplayName } from './LanguageIcons';

interface AreaGuideSidebarProps {
  area: SystemArea | null;
  model: SystemAreasModel | null;
  readingRecord: ReadingRecord | null;
  coverage: CoverageOverview | null;
  proposals: FlowProposal[];
  repoName: string;
  onOpenSystemPath: () => void;
  onSelectArea: (areaId: string) => void;
  onOpenChapter: (chapterId: string) => void;
  onOpenFile: (filePath: string) => void;
  onOpenFlow: (flowId: string) => void;
  onAskArea: () => void;
  onClose: () => void;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function baseName(filePath: string): string {
  return filePath.split('/').pop() ?? filePath;
}

function languageKey(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.tsx')) return 'tsx';
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.ts') || lower.endsWith('.mts') || lower.endsWith('.cts')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript';
  return languageForPath(filePath);
}

function areaLanguages(files: string[]): Array<{ language: string; count: number }> {
  const counts = new Map<string, number>();
  for (const file of files) {
    const key = languageKey(file);
    if (key === 'plaintext') continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([language, count]) => ({ language, count }))
    .sort((a, b) => b.count - a.count || a.language.localeCompare(b.language))
    .slice(0, 3);
}

function joinNames(names: string[]): string {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

function aroundSentence(area: SystemArea, model: SystemAreasModel | null): string | null {
  const links = model?.links ?? [];
  const incoming = [...new Set(links.filter((link) => link.to === area.id).map((link) => link.fromName))];
  const outgoing = [...new Set(links.filter((link) => link.from === area.id).map((link) => link.toName))];
  if (incoming.length === 0 && outgoing.length === 0) return null;
  if (incoming.length > 0 && outgoing.length > 0) {
    return `It connects ${joinNames(incoming)} with ${joinNames(outgoing)}.`;
  }
  if (incoming.length > 0) {
    return `${joinNames(incoming)} ${incoming.length === 1 ? 'builds' : 'build'} on it.`;
  }
  return `It builds on ${joinNames(outgoing)}.`;
}

function readingLine(progress: ChapterProgress | null): { text: string; stale: boolean } | null {
  if (!progress) return null;
  const order = pad2(progress.chapter.order);
  const total = progress.chapter.concepts.length;
  if (progress.status === 'stale') {
    return {
      text: `Chapter ${order} needs another look — the code changed since you read ${progress.staleCount === 1 ? 'a concept' : progress.staleCount + ' concepts'}.`,
      stale: true,
    };
  }
  if (progress.status === 'covered') {
    return { text: `Chapter ${order} is covered — all ${total} ${total === 1 ? 'concept' : 'concepts'} read.`, stale: false };
  }
  if (progress.status === 'in_progress') {
    const next = progress.concepts.find((item) => item.status !== 'covered');
    return {
      text: `Chapter ${order} is in progress — ${progress.coveredCount} of ${total} concepts covered.${next ? ` Next: ${next.concept.title}.` : ''}`,
      stale: false,
    };
  }
  return { text: `Chapter ${order} is not started yet — ${total} ${total === 1 ? 'concept' : 'concepts'}.`, stale: false };
}

interface ResolvedStep {
  key: string;
  title: string;
  note?: string;
  action: string;
  mono?: string;
  onClick: () => void;
  status: ChapterProgress['status'] | null;
}

export function AreaGuideSidebar({
  area,
  model,
  readingRecord,
  coverage,
  proposals,
  repoName,
  onOpenSystemPath,
  onSelectArea,
  onOpenChapter,
  onOpenFile,
  onOpenFlow,
  onAskArea,
  onClose,
}: AreaGuideSidebarProps) {
  if (!area) {
    const chapters = coverage?.chapters ?? [];
    return (
      <div className="sidebar-inner area-guide-inner" aria-label="System reading path">
        <div className="ag-head">
          <div className="ag-head-main">
            <span className="side-title">Syllabus</span>
            <span className="side-sub ag-sub">{repoName} · system reading path · {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}</span>
          </div>
          <button type="button" className="ag-close" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
            <Icon name="x" size={14} />
          </button>
        </div>
        <div className="ag-scroll">
          {chapters.length === 0 ? (
            <p className="ag-note">The system reading path appears once a readable code map has derived syllabus chapters.</p>
          ) : (
            chapters.map((item) => {
              const chapterArea = item.chapter.areaId ? model?.areas.find((entry) => entry.id === item.chapter.areaId) : null;
              const meta =
                item.chapter.kind === 'area'
                  ? `${chapterArea ? chapterArea.role + ' · ' : ''}${statusLabel(item.status)}`
                  : `${statusLabel(item.status)} · ${item.chapter.concepts.length} ${item.chapter.concepts.length === 1 ? 'concept' : 'concepts'}`;
              const open = () => {
                if (item.chapter.areaId) {
                  onSelectArea(item.chapter.areaId);
                } else if (item.chapter.kind === 'flow' && item.chapter.id.startsWith('chapter:flow:')) {
                  onOpenFlow(item.chapter.id.slice('chapter:flow:'.length));
                } else {
                  onOpenChapter(item.chapter.id);
                }
              };
              return (
                <button key={item.chapter.id} type="button" className="ag-path-row" onClick={open}>
                  <span className="ag-path-num">{pad2(item.chapter.order)}</span>
                  <span className="ag-path-main">
                    <span className="ag-path-title">{item.chapter.title}</span>
                    <span className="ag-path-meta">{meta}</span>
                  </span>
                  <span className={`cov-mini cov-${item.status}`} aria-hidden="true" />
                </button>
              );
            })
          )}
          <p className="ag-note">
            Select an area on the System map to open its Area guide. The guide updates only while this sidebar is open.
          </p>
        </div>
      </div>
    );
  }

  const agent = area.source === 'agent';
  const readingArea = agent ? readingRecord?.reading.areas.find((entry) => entry.id === area.id) ?? null : null;
  const chapterProgress = coverage?.chapters.find((item) => item.chapter.areaId === area.id) ?? null;
  const flowForArea = proposals.find((flow) => flow.steps.some((step) => area.partIds.includes(step.partId))) ?? null;
  const languages = areaLanguages(area.files);
  const around = aroundSentence(area, model);
  const reading = readingLine(chapterProgress);

  const rawSteps: ReadingStartStep[] = readingArea?.startHere?.length
    ? readingArea.startHere
    : chapterProgress
      ? [{ title: 'Read the chapter', note: 'Boundary, key files and top symbols for this area.', target: 'chapter' }]
      : [];
  const steps: ResolvedStep[] = [];
  rawSteps.forEach((step, index) => {
    if (step.target === 'file') {
      if (!step.path) return;
      steps.push({
        key: `step-${index}-file`,
        title: step.title,
        note: step.note,
        action: `Open ${baseName(step.path)}`,
        mono: step.path,
        onClick: () => onOpenFile(step.path!),
        status: null,
      });
    } else if (step.target === 'chapter') {
      if (!chapterProgress) return;
      steps.push({
        key: `step-${index}-chapter`,
        title: step.title,
        note: step.note,
        action: `Open chapter ${pad2(chapterProgress.chapter.order)}`,
        onClick: () => onOpenChapter(chapterProgress.chapter.id),
        status: chapterProgress.status,
      });
    } else if (step.target === 'flow') {
      if (!flowForArea) return;
      steps.push({
        key: `step-${index}-flow`,
        title: step.title,
        note: step.note,
        action: 'Trace a flow',
        onClick: () => onOpenFlow(flowForArea.id),
        status: null,
      });
    }
  });

  return (
    <div className="sidebar-inner area-guide-inner" aria-label={`Area guide for ${area.name}`}>
      <div className="ag-head">
        <div className="ag-head-main">
          <span className="side-title">{area.name}</span>
          <span className="side-sub ag-sub">
            {area.role} · {agent ? 'agent reading' : 'derived'}
          </span>
        </div>
        <button type="button" className="ag-close" onClick={onClose} aria-label="Close sidebar" title="Close sidebar">
          <Icon name="x" size={14} />
        </button>
      </div>

      <div className="ag-scroll">
        <button type="button" className="ag-back" onClick={onOpenSystemPath}>
          ← System path
        </button>

        {agent ? (
          <>
            <p className="ag-pitch">{area.summary}</p>
            <p className="ag-brief">{area.description}</p>
            {readingArea?.goodToKnow && (
              <p className="ag-know">
                <b>Good to know</b>
                {readingArea.goodToKnow}
              </p>
            )}
          </>
        ) : (
          <p className="ag-know">
            <b>Derived area</b>
            No agent reading yet — this guide shows code-map facts only. Generate a system reading from the top bar for the human brief and start steps.
          </p>
        )}

        <div className="ag-label">Where to start</div>
        {steps.length > 0 ? (
          steps.map((step, index) => (
            <button key={step.key} type="button" className="ag-step" onClick={step.onClick}>
              <span className="ag-step-num">{pad2(index + 1)}</span>
              <span className="ag-step-main">
                <span className="ag-step-title">{step.title}</span>
                {step.note && <span className="ag-step-note">{step.note}</span>}
                <span className="ag-step-action">
                  {step.action} →
                  {step.mono && <em>{step.mono}</em>}
                </span>
              </span>
              {step.status && <span className={`cov-mini cov-${step.status}`} aria-hidden="true" />}
            </button>
          ))
        ) : (
          <p className="ag-note">No starting points are available for this area yet.</p>
        )}
        {agent && readingArea && (!readingArea.startHere || readingArea.startHere.length === 0) && (
          <p className="ag-note">Start steps come with a fresh reading — use Read again in the top bar to enrich this guide.</p>
        )}

        {languages.length > 0 && (
          <>
            <div className="ag-label">Made with</div>
            <div className="ag-tech">
              {languages.map((entry) => (
                <span className="ag-chip" key={entry.language}>
                  <LanguageGlyph language={entry.language} />
                  <span>{languageDisplayName(entry.language)}</span>
                  <em>{formatNumber(entry.count)} {entry.count === 1 ? 'file' : 'files'}</em>
                </span>
              ))}
            </div>
          </>
        )}

        {around && (
          <>
            <div className="ag-label">Around it</div>
            <p className="ag-line">{around}</p>
          </>
        )}

        {reading && (
          <>
            <div className="ag-label">Your reading</div>
            <p className={`ag-line ${reading.stale ? 'amber' : ''}`}>{reading.text}</p>
          </>
        )}

        <div className="ag-actions">
          {chapterProgress && (
            <button type="button" className="btn primary small" onClick={() => onOpenChapter(chapterProgress.chapter.id)}>
              Open chapter {pad2(chapterProgress.chapter.order)} →
            </button>
          )}
          <button type="button" className="btn small" onClick={onAskArea}>
            Ask about this area
          </button>
        </div>
      </div>
    </div>
  );
}
