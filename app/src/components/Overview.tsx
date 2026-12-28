import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type RefObject,
} from 'react';
import type { ReadingRecord, RepoSnapshot } from '../types';
import { formatNumber } from '../model/format';
import type { TerritoryModel } from '../model/territory';
import type { AreaKind, AreaLink, SystemArea, SystemAreasModel } from '../model/areas';
import { areaLanguages } from '../model/journey';
import {
  areaHighlight,
  incidentAreaLinks,
  routeAreaLinks,
  spatialNeighbor,
  type MapRect,
  type RoutedAreaEdge,
  type SpatialDirection,
} from '../model/areaMap';
import { statusLabel, type ChapterStatus, type SyllabusOverview } from '../model/syllabus';
import { Icon, type IconName } from './Icon';
import { languageDisplayName } from './LanguageIcons';

interface OverviewProps {
  snapshot: RepoSnapshot;
  model: TerritoryModel | null;
  areas: SystemAreasModel | null;
  selectedAreaId: string | null;
  showSupport: boolean;
  refreshing: boolean;
  onSelectArea: (areaId: string | null) => void;
  onOpenArea: (areaId: string) => void;
  onAskArea: () => void;
  onOpenFiles: (filePath?: string) => void;
  onRefresh: () => void;
  onRetry: () => void;
  changeSummary?: { files: number; added: number; removed: number; units: number } | null;
  onOpenChanges?: () => void;
  readingRecord: ReadingRecord | null;
  syllabus?: SyllabusOverview | null;
}

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function chapterDotClass(status: ChapterStatus): string {
  if (status === 'read') return 'green';
  if (status === 'in_progress') return 'blue';
  if (status === 'needs_look') return 'amber';
  return 'gray';
}

export function iconForAreaKind(kind: AreaKind): IconName {
  if (kind === 'ui') return 'code';
  if (kind === 'api') return 'map';
  if (kind === 'state') return 'fileText';
  if (kind === 'engine') return 'coverage';
  if (kind === 'data') return 'folder';
  if (kind === 'support') return 'shield';
  return 'folder';
}

const LANGUAGE_CODES: Record<string, string> = {
  python: 'PY',
  typescript: 'TS',
  tsx: 'TSX',
  javascript: 'JS',
  jsx: 'JSX',
  rust: 'RS',
  go: 'GO',
  shell: 'SH',
  css: 'CSS',
  scss: 'SCSS',
  html: 'HTML',
  json: 'JSON',
  markdown: 'MD',
  yaml: 'YAML',
  sql: 'SQL',
};

/** Short mono chip label for an area language; the full name stays in the title. */
export function areaLanguageCode(language: string): string {
  return LANGUAGE_CODES[language] ?? language.slice(0, 4).toUpperCase();
}

export function AtlasProvChip({ type, label }: { type: 'narrated' | 'derived' | 'stale'; label: string }) {
  return (
    <span className={`prov-chip atl-prov ${type}`} title={`Provenance: ${label}`}>
      <i className="dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function AreaLanguageChips({ languages }: { languages: Array<{ language: string; count?: number }> }) {
  if (languages.length === 0) return null;
  return (
    <>
      {languages.map((entry) => (
        <span
          key={entry.language}
          className={`atl-lang-chip${entry.language === 'python' ? ' py' : ''}`}
          title={
            languageDisplayName(entry.language) +
            (entry.count ? ' · ' + formatNumber(entry.count) + (entry.count === 1 ? ' file' : ' files') : '')
          }
        >
          {areaLanguageCode(entry.language)}
        </span>
      ))}
    </>
  );
}

function areaProvenanceFor(model: SystemAreasModel, area: SystemArea | null): { type: 'narrated' | 'derived' | 'stale'; label: string } {
  if (model.source === 'agent' && model.status === 'stale') return { type: 'stale', label: 'stale reading' };
  if (model.source === 'agent' && area?.source === 'agent') return { type: 'narrated', label: 'agent reading' };
  return { type: 'derived', label: 'derived areas' };
}

function edgesEqual(a: RoutedAreaEdge[], b: RoutedAreaEdge[]): boolean {
  if (a.length !== b.length) return false;
  for (let index = 0; index < a.length; index += 1) {
    const left = a[index];
    const right = b[index];
    if (left.id !== right.id || left.d !== right.d || left.verified !== right.verified) return false;
  }
  return true;
}

function measureRects(grid: HTMLDivElement, nodes: Map<string, HTMLButtonElement>): Map<string, MapRect> {
  const gridRect = grid.getBoundingClientRect();
  const rects = new Map<string, MapRect>();
  nodes.forEach((element, id) => {
    const rect = element.getBoundingClientRect();
    rects.set(id, { x: rect.left - gridRect.left, y: rect.top - gridRect.top, w: rect.width, h: rect.height });
  });
  return rects;
}

function useAreaEdges(
  gridRef: RefObject<HTMLDivElement | null>,
  nodeRefs: RefObject<Map<string, HTMLButtonElement>>,
  links: AreaLink[],
  layoutKey: string,
): RoutedAreaEdge[] {
  const [edges, setEdges] = useState<RoutedAreaEdge[]>([]);
  useLayoutEffect(() => {
    const grid = gridRef.current;
    if (!grid) return;
    let frame = 0;
    const measure = () => {
      const gridRect = grid.getBoundingClientRect();
      if (gridRect.width === 0 || gridRect.height === 0) {
        setEdges((previous) => (previous.length === 0 ? previous : []));
        return;
      }
      const rects = measureRects(grid, nodeRefs.current);
      const next = routeAreaLinks(rects, links);
      setEdges((previous) => (edgesEqual(previous, next) ? previous : next));
    };
    const schedule = () => {
      if (frame) cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    measure();
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    if (observer) observer.observe(grid);
    window.addEventListener('resize', schedule);
    return () => {
      if (observer) observer.disconnect();
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [gridRef, nodeRefs, links, layoutKey]);
  return edges;
}

function markerFor(edge: RoutedAreaEdge, active: boolean): string {
  if (!edge.verified) return 'url(#atl-arrow-amber)';
  return active ? 'url(#atl-arrow-active)' : 'url(#atl-arrow-muted)';
}

function InspectorProse({
  model,
  area,
  readingRecord,
  repoPath,
}: {
  model: SystemAreasModel;
  area: SystemArea;
  readingRecord: ReadingRecord | null;
  repoPath: string;
}) {
  if (model.status === 'stale') {
    return <p className="atl-prov-note stale">Reading stale — code-map facts only. Read the system again for a fresh brief.</p>;
  }
  const readingArea =
    model.source === 'agent' && readingRecord && readingRecord.repoPath === repoPath
      ? readingRecord.reading.areas.find((entry) => entry.id === area.id) ?? null
      : null;
  if (model.source === 'agent' && readingArea) {
    const brief = (readingArea.description || area.description || '').trim() || area.summary;
    const goodToKnow = readingArea.goodToKnow?.trim() || '';
    return (
      <>
        <p className="atl-insp-prose">{brief}</p>
        {goodToKnow && (
          <div className="atl-insp-know">
            <b>Good to know</b>
            {goodToKnow}
          </div>
        )}
      </>
    );
  }
  return <p className="atl-prov-note derived">Derived area — code-map facts only. No agent brief or Good to know.</p>;
}

function AreaInspector({
  model,
  area,
  visibleIds,
  readingRecord,
  repoPath,
  onSelectArea,
  onOpenArea,
  onAskArea,
  onClearSelection,
}: {
  model: SystemAreasModel;
  area: SystemArea;
  visibleIds: ReadonlySet<string>;
  readingRecord: ReadingRecord | null;
  repoPath: string;
  onSelectArea: (areaId: string) => void;
  onOpenArea: (areaId: string) => void;
  onAskArea: () => void;
  onClearSelection: () => void;
}) {
  const provenance = areaProvenanceFor(model, area);
  const languages = areaLanguages(area.files);
  const incident = incidentAreaLinks(model, area.id).filter((entry) => visibleIds.has(entry.area.id));
  const outgoing = model.links.filter((link) => link.from === area.id && visibleIds.has(link.to)).length;
  const incoming = model.links.filter((link) => link.to === area.id && visibleIds.has(link.from)).length;
  return (
    <aside className="atl-inspector" id="atl-inspector" aria-label="Selected area details" data-area-id={area.id}>
      <div className="atl-insp-head">
        <span className="eyebrow">
          <span className="dot amber" /> Selected area
        </span>
        <button type="button" className="atl-icon-btn" onClick={onClearSelection} aria-label="Clear selection" title="Clear selection (Esc)">
          <Icon name="x" size={13} />
        </button>
      </div>
      <div className="atl-insp-scroll">
        <div className="atl-insp-title-row">
          <span className="atl-insp-glyph">
            <Icon name={iconForAreaKind(area.kind)} size={15} />
          </span>
          <h2>{area.name}</h2>
        </div>
        <div className="atl-insp-meta">
          <AtlasProvChip type={provenance.type} label={provenance.label} />
          <span>{area.role}</span>
          <AreaLanguageChips languages={languages} />
        </div>
        <InspectorProse model={model} area={area} readingRecord={readingRecord} repoPath={repoPath} />
        <div className="atl-insp-stats">
          <span>
            <b>{formatNumber(area.stats.files)}</b> files
          </span>
          <span>
            <b>{formatNumber(area.stats.nodes)}</b> nodes
          </span>
          <span>
            <b>{outgoing}</b> out
          </span>
          <span>
            <b>{incoming}</b> in
          </span>
        </div>
        <section className="atl-insp-section" aria-labelledby="atl-insp-connect">
          <div className="mini-label" id="atl-insp-connect">
            How it connects
          </div>
          <div className="atl-insp-links">
            {incident.length > 0 ? (
              incident.map((entry) => (
                <button
                  key={entry.key}
                  type="button"
                  className="atl-link-row"
                  onClick={() => onSelectArea(entry.area.id)}
                  title={(entry.direction === 'out' ? 'Outgoing to ' : 'Incoming from ') + entry.area.name}
                >
                  <span className="atl-link-dir" aria-hidden="true">
                    <Icon name={entry.direction === 'out' ? 'arrowRight' : 'arrowLeft'} size={12} />
                  </span>
                  <span className="atl-link-main">
                    <span className="atl-link-name">{entry.area.name}</span>
                    {entry.link.summary && <span className="atl-link-note">{entry.link.summary}</span>}
                  </span>
                  <span className={`atl-link-verify ${entry.link.graphVerified ? 'ok' : 'unverified'}`}>
                    {entry.link.graphVerified ? 'graph' : 'unverified'}
                  </span>
                </button>
              ))
            ) : (
              <div className="atl-insp-no-links">No recorded links to other areas.</div>
            )}
          </div>
        </section>
      </div>
      <div className="atl-insp-actions">
        <button type="button" className="btn primary" onClick={() => onOpenArea(area.id)}>
          Open area <Icon name="arrowRight" size={13} />
        </button>
        <button type="button" className="quiet-link" onClick={onAskArea}>
          <Icon name="sparkle" size={12} /> Ask about this area
        </button>
      </div>
    </aside>
  );
}

function SystemAreaMap({
  model,
  selectedAreaId,
  showSupport,
  refreshing,
  onSelectArea,
  onClearSelection,
  onOpenArea,
  onAskArea,
  onOpenFiles,
  onRefresh,
  syllabus,
  readingRecord,
  repoPath,
  graphStamp,
  gridRef,
  nodeRefs,
}: {
  model: SystemAreasModel;
  selectedAreaId: string | null;
  showSupport: boolean;
  refreshing: boolean;
  onSelectArea: (areaId: string | null) => void;
  onClearSelection: (restoreFocus: boolean) => void;
  onOpenArea: (areaId: string) => void;
  onAskArea: () => void;
  onOpenFiles: (filePath?: string) => void;
  onRefresh: () => void;
  syllabus: SyllabusOverview | null;
  readingRecord: ReadingRecord | null;
  repoPath: string;
  graphStamp: string;
  gridRef: RefObject<HTMLDivElement | null>;
  nodeRefs: RefObject<Map<string, HTMLButtonElement>>;
}) {
  const [hoverId, setHoverId] = useState<string | null>(null);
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
  const layoutKey = visible.map((area) => `${area.id}:${area.role}`).join('|') + '|' + (selectedAreaId ?? '');
  const edges = useAreaEdges(gridRef, nodeRefs, visibleLinks, layoutKey);
  const outgoingByArea = useMemo(() => {
    const counts = new Map<string, number>();
    for (const link of visibleLinks) counts.set(link.from, (counts.get(link.from) ?? 0) + 1);
    return counts;
  }, [visibleLinks]);
  const selectedArea = selectedAreaId ? visible.find((area) => area.id === selectedAreaId) ?? null : null;
  const emphasisId = hoverId && visibleIds.has(hoverId) ? hoverId : selectedArea ? selectedArea.id : null;
  const highlight = useMemo(() => areaHighlight(visibleLinks, emphasisId), [visibleLinks, emphasisId]);
  const hiddenSupport = showSupport ? 0 : model.areas.filter((area) => area.kind === 'support').length;

  const handleCanvasClick = (event: ReactMouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest('.area-card')) return;
    if (selectedAreaId) onClearSelection(false);
  };

  const handleNodeKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>, areaId: string) => {
    const directions: Record<string, SpatialDirection> = {
      ArrowLeft: 'left',
      ArrowRight: 'right',
      ArrowUp: 'up',
      ArrowDown: 'down',
    };
    const direction = directions[event.key];
    if (!direction) return;
    event.preventDefault();
    const grid = gridRef.current;
    if (!grid) return;
    const rects = measureRects(grid, nodeRefs.current);
    const target = spatialNeighbor(rects, areaId, direction);
    if (target) nodeRefs.current.get(target)?.focus();
  };

  return (
    <div className="atl-map-layout">
      <div className="atl-canvas-col">
        <div className="atl-canvas-scroll" onClick={handleCanvasClick}>
          {columns.length > 0 ? (
            <div
              className="atl-map-grid"
              ref={gridRef}
              style={{ '--atl-cols': columns.length } as CSSProperties}
            >
              <svg className="atl-edges" aria-hidden="true" focusable="false">
                <defs>
                  <marker id="atl-arrow-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse">
                    <path d="M0.5 0.9 L7 4 L0.5 7.1 z" className="atl-arrow-muted" />
                  </marker>
                  <marker id="atl-arrow-amber" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse">
                    <path d="M0.5 0.9 L7 4 L0.5 7.1 z" className="atl-arrow-amber" />
                  </marker>
                  <marker id="atl-arrow-active" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto" markerUnits="userSpaceOnUse">
                    <path d="M0.5 0.9 L7 4 L0.5 7.1 z" className="atl-arrow-active" />
                  </marker>
                </defs>
                {edges.map((edge) => {
                  const active = highlight.edgeIds.has(edge.id);
                  const dim = Boolean(highlight.focusId) && !active;
                  return (
                    <path
                      key={edge.id}
                      d={edge.d}
                      data-edge={edge.id}
                      data-from={edge.from}
                      data-to={edge.to}
                      className={`atl-edge ${edge.verified ? 'verified' : 'unverified'}${active ? ' active' : ''}${dim ? ' dim' : ''}`}
                      markerEnd={markerFor(edge, active)}
                    />
                  );
                })}
              </svg>
              {columns.map(({ role, areas }) => (
                <div className="atl-role-lane" key={role}>
                  <div className="atl-role-head">
                    <span>{role}</span>
                    <span className="atl-role-count">{areas.length}</span>
                  </div>
                  <div className="atl-lane-nodes">
                    {areas.map((area) => {
                      const selected = selectedAreaId === area.id;
                      const focused = highlight.focusId === area.id;
                      const related = highlight.focusId !== null && !focused && highlight.nodeIds.has(area.id);
                      const dim = highlight.focusId !== null && !focused && !related;
                      const outCount = outgoingByArea.get(area.id) ?? 0;
                      const pathHint = area.directories[0] ?? area.anchors[0]?.path ?? '';
                      const chapterItem =
                        syllabus?.chapters.find((item) => item.chapter.kind === 'area' && item.chapter.areaId === area.id) ?? null;
                      const classes = [
                        'area-card',
                        'atl-node',
                        selected ? 'sel' : '',
                        related ? 'related' : '',
                        dim ? 'dim' : '',
                        area.kind === 'support' ? 'support' : '',
                      ]
                        .filter(Boolean)
                        .join(' ');
                      return (
                        <button
                          key={area.id}
                          type="button"
                          ref={(element) => {
                            if (element) nodeRefs.current.set(area.id, element);
                            else nodeRefs.current.delete(area.id);
                          }}
                          className={classes}
                          data-area-id={area.id}
                          aria-pressed={selected}
                          aria-label={`${area.name} · ${area.role} · ${formatNumber(area.stats.files)} files · ${formatNumber(area.stats.nodes)} nodes`}
                          title={`${area.name} · ${area.role} · ${area.stats.files} files · ${area.stats.nodes} nodes`}
                          onClick={() => onSelectArea(selected ? null : area.id)}
                          onMouseEnter={() => setHoverId(area.id)}
                          onMouseLeave={() => setHoverId((current) => (current === area.id ? null : current))}
                          onFocus={() => setHoverId(area.id)}
                          onBlur={() => setHoverId((current) => (current === area.id ? null : current))}
                          onKeyDown={(event) => handleNodeKeyDown(event, area.id)}
                        >
                          <span className="atl-node-top">
                            <span className="atl-node-ico">
                              <Icon name={iconForAreaKind(area.kind)} size={15} />
                            </span>
                            <span className="atl-node-name">{area.name}</span>
                          </span>
                          <span className="atl-node-summary">{area.summary}</span>
                          {pathHint && <span className="atl-node-path">{pathHint}</span>}
                          {chapterItem && (
                            <span className={`area-chapter-state atl-node-chapter ${chapterItem.status}`}>
                              <i className={`dot ${chapterDotClass(chapterItem.status)}`} />
                              Chapter {pad2(chapterItem.chapter.num)} · {statusLabel(chapterItem.status)}
                              {chapterItem.chapter.provenance === 'derived' ? ' · derived' : ''}
                            </span>
                          )}
                          <span className="atl-node-foot">
                            <span>
                              <b>{formatNumber(area.stats.files)}</b> files
                            </span>
                            <span>
                              <b>{formatNumber(area.stats.nodes)}</b> nodes
                            </span>
                            <span className="atl-node-out">
                              {outCount} {outCount === 1 ? 'link' : 'links'} out
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="atl-map-empty">
              <div className="atl-empty-icon">
                <Icon name="map" size={20} />
              </div>
              <h2>No readable areas yet</h2>
              <p>No readable areas in this code map yet. Refresh the code map with Trail and try again.</p>
              <button type="button" className="btn small secondary" onClick={onRefresh} disabled={refreshing}>
                <Icon name="refresh" size={13} />
                {refreshing ? 'Refreshing…' : 'Refresh code map'}
              </button>
            </div>
          )}
        </div>
        <div className="atl-map-status" role="group" aria-label="Map legend and coverage">
          <div className="atl-legend" aria-label="Legend">
            <span className="atl-legend-item">
              <i className="atl-legend-line" aria-hidden="true" /> Graph-verified
            </span>
            <span className="atl-legend-item">
              <i className="atl-legend-line dash" aria-hidden="true" /> Agent-proposed · unverified
            </span>
          </div>
          <span className="atl-status-mid">
            <i className="dot blue" aria-hidden="true" />
            {formatNumber(model.coveredFiles)} of {formatNumber(model.totalFiles)} mapped files sit in areas
            <span className="atl-status-sep" aria-hidden="true">·</span>
            {model.unassignedFiles.length > 0
              ? formatNumber(model.unassignedFiles.length) + ' outside'
              : 'every mapped file is assigned'}
            <button type="button" className="atl-status-link" onClick={() => onOpenFiles()}>
              Open Files
            </button>
          </span>
          {hiddenSupport > 0 ? (
            <span className="atl-status-note atl-status-support">
              {hiddenSupport} support {hiddenSupport === 1 ? 'area' : 'areas'} hidden · Settings → Reading
            </span>
          ) : (
            <span className="atl-status-note atl-status-stamp">graph {graphStamp || '—'}</span>
          )}
        </div>
      </div>
      {selectedArea && (
        <AreaInspector
          model={model}
          area={selectedArea}
          visibleIds={visibleIds}
          readingRecord={readingRecord}
          repoPath={repoPath}
          onSelectArea={onSelectArea}
          onOpenArea={onOpenArea}
          onAskArea={onAskArea}
          onClearSelection={() => onClearSelection(true)}
        />
      )}
    </div>
  );
}

function ChangeStrip({
  changeSummary,
  onOpenChanges,
}: {
  changeSummary: { files: number; added: number; removed: number; units: number };
  onOpenChanges: () => void;
}) {
  const dirty = changeSummary.files > 0;
  return (
    <section className={`atl-change-strip${dirty ? '' : ' clean'}`} aria-label="Working tree changes">
      <span className="atl-change-lead">
        <i className={`dot ${dirty ? 'amber' : 'gray'}`} /> Change entry · Working tree
      </span>
      {dirty ? (
        <>
          <b className="atl-change-main">
            {changeSummary.files} changed {changeSummary.files === 1 ? 'file' : 'files'}{' '}
            {changeSummary.units > 0
              ? 'across ' + changeSummary.units + ' derived ' + (changeSummary.units === 1 ? 'unit' : 'units')
              : 'outside derived code units'}
          </b>
          <span className="atl-change-sub">
            +{changeSummary.added} −{changeSummary.removed} diff lines
            {changeSummary.units > 0
              ? ' · grouped by system understanding, with real unified diff proof'
              : ' · all in Safe to skim, outside the code map'}
          </span>
        </>
      ) : (
        <>
          <b className="atl-change-main">Working tree is clean</b>
          <span className="atl-change-sub">No uncommitted or untracked files.</span>
        </>
      )}
      <button type="button" className="atl-change-link" onClick={onOpenChanges}>
        Open change entry <Icon name="arrowRight" size={12} />
      </button>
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
  onOpenArea,
  onAskArea,
  onOpenFiles,
  onRefresh,
  onRetry,
  changeSummary = null,
  onOpenChanges,
  readingRecord,
  syllabus = null,
}: OverviewProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const nodeRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  // Esc clears the current selection from anywhere inside the map stage (nodes, inspector)
  // and returns focus to the area node so keyboard position is never lost.
  const clearSelection = (restoreFocus: boolean) => {
    const previousId = selectedAreaId;
    onSelectArea(null);
    if (restoreFocus && previousId) {
      window.requestAnimationFrame(() => {
        nodeRefs.current.get(previousId)?.focus({ preventScroll: true });
      });
    }
  };

  useEffect(() => {
    if (!selectedAreaId) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('.palette, .settings-modal, #reading-layer, .reading-layer, .layer-scrim')) return;
      const activeElement = document.activeElement as HTMLElement | null;
      if (activeElement && activeElement !== document.body && !activeElement.closest('.atl-overview')) return;
      event.preventDefault();
      const previousId = selectedAreaId;
      onSelectArea(null);
      window.requestAnimationFrame(() => {
        nodeRefs.current.get(previousId)?.focus({ preventScroll: true });
      });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedAreaId, onSelectArea]);

  if (!model) {
    return (
      <div className="stage-scroll overview-view atl-unavailable">
        <div className="stage-header">
          <div>
            <div className="eyebrow">
              <span className="dot red" /> Territory · Whole system
            </div>
            <h1 id="system-map-heading">Territory overview</h1>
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
  const fromReading = Boolean(areas && areas.source === 'agent' && freshRecord);
  const title = fromReading && freshRecord ? freshRecord.reading.title : `${snapshot.repoName}, at a glance`;
  const lede =
    fromReading && freshRecord
      ? freshRecord.reading.summary
      : `What ${snapshot.repoName} is made of — derived path groups from the local Trail code map, never narrated or invented.`;
  const provenance =
    areas && areas.source === 'agent' && areas.status === 'stale'
      ? { type: 'stale' as const, label: 'stale reading' }
      : areas && areas.source === 'agent'
        ? { type: 'narrated' as const, label: 'agent reading' }
        : { type: 'derived' as const, label: 'derived areas' };

  return (
    <div className="atl-overview" data-atlas="overview">
      <header className="atl-sys-head">
        <div className="atl-sys-head-main">
          <div className="eyebrow">
            <span className={`dot ${snapshot.codeMap.status === 'behind' ? 'amber' : 'blue'}`} /> Territory · Whole system
          </div>
          <h1 id="system-map-heading">{title}</h1>
          <p className="atl-sys-lede">{lede}</p>
        </div>
        <div className="atl-sys-head-meta">
          <AtlasProvChip type={provenance.type} label={provenance.label} />
          <span className="stamp-chip atl-graph-stamp" title="First 16 hex of sha256 over the local wiring snapshot">
            graph <span>{model.graphStamp || '—'}</span>
          </span>
        </div>
      </header>

      {snapshot.codeMap.status === 'behind' && (
        <div className="banner amber atl-banner" role="status">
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

      {changeSummary && onOpenChanges && <ChangeStrip changeSummary={changeSummary} onOpenChanges={onOpenChanges} />}

      {areas ? (
        <SystemAreaMap
          model={areas}
          selectedAreaId={selectedAreaId}
          showSupport={showSupport}
          refreshing={refreshing}
          onSelectArea={onSelectArea}
          onClearSelection={clearSelection}
          onOpenArea={onOpenArea}
          onAskArea={onAskArea}
          onOpenFiles={onOpenFiles}
          onRefresh={onRefresh}
          syllabus={syllabus}
          readingRecord={readingRecord}
          repoPath={snapshot.repoPath}
          graphStamp={model.graphStamp || ''}
          gridRef={gridRef}
          nodeRefs={nodeRefs}
        />
      ) : (
        <div className="atl-map-layout">
          <div className="atl-canvas-col">
            <div className="atl-canvas-scroll">
              <div className="atl-map-empty">
                <div className="atl-empty-icon">
                  <Icon name="map" size={20} />
                </div>
                <h2>No readable areas yet</h2>
                <p>No readable areas in this code map yet. Refresh the code map with Trail and try again.</p>
                <button type="button" className="btn small secondary" onClick={onRefresh} disabled={refreshing}>
                  <Icon name="refresh" size={13} />
                  {refreshing ? 'Refreshing…' : 'Refresh code map'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
