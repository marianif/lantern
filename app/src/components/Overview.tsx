import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ReadingRecord, RepoSnapshot } from '../types';
import { formatNumber } from '../model/format';
import { statusLabel, type CoverageOverview } from '../model/coverage';
import type { TerritoryModel } from '../model/territory';
import type { AreaKind, AreaLink, SystemAreasModel } from '../model/areas';
import { Icon } from './Icon';
import { ProvChip } from './common';

export interface OverviewOrientationItem {
  id: string;
  title: string;
  summary: string;
  actionLabel: string;
  tone: 'blue' | 'amber' | 'ring';
  onSelect: () => void;
}

interface OverviewProps {
  snapshot: RepoSnapshot;
  model: TerritoryModel | null;
  areas: SystemAreasModel | null;
  selectedAreaId: string | null;
  showSupport: boolean;
  refreshing: boolean;
  onSelectArea: (areaId: string) => void;
  onOpenFiles: (filePath?: string) => void;
  onRefresh: () => void;
  onRetry: () => void;
  coverage?: CoverageOverview | null;
  changeSummary?: { files: number; added: number; removed: number; units: number } | null;
  onOpenChapter?: (chapterId: string) => void;
  onOpenSyllabus?: () => void;
  onOpenChanges?: () => void;
  readingRecord: ReadingRecord | null;
  orientation: OverviewOrientationItem[];
}

function iconForKind(kind: AreaKind): 'code' | 'map' | 'fileText' | 'coverage' | 'folder' | 'shield' {
  if (kind === 'ui') return 'code';
  if (kind === 'api') return 'map';
  if (kind === 'state') return 'fileText';
  if (kind === 'engine') return 'coverage';
  if (kind === 'data') return 'folder';
  if (kind === 'support') return 'shield';
  return 'folder';
}

interface AreaEdge {
  id: string;
  d: string;
  dashed: boolean;
}

function useAreaEdges(
  gridRef: RefObject<HTMLDivElement | null>,
  cardRefs: RefObject<Map<string, HTMLButtonElement>>,
  links: AreaLink[],
  visibleKey: string,
): AreaEdge[] {
  const [edges, setEdges] = useState<AreaEdge[]>([]);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    const measure = () => {
      const gridRect = grid.getBoundingClientRect();
      if (gridRect.width === 0 || gridRect.height === 0) {
        setEdges([]);
        return;
      }
      const rects = new Map<string, DOMRect>();
      cardRefs.current.forEach((element, id) => {
        if (element) rects.set(id, element.getBoundingClientRect());
      });
      const next: AreaEdge[] = [];
      const seen = new Set<string>();
      for (const link of links) {
        if (link.from === link.to || seen.has(link.id)) continue;
        const a = rects.get(link.from);
        const b = rects.get(link.to);
        if (!a || !b) continue;
        seen.add(link.id);
        const aCenter = a.left + a.width / 2;
        const bCenter = b.left + b.width / 2;
        let sx: number;
        let tx: number;
        if (aCenter <= bCenter) {
          sx = a.right - gridRect.left;
          tx = b.left - gridRect.left;
        } else {
          sx = a.left - gridRect.left;
          tx = b.right - gridRect.left;
        }
        const sy = a.top + a.height / 2 - gridRect.top;
        const ty = b.top + b.height / 2 - gridRect.top;
        const horizontal = Math.abs(tx - sx);
        if (aCenter === bCenter && Math.abs(ty - sy) < 8) continue;
        const dir = tx >= sx ? 1 : -1;
        const dx = Math.max(18, horizontal / 2);
        const sweep = Math.max(24, Math.abs(ty - sy) / 2);
        const d =
          horizontal < 6
            ? `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + 26).toFixed(1)} ${(sy + sweep).toFixed(1)}, ${(tx + 26).toFixed(1)} ${(ty - sweep).toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`
            : `M ${sx.toFixed(1)} ${sy.toFixed(1)} C ${(sx + dx * dir).toFixed(1)} ${sy.toFixed(1)}, ${(tx - dx * dir).toFixed(1)} ${ty.toFixed(1)}, ${tx.toFixed(1)} ${ty.toFixed(1)}`;
        next.push({ id: link.id, d, dashed: !link.graphVerified });
      }
      setEdges(next);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    if (observer) observer.observe(grid);
    window.addEventListener('resize', measure);
    const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(measure) : 0;
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', measure);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [gridRef, cardRefs, links, visibleKey]);
  return edges;
}

function SystemAreaMap({
  model,
  selectedAreaId,
  showSupport,
  coverage,
  onSelectArea,
}: {
  model: SystemAreasModel;
  selectedAreaId: string | null;
  showSupport: boolean;
  coverage: CoverageOverview | null;
  onSelectArea: (areaId: string) => void;
}) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const visible = useMemo(
    () => model.areas.filter((area) => showSupport || area.kind !== 'support'),
    [model.areas, showSupport],
  );
  const visibleIds = useMemo(() => new Set(visible.map((area) => area.id)), [visible]);
  const columns = useMemo(
    () =>
      model.roles
        .map((role) => ({ role, areas: visible.filter((area) => area.role === role) }))
        .filter((column) => column.areas.length > 0),
    [model.roles, visible],
  );
  const visibleLinks = useMemo(
    () => model.links.filter((link) => visibleIds.has(link.from) && visibleIds.has(link.to)),
    [model.links, visibleIds],
  );
  const visibleKey = visible.map((area) => `${area.id}:${area.role}`).join('|');
  const edges = useAreaEdges(gridRef, cardRefs, visibleLinks, visibleKey);
  const edgeByArea = useMemo(() => {
    const counts = new Map<string, number>();
    for (const link of visibleLinks) {
      counts.set(link.from, (counts.get(link.from) ?? 0) + 1);
    }
    return counts;
  }, [visibleLinks]);
  const hiddenSupport = showSupport ? 0 : model.areas.filter((area) => area.kind === 'support').length;

  return (
    <section className="panel territory-panel system-map-panel" aria-labelledby="system-map-heading">
      <div className="panel-head">
        <div>
          <h2 id="system-map-heading">System map</h2>
          <p>
            {model.source === 'agent'
              ? 'Areas come from the agent reading, anchored to real repository files. Counts, cross-area links and staleness are verified against the local Trail code map.'
              : 'Areas are derived path groups with human labels from the local Trail code map — not narrated. Generate a reading to get agent areas anchored to files.'}
          </p>
        </div>
        <ProvChip type={model.source === 'agent' ? 'narrated' : 'derived'} label={model.source === 'agent' ? 'agent reading' : 'derived areas'} />
      </div>

      <div className="area-map-grid" ref={gridRef}>
        {edges.length > 0 && (
          <svg className="area-map-edges" aria-hidden="true">
            {edges.map((edge) => (
              <path key={edge.id} d={edge.d} className={edge.dashed ? 'dashed' : ''} />
            ))}
          </svg>
        )}
        {columns.map(({ role, areas }) => (
          <div className="area-col" key={role}>
            <div className="area-col-label">{role}</div>
            {areas.map((area) => {
              const selected = selectedAreaId === area.id;
              const covStatus = coverage?.byAreaId[area.id] ?? null;
              const outCount = edgeByArea.get(area.id) ?? 0;
              const pathHint = area.directories[0] ?? area.anchors[0]?.path ?? '';
              return (
                <button
                  key={area.id}
                  type="button"
                  ref={(element) => {
                    if (element) cardRefs.current.set(area.id, element);
                    else cardRefs.current.delete(area.id);
                  }}
                  className={`area-card ${selected ? 'sel' : ''} ${area.kind === 'support' ? 'support' : ''}`}
                  data-area-id={area.id}
                  onClick={() => onSelectArea(area.id)}
                  aria-current={selected ? 'true' : undefined}
                  aria-pressed={selected}
                  title={`${area.name} · ${area.role} · ${area.stats.files} files · ${area.stats.nodes} nodes`}
                >
                  <span className="area-top">
                    <span className="area-ico"><Icon name={iconForKind(area.kind)} size={13} /></span>
                    <span className="area-name">{area.name}</span>
                    {covStatus && (
                      <span className={`part-cov-tag cov-${covStatus}`}>
                        <i /> {statusLabel(covStatus)}
                      </span>
                    )}
                  </span>
                  <span className="area-summary">{area.summary}</span>
                  {pathHint && <span className="area-path">{pathHint}</span>}
                  <span className="area-foot">
                    <span><b>{formatNumber(area.stats.files)}</b> files</span>
                    <span><b>{formatNumber(area.stats.nodes)}</b> nodes</span>
                    <span>{outCount} {outCount === 1 ? 'link' : 'links'} out</span>
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>

      {hiddenSupport > 0 && (
        <p className="panel-note">
          {hiddenSupport} support {hiddenSupport === 1 ? 'area is' : 'areas are'} hidden. Enable support folders in Settings → Reading to include tests and scripts.
        </p>
      )}

      <div className="area-map-foot">
        <span><ProvChip type="graph" /> {formatNumber(model.coveredFiles)} of {formatNumber(model.totalFiles)} mapped files sit in areas</span>
        {model.unassignedFiles.length > 0 ? (
          <span className="area-unassigned">
            {formatNumber(model.unassignedFiles.length)} mapped {model.unassignedFiles.length === 1 ? 'file is' : 'files are'} outside these areas — nothing is hidden; open Files to read them.
          </span>
        ) : (
          <span>Every mapped file is assigned to an area.</span>
        )}
      </div>
    </section>
  );
}

export function Overview({
  snapshot,
  model,
  areas,
  selectedAreaId,
  showSupport,
  refreshing,
  onSelectArea,
  onOpenFiles,
  onRefresh,
  onRetry,
  coverage = null,
  changeSummary = null,
  onOpenChapter,
  onOpenSyllabus,
  onOpenChanges,
  readingRecord,
  orientation,
}: OverviewProps) {
  if (!model) {
    return (
      <div className="stage-scroll overview-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow">
              <span className="dot red" /> Territory · Whole system
            </div>
            <h1>Territory overview</h1>
          </div>
        </div>
        <div className="panel empty-card unavailable-card">
          <div className="empty-icon">
            <Icon name="alert" size={22} />
          </div>
          <h2>Code map unavailable</h2>
          <p>{snapshot.codeMap.message ?? 'Trail did not return a readable code map for this repository.'}</p>
          <div className="terminal-line">
            <span className="term-prompt">$</span> trail status <span className="term-arrow">→</span>{' '}
            {snapshot.codeMap.trailAvailable ? 'graph-missing' : 'trail-not-found'}
          </div>
          <p className="muted">
            Lantern does not invent a fallback structure. Repository files stay readable in the read-only Files view.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={onRetry}>
              <Icon name="refresh" size={14} />
              Try again
            </button>
            <button type="button" className="btn secondary" onClick={() => onOpenFiles()}>
              <Icon name="files" size={14} />
              Open Files
            </button>
          </div>
        </div>
      </div>
    );
  }

  const freshRecord = readingRecord && readingRecord.repoPath === snapshot.repoPath ? readingRecord : null;
  const title = freshRecord ? freshRecord.reading.title : `${snapshot.repoName}, at a glance`;
  const lede = freshRecord
    ? freshRecord.reading.summary
    : `What ${snapshot.repoName} is made of — derived areas from the local Trail code map, grouped by path and never invented.`;
  const hasSupportHidden = !showSupport && model.parts.some((part) => part.kind === 'support');

  return (
    <div className="stage-scroll overview-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow">
            <span className={`dot ${snapshot.codeMap.status === 'behind' ? 'amber' : 'blue'}`} /> Territory · Whole system
          </div>
          <h1>{title}</h1>
          <p className="stage-lede">{lede}</p>
        </div>
        <div className="stamp-chip" title="First 16 hex of sha256 over the local wiring snapshot">
          graph <span>{model.graphStamp || '—'}</span>
        </div>
      </div>

      {snapshot.codeMap.status === 'behind' && (
        <div className="banner amber" role="status">
          <Icon name="info" size={16} />
          <div className="banner-main">
            <b>Code map is behind the code.</b> Structure below comes from the last Trail snapshot and may not reflect recent edits.
            <details className="banner-details">
              <summary>What may be stale?</summary>
              <p>
                Any area, file count or link shown here can lag behind the working tree. Open Change entry to read the actual
                working-tree files and diffs read-only, or refresh to rebuild the local code map with Trail.
              </p>
            </details>
          </div>
          <div className="banner-actions">
            {onOpenChanges && (
              <button type="button" className="btn small secondary" onClick={onOpenChanges}>
                <Icon name="changes" size={13} /> Open change entry
              </button>
            )}
            <button type="button" className="btn small secondary" onClick={onRefresh} disabled={refreshing}>
              <Icon name="refresh" size={13} />
              {refreshing ? 'Refreshing…' : 'Refresh code map'}
            </button>
          </div>
        </div>
      )}

      {coverage && onOpenSyllabus && (
        <section className="panel coverage-overlay-banner" aria-label="Coverage overlay">
          <div className="cov-overlay-main">
            <div className="eyebrow"><span className="dot blue" /> Coverage overlay · Local progress</div>
            <b>
              {coverage.coveredConcepts} of {coverage.totalConcepts} concepts covered
              {coverage.staleChapters > 0 ? ' · ' + coverage.staleChapters + ' stale' : ''}
            </b>
            <p>
              {coverage.nextChapter
                ? (coverage.nextChapter.status === 'stale' ? 'Needs revalidation: ' : coverage.nextChapter.status === 'in_progress' ? 'Continue: ' : 'Next: ') + 'chapter ' + String(coverage.nextChapter.chapter.order).padStart(2, '0') + ' — ' + coverage.nextChapter.chapter.title
                : 'All chapters are covered and their anchors are fresh. Revisit any chapter from the syllabus.'}
            </p>
          </div>
          <div className="cov-overlay-stats">
            <div><b>{coverage.coveredChapters}</b><span>chapters covered</span></div>
            <div><b>{coverage.staleChapters}</b><span>stale</span></div>
            <div><b>{coverage.inProgressChapters}</b><span>in progress</span></div>
            <div><b>{coverage.notStartedChapters}</b><span>to go</span></div>
          </div>
          <div className="cov-overlay-actions">
            {coverage.nextChapter && onOpenChapter && (
              <button type="button" className="btn primary small" onClick={() => onOpenChapter(coverage.nextChapter!.chapter.id)}>
                <Icon name="book" size={13} /> {coverage.nextChapter.status === 'stale' ? 'Revisit chapter' : coverage.nextChapter.status === 'in_progress' ? 'Continue chapter' : 'Open chapter'} {String(coverage.nextChapter.chapter.order).padStart(2, '0')}
              </button>
            )}
            <button type="button" className="btn secondary small" onClick={onOpenSyllabus}>
              Open territory syllabus <Icon name="arrowRight" size={12} />
            </button>
          </div>
        </section>
      )}

      {changeSummary && onOpenChanges && (
        <section className={`panel change-callout ${changeSummary.files === 0 ? 'clean' : ''}`} aria-label="Working tree changes">
          <div className="change-callout-main">
            <div className="eyebrow"><span className={`dot ${changeSummary.files > 0 ? 'amber' : 'gray'}`} /> Change entry · Working tree</div>
            {changeSummary.files > 0 ? (
              <>
                <b>
                  {changeSummary.files} changed {changeSummary.files === 1 ? 'file' : 'files'}{' '}
                  {changeSummary.units > 0
                    ? 'across ' + changeSummary.units + ' derived ' + (changeSummary.units === 1 ? 'unit' : 'units')
                    : 'outside derived code units'}
                </b>
                <p>
                  +{changeSummary.added} −{changeSummary.removed} diff lines in the working tree.{' '}
                  {changeSummary.units > 0
                    ? 'Read them grouped by system understanding, with real unified diff proof.'
                    : 'All of them are in Safe to skim (outside the code map, support files or generated output). Read the real diff proof, no unit is invented.'}
                </p>
              </>
            ) : (
              <>
                <b>Working tree is clean</b>
                <p>No uncommitted or untracked files are present. Change entry opens a calm empty state rather than inventing units.</p>
              </>
            )}
          </div>
          <button type="button" className={`btn small ${changeSummary.files > 0 ? 'primary' : 'secondary'}`} onClick={onOpenChanges}>
            <Icon name="changes" size={13} /> Open change entry <Icon name="arrowRight" size={12} />
          </button>
        </section>
      )}

      {areas ? (
        <SystemAreaMap
          model={areas}
          selectedAreaId={selectedAreaId}
          showSupport={showSupport}
          coverage={coverage}
          onSelectArea={onSelectArea}
        />
      ) : (
        <section className="panel territory-panel" aria-labelledby="territory-map-heading">
          <div className="panel-head">
            <div>
              <h2 id="territory-map-heading">Territory map</h2>
              <p>No readable areas in this code map yet. Refresh the code map with Trail and try again.</p>
            </div>
            <ProvChip type="derived" />
          </div>
        </section>
      )}

      {orientation.length > 0 && (
        <>
          <div className="section-head overview-orientation-head">
            <span className="eyebrow">Orientation</span>
            <span className="section-meta">
              {freshRecord && freshRecord.reading.orientation.length > 0 ? 'agent reading · ' + orientation.length + ' steps' : 'derived starting points · ' + orientation.length + ' steps'}
            </span>
          </div>
          <div className="orientation-grid">
            {orientation.map((item, index) => (
              <button key={item.id} type="button" className="orientation-card" onClick={item.onSelect}>
                <span className="orientation-top">
                  <span className="orientation-num">{String(index + 1).padStart(2, '0')}</span>
                  <span className={`dot ${item.tone}`} />
                </span>
                <b>{item.title}</b>
                {item.summary && <p>{item.summary}</p>}
                <span className="orientation-link">{item.actionLabel} <Icon name="arrowRight" size={11} /></span>
              </button>
            ))}
          </div>
        </>
      )}

      {hasSupportHidden && (
        <p className="panel-note overview-support-note">
          Support folders (tests, scripts) are hidden from the map. Enable them in Settings → Reading to include them.
        </p>
      )}
    </div>
  );
}

export function OverviewSection({ title, children, aside }: { title: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className="insp-section">
      <div className="insp-section-head">
        <h3>{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}
