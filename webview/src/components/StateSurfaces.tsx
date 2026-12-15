import { useState } from "react";
import type { ErrorAction, ErrorState, UiState } from "../../../src/shared/messages";

export interface StateHandlers {
  onAction: (action: ErrorAction) => void;
  onChooseFlow: (flowId: string) => void;
  onGenerateGoal: (goal: string) => void;
  onRegenerate: () => void;
  onResumeTour: (tourId: string) => void;
  onSelectStop: (stopIndex: number) => void;
}

export function CheckingSurface() {
  return (
    <main className="lantern-state lantern-state-centered" role="status" aria-live="polite">
      <p className="state-title">Checking the code map…</p>
      <div className="progress-bar" role="progressbar" aria-label="Checking the code map">
        <div className="progress-indicator" />
      </div>
    </main>
  );
}

export function IndexingSurface() {
  return (
    <main className="lantern-state lantern-state-centered" role="status" aria-live="polite">
      <p className="state-title">Building the code map…</p>
      <p className="state-note">Trail is indexing the repository.</p>
      <div className="progress-bar" role="progressbar" aria-label="Building the code map">
        <div className="progress-indicator" />
      </div>
    </main>
  );
}

export function ProposingSurface() {
  return (
    <main className="lantern-state proposing-state" role="status" aria-live="polite">
      <div className="proposing-inner">
        <h1 className="surface-heading">Choose a path</h1>
        <p className="surface-subtitle">Reading the code map…</p>
        <div className="skeleton-list" aria-hidden="true">
          {[0, 1, 2].map((index) => (
            <div key={index} className="skeleton-card" data-skeleton="true">
              <div className="skeleton-line skeleton-title" />
              <div className="skeleton-line skeleton-goal" />
              <div className="skeleton-line skeleton-meta" />
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

export function ChoosingSurface({
  flows,
  recentTours,
  onChooseFlow,
  onGenerateGoal,
  onRegenerate,
  onResumeTour,
}: {
  flows: Array<{ id: string; title: string; goal: string; startPath: string }>;
  recentTours: Array<{ id: string; title: string; currentStop: number; stopCount: number }>;
  onChooseFlow: (flowId: string) => void;
  onGenerateGoal: (goal: string) => void;
  onRegenerate: () => void;
  onResumeTour: (tourId: string) => void;
}) {
  const [goal, setGoal] = useState("");
  const trimmed = goal.trim();
  return (
    <main className="lantern-state choosing-state">
      <div className="choosing-inner">
        <div className="choosing-header">
          <h1 className="surface-heading">Choose a path</h1>
          <button type="button" className="ghost-button" onClick={onRegenerate}>
            Regenerate
          </button>
        </div>
        <div className="flow-list">
          {flows.map((flow) => (
            <button key={flow.id} type="button" className="flow-card" onClick={() => onChooseFlow(flow.id)}>
              <span className="flow-title">{flow.title}</span>
              <span className="flow-goal">{flow.goal}</span>
              <span className="flow-start">Starts at {flow.startPath}</span>
            </button>
          ))}
        </div>
        <form
          className="goal-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (trimmed) onGenerateGoal(trimmed);
          }}
        >
          <label className="goal-label" htmlFor="lantern-goal">
            Or describe what you want to understand…
          </label>
          <div className="goal-row">
            <input
              id="lantern-goal"
              className="goal-input"
              type="text"
              value={goal}
              placeholder="e.g. How is an expense saved?"
              onChange={(event) => setGoal(event.target.value)}
            />
            <button type="submit" className="action-button primary" disabled={!trimmed}>
              Generate tour
            </button>
          </div>
        </form>
        {recentTours.length > 0 ? (
          <section className="resume-section" aria-labelledby="lantern-resume-heading">
            <h2 id="lantern-resume-heading" className="resume-heading">
              Resume
            </h2>
            <ul className="resume-list">
              {recentTours.map((tour) => (
                <li key={tour.id} className="resume-row">
                  <div className="resume-text">
                    <p className="resume-title">{tour.title}</p>
                    <p className="resume-meta">
                      Stop {tour.currentStop + 1} of {tour.stopCount}
                    </p>
                  </div>
                  <button type="button" className="action-button secondary" onClick={() => onResumeTour(tour.id)}>
                    Continue
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}

export function GeneratingSurface({
  flowTitle,
  onAction,
}: {
  flowTitle: string;
  onAction: (action: ErrorAction) => void;
}) {
  return (
    <main className="lantern-state lantern-state-centered" role="status" aria-live="polite">
      <p className="generating-flow">{flowTitle}</p>
      <p className="state-title">Building the route…</p>
      <div className="progress-bar" role="progressbar" aria-label="Building the route">
        <div className="progress-indicator" />
      </div>
      <button type="button" className="action-button secondary" onClick={() => onAction({ id: "cancel", label: "Cancel" })}>
        Cancel
      </button>
    </main>
  );
}

export function TouringSurface({
  tour,
  currentStop,
  onAction,
  onSelectStop,
}: {
  tour: { title: string; stops: Array<{ nodeId: string; title: string; why: string; path: string; span: string; name: string }> };
  currentStop: number;
  onAction: (action: ErrorAction) => void;
  onSelectStop: (stopIndex: number) => void;
}) {
  const index = Math.min(Math.max(0, currentStop), tour.stops.length - 1);
  const stop = tour.stops[index];
  return (
    <main className="lantern-touring">
      <header className="tour-header">
        <div className="tour-heading">
          <h1 className="tour-title">{tour.title}</h1>
          <span className="tour-progress">
            Stop {index + 1} of {tour.stops.length}
          </span>
        </div>
        <button
          type="button"
          className="ghost-button"
          onClick={() => onAction({ id: "choose-another-flow", label: "Choose another flow" })}
        >
          Choose another flow
        </button>
      </header>
      <nav className="timeline-nav" aria-label="Tour stops">
        <ol className="timeline">
          {tour.stops.map((item, i) => {
            const status = i === index ? "current" : i < index ? "visited" : "upcoming";
            return (
              <li key={`${item.nodeId}-${i}`} className={`timeline-entry ${status}`}>
                <button
                  type="button"
                  className={`timeline-item ${status}`}
                  aria-label={`Stop ${i + 1}: ${item.title}`}
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => onSelectStop(i)}
                >
                  <span className="timeline-dot" aria-hidden="true" />
                  <span className="timeline-text">{item.title}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </nav>
      <section className="tour-stop-summary" aria-live="polite">
        <p className="stop-kicker">Why we are here</p>
        <h2 className="stop-title">{stop.title}</h2>
        <p className="stop-why">{stop.why}</p>
        <p className="stop-location">
          {stop.path}:{stop.span} · {stop.name}
        </p>
      </section>
    </main>
  );
}

export function ErrorSurface({ state, onAction }: { state: ErrorState; onAction: (action: ErrorAction) => void }) {
  return (
    <main className="lantern-state lantern-state-centered" role="alert">
      <div className="error-card">
        <p className="error-message">{state.message}</p>
        {state.detail ? <p className="error-detail">{state.detail}</p> : null}
        {state.actions.length > 0 ? (
          <div className="error-actions">
            {state.actions.map((action, index) => (
              <button
                key={action.id}
                type="button"
                className={index === 0 ? "action-button primary" : "action-button secondary"}
                onClick={() => onAction(action)}
              >
                {action.label}
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </main>
  );
}

export function StateView({ state, ...handlers }: { state: UiState } & StateHandlers) {
  switch (state.kind) {
    case "checking":
      return <CheckingSurface />;
    case "indexing":
      return <IndexingSurface />;
    case "proposing":
      return <ProposingSurface />;
    case "choosing":
      return (
        <ChoosingSurface
          flows={state.flows}
          recentTours={state.recentTours}
          onChooseFlow={handlers.onChooseFlow}
          onGenerateGoal={handlers.onGenerateGoal}
          onRegenerate={handlers.onRegenerate}
          onResumeTour={handlers.onResumeTour}
        />
      );
    case "generating":
      return <GeneratingSurface flowTitle={state.flowTitle} onAction={handlers.onAction} />;
    case "touring":
      return (
        <TouringSurface
          tour={state.tour}
          currentStop={state.currentStop}
          onAction={handlers.onAction}
          onSelectStop={handlers.onSelectStop}
        />
      );
    case "error":
      return <ErrorSurface state={state} onAction={handlers.onAction} />;
  }
}