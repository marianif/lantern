import type { RepoSnapshot } from '../types';
import { baseName, formatNumber } from '../model/format';
import { relationSummary, type EntryPoint, type PartNode, type TerritoryModel } from '../model/territory';
import type { ComponentBoundary, ComponentLink } from '../model/component';
import { Icon } from './Icon';
import { ProvChip } from './common';

interface ComponentZoomProps {
  snapshot: RepoSnapshot;
  model: TerritoryModel;
  part: PartNode;
  boundary: ComponentBoundary;
  onSelectPart: (partId: string) => void;
  onTraceFlow: (nodeId: string) => void;
  onOpenFiles: (filePath: string) => void;
  onOverview: () => void;
}

function linkTotal(links: ComponentLink[]): number {
  return links.reduce((sum, link) => sum + link.total, 0);
}

function BoundaryLinks({
  links,
  empty,
  onSelectPart,
}: {
  links: ComponentLink[];
  empty: string;
  onSelectPart: (partId: string) => void;
}) {
  if (links.length === 0) return <div className="boundary-empty">{empty}</div>;
  return (
    <div className="boundary-links">
      {links.map((link) => (
        <button
          key={link.partId}
          type="button"
          className="boundary-link"
          onClick={() => onSelectPart(link.partId)}
          title={`Open ${link.partId} component zoom`}
        >
          <span className="bl-top">
            <span className="bl-part">{link.partId}</span>
            <span className="bl-count">{link.total}</span>
          </span>
          <span className="bl-rel">{relationSummary(link.relations)}</span>
          {link.examples.slice(0, 2).map((example, index) => (
            <span className="bl-example" key={`${example.fromNodeId}->${example.toNodeId}-${index}`}>
              <span className="bl-names">
                {example.fromName} <Icon name="arrowRight" size={10} /> {example.toName}
              </span>
              <span className="bl-paths">
                {baseName(example.fromPath)} {example.fromSpan}
                {example.toPath !== example.fromPath ? ` · ${baseName(example.toPath)} ${example.toSpan}` : ''}
              </span>
            </span>
          ))}
        </button>
      ))}
    </div>
  );
}

export function ComponentZoom({
  snapshot,
  model,
  part,
  boundary,
  onSelectPart,
  onTraceFlow,
  onOpenFiles,
  onOverview,
}: ComponentZoomProps) {
  const entryPoints: EntryPoint[] = model.entryPoints.filter((entry) => entry.partId === part.id);
  const inbound = linkTotal(boundary.usedBy);
  const outbound = linkTotal(boundary.dependsOn);

  return (
    <div className="stage-scroll component-view">
      <div className="stage-header">
        <div>
          <div className="eyebrow">
            <span className="dot blue" /> Component · Boundary zoom
          </div>
          <h1 className="mono-title">{part.id}</h1>
          <p className="stage-lede">
            Inside, callers and callees resolved from the Trail code map. {formatNumber(part.fileCount)} files ·{' '}
            {formatNumber(part.nodeCount)} nodes.
          </p>
        </div>
        <button type="button" className="btn small secondary" onClick={onOverview}>
          <Icon name="arrowRight" size={13} className="flip-x" />
          Territory
        </button>
      </div>

      <div className="stat-row" aria-label="Component summary">
        <div className="stat-tile">
          <b>{formatNumber(part.fileCount)}</b>
          <span>files in the code map</span>
        </div>
        <div className="stat-tile">
          <b>{formatNumber(part.nodeCount)}</b>
          <span>graph nodes · {formatNumber(part.symbolCount)} symbols</span>
        </div>
        <div className="stat-tile">
          <b>{formatNumber(inbound)}</b>
          <span>cross-part calls in</span>
        </div>
        <div className="stat-tile">
          <b>{formatNumber(outbound)}</b>
          <span>cross-part calls out</span>
        </div>
      </div>

      <div className="boundary-board">
        <section className="boundary-col" aria-label="Used by">
          <div className="boundary-col-head">
            <span className="bc-title">
              <span className="dot amber" /> Used by
            </span>
            <span className="bc-count">{inbound} calls</span>
          </div>
          <p className="bc-desc">Resolved calls from other parts into {part.id}.</p>
          <BoundaryLinks
            links={boundary.usedBy}
            empty={`No resolved cross-part calls reach ${part.id} in this snapshot.`}
            onSelectPart={onSelectPart}
          />
        </section>

        <section className="boundary-col inside-col" aria-label="Inside">
          <div className="boundary-col-head">
            <span className="bc-title">
              <span className="dot blue" /> Inside
            </span>
            <span className="bc-count">
              {boundary.internalCalls} internal calls
            </span>
          </div>
          <p className="bc-desc">Top symbols by resolved call degree. Trace a path from any symbol.</p>
          {boundary.symbols.length === 0 ? (
            <div className="boundary-empty">No non-file symbols in this part.</div>
          ) : (
            <div className="symbol-list">
              {boundary.symbols.map((symbol) => (
                <div className="symbol-row" key={symbol.nodeId}>
                  <div className="sym-main">
                    <div className="sym-title">
                      <span className="sym-name">{symbol.name}</span>
                      <span className="kind-tag">{symbol.kind}</span>
                    </div>
                    <div className="sym-path">
                      {baseName(symbol.path)} <em>{symbol.span}</em>
                      <span className="sym-deg">
                        ← {symbol.incoming} · → {symbol.outgoing}
                      </span>
                    </div>
                    {symbol.signature && <code className="sym-sig" title={symbol.signature}>{symbol.signature}</code>}
                  </div>
                  <button
                    type="button"
                    className="btn small secondary sym-trace"
                    onClick={() => onTraceFlow(symbol.nodeId)}
                    title={`Trace resolved calls path from ${symbol.name}`}
                    aria-label={`Trace flow from ${symbol.name}`}
                  >
                    Trace
                    <Icon name="arrowRight" size={12} />
                  </button>
                </div>
              ))}
            </div>
          )}
          <div className="inside-files">
            <div className="minor-label">Files in {part.id}</div>
            <div className="evidence-list">
              {part.files.slice(0, 5).map((file) => (
                <button
                  key={file.path}
                  type="button"
                  className="evidence-row"
                  onClick={() => onOpenFiles(file.path)}
                  title={`Open ${file.path} in Files`}
                >
                  <span className="er-main">
                    <span className="er-name">{baseName(file.path)}</span>
                    <span className="er-path">
                      {file.path.slice(0, file.path.length - baseName(file.path).length) || '·'} <em>{file.span}</em>
                    </span>
                  </span>
                  <span className="er-count">{file.nodeCount} nodes</span>
                  <Icon name="chevronRight" size={13} />
                </button>
              ))}
            </div>
            {part.files.length > 5 && (
              <div className="minor-empty">Showing 5 of {part.files.length} files. Open Files for the full tree.</div>
            )}
          </div>
        </section>

        <section className="boundary-col" aria-label="Depends on">
          <div className="boundary-col-head">
            <span className="bc-title">
              <span className="dot gray" /> Depends on
            </span>
            <span className="bc-count">{outbound} calls</span>
          </div>
          <p className="bc-desc">Resolved calls from {part.id} into other parts.</p>
          <BoundaryLinks
            links={boundary.dependsOn}
            empty={`No resolved cross-part calls leave ${part.id} in this snapshot.`}
            onSelectPart={onSelectPart}
          />
        </section>
      </div>

      {boundary.note && (
        <div className="info-strip single">
          <div className="info-strip-item">
            <span className="info-icon">
              <Icon name="info" size={14} />
            </span>
            <div>
              <b>Boundary note</b>
              <p>{boundary.note}</p>
            </div>
          </div>
          <div className="info-strip-item">
            <span className="info-icon">
              <Icon name="shield" size={14} />
            </span>
            <div>
              <b>Provenance</b>
              <p>
                <ProvChip type="derived" /> path grouping · <ProvChip type="graph" /> resolved calls in snapshot{' '}
                {snapshot.codeMap.graphStamp ?? '—'}
              </p>
            </div>
          </div>
        </div>
      )}

      {entryPoints.length > 0 && (
        <section className="panel list-panel component-entries" aria-labelledby="component-entry-heading">
          <div className="panel-head compact">
            <div>
              <h2 id="component-entry-heading">Entry candidates in {part.id}</h2>
              <p>Derived from basenames in the code map.</p>
            </div>
            <ProvChip type="derived" />
          </div>
          <div className="row-list">
            {entryPoints.map((entry) => (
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
        </section>
      )}
    </div>
  );
}
