import { useState } from "react";
import type {
  ActiveFileChoice,
  EntryPointView,
  ErrorAction,
  ErrorState,
  LearningPathSummary,
  PathState,
  UiState,
} from "../../../src/shared/messages";
import type { AgentBackendId } from "../../../src/shared/backend";
import { GuideModelButton } from "./GuideModelButton";
import { TouringSurface, type TouringHandlers } from "./TouringSurface";

export interface StateHandlers extends TouringHandlers {
  onChooseFlow: (flowId: string) => void;
  onChooseEntryPoint: (nodeId: string) => void;
  onGenerateGoal: (goal: string) => void;
  onTourFile: (filePath: string) => void;
  onRegenerate: () => void;
  onResumeTour: (tourId: string) => void;
  onCreatePath: () => void;
  onOpenPath: (pathId: string) => void;
  onStartPathStep: (pathId: string, stepIndex: number) => void;
  onStartReview: () => void;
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
  paths,
  activeFile,
  reviewDue,
  entryPoints,
  guideModel,
  guideBackend,
  onChooseFlow,
  onChooseEntryPoint,
  onGenerateGoal,
  onTourFile,
  onStartReview,
  onRegenerate,
  onResumeTour,
  onCreatePath,
  onOpenPath,
  onChangeModel,
  onChangeBackend,
}: {
  flows: Array<{ id: string; title: string; goal: string; startPath: string }>;
  recentTours: Array<{ id: string; title: string; currentStop: number; stopCount: number }>;
  paths: LearningPathSummary[];
  activeFile?: ActiveFileChoice | null;
  reviewDue?: number;
  entryPoints?: EntryPointView[];
  guideModel: string;
  guideBackend: AgentBackendId;
  onChooseFlow: (flowId: string) => void;
  onChooseEntryPoint: (nodeId: string) => void;
  onGenerateGoal: (goal: string) => void;
  onTourFile: (filePath: string) => void;
  onStartReview: () => void;
  onRegenerate: () => void;
  onResumeTour: (tourId: string) => void;
  onCreatePath: () => void;
  onOpenPath: (pathId: string) => void;
  onChangeModel: () => void;
  onChangeBackend: () => void;
}) {
  const [goal, setGoal] = useState("");
  const trimmed = goal.trim();
  return (
    <main className="lantern-state choosing-state">
      <div className="choosing-inner">
        <div className="choosing-header">
          <h1 className="surface-heading">Choose a path</h1>
          <div className="choosing-header-actions">
            <GuideModelButton backend={guideBackend} model={guideModel} onClick={onChangeModel} />
            <button type="button" className="ghost-button" onClick={onChangeBackend}>
              Change backend
            </button>
            <button type="button" className="ghost-button" onClick={onRegenerate}>
              Regenerate
            </button>
          </div>
        </div>
        {activeFile?.available ? (
          <div className="file-tour-row">
            <button type="button" className="action-button secondary" onClick={() => onTourFile(activeFile.path)}>
              Tour the file you're reading
            </button>
            <span className="muted file-tour-path">{activeFile.path}</span>
          </div>
        ) : null}
        {(reviewDue ?? 0) > 0 ? (
          <div className="review-row">
            <button type="button" className="action-button secondary" onClick={onStartReview}>
              Review due
            </button>
            <span className="muted">
              {reviewDue} missed question{reviewDue === 1 ? "" : "s"} from past tours
            </span>
          </div>
        ) : null}
        <div className="flow-list">
          {flows.map((flow) => (
            <button key={flow.id} type="button" className="flow-card" onClick={() => onChooseFlow(flow.id)}>
              <span className="flow-title">{flow.title}</span>
              <span className="flow-goal">{flow.goal}</span>
              <span className="flow-start">Starts at {flow.startPath}</span>
            </button>
          ))}
        </div>
        {(entryPoints ?? []).length > 0 ? (
          <section className="entrypoint-section" aria-labelledby="lantern-entrypoints-heading">
            <h2 id="lantern-entrypoints-heading" className="resume-heading">
              Start from an entry point
            </h2>
            <div className="flow-list">
              {(entryPoints ?? []).map((entry) => (
                <button
                  key={entry.nodeId}
                  type="button"
                  className="flow-card"
                  onClick={() => onChooseEntryPoint(entry.nodeId)}
                >
                  <span className="flow-title">{entry.name}</span>
                  <span className="flow-goal">{entry.reason}</span>
                  <span className="flow-start">
                    {entry.path}:{entry.span}
                  </span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
        {flows.length >= 2 ? (
          <div className="path-create-row">
            <button type="button" className="action-button secondary" onClick={onCreatePath}>
              Start a learning path
            </button>
            <span className="muted">
              Walk {Math.min(4, flows.length)} flows in order, then explain them back.
            </span>
          </div>
        ) : null}
        {paths.length > 0 ? (
          <section className="paths-section" aria-labelledby="lantern-paths-heading">
            <h2 id="lantern-paths-heading" className="resume-heading">
              Learning paths
            </h2>
            <ul className="resume-list">
              {paths.map((path) => (
                <li key={path.id} className="resume-row">
                  <div className="resume-text">
                    <p className="resume-title">{path.title}</p>
                    <p className="resume-meta">
                      {path.completedSteps} of {path.stepCount} steps done · {path.goal}
                    </p>
                  </div>
                  <button type="button" className="action-button secondary" onClick={() => onOpenPath(path.id)}>
                    Open path
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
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

export function PathSurface({
  state,
  onAction,
  onStartPathStep,
}: {
  state: PathState;
  onAction: (action: ErrorAction) => void;
  onStartPathStep: (pathId: string, stepIndex: number) => void;
}) {
  return (
    <main className="lantern-state path-state">
      <div className="path-inner">
        <div className="path-header">
          <div>
            <p className="path-kicker">Learning path</p>
            <h1 className="surface-heading">{state.title}</h1>
            <p className="surface-subtitle">{state.goal}</p>
          </div>
          <button
            type="button"
            className="ghost-button"
            onClick={() => onAction({ id: "choose-another-flow", label: "Back to flows" })}
          >
            Back to flows
          </button>
        </div>
        {state.completed ? (
          <p className="path-complete" role="status">
            <span aria-hidden="true">✓</span> Learning path complete
          </p>
        ) : null}
        <ol className="path-steps">
          {state.steps.map((step) => (
            <li key={step.index} className={`path-step ${step.status}`}>
              <span className="path-step-number" aria-hidden="true">
                {step.status === "completed" ? "✓" : step.index + 1}
              </span>
              <div className="path-step-text">
                <p className="path-step-title">{step.title}</p>
                <p className="path-step-goal">{step.goal}</p>
                <p className="path-step-meta">
                  {step.status === "completed" ? "Completed" : step.status === "active" ? "Next up" : "Upcoming"}
                </p>
              </div>
              {step.status === "completed" ? (
                <button
                  type="button"
                  className="action-button secondary"
                  onClick={() => onStartPathStep(state.pathId, step.index)}
                >
                  Review
                </button>
              ) : step.status === "active" ? (
                <button
                  type="button"
                  className="action-button primary"
                  onClick={() => onStartPathStep(state.pathId, step.index)}
                >
                  {step.hasTour ? "Continue" : "Start"}
                </button>
              ) : null}
            </li>
          ))}
        </ol>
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
          paths={state.paths}
          activeFile={state.activeFile ?? null}
          reviewDue={state.reviewDue ?? 0}
          entryPoints={state.entryPoints ?? []}
          guideModel={state.guideModel}
          guideBackend={state.guideBackend}
          onChooseFlow={handlers.onChooseFlow}
          onChooseEntryPoint={handlers.onChooseEntryPoint}
          onGenerateGoal={handlers.onGenerateGoal}
          onTourFile={handlers.onTourFile}
          onStartReview={handlers.onStartReview}
          onRegenerate={handlers.onRegenerate}
          onResumeTour={handlers.onResumeTour}
          onCreatePath={handlers.onCreatePath}
          onOpenPath={handlers.onOpenPath}
          onChangeModel={() => handlers.onAction({ id: "select-model", label: "Change model" })}
          onChangeBackend={() => handlers.onAction({ id: "select-backend", label: "Change backend" })}
        />
      );
    case "path":
      return <PathSurface state={state} onAction={handlers.onAction} onStartPathStep={handlers.onStartPathStep} />;
    case "generating":
      return <GeneratingSurface flowTitle={state.flowTitle} onAction={handlers.onAction} />;
    case "touring":
      return <TouringSurface state={state} handlers={handlers} />;
    case "error":
      return <ErrorSurface state={state} onAction={handlers.onAction} />;
  }
}
