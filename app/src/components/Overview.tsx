import type { ReactNode } from 'react';
import type { RepoSnapshot } from '../types';
import { baseName, formatNumber } from '../model/format';
import { statusLabel, type CoverageOverview } from '../model/coverage';
import {
  PART_LAYER_ORDER,
  relationSummary,
  type PartNode,
  type TerritoryModel,
} from '../model/territory';
import { Icon } from './Icon';
import { ProvChip } from './common';

interface OverviewProps {
  snapshot: RepoSnapshot;
  model: TerritoryModel | null;
  selectedPartId: string | null;
  showSupport: boolean;
  refreshing: boolean;
  onSelectPart: (partId: string) => void;
  onOpenFiles: (filePath?: string) => void;
  onRefresh: () => void;
  onRetry: () => void;
  coverage?: CoverageOverview | null;
  changeSummary?: { files: number; added: number; removed: number; units: number } | null;
  onOpenChapter?: (chapterId: string) => void;
  onOpenSyllabus?: () => void;
  onOpenChanges?: () => void;
}

function layerNote(part: PartNode): string {
  if (part.kind === 'app') return 'application';
  if (part.kind === 'package') return 'package';
  if (part.kind === 'support') return 'support';
  return 'part';
}

export function Overview({
  snapshot,
  model,
  selectedPartId,
  showSupport,
  refreshing,
  onSelectPart,
  onOpenFiles,
  onRefresh,
  onRetry,
  coverage = null,
  changeSummary = null,
  onOpenChapter,
  onOpenSyllabus,
  onOpenChanges,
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

  const visibleLayers = PART_LAYER_ORDER.map((layer) => ({
    layer,
    parts: model.parts.filter(
      (part) => part.layer === layer && (showSupport || part.kind !== 'support'),
    ),
  })).filter((group) => group.parts.length > 0);

  const hiddenSupportCount = showSupport ? 0 : model.parts.filter((part) => part.kind === 'support').length;

  return (
    <div className="stage-scroll overview-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow">
            <span className={`dot ${snapshot.codeMap.status === 'behind' ? 'amber' : 'blue'}`} /> Territory · Whole system
          </div>
          <h1>Territory overview</h1>
          <p className="stage-lede">
            What <span className="mono-inline">{snapshot.repoName}</span> is made of — derived from the local Trail
            code map, never narrated.
          </p>
        </div>
        <div className="stamp-chip" title="First 16 hex of sha256 over the local wiring snapshot">
          graph <span>{model.graphStamp || '—'}</span>
        </div>
      </div>

      {snapshot.codeMap.status === 'behind' && (
        <div className="banner amber" role="status">
          <Icon name="info" size={16} />
          <div className="banner-main">
            <b>Code map is behind the code.</b> Structure below comes from the last Trail snapshot and may not reflect
            recent edits.
            <details className="banner-details">
              <summary>What may be stale?</summary>
              <p>
                Any part, file count or dependency shown here can lag behind the working tree. Open Change entry to
                read the actual working-tree files and diffs read-only, or refresh to rebuild the local code map with Trail.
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

      <div className="stat-row" aria-label="Territory summary">
        <div className="stat-tile">
          <b>{formatNumber(model.parts.length)}</b>
          <span>parts</span>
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

      <section className="panel territory-panel" aria-labelledby="territory-map-heading">
        <div className="panel-head">
          <div>
            <h2 id="territory-map-heading">Territory map</h2>
            <p>Parts are derived by path grouping; cross-part edges come only from resolved graph references. Select a part to open its component zoom.</p>
          </div>
          <ProvChip type="derived" />
        </div>

        <div className="territory-layers">
          {visibleLayers.map(({ layer, parts }) => (
            <div className={`layer-block ${layer === 'Support' ? 'dim-layer' : ''}`} key={layer}>
              <div className="layer-head">
                <span className="layer-name">
                  {layer}
                  {layer === 'Support' && <em>outside the main map</em>}
                </span>
                <span className="layer-count">
                  {parts.length} {parts.length === 1 ? 'part' : 'parts'}
                </span>
              </div>
              <div className="part-grid">
                {parts.map((part) => {
                  const outTotal = part.dependsOn.reduce((sum, link) => sum + link.total, 0);
                  const inTotal = part.usedBy.reduce((sum, link) => sum + link.total, 0);
                  const selected = selectedPartId === part.id;
                  const covStatus = coverage?.byPartId[part.id] ?? null;
                  return (
                    <button
                      key={part.id}
                      type="button"
                      className={`part-card ${selected ? 'sel' : ''} ${part.kind === 'support' ? 'support' : ''} ${covStatus ? 'cov-' + covStatus : ''}`}
                      onClick={() => onSelectPart(part.id)}
                      aria-current={selected ? 'true' : undefined}
                      title={`${part.id} · ${part.fileCount} files · ${part.nodeCount} nodes · open component zoom`}
                    >
                      <span className="part-top">
                        <span className="part-name">{part.id}</span>
                        <span className="part-kind">{layerNote(part)}</span>
                      </span>
                      {covStatus && (
                        <span className={`part-cov-tag cov-${covStatus}`}>
                          <i /> {statusLabel(covStatus)}
                        </span>
                      )}
                      <span className="part-counts">
                        <span>
                          <b>{formatNumber(part.fileCount)}</b> files
                        </span>
                        <span>
                          <b>{formatNumber(part.nodeCount)}</b> nodes
                        </span>
                      </span>
                      <span className="part-links">
                        <span>→ {formatNumber(outTotal)} out</span>
                        <span>← {formatNumber(inTotal)} in</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
        {hiddenSupportCount > 0 && (
          <p className="panel-note">
            {hiddenSupportCount} support {hiddenSupportCount === 1 ? 'part is' : 'parts are'} hidden. Enable support
            folders in Settings → Reading to include tests and scripts.
          </p>
        )}
        <div className="deps-strip">
          <span className="deps-label">Resolved cross-part edges</span>
          {model.edges.length === 0 ? (
            <span className="deps-empty">None resolved in this snapshot.</span>
          ) : (
            <div className="edge-chips">
              {model.edges.slice(0, 8).map((edge) => (
                <button
                  key={edge.id}
                  type="button"
                  className="edge-chip"
                  onClick={() => onSelectPart(edge.to)}
                  title={relationSummary(edge.relations)}
                >
                  <span>{edge.from}</span>
                  <Icon name="arrowRight" size={11} />
                  <span>{edge.to}</span>
                  <em>{edge.total}</em>
                </button>
              ))}
              {model.edges.length > 8 && <span className="deps-more">+{model.edges.length - 8} more</span>}
            </div>
          )}
        </div>
      </section>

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
            <p>These point to modules or names outside this snapshot and are not drawn as parts or dependencies.</p>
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
