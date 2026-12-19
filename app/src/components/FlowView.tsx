import type { ReactNode } from 'react';
import { FLOW_LENSES, buildNarrative, buildSequenceModel, stepSpanLabel, type FlowLens, type FlowProposal, type FlowStep } from '../model/flow';
import { Icon } from './Icon';
import { AskBox } from './Inspector';
import { ProvChip } from './common';

interface FlowViewProps {
  flow: FlowProposal | null;
  lens: FlowLens;
  selectedStepIndex: number;
  onSelectLens: (lens: FlowLens) => void;
  onOpenStop: (stepIndex: number) => void;
  onOpenComponent: (partId: string) => void;
  onOpenOverview: () => void;
}

function pad2(order: number): string {
  return order < 10 ? `0${order}` : String(order);
}

function stepMeta(step: FlowStep): string {
  return `${step.fileBase} · ${stepSpanLabel(step)}`;
}

function stepLabel(step: FlowStep): string {
  return `Stop ${step.order} · ${step.name}`;
}

function MapLens({
  flow,
  selectedStepIndex,
  onOpenStop,
  onOpenComponent,
}: {
  flow: FlowProposal;
  selectedStepIndex: number;
  onOpenStop: (stepIndex: number) => void;
  onOpenComponent: (partId: string) => void;
}) {
  return (
    <div className="flow-map" aria-label="Flow map">
      {flow.partIds.map((partId) => {
        const steps = flow.steps.filter((step) => step.partId === partId);
        return (
          <section className="flow-layer" key={partId}>
            <div className="flow-layer-head">
              <button type="button" className="flow-part-link" onClick={() => onOpenComponent(partId)} title={`Open ${partId} component zoom`}>
                {partId}
                <Icon name="chevronRight" size={12} />
              </button>
              <span className="layer-count">
                {steps.length} {steps.length === 1 ? 'step' : 'steps'}
              </span>
            </div>
            <div className="flow-steps">
              {steps.map((step) => (
                <button
                  key={step.nodeId}
                  type="button"
                  className={`flow-step ${selectedStepIndex === step.index ? 'sel' : ''}`}
                  onClick={() => onOpenStop(step.index)}
                  aria-label={`${stepLabel(step)} — open proof`}
                  title={`${step.path} ${step.span}`}
                >
                  <span className="flow-step-num">{pad2(step.order)}</span>
                  <span className="flow-step-main">
                    <span className="flow-step-name">
                      {step.name} <em>{step.kind}</em>
                    </span>
                    <span className="flow-step-meta">
                      {step.relationFromPrevious ? 'calls from previous' : 'start'} · {stepMeta(step)}
                    </span>
                  </span>
                  <span className="flow-step-go">
                    Proof <Icon name="chevronRight" size={13} />
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function SequenceLens({
  flow,
  selectedStepIndex,
  onOpenStop,
}: {
  flow: FlowProposal;
  selectedStepIndex: number;
  onOpenStop: (stepIndex: number) => void;
}) {
  const model = buildSequenceModel(flow);
  const count = model.lifelines.length;
  const center = (index: number) => ((index + 0.5) / Math.max(1, count)) * 100;
  const boardMinWidth = Math.max(520, count * 168);
  const firstStep = flow.steps[0];

  return (
    <div className="seq-wrap">
      <div className="seq-scroll">
        <div className="seq-board" style={{ minWidth: boardMinWidth }}>
          <div className="seq-head" style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}>
            {model.lifelines.map((lifeline) => (
              <div className="seq-head-cell" key={lifeline.id} title={lifeline.id}>
                <b>{lifeline.label}</b>
                <small>{lifeline.detail}</small>
              </div>
            ))}
          </div>
          <div className="seq-body">
            {model.lifelines.map((lifeline, index) => (
              <span className="seq-line" key={lifeline.id} style={{ left: `${center(index)}%` }} aria-hidden="true" />
            ))}

            <div className="seq-row-wrap">
              <button
                type="button"
                className={`seq-row seq-start-row ${selectedStepIndex === 0 ? 'sel' : ''}`}
                onClick={() => onOpenStop(0)}
                aria-label={`Start at ${firstStep.name} — open proof`}
              >
                <span
                  className="seq-start-marker"
                  style={{ left: `${center(0)}%` }}
                >
                  <span className="seq-msg-label">Start · {firstStep.order}. {firstStep.name}()</span>
                  <span className="seq-start-box">{firstStep.fileBase} · {stepSpanLabel(firstStep)}</span>
                </span>
              </button>
            </div>

            {model.messages.map((message) => {
              const x1 = center(message.fromIndex);
              const x2 = center(message.toIndex);
              const left = Math.min(x1, x2);
              const width = Math.abs(x2 - x1);
              return (
                <div className="seq-row-wrap" key={message.stepIndex}>
                  <button
                    type="button"
                    className={`seq-row ${selectedStepIndex === message.stepIndex ? 'sel' : ''}`}
                    onClick={() => onOpenStop(message.stepIndex)}
                    aria-label={`${message.label} — open proof`}
                  >
                    {message.direction === 'self' ? (
                      <span className="seq-self" style={{ left: `${x1}%` }}>
                        <span className="seq-msg-label">{message.label}</span>
                        <span className="seq-self-loop" aria-hidden="true" />
                      </span>
                    ) : (
                      <span
                        className={`seq-msg ${message.direction === 'left' ? 'return' : ''}`}
                        style={{ left: `${left}%`, width: `${width}%` }}
                      >
                        <span className="seq-msg-label">{message.label}</span>
                        <span className="seq-arrow-line" aria-hidden="true">
                          <i className="seq-arrow-head" />
                        </span>
                      </span>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      <p className="panel-note">
        Lifelines are the unique {model.lifelineKind === 'file' ? 'files' : 'parts'} in this flow. Messages are derived
        only from consecutive resolved calls edges; a move to a column on the left is drawn dashed.
      </p>
    </div>
  );
}

function DataLens({
  flow,
  selectedStepIndex,
  onOpenStop,
}: {
  flow: FlowProposal;
  selectedStepIndex: number;
  onOpenStop: (stepIndex: number) => void;
}) {
  return (
    <div className="data-flow">
      <div className="flow-steps">
        {flow.steps.map((step) => (
          <button
            key={step.nodeId}
            type="button"
            className={`flow-step data-step ${selectedStepIndex === step.index ? 'sel' : ''}`}
            onClick={() => onOpenStop(step.index)}
            aria-label={`${stepLabel(step)} — open proof`}
          >
            <span className="flow-step-num">{pad2(step.order)}</span>
            <span className="flow-step-main">
              <span className="flow-step-name">
                {step.name} <em>{step.kind}</em>
              </span>
              {step.signature ? (
                <code className="stage-sig">{step.signature}</code>
              ) : (
                <span className="stage-nosig">No signature recorded in the graph</span>
              )}
              <span className="flow-step-meta">
                {step.partId} · {stepMeta(step)} · {step.relationFromPrevious ? 'calls from previous step' : 'start'}
              </span>
            </span>
            <span className="flow-step-go">
              Proof <Icon name="chevronRight" size={13} />
            </span>
          </button>
        ))}
      </div>
      <p className="panel-note">
        Stages show only the signature recorded in the Trail snapshot. Runtime values and field transformations are not
        simulated.
      </p>
    </div>
  );
}

function NarrativeLens({
  flow,
  selectedStepIndex,
  onOpenStop,
}: {
  flow: FlowProposal;
  selectedStepIndex: number;
  onOpenStop: (stepIndex: number) => void;
}) {
  const paragraphs = buildNarrative(flow);
  return (
    <div className="narrative-list">
      {paragraphs.map((paragraph) => (
        <article
          key={paragraph.stepIndex}
          className={`narrative-card ${selectedStepIndex === paragraph.stepIndex ? 'sel' : ''}`}
        >
          <div className="narr-head">
            <span className="narr-title">{paragraph.title}</span>
            <span className="anchor-chips">
              {paragraph.anchors.map((anchor) => (
                <span className="anchor-chip" key={`${anchor.path}:${anchor.span}`} title={anchor.path}>
                  {anchor.label}
                </span>
              ))}
            </span>
          </div>
          {paragraph.stale ? (
            <div className="stale-note">
              <b>Anchor unresolved.</b> Prose is hidden for this step until its code anchor resolves again.
            </div>
          ) : (
            <p className="narr-text">{paragraph.sentences.join(' ')}</p>
          )}
          <div className="narr-foot">
            <ProvChip type="derived" />
            <button type="button" className="link-btn" onClick={() => onOpenStop(paragraph.stepIndex)}>
              Open {stepLabel(paragraph.step)} <Icon name="chevronRight" size={12} />
            </button>
          </div>
        </article>
      ))}
      <p className="panel-note">
        Deterministic anchored narrative derived from graph facts: one paragraph per step, no sentence without an
        anchor. AI-backed answers appear in the Flow inspector through the optional local guide.
      </p>
    </div>
  );
}

export function FlowView({
  flow,
  lens,
  selectedStepIndex,
  onSelectLens,
  onOpenStop,
  onOpenComponent,
  onOpenOverview,
}: FlowViewProps) {
  if (!flow) {
    return (
      <div className="stage-scroll flow-view">
        <div className="stage-header">
          <div>
            <div className="eyebrow">
              <span className="dot blue" /> Path · Flow
            </div>
            <h1>Flow</h1>
          </div>
        </div>
        <div className="panel empty-card">
          <div className="empty-icon">
            <Icon name="map" size={22} />
          </div>
          <h2>No resolved call paths yet</h2>
          <p>
            This code map has no root callable with a resolved outgoing call. Open a part and trace from a symbol, or
            refresh the code map.
          </p>
          <div className="empty-actions">
            <button type="button" className="btn primary" onClick={onOpenOverview}>
              Back to territory
            </button>
          </div>
        </div>
      </div>
    );
  }

  const first = flow.steps[0];
  const last = flow.steps[flow.steps.length - 1];

  return (
    <div className="stage-scroll flow-view">
      <div className="flow-header">
        <div className="flow-head-main">
          <div className="eyebrow">
            <span className="dot blue" /> Path · Flow
          </div>
          <h1>{flow.title}</h1>
          <p className="stage-lede">
            {flow.steps.length} steps · {flow.partIds.length} parts · from <span className="mono-inline">{stepMeta(first)}</span>{' '}
            to <span className="mono-inline">{last.name}</span>
          </p>
        </div>
        <div className="flow-head-side">
          <ProvChip type="derived" />
          <ProvChip type="graph" />
        </div>
      </div>

      <div className="flow-toolbar">
        <div className="lens-switch" role="tablist" aria-label="Flow representation">
          {FLOW_LENSES.map((item) => (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={lens === item.id}
              className={lens === item.id ? 'on' : ''}
              onClick={() => onSelectLens(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="flow-rule">One flow · {flow.steps.length} shared steps · no question set</span>
      </div>

      <div className="flow-goal">
        <span className="flow-goal-label">{flow.source === 'user' ? 'Traced from symbol' : 'Proposal'}</span>
        <span>{flow.goal}</span>
      </div>

      <section className="panel flow-panel" aria-label={`Flow ${lens} representation`}>
        {lens === 'map' && (
          <MapLens flow={flow} selectedStepIndex={selectedStepIndex} onOpenStop={onOpenStop} onOpenComponent={onOpenComponent} />
        )}
        {lens === 'sequence' && (
          <SequenceLens flow={flow} selectedStepIndex={selectedStepIndex} onOpenStop={onOpenStop} />
        )}
        {lens === 'data' && (
          <DataLens flow={flow} selectedStepIndex={selectedStepIndex} onOpenStop={onOpenStop} />
        )}
        {lens === 'narrative' && (
          <NarrativeLens flow={flow} selectedStepIndex={selectedStepIndex} onOpenStop={onOpenStop} />
        )}
      </section>
    </div>
  );
}

const LENS_NOTES: Record<FlowLens, string> = {
  map: 'Steps grouped by part along the resolved calls path. Every tile opens its Stop/Proof.',
  sequence: 'Lifelines are files or parts; messages are the same consecutive calls edges in order.',
  data: 'Each stage is the signature recorded in the graph. Runtime values are not simulated.',
  narrative: 'One deterministic anchored paragraph per step, derived from graph facts only.',
};

export function FlowInspector({
  flow,
  lens,
  selectedStepIndex,
  onOpenStop,
  onOpenSettings,
  askSlot,
}: {
  flow: FlowProposal | null;
  lens: FlowLens;
  selectedStepIndex: number;
  onOpenStop: (stepIndex: number) => void;
  onOpenSettings: () => void;
  askSlot?: ReactNode;
}) {
  if (!flow) {
    return (
      <aside className="inspector">
        <div className="insp-head">
          <span className="eyebrow">Guide · Flow</span>
        </div>
        <div className="insp-empty">
          <span className="empty-icon small">
            <Icon name="info" size={16} />
          </span>
          <p>No flow is selected. Open a part, then trace a resolved call path from a symbol.</p>
        </div>
      </aside>
    );
  }
  const step = flow.steps[Math.max(0, Math.min(selectedStepIndex, flow.steps.length - 1))];
  const lensLabel = FLOW_LENSES.find((item) => item.id === lens)?.label ?? lens;

  return (
    <aside className="inspector" aria-label="Flow inspector">
      <div className="insp-head">
        <span className="eyebrow">Guide · Flow</span>
        <div className="prov-row">
          <ProvChip type="derived" />
          <ProvChip type="graph" />
        </div>
      </div>
      <h2 className="insp-title">{flow.title}</h2>
      <div className="insp-path">
        {flow.source === 'user' ? 'traced from symbol' : 'proposal'} · {flow.steps.length} steps · {flow.partIds.length} parts
      </div>

      <div className="claim">
        <p>{flow.goal}</p>
        <small>{flow.rule}</small>
      </div>

      <div className="facts-grid">
        <div className="fact">
          <span>Lens</span>
          <b>{lensLabel}</b>
        </div>
        <div className="fact">
          <span>Steps</span>
          <b>{flow.steps.length}</b>
        </div>
        <div className="fact">
          <span>Start</span>
          <b>{flow.steps[0].name}</b>
        </div>
        <div className="fact">
          <span>End</span>
          <b>{flow.steps[flow.steps.length - 1].name}</b>
        </div>
      </div>

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>What this lens shows</h3>
          <span className="minor-count">{lensLabel}</span>
        </div>
        <div className="claim compact-claim">
          <p>{LENS_NOTES[lens]}</p>
          <small>provenance derived · same {flow.steps.length} steps across all four lenses</small>
        </div>
      </section>

      <section className="insp-section">
        <div className="insp-section-head">
          <h3>Selected step</h3>
          <span className="minor-count">Stop {step.order} of {flow.steps.length}</span>
        </div>
        <div className="evidence-list">
          <button type="button" className="evidence-row" onClick={() => onOpenStop(step.index)} title={`Open ${stepLabel(step)}`}>
            <span className="er-main">
              <span className="er-name">{step.name} · {step.kind}</span>
              <span className="er-path">{step.path} <em>{stepSpanLabel(step)}</em></span>
            </span>
            <Icon name="chevronRight" size={13} />
          </button>
        </div>
        <div className="action-stack" style={{ marginTop: 8 }}>
          <button type="button" className="btn primary block" onClick={() => onOpenStop(step.index)}>
            <Icon name="code" size={14} />
            Open Stop/Proof
          </button>
        </div>
      </section>

      {askSlot ?? (
        <AskBox
          label="Ask about this flow"
          hint="Local guide is off · deterministic graph facts only."
          onOpenSettings={onOpenSettings}
        />
      )}
    </aside>
  );
}
