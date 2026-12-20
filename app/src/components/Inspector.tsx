import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import type { RepoFile, RepoSnapshot } from '../types';
import type { CoverageOverview } from '../model/coverage';
import { linksForArea, areaAnchorLabel, type SystemArea, type SystemAreasModel } from '../model/areas';
import { statusLabel } from '../model/coverage';
import { baseName, dirName, formatBytes, formatNumber, languageLabel } from '../model/format';
import { anchorLabel, type GuideAskState } from '../model/guide';
import {
  findFileInTerritory,
  relationSummary,
  type PartLink,
  type PartNode,
  type TerritoryModel,
} from '../model/territory';
import { isSupportPath, partIdForPath } from '../model/support';
import { Icon } from './Icon';
import { ProvChip } from './common';

function placeholderInspector(message: string) {
  return (
    <aside className="inspector">
      <div className="insp-head">
        <span className="eyebrow">Inspector</span>
      </div>
      <div className="insp-empty">
        <span className="empty-icon small">
          <Icon name="info" size={16} />
        </span>
        <p>{message}</p>
      </div>
    </aside>
  );
}

export interface AskBoxProps {
  label: string;
  hint: string;
  placeholder?: string;
  onOpenSettings: () => void;
  guideReady?: boolean;
  askState?: GuideAskState;
  onSubmit?: (question: string) => void;
}

export function AskBox({
  label,
  hint,
  placeholder = 'Ask about this object…',
  onOpenSettings,
  guideReady = false,
  askState = null,
  onSubmit,
}: AskBoxProps) {
  const [value, setValue] = useState('');
  const [lastQuestion, setLastQuestion] = useState('');

  useEffect(() => {
    if (askState?.status === 'answer') setValue('');
    if (askState?.question) setLastQuestion(askState.question);
  }, [askState]);

  const loading = askState?.status === 'loading';

  if (!guideReady || !onSubmit) {
    return (
      <div className="ask-box">
        <label className="ask-label" htmlFor="inspector-ask">
          {label}
        </label>
        <div className="input-wrap disabled" aria-disabled="true">
          <input id="inspector-ask" type="text" placeholder="Ask stays scoped to this object…" disabled />
          <span className="ask-send" aria-hidden="true">
            <Icon name="arrowRight" size={13} />
          </span>
        </div>
        <p className="ask-hint">{hint}</p>
        <button type="button" className="link-btn" onClick={onOpenSettings}>
          Open Settings <Icon name="arrowRight" size={12} />
        </button>
      </div>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const question = value.trim();
    if (!question || loading) return;
    setLastQuestion(question);
    onSubmit(question);
    setValue('');
  };

  return (
    <div className="ask-box">
      <label className="ask-label" htmlFor="inspector-ask">
        {label}
      </label>

      {askState?.status === 'loading' && (
        <div className="guide-state loading" role="status" aria-live="polite">
          <div className="guide-skel" />
          <div className="guide-skel short" />
          <span className="guide-status-line">
            <span className="spinner small" aria-hidden="true" />
            Drafting anchored answer via OpenCode ACP…
          </span>
        </div>
      )}

      {askState?.status === 'failed' && (
        <div className="guide-state failed" role="alert">
          <b>Anchored answer unavailable.</b> {askState.error}
          {askState.dropped > 0 ? ` · ${askState.dropped} unanchored ${askState.dropped === 1 ? 'claim' : 'claims'} dropped` : ''}
          <div className="guide-retry">
            <button
              type="button"
              className="link-btn"
              onClick={() => {
                if (lastQuestion) onSubmit(lastQuestion);
              }}
            >
              <Icon name="refresh" size={12} /> Try again
            </button>
          </div>
        </div>
      )}

      {askState?.status === 'answer' && (
        <div className="guide-state answer" aria-live="polite">
          {askState.claims.map((claim, index) => (
            <div className="guide-claim" key={`${index}-${claim.text.slice(0, 24)}`}>
              <div className="guide-claim-head">
                <ProvChip type="narrated" />
              </div>
              <p>{claim.text}</p>
              <div className="anchor-chips">
                {claim.anchors.map((anchor) => (
                  <span
                    className="anchor-chip"
                    key={`${anchor.path}:${anchor.startLine}:${anchor.endLine}`}
                    title={`${anchor.path} L${anchor.startLine}–L${anchor.endLine}`}
                  >
                    {anchorLabel(anchor)}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {askState.dropped > 0 && (
            <div className="minor-empty">
              {askState.dropped} unanchored or invalid {askState.dropped === 1 ? 'claim was' : 'claims were'} dropped.
            </div>
          )}
        </div>
      )}

      <form className="ask-form" onSubmit={submit}>
        <div className="input-wrap">
          <input
            id="inspector-ask"
            type="text"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            placeholder={placeholder}
            disabled={loading}
            aria-label={label}
            autoComplete="off"
          />
          <button
            type="submit"
            className="ask-send"
            aria-label="Ask OpenCode via ACP"
            disabled={loading || !value.trim()}
            title="Ask OpenCode via ACP (anchored claims only)"
          >
            <Icon name="arrowRight" size={13} />
          </button>
        </div>
      </form>
      <p className="ask-hint">{hint}</p>
      <button type="button" className="link-btn" onClick={onOpenSettings}>
        Open Settings <Icon name="arrowRight" size={12} />
      </button>
    </div>
  );
}

function LinkList({
  title,
  links,
  empty,
  onSelectPart,
}: {
  title: string;
  links: PartLink[];
  empty: string;
  onSelectPart: (partId: string) => void;
}) {
  return (
    <div className="link-block">
      <div className="minor-label">{title}</div>
      {links.length === 0 ? (
        <p className="minor-empty">{empty}</p>
      ) : (
        <div className="link-chips">
          {links.slice(0, 5).map((link) => (
            <button
              key={link.partId}
              type="button"
              className="link-chip"
              onClick={() => onSelectPart(link.partId)}
              title={`${link.total} cross-part edges (${relationSummary(link.relations)})`}
            >
              <span>{link.partId}</span>
              <em>{link.total}</em>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AreaInspector({
  area,
  model,
  coverage,
  onSelectArea,
  onOpenComponent,
  onOpenFile,
  onOpenChapter,
  onOpenSettings,
  askSlot,
}: {
  area: SystemArea | null;
  model: SystemAreasModel | null;
  coverage: CoverageOverview | null;
  onSelectArea: (areaId: string) => void;
  onOpenComponent: (partId: string) => void;
  onOpenFile: (filePath: string) => void;
  onOpenChapter?: (chapterId: string) => void;
  onOpenSettings: () => void;
  askSlot?: ReactNode;
}) {
  if (!model) {
    return placeholderInspector('No readable areas in this code map. Refresh the code map or open Files to read the repository.');
  }
  if (!area) {
    return placeholderInspector('Select an area on the system map to inspect its reading, evidence and links.');
  }
  const { outgoing, incoming } = linksForArea(model, area.id);
  const chapterProgress = coverage?.chapters.find((item) => item.chapter.areaId === area.id) ?? null;
  const status = coverage?.byAreaId[area.id] ?? null;
  const anchorPaths = new Set(area.anchors.map((anchor) => anchor.path));
  const extraFiles = area.files.filter((file) => !anchorPaths.has(file)).slice(0, Math.max(0, 8 - area.anchors.length));
  const evidenceRows = [
    ...area.anchors.slice(0, 8).map((anchor) => ({
      path: anchor.path,
      label: areaAnchorLabel(anchor),
      sub: anchor.span,
    })),
    ...extraFiles.map((file) => ({ path: file, label: baseName(file), sub: dirName(file) })),
  ];
  const agent = area.source === 'agent';

  return (
    <aside className="inspector" aria-label={`Inspector for ${area.name}`}>
      <div className="insp-head">
        <span className="eyebrow">Object · Area</span>
        <div className="prov-row">
          <ProvChip type={agent ? 'narrated' : 'derived'} label={agent ? 'agent reading' : 'derived'} />
          <ProvChip type="graph" />
        </div>
      </div>
      <h2 className="insp-title">{area.name}</h2>
      <div className="insp-path">
        {area.role} · {formatNumber(area.stats.files)} files · {formatNumber(area.stats.nodes)} nodes
      </div>

      <div className="claim">
        <p>{area.description}</p>
        <small>
          {agent
            ? 'Agent reading anchored to real files. Counts, graph-verified links and staleness come from the Trail snapshot.'
            : 'Derived path group from the local Trail code map — not narrated. Generate a system reading to replace derived areas with agent areas.'}
        </small>
      </div>

      <div className="facts-grid">
        <div className="fact">
          <span>Files</span>
          <b>{formatNumber(area.stats.files)}</b>
        </div>
        <div className="fact">
          <span>Symbols</span>
          <b>{formatNumber(area.stats.symbols)}</b>
        </div>
        <div className="fact">
          <span>Nodes</span>
          <b>{formatNumber(area.stats.nodes)}</b>
        </div>
        <div className="fact">
          <span>Path groups</span>
          <b>{area.stats.parts}</b>
        </div>
      </div>

      {status && (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>Coverage</h3>
            <span className={`status-tag status-${status}`}>{statusLabel(status)}</span>
          </div>
          {chapterProgress && onOpenChapter ? (
            <button type="button" className="btn secondary block" onClick={() => onOpenChapter(chapterProgress.chapter.id)}>
              <Icon name="book" size={14} /> Open syllabus chapter {String(chapterProgress.chapter.order).padStart(2, '0')}
            </button>
          ) : (
            <p className="minor-empty">No syllabus chapter is keyed to this area yet.</p>
          )}
        </section>
      )}

      {area.primaryPartId && (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>Zoom</h3>
            <span className="minor-count">derived part {area.primaryPartId}</span>
          </div>
          <div className="action-stack">
            <button type="button" className="btn primary block" onClick={() => onOpenComponent(area.primaryPartId!)}>
              <Icon name="map" size={14} /> Open component zoom
              <Icon name="arrowRight" size={13} />
            </button>
          </div>
          <p className="minor-empty flow-insp-note">
            Component zoom shows the derived files, symbols and cross-part boundary inside {area.primaryPartId}.
          </p>
        </section>
      )}

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Links</h3>
          <span className="minor-count">{outgoing.length + incoming.length} · agent claim + graph check</span>
        </div>
        {outgoing.length === 0 && incoming.length === 0 && (
          <p className="minor-empty">No links between this area and another area in the current reading or graph.</p>
        )}
        {outgoing.map((link) => (
          <button
            key={'out:' + link.id}
            type="button"
            className="evidence-row area-link-row"
            onClick={() => onSelectArea(link.to)}
            title={`${link.fromName} → ${link.toName} · ${link.summary}`}
          >
            <span className="er-main">
              <span className="er-name">→ {link.toName}</span>
              <span className="er-path">
                {link.summary}
                {link.total > 0 ? ` · ${relationSummary(link.relations)} · ${link.total} resolved` : ' · agent link, no resolved edge'}
              </span>
            </span>
            <span className={`area-link-proof ${link.graphVerified ? 'verified' : 'evidence-only'}`}>
              {link.graphVerified ? '✓ graph' : 'evidence'}
            </span>
            <Icon name="chevronRight" size={13} />
          </button>
        ))}
        {incoming.map((link) => (
          <button
            key={'in:' + link.id}
            type="button"
            className="evidence-row area-link-row"
            onClick={() => onSelectArea(link.from)}
            title={`${link.fromName} → ${link.toName} · ${link.summary}`}
          >
            <span className="er-main">
              <span className="er-name">← {link.fromName}</span>
              <span className="er-path">
                {link.summary}
                {link.total > 0 ? ` · ${relationSummary(link.relations)} · ${link.total} resolved` : ' · agent link, no resolved edge'}
              </span>
            </span>
            <span className={`area-link-proof ${link.graphVerified ? 'verified' : 'evidence-only'}`}>
              {link.graphVerified ? '✓ graph' : 'evidence'}
            </span>
            <Icon name="chevronRight" size={13} />
          </button>
        ))}
        {[...outgoing, ...incoming].some((link) => link.evidence.length > 0) && (
          <p className="minor-empty">
            Evidence anchors:{' '}
            {[...new Set([...outgoing, ...incoming].flatMap((link) => link.evidence.map((anchor) => areaAnchorLabel(anchor))))].slice(0, 4).join(' · ')}
          </p>
        )}
      </section>

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Evidence · files</h3>
          <span className="minor-count">{area.files.length} total</span>
        </div>
        <div className="evidence-list">
          {evidenceRows.map((row) => (
            <button
              key={row.path + row.sub}
              type="button"
              className="evidence-row"
              onClick={() => onOpenFile(row.path)}
              title={`Open ${row.path} in Files`}
            >
              <span className="er-main">
                <span className="er-name">{row.label}</span>
                <span className="er-path">
                  {dirName(row.path) || '·'} {row.sub && <em>{row.sub}</em>}
                </span>
              </span>
              <Icon name="chevronRight" size={13} />
            </button>
          ))}
        </div>
        {area.files.length > evidenceRows.length && (
          <div className="minor-empty">Showing the top anchored files; {area.files.length - evidenceRows.length} more files belong to this area.</div>
        )}
      </section>

      {askSlot ?? (
        <AskBox
          label={`Ask about ${area.name}`}
          hint="OpenCode ACP is off · no supported local agent is connected."
          onOpenSettings={onOpenSettings}
        />
      )}
    </aside>
  );
}

export function OverviewInspector({
  model,
  part,
  onOpenFile,
  onSelectPart,
  onOpenSettings,
  onOpenFlow,
  askSlot,
  historySlot,
}: {
  model: TerritoryModel | null;
  part: PartNode | null;
  onOpenFile: (filePath: string) => void;
  onSelectPart: (partId: string) => void;
  onOpenSettings: () => void;
  onOpenFlow?: (() => void) | null;
  askSlot?: ReactNode;
  historySlot?: ReactNode;
}) {
  if (!model) {
    return (
      <aside className="inspector">
        <div className="insp-head">
          <span className="eyebrow">Guide · Off</span>
          <span className="minor-count">no code map</span>
        </div>
        <h2 className="insp-title">No structure to inspect</h2>
        <div className="claim">
          <p>No readable Trail code map is loaded for this repository, so there are no parts or anchors to explain.</p>
          <small>Open Files to read the repository directly, or refresh the code map.</small>
        </div>
        {askSlot ?? (
          <AskBox
            label="Ask about this repository"
            hint="OpenCode ACP is off · no supported local agent is available."
            onOpenSettings={onOpenSettings}
          />
        )}
      </aside>
    );
  }
  if (!part) return placeholderInspector('Select a part on the territory map to inspect its evidence and connections.');

  const entryPoints = model.entryPoints.filter((entry) => entry.partId === part.id);
  const topFiles = part.files.slice(0, 6);

  return (
    <aside className="inspector" aria-label={`Inspector for ${part.id}`}>
      <div className="insp-head">
        <span className="eyebrow">Object · Part</span>
        <div className="prov-row">
          <ProvChip type="derived" />
          <ProvChip type="graph" />
        </div>
      </div>
      <h2 className="insp-title mono">{part.id}</h2>
      <div className="insp-path">
        {part.kind} · {formatNumber(part.fileCount)} files · {formatNumber(part.nodeCount)} nodes
      </div>

      <div className="claim">
        <p>
          {part.id} groups {part.fileCount} {part.fileCount === 1 ? 'file' : 'files'} and {formatNumber(part.nodeCount)}{' '}
          graph nodes by path prefix. Counts and links are derived from the Trail snapshot, not narrated.
        </p>
        <small>{part.derivedBy}</small>
      </div>

      <div className="facts-grid">
        <div className="fact">
          <span>Files</span>
          <b>{formatNumber(part.fileCount)}</b>
        </div>
        <div className="fact">
          <span>Symbols</span>
          <b>{formatNumber(part.symbolCount)}</b>
        </div>
        <div className="fact">
          <span>Languages</span>
          <b>{part.languages.length > 0 ? part.languages.join(', ') : '—'}</b>
        </div>
        <div className="fact">
          <span>Links out / in</span>
          <b>
            {part.dependsOn.length} / {part.usedBy.length}
          </b>
        </div>
      </div>

      {onOpenFlow && (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>Flow</h3>
            <span className="minor-count">resolved calls</span>
          </div>
          <div className="action-stack">
            <button type="button" className="btn secondary block" onClick={onOpenFlow}>
              <Icon name="map" size={14} />
              Open flow from {part.id}
              <Icon name="arrowRight" size={13} />
            </button>
          </div>
          <p className="minor-empty flow-insp-note">
            Longest resolved call path from a root callable in this part. Trace from a symbol in Component zoom for other starts.
          </p>
        </section>
      )}

      {historySlot}

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Connections</h3>
          <span className="minor-count">resolved cross-part edges</span>
        </div>
        <LinkList
          title="Depends on"
          links={part.dependsOn}
          empty="No resolved outgoing references to another part."
          onSelectPart={onSelectPart}
        />
        <LinkList
          title="Used by"
          links={part.usedBy}
          empty="No resolved incoming references from another part."
          onSelectPart={onSelectPart}
        />
      </section>

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Evidence · files</h3>
          <span className="minor-count">{part.files.length} total</span>
        </div>
        <div className="evidence-list">
          {topFiles.map((file) => (
            <button
              key={file.path}
              type="button"
              className="evidence-row"
              onClick={() => onOpenFile(file.path)}
              title={`Open ${file.path} in Files`}
            >
              <span className="er-main">
                <span className="er-name">{baseName(file.path)}</span>
                <span className="er-path">
                  {dirName(file.path) || '·'} {file.span && <em>{file.span}</em>}
                </span>
              </span>
              <span className="er-count">{file.nodeCount} nodes</span>
              <Icon name="chevronRight" size={13} />
            </button>
          ))}
        </div>
        {part.files.length > topFiles.length && (
          <div className="minor-empty">Showing the top {topFiles.length} by node count.</div>
        )}
      </section>

      {entryPoints.length > 0 && (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>Entry candidates</h3>
            <span className="minor-count">filename rule</span>
          </div>
          <div className="evidence-list">
            {entryPoints.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="evidence-row"
                onClick={() => onOpenFile(entry.path)}
                title={`Open ${entry.path} in Files`}
              >
                <span className="er-main">
                  <span className="er-name">{entry.reason}</span>
                  <span className="er-path">{entry.path} {entry.span && <em>{entry.span}</em>}</span>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            ))}
          </div>
        </section>
      )}

      {askSlot ?? (
        <AskBox
          label="Ask about this part"
          hint="OpenCode ACP is off · no supported local agent is connected."
          onOpenSettings={onOpenSettings}
        />
      )}
    </aside>
  );
}

export function FileInspector({
  snapshot,
  model,
  activePath,
  file,
  loading,
  error,
  onShowInMap,
  onOpenSettings,
  onOpenFlow,
  askSlot,
  lspSlot,
}: {
  snapshot: RepoSnapshot;
  model: TerritoryModel | null;
  activePath: string | null;
  file: RepoFile | null;
  loading: boolean;
  error: string | null;
  onShowInMap: (partId: string) => void;
  onOpenSettings: () => void;
  onOpenFlow: (filePath: string) => void;
  askSlot?: ReactNode;
  lspSlot?: ReactNode;
}) {
  if (!activePath) {
    return placeholderInspector('Select a file from the tree. Lantern shows code-map facts and keeps reading read-only.');
  }

  const inMap = model ? findFileInTerritory(model, activePath) : null;
  const groupId = inMap?.part.id ?? partIdForPath(activePath);
  const support = isSupportPath(activePath);
  const graphState = snapshot.codeMap.status === 'unavailable' ? 'Unavailable' : inMap ? 'In map' : 'Not in map';
  const hasCallable =
    snapshot.codeMap.status !== 'unavailable' &&
    Boolean(
      snapshot.graph?.nodes.some(
        (node) => node.path === activePath && (node.kind === 'function' || node.kind === 'method'),
      ),
    );

  let claimText: string;
  let claimSmall: string;
  if (loading) {
    claimText = `Reading ${activePath}…`;
    claimSmall = 'local file · read-only';
  } else if (error) {
    claimText = `Could not read ${activePath}: ${error}`;
    claimSmall = 'file load error';
  } else if (snapshot.codeMap.status === 'unavailable') {
    claimText = 'Code map unavailable. File facts below come from reading the file directly.';
    claimSmall = 'file read only';
  } else if (inMap) {
    claimText = `Tracked in the code map as ${inMap.symbolCount} ${inMap.symbolCount === 1 ? 'symbol' : 'symbols'} across ${inMap.file.span || 'its file span'}.`;
    claimSmall = 'graph evidence + local file read';
  } else {
    claimText = 'Not present in the Trail code map. It is readable as a plain file, but no structure is claimed for it.';
    claimSmall = 'outside the indexed graph or added after the last build';
  }

  return (
    <aside className="inspector" aria-label={`Inspector for ${activePath}`}>
      <div className="insp-head">
        <span className="eyebrow">Object · File</span>
        <div className="prov-row">
          <ProvChip type="derived" />
          {inMap && <ProvChip type="graph" />}
        </div>
      </div>
      <h2 className="insp-title mono" title={activePath}>
        {baseName(activePath)}
      </h2>
      <div className="insp-path" title={activePath}>
        {activePath}
      </div>

      <div className="claim">
        <p>{claimText}</p>
        <small>{claimSmall}</small>
      </div>

      <div className="facts-grid">
        <div className="fact">
          <span>Language</span>
          <b>{languageLabel(file?.language ?? 'plaintext')}</b>
        </div>
        <div className="fact">
          <span>Lines</span>
          <b>{file ? formatNumber(file.lineCount) : '—'}</b>
        </div>
        <div className="fact">
          <span>Size</span>
          <b>{file ? formatBytes(file.bytes) : '—'}</b>
        </div>
        <div className="fact">
          <span>Code map</span>
          <b>{graphState}</b>
        </div>
        <div className="fact">
          <span>Group</span>
          <b>{support ? `${groupId} · support` : groupId}</b>
        </div>
        <div className="fact">
          <span>Access</span>
          <b>Read-only</b>
        </div>
      </div>

      {inMap && (
        <section className="insp-section">
          <div className="insp-section-head">
            <h3>Code map evidence</h3>
            <span className="minor-count">Trail snapshot</span>
          </div>
          <div className="evidence-list">
            <div className="evidence-row static">
              <span className="er-main">
                <span className="er-name">Part · {inMap.part.id}</span>
                <span className="er-path">
                  file node <em>{inMap.file.span || 'span n/a'}</em>
                </span>
              </span>
              <span className="er-count">{inMap.symbolCount} symbols</span>
            </div>
          </div>
        </section>
      )}

      {lspSlot}

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Bridge</h3>
        </div>
        <div className="action-stack">
          <button
            type="button"
            className="btn secondary block"
            onClick={() => inMap && onShowInMap(inMap.part.id)}
            disabled={!inMap}
            title={inMap ? `Show ${inMap.part.id} in the System map` : 'This file is not in the current code map.'}
          >
            <Icon name="map" size={14} />
            Show in System map
          </button>
          <button
            type="button"
            className="btn secondary block"
            onClick={() => onOpenFlow(activePath)}
            disabled={!hasCallable}
            title={hasCallable ? 'Trace a resolved call path from a callable symbol in this file' : 'This file has no callable symbol in the code map.'}
          >
            <Icon name="book" size={14} />
            Open flow
          </button>
        </div>
        {!inMap && snapshot.codeMap.status !== 'unavailable' && (
          <p className="minor-empty">Show in System map is disabled because this file has no node in the Trail snapshot.</p>
        )}
      </section>

      {askSlot ?? (
        <AskBox
          label="Ask about this file"
          hint="OpenCode ACP is off · reading uses deterministic graph facts only."
          onOpenSettings={onOpenSettings}
        />
      )}
    </aside>
  );
}
