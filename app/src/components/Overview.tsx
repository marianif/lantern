import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import type { ReadingDigest, ReadingDigestManifest, ReadingRecord, RepoSnapshot } from '../types';
import { baseName, formatNumber } from '../model/format';
import { statusLabel, type CoverageOverview } from '../model/coverage';
import { relationSummary, type TerritoryModel } from '../model/territory';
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

export type ReadingPhase = 'idle' | 'loading' | 'generating';

interface OverviewProps {
  snapshot: RepoSnapshot;
  model: TerritoryModel | null;
  areas: SystemAreasModel | null;
  selectedAreaId: string | null;
  showSupport: boolean;
  refreshing: boolean;
  onSelectArea: (areaId: string) => void;
  onSelectPart: (partId: string) => void;
  onOpenFiles: (filePath?: string) => void;
  onRefresh: () => void;
  onRetry: () => void;
  coverage?: CoverageOverview | null;
  changeSummary?: { files: number; added: number; removed: number; units: number } | null;
  onOpenChapter?: (chapterId: string) => void;
  onOpenSyllabus?: () => void;
  onOpenChanges?: () => void;
  readingRecord: ReadingRecord | null;
  readingPhase: ReadingPhase;
  readingError: string | null;
  readingDigest: ReadingDigest | null;
  agentReady: boolean;
  onGenerateReading: () => void;
  onOpenSettings?: () => void;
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

function timeAgo(timestamp: number): string {
  const diff = Math.max(0, Date.now() - timestamp);
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return minutes + ' min ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + ' h ago';
  const days = Math.floor(hours / 24);
  if (days < 14) return days + (days === 1 ? ' day ago' : ' days ago');
  return new Date(timestamp).toLocaleDateString();
}

function shortModel(model: string): string {
  const vendor = model.split('/')[0] ?? '';
  const name = model.split('/').pop() ?? model;
  const vendorLabel = vendor === 'opencode-go' ? 'OpenCode Go' : vendor === 'opencode' ? 'OpenCode' : vendor;
  return vendorLabel ? `${vendorLabel} / ${name}` : name;
}

function ManifestGrid({ manifest }: { manifest: ReadingDigestManifest }) {
  const tiles: Array<{ value: string; label: string }> = [
    { value: formatNumber(manifest.files), label: 'files indexed' },
    { value: String(manifest.parts), label: 'path groups' },
    { value: String(manifest.dirs), label: 'map dirs' },
    { value: String(manifest.summaries), label: 'cache outlines' },
    { value: String(manifest.docs), label: 'repo docs' },
    { value: String(manifest.learnings), label: 'learnings' },
    { value: String(manifest.hotspots), label: 'hotspots' },
    { value: `${formatNumber(manifest.chars)} / ${formatNumber(manifest.limits.maxChars)}`, label: 'chars' },
  ];
  return (
    <div className="digest-manifest" aria-label="Trail digest manifest">
      {tiles.map((tile) => (
        <div className="digest-tile" key={tile.label}>
          <b>{tile.value}</b>
          <span>{tile.label}</span>
        </div>
      ))}
      <p className="digest-note">
        Bounded Trail digest: wiring graph facts, <code>trail map</code> clusters/hubs, derived path groups, README/PRODUCT/docs
        excerpts, Trail learnings, entry candidates, hotspots, ranked cache outlines and a real file index.
        {manifest.truncated ? ' The digest hit its bounds and was truncated (file index and lower sections cut first).' : ' Nothing was truncated.'}
      </p>
    </div>
  );
}

interface ReadingBarProps {
  record: ReadingRecord | null;
  phase: ReadingPhase;
  error: string | null;
  digest: ReadingDigest | null;
  agentReady: boolean;
  onGenerateReading: () => void;
  onOpenSettings?: () => void;
}

function ReadingBar({ record, phase, error, digest, agentReady, onGenerateReading, onOpenSettings }: ReadingBarProps) {
  const [digestOpen, setDigestOpen] = useState(false);
  const busy = phase !== 'idle';
  const manifest = record?.digest ?? digest?.manifest ?? null;
  const model = record?.model ?? '';
  const showRecord = Boolean(record);

  return (
    <section className={`reading-bar-panel ${record ? 'agent' : 'derived'}`} aria-label="System reading">
      {busy ? (
        <div className="reading-bar" role="status" aria-live="polite">
          <div className="rb-main">
            <span className="chip prov-chip narrated">
              <i aria-hidden="true" /> Agent reading
            </span>
            <span className="rb-title">Reading the system via OpenCode ACP…</span>
            <span className="rb-meta">
              {digest
                ? `digest ready · ${formatNumber(digest.manifest.chars)} chars · ${formatNumber(digest.manifest.files)} files · ${digest.manifest.summaries} cache outlines · ${digest.manifest.docs} docs`
                : 'building the bounded Trail digest first — graph, trail map, cache outlines, docs, learnings'}
            </span>
          </div>
          <div className="rb-actions">
            <span className="rb-spinner" aria-hidden="true" />
          </div>
          {manifest && <ManifestGrid manifest={manifest} />}
        </div>
      ) : showRecord && record ? (
        <>
          <div className="reading-bar">
            <div className="rb-main">
              <span className="chip prov-chip narrated">
                <i aria-hidden="true" /> Agent reading
              </span>
              <span className="rb-meta">
                <span className="mono">{shortModel(model)}</span> · generated {timeAgo(record.generatedAt)} · {record.reading.areas.length} areas · {record.reading.links.length} links
              </span>
            </div>
            <div className="rb-actions">
              <button
                type="button"
                className="btn small secondary"
                aria-expanded={digestOpen}
                onClick={() => setDigestOpen((open) => !open)}
              >
                <Icon name="chevronDown" size={12} /> Digest
              </button>
              <button type="button" className="btn small secondary" onClick={onGenerateReading} disabled={!agentReady} title={agentReady ? 'Ask OpenCode ACP to read the Trail digest again' : 'OpenCode ACP is off'}>
                <Icon name="refresh" size={12} /> Read again
              </button>
            </div>
            {digestOpen && <ManifestGrid manifest={record.digest} />}
          </div>
        </>
      ) : (
        <>
          <div className="reading-bar">
            <div className="rb-main">
              <span className="chip">Derived areas</span>
              <span className="rb-meta">
                {agentReady
                  ? 'not narrated · human-labelled path groups from the local code map · generate a reading to replace them with agent areas'
                  : 'OpenCode ACP is off · derived map only · reading stays deterministic'}
              </span>
            </div>
            <div className="rb-actions">
              {agentReady ? (
                <button type="button" className="btn small primary" onClick={onGenerateReading}>
                  <Icon name="book" size={13} /> Read system
                </button>
              ) : (
                onOpenSettings && (
                  <button type="button" className="btn small secondary" onClick={onOpenSettings}>
                    <Icon name="settings" size={13} /> Open Settings
                  </button>
                )
              )}
            </div>
          </div>
          {manifest && <ManifestGrid manifest={manifest} />}
        </>
      )}
      {error && (
        <div className="reading-error" role="alert">
          <div>
            <b>Anchored reading unavailable.</b> {error}
          </div>
          <button type="button" className="btn small secondary" onClick={onGenerateReading} disabled={!agentReady || busy}>
            Try again
          </button>
        </div>
      )}
    </section>
  );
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
  const linkStrip = visibleLinks.slice(0, 8);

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

      <div className="link-strip" aria-label="Links between areas">
        <span className="link-strip-label">Links between areas</span>
        {linkStrip.length === 0 ? (
          <span className="deps-empty">No resolved cross-area edges in this snapshot.</span>
        ) : (
          <>
            {linkStrip.map((link) => (
              <button
                key={link.id}
                type="button"
                className={`area-link-chip ${link.graphVerified ? 'verified' : 'evidence-only'}`}
                onClick={() => onSelectArea(link.to)}
                title={`${link.summary}${link.total > 0 ? ' · ' + relationSummary(link.relations) + ' · ' + link.total + ' resolved edges' : ' · agent link with evidence anchors'}`}
              >
                <span>{link.fromName}</span>
                <Icon name="arrowRight" size={11} />
                <span>{link.toName}</span>
                <em>{link.summary}</em>
                <span className="link-proof">{link.graphVerified ? '✓ graph' : 'evidence'}</span>
              </button>
            ))}
            {visibleLinks.length > linkStrip.length && <span className="deps-more">+{visibleLinks.length - linkStrip.length} more</span>}
          </>
        )}
      </div>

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
  onSelectPart,
  onOpenFiles,
  onRefresh,
  onRetry,
  coverage = null,
  changeSummary = null,
  onOpenChapter,
  onOpenSyllabus,
  onOpenChanges,
  readingRecord,
  readingPhase,
  readingError,
  readingDigest,
  agentReady,
  onGenerateReading,
  onOpenSettings,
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
  const areaCount = areas ? areas.areas.filter((area) => area.kind !== 'support').length : 0;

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

      {freshRecord && areas?.status === 'stale' && snapshot.codeMap.graphStamp && (
        <div className="banner amber reading-stale" role="status">
          <Icon name="info" size={16} />
          <div className="banner-main">
            <b>Reading is stale.</b> The code map changed since this reading was generated (graph {freshRecord.graphStamp} → {snapshot.codeMap.graphStamp}). Areas and links come from the older reading; graph facts and counts are current.
          </div>
          <div className="banner-actions">
            <button type="button" className="btn small primary" onClick={onGenerateReading} disabled={!agentReady || readingPhase !== 'idle'}>
              <Icon name="refresh" size={13} /> Read again
            </button>
          </div>
        </div>
      )}

      <ReadingBar
        record={freshRecord}
        phase={readingPhase}
        error={readingError}
        digest={readingDigest}
        agentReady={agentReady}
        onGenerateReading={onGenerateReading}
        onOpenSettings={onOpenSettings}
      />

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

      <div className="stat-row" aria-label="System summary">
        <div className="stat-tile">
          <b>{formatNumber(areaCount)}</b>
          <span>system areas</span>
        </div>
        <div className="stat-tile">
          <b>{formatNumber(model.fileCount)}</b>
          <span>files in the code map</span>
        </div>
        <div className="stat-tile">
          <b>{formatNumber(model.symbolCount)}</b>
          <span>symbols · {formatNumber(model.nodeCount)} nodes</span>
        </div>
        <div className="stat-tile">
          <b>{formatNumber(model.edgeCount)}</b>
          <span>edges · {formatNumber(model.unresolvedEdges)} unresolved</span>
        </div>
      </div>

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

      <div className="overview-grid">
        <section className="panel list-panel" aria-labelledby="entry-heading">
          <div className="panel-head compact">
            <div>
              <h2 id="entry-heading">Entry candidates</h2>
              <p>Derived from file basenames in the code map.</p>
            </div>
            <ProvChip type="derived" />
          </div>
          {model.entryPoints.length === 0 ? (
            <div className="panel-empty">No entry candidates matched the filename rules in this graph.</div>
          ) : (
            <div className="row-list">
              {model.entryPoints.map((entry) => (
                <div className="list-row" key={entry.id}>
                  <span className="row-icon">
                    <Icon name="code" size={14} />
                  </span>
                  <div className="row-main">
                    <div className="row-title">{entry.reason}</div>
                    <div className="row-path">
                      <span>{entry.path}</span>
                      {entry.span && <em>{entry.span}</em>}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="link-btn"
                    onClick={() => onOpenFiles(entry.path)}
                    aria-label={`Open ${entry.path} in Files`}
                  >
                    Open file <Icon name="arrowRight" size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <p className="panel-note">Filename rules: main.py, main.tsx, App.tsx, routes.py, __main__.py. Route handlers are not enumerated yet.</p>
        </section>

        <section className="panel list-panel" aria-labelledby="hotspot-heading">
          <div className="panel-head compact">
            <div>
              <h2 id="hotspot-heading">Hotspots</h2>
              <p>Most incoming resolved calls and references.</p>
            </div>
            <ProvChip type="derived" />
          </div>
          {model.hotspots.length === 0 ? (
            <div className="panel-empty">No resolved incoming calls or references in this graph.</div>
          ) : (
            <div className="row-list">
              {model.hotspots.map((spot) => (
                <button
                  key={spot.nodeId}
                  type="button"
                  className="list-row hotspot-row"
                  onClick={() => onSelectPart(spot.partId)}
                  title={`${spot.name} · ${spot.kind} · ${spot.path} ${spot.span}`}
                >
                  <span className="incoming-badge">{spot.incoming}</span>
                  <span className="row-main">
                    <span className="row-title">
                      {spot.name} <em>{spot.kind}</em>
                    </span>
                    <span className="row-path">
                      <span>
                        {baseName(spot.path)} <small>{spot.span}</small>
                      </span>
                      <em>{spot.partId}</em>
                    </span>
                  </span>
                  <Icon name="chevronRight" size={13} />
                </button>
              ))}
            </div>
          )}
          <p className="panel-note">Counts are in-degree over calls, references and extends. Hubs are not quality or risk scores.</p>
        </section>
      </div>

      <div className="info-strip">
        <div className="info-strip-item">
          <span className="info-icon">
            <Icon name="info" size={14} />
          </span>
          <div>
            <b>{formatNumber(model.unresolvedEdges)} unresolved or external edges</b>
            <p>These point to modules or names outside this snapshot and are not drawn as areas or dependencies.</p>
          </div>
        </div>
        <div className="info-strip-item">
          <span className="info-icon">
            <Icon name="code" size={14} />
          </span>
          <div>
            <b>Languages in the code map</b>
            <p className="chip-line">
              {model.languages.map((language) => (
                <span className="tag neutral" key={language}>
                  {language}
                </span>
              ))}
            </p>
          </div>
        </div>
        <div className="info-strip-item">
          <span className="info-icon">
            <Icon name="shield" size={14} />
          </span>
          <div>
            <b>No dead-code verdict</b>
            <p>Dynamic dispatch and unresolved imports stay unknown; this snapshot shows what the graph resolves and nothing more.</p>
          </div>
        </div>
      </div>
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
