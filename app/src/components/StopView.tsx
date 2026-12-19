import { Suspense, lazy, type ReactNode } from 'react';
import type { RepoFile, RepoSnapshot, ResolvedTheme } from '../types';
import { baseName, formatBytes, formatNumber, languageLabel } from '../model/format';
import type { NodeConnections } from '../model/component';
import {
  stepSpanLabel,
  type FlowProposal,
  type FlowStep,
  type HighlightResolution,
  type NarrativeParagraph,
} from '../model/flow';
import type { CursorPosition } from './MonacoCode';
import { AskBox } from './Inspector';
import { Icon } from './Icon';
import { ProvChip } from './common';

const MonacoCode = lazy(() => import('./MonacoCode').then((module) => ({ default: module.MonacoCode })));

export interface StopStageProps {
  flow: FlowProposal;
  cursor: CursorPosition;
  onCursor: (position: CursorPosition) => void;
  stepIndex: number;
  step: FlowStep;
  snapshot: RepoSnapshot;
  file: RepoFile | null;
  loading: boolean;
  error: string | null;
  theme: ResolvedTheme;
  highlight: HighlightResolution | null;
  markers: import('../model/lsp').LspMarker[];
  stale: boolean;
  staleReason: string | null;
  onSelectStep: (stepIndex: number) => void;
  onBackFlow: () => void;
  onOpenFiles: (filePath: string) => void;
  onRetry: () => void;
}

export function StopStage({
  flow,
  cursor,
  onCursor,
  stepIndex,
  step,
  file,
  loading,
  error,
  theme,
  highlight,
  markers,
  stale,
  staleReason,
  onSelectStep,
  onBackFlow,
  onOpenFiles,
  onRetry,
}: StopStageProps) {
  const total = flow.steps.length;

  const previous = stepIndex > 0 ? flow.steps[stepIndex - 1] : null;
  const next = stepIndex < total - 1 ? flow.steps[stepIndex + 1] : null;

  return (
    <div className="stop-view">
      <div className="stop-head">
        <div className="stop-head-main">
          <div className="eyebrow">
            <span className="dot blue" /> Stop {step.order} of {total} · Proof
          </div>
          <h1>
            {step.name} <span className="kind-tag">{step.kind}</span>
          </h1>
          <div className="stop-meta">
            <code className="stop-path" title={step.path}>{step.path}</code>
            <span className="range-chip">{stepSpanLabel(step)}</span>
            <ProvChip type="graph" />
            <ProvChip type="derived" />
          </div>
        </div>
        <div className="stop-nav">
          <button type="button" className="btn small secondary" onClick={onBackFlow}>
            <Icon name="arrowRight" size={13} className="flip-x" />
            Flow
          </button>
          <button
            type="button"
            className="btn small secondary"
            onClick={() => previous && onSelectStep(previous.index)}
            disabled={!previous}
            aria-label="Previous step"
            title="Previous step (←)"
          >
            <Icon name="arrowRight" size={13} className="flip-x" />
            Previous
          </button>
          <button
            type="button"
            className="btn small secondary"
            onClick={() => next && onSelectStep(next.index)}
            disabled={!next}
            aria-label="Next step"
            title="Next step (→)"
          >
            Next
            <Icon name="arrowRight" size={13} />
          </button>
          <button type="button" className="btn small secondary" onClick={() => onOpenFiles(step.path)}>
            <Icon name="files" size={13} />
            Open file
          </button>
        </div>
      </div>

      {stale && (
        <div className="banner amber stop-stale" role="status">
          <Icon name="alert" size={16} />
          <div className="banner-main">
            <b>Anchor needs revalidation.</b>{' '}
            {staleReason ?? 'The recorded span does not resolve to the current file.'} Prose is hidden; graph and file
            facts remain below.
          </div>
        </div>
      )}
      {!stale && highlight?.clamped && file && (
        <div className="banner-subtle">
          <Icon name="info" size={13} />
          Span ends at line {highlight.endLine}; the current file has {formatNumber(file.lineCount)} lines.
        </div>
      )}

      <div className="editor-card stop-editor">
        <div className="editor-head">
          <div className="editor-file">
            <Icon name="fileText" size={14} />
            <span className="mono" title={step.path}>{step.path}</span>
          </div>
          <div className="editor-tags">
            {file && <span className="tag neutral">{languageLabel(file.language)}</span>}
            {highlight && <span className="tag blue">Anchor {stepSpanLabel(step)}</span>}
            <span className="tag dim">Read-only</span>
          </div>
        </div>
        <div className="editor-wrap">
          {loading && !file && (
            <div className="editor-state">
              <span className="spinner" aria-hidden="true" />
              <p>Reading {baseName(step.path)} at {stepSpanLabel(step)}…</p>
            </div>
          )}
          {error && !loading && (
            <div className="editor-state error">
              <span className="empty-icon small">
                <Icon name="alert" size={16} />
              </span>
              <h3>Code unavailable for this anchor</h3>
              <p>{error}</p>
              <div className="empty-actions">
                <button type="button" className="btn secondary small" onClick={onRetry}>
                  <Icon name="refresh" size={13} />
                  Try again
                </button>
                <button type="button" className="btn secondary small" onClick={onBackFlow}>
                  Back to flow
                </button>
              </div>
            </div>
          )}
          {file && !error && (
            <Suspense fallback={<div className="monaco-loading">Loading Monaco editor…</div>}>
              <MonacoCode
                key={file.path}
                value={file.text}
                filePath={file.path}
                language={file.language}
                theme={theme}
                highlight={stale ? null : highlight ? { startLine: highlight.startLine, endLine: highlight.endLine } : null}
                markers={markers}
                onCursor={onCursor}
              />
            </Suspense>
          )}
        </div>
        <div className="editor-status">
          <span>
            Ln {cursor.line}, Col {cursor.column}
          </span>
          <span className="editor-status-right">
            {file
              ? `${stepSpanLabel(step)} · ${formatNumber(file.lineCount)} lines · ${formatBytes(file.bytes)} · ${languageLabel(file.language)} · Monaco · read-only`
              : 'Monaco · read-only'}
          </span>
        </div>
      </div>
    </div>
  );
}

function IncomingList({
  title,
  nodes,
  empty,
}: {
  title: string;
  nodes: NodeConnections['callers'];
  empty: string;
}) {
  return (
    <div className="link-block">
      <div className="minor-label">
        {title} {nodes.length > 0 && <span className="minor-count">({nodes.length})</span>}
      </div>
      {nodes.length === 0 ? (
        <p className="minor-empty">{empty}</p>
      ) : (
        <div className="evidence-list">
          {nodes.slice(0, 4).map((nodeInfo) => (
            <div className="evidence-row static" key={nodeInfo.nodeId} title={`${nodeInfo.path} ${nodeInfo.span}`}>
              <span className="er-main">
                <span className="er-name">{nodeInfo.name} <em className="kind-inline">{nodeInfo.kind}</em></span>
                <span className="er-path">
                  {baseName(nodeInfo.path)} <em>{nodeInfo.span}</em> · {nodeInfo.partId}
                </span>
              </span>
            </div>
          ))}
          {nodes.length > 4 && <div className="minor-empty">+{nodes.length - 4} more resolved {nodes.length - 4 === 1 ? 'caller' : 'callers'} in the graph.</div>}
        </div>
      )}
    </div>
  );
}

export interface StopInspectorProps {
  flow: FlowProposal;
  stepIndex: number;
  step: FlowStep;
  paragraph: NarrativeParagraph | null;
  connections: NodeConnections;
  stale: boolean;
  staleReason: string | null;
  onSelectStep: (stepIndex: number) => void;
  onBackFlow: () => void;
  onOpenSettings: () => void;
  onOpenBlastRadius: () => void;
  testsCount?: number;
  askSlot?: ReactNode;
  lspSlot?: ReactNode;
}

export function StopInspector({
  flow,
  stepIndex,
  step,
  paragraph,
  connections,
  stale,
  staleReason,
  onSelectStep,
  onBackFlow,
  onOpenSettings,
  onOpenBlastRadius,
  testsCount = 0,
  askSlot,
  lspSlot,
}: StopInspectorProps) {
  const previous = stepIndex > 0 ? flow.steps[stepIndex - 1] : null;
  const next = stepIndex < flow.steps.length - 1 ? flow.steps[stepIndex + 1] : null;
  const prose = !stale && paragraph && !paragraph.stale ? paragraph.sentences.join(' ') : '';

  return (
    <aside className="inspector" aria-label={`Inspector for Stop ${step.order} ${step.name}`}>
      <div className="insp-head">
        <span className="eyebrow">Object · Stop</span>
        <div className="prov-row">
          <ProvChip type="graph" />
          <ProvChip type="derived" />
        </div>
      </div>
      <h2 className="insp-title mono" title={step.name}>{step.name}</h2>
      <div className="insp-path" title={step.path}>
        {step.path} · {stepSpanLabel(step)}
      </div>

      {stale ? (
        <div className="stale-note">
          <b>This claim needs revalidation.</b>{' '}
          {staleReason ?? 'The recorded code anchor no longer resolves in the current file.'} The derived explanation is
          hidden until the anchor resolves again.
        </div>
      ) : (
        <>
          <div className="claim">
            <p>{prose}</p>
            <small>graph-derived explanation · deterministic · no AI narration</small>
          </div>
          {paragraph && paragraph.anchors.length > 0 && (
            <div className="anchor-chips claim-anchors">
              {paragraph.anchors.map((anchor) => (
                <span className="anchor-chip" key={`${anchor.path}:${anchor.span}`} title={anchor.path}>
                  {anchor.label}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      <div className="facts-grid">
        <div className="fact">
          <span>Kind</span>
          <b>{step.kind}</b>
        </div>
        <div className="fact">
          <span>Part</span>
          <b>{step.partId}</b>
        </div>
        <div className="fact">
          <span>Resolved callers</span>
          <b>{formatNumber(connections.callers.length)}</b>
        </div>
        <div className="fact">
          <span>Resolved callees</span>
          <b>{formatNumber(connections.callees.length)}</b>
        </div>
      </div>

      {lspSlot}

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Connections</h3>
          <span className="minor-count">resolved calls</span>
        </div>
        {(previous || next) && (
          <div className="step-neighbors">
            {previous && (
              <button type="button" className="evidence-row" onClick={() => onSelectStep(previous.index)}>
                <span className="er-main">
                  <span className="er-name">← Previous · {previous.name}</span>
                  <span className="er-path">Stop {previous.order} · {previous.fileBase} {stepSpanLabel(previous)}</span>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            )}
            {next && (
              <button type="button" className="evidence-row" onClick={() => onSelectStep(next.index)}>
                <span className="er-main">
                  <span className="er-name">Next → {next.name}</span>
                  <span className="er-path">Stop {next.order} · {next.fileBase} {stepSpanLabel(next)}</span>
                </span>
                <Icon name="chevronRight" size={13} />
              </button>
            )}
          </div>
        )}
        <IncomingList title="Called by" nodes={connections.callers} empty="No resolved callers recorded in this snapshot." />
        <IncomingList title="Calls" nodes={connections.callees} empty="No resolved callees recorded in this snapshot." />
      </section>

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>What depends on this?</h3>
          <span className="minor-count">blast radius</span>
        </div>
        <div className="depends-card">
          <div className="depends-stats">
            <div>
              <b>{formatNumber(connections.callers.length)}</b>
              <span>callers</span>
            </div>
            <div>
              <b>{formatNumber(connections.callees.length)}</b>
              <span>callees</span>
            </div>
            <div>
              <b>{formatNumber(testsCount)}</b>
              <span>tests</span>
            </div>
          </div>
          <p>
            Counts come from resolved graph edges at this node. Tests, indirect callers, break scenarios and the leaf
            check are derived in the Blast radius lens — no runtime simulation.
          </p>
          <button type="button" className="btn secondary small block" onClick={onOpenBlastRadius}>
            <Icon name="coverage" size={13} />
            Open blast radius
            <Icon name="arrowRight" size={12} />
          </button>
        </div>
      </section>

      {askSlot ?? (
        <AskBox
          label="Ask about this stop"
          hint="Local guide is off · deterministic graph facts only."
          onOpenSettings={onOpenSettings}
        />
      )}

      <div className="stop-foot-links">
        <button type="button" className="link-btn" onClick={onBackFlow}>
          <Icon name="arrowRight" size={12} className="flip-x" /> Back to flow map
        </button>
      </div>
    </aside>
  );
}
