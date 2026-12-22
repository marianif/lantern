import { Suspense, lazy } from 'react';
import type { RepoFile, RepoSnapshot, ResolvedTheme } from '../types';
import { baseName, formatBytes, formatNumber, languageLabel } from '../model/format';
import {
  stepSpanLabel,
  type FlowProposal,
  type FlowStep,
  type HighlightResolution,
} from '../model/flow';
import type { CursorPosition } from './MonacoCode';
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
