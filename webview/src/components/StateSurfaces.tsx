import { useEffect, useRef, useState } from "react";
import type {
  ActiveFileChoice,
  CurrentTourSummary,
  ErrorAction,
  ErrorState,
  PathState,
  UiState,
  ViewMode,
} from "../../../src/shared/messages";
import type { AgentBackendId } from "../../../src/shared/backend";
import { Icon } from "./Icon";
import { TouringSurface, type ReferenceView, type TouringHandlers } from "./TouringSurface";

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
      <div className="progress-bar is-indeterminate" role="progressbar" aria-label="Checking the code map">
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
      <div className="progress-bar is-indeterminate" role="progressbar" aria-label="Building the code map">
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

function formatStopLines(span: string): string {
  const match = /^L(\d+)-L?(\d+)$/.exec(span.trim());
  if (!match) return span;
  return `lines ${match[1]}–${match[2]}`;
}

function backendLabel(backend: AgentBackendId): string {
  return backend === "codex" ? "Codex" : "OpenCode";
}

export function ChoosingSurface({
  flows,
  recentTours,
  activeFile,
  currentTour,
  repoName = "",
  guideBackend,
  onChooseFlow,
  onGenerateGoal,
  onTourFile,
  onRegenerate,
  onResumeTour,
}: {
  flows: Array<{ id: string; title: string; goal: string; startPath: string }>;
  recentTours: Array<{ id: string; title: string; currentStop: number; stopCount: number }>;
  activeFile?: ActiveFileChoice | null;
  currentTour?: CurrentTourSummary | null;
  repoName?: string;
  guideBackend: AgentBackendId;
  onChooseFlow: (flowId: string) => void;
  onGenerateGoal: (goal: string) => void;
  onTourFile: (filePath: string) => void;
  onRegenerate: () => void;
  onResumeTour: (tourId: string) => void;
}) {
  const [goal, setGoal] = useState("");
  const goalInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = goalInput.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [goal]);

  const trimmedGoal = goal.trim();
  const backend = backendLabel(guideBackend);
  const hasCurrentTour = Boolean(currentTour);
  const recentOthers = recentTours.filter((tour) => tour.id !== currentTour?.id).slice(0, 2);
  const activeAvailable = Boolean(activeFile?.available);
  const hasResume = hasCurrentTour || activeAvailable || recentOthers.length > 0;
  const hasFlows = flows.length > 0;
  const flowPrimary = !hasCurrentTour && hasFlows;
  const filePrimary = !hasCurrentTour && !hasFlows && activeAvailable;
  const kicker = hasFlows
    ? `Code map ready · ${flows.length} ${flows.length === 1 ? "flow" : "flows"}`
    : "Code map ready · no flows";

  return (
    <main className="lantern-state choosing-state">
      <div className="choose-v2">
        <header className="app-head">
          <span className="brand">
            <span className="brand-mark" aria-hidden="true" />
            Lantern
          </span>
          {repoName ? <span className="repo-pill">{repoName}</span> : null}
        </header>
        <div className="companion-body">
          <header className="choose-head">
            <p className="kicker">{kicker}</p>
            <h1 className="focus-target" tabIndex={-1}>
              Choose a path
            </h1>
          </header>

          {hasResume ? (
            <section className="door" aria-labelledby="resume-title">
              <div className="door-head">
                <h2 className="door-title" id="resume-title">
                  Resume
                </h2>
              </div>
              {currentTour ? (
                <div className="resume-tour">
                  <div className="rt-top">
                    <span className="rt-flow">{currentTour.title}</span>
                    <span className="rt-pill">
                      Stop {currentTour.currentStop + 1} of {currentTour.stopCount}
                    </span>
                  </div>
                  <p className="rt-stop">
                    {currentTour.stopTitle} · {formatStopLines(currentTour.stopSpan)}
                  </p>
                  <div
                    className="rail"
                    role="img"
                    aria-label={`Stop ${currentTour.currentStop + 1} of ${currentTour.stopCount}`}
                  >
                    {Array.from({ length: currentTour.stopCount }, (_, index) => (
                      <i
                        key={index}
                        className={
                          index < currentTour.currentStop ? "done" : index === currentTour.currentStop ? "now" : ""
                        }
                      />
                    ))}
                  </div>
                  <button type="button" className="btn primary" onClick={() => onResumeTour(currentTour.id)}>
                    Continue
                    <span className="arrow-dot" aria-hidden="true">
                      <Icon name="arrow" size={12} />
                    </span>
                  </button>
                </div>
              ) : null}
              {activeAvailable || recentOthers.length > 0 ? (
                <div className="resume-list">
                  {activeAvailable && activeFile ? (
                    <div className="r-row">
                      <span className="glyph" aria-hidden="true">
                        <Icon name="file" size={15} />
                      </span>
                      <div className="row-main">
                        <span className="row-kicker">Active file</span>
                        <span className="row-path">{activeFile.path}</span>
                        <span className="row-helper">Start with the file you are reading.</span>
                      </div>
                      <button
                        type="button"
                        className={`btn sm ${filePrimary ? "primary" : "secondary"}`}
                        aria-label={`Start a tour of the active file ${activeFile.path}`}
                        onClick={() => onTourFile(activeFile.path)}
                      >
                        Start
                        <span className="arrow-dot" aria-hidden="true">
                          <Icon name="arrow" size={11} />
                        </span>
                      </button>
                    </div>
                  ) : null}
                  {recentOthers.length > 0 ? (
                    <>
                      <p className="list-kicker">Recent tours</p>
                      {recentOthers.map((tour) => (
                        <div className="r-row" key={tour.id}>
                          <span className="glyph" aria-hidden="true">
                            <Icon name="history" size={15} />
                          </span>
                          <div className="row-main">
                            <span className="row-name">{tour.title}</span>
                            <span className="row-meta">
                              Stop {tour.currentStop + 1} of {tour.stopCount}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="text-go"
                            aria-label={`Continue ${tour.title} at stop ${tour.currentStop + 1} of ${tour.stopCount}`}
                            onClick={() => onResumeTour(tour.id)}
                          >
                            Continue <Icon name="arrow" size={12} />
                          </button>
                        </div>
                      ))}
                    </>
                  ) : null}
                </div>
              ) : null}
            </section>
          ) : null}

          {hasFlows ? (
            <section className="door" aria-labelledby="flows-title">
              <div className="door-head">
                <div>
                  <h2 className="door-title" id="flows-title">
                    Flows
                  </h2>
                  <p className="door-sub">Proposed by {backend} from the code map.</p>
                </div>
                <button type="button" className="text-action" onClick={onRegenerate}>
                  <Icon name="refresh" size={13} />
                  Regenerate
                </button>
              </div>
              <ul className="flow-panel">
                {flows.map((flow, index) => (
                  <li key={flow.id} className="flow-row">
                    <span className="f-idx" aria-hidden="true">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <div className="f-main">
                      <div className="f-top">
                        <h3 className="f-name">{flow.title}</h3>
                        <button
                          type="button"
                          className={`btn sm ${flowPrimary && index === 0 ? "primary" : "secondary"}`}
                          aria-label={`Start flow ${flow.title}`}
                          onClick={() => onChooseFlow(flow.id)}
                        >
                          Start
                          <span className="arrow-dot" aria-hidden="true">
                            <Icon name="arrow" size={11} />
                          </span>
                        </button>
                      </div>
                      <p className="f-desc">{flow.goal}</p>
                      <p className="f-start">
                        <b>Starts at</b> <code>{flow.startPath}</code>
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="door" aria-labelledby="goal-title">
            <div className="door-head">
              <h2 className="door-title" id="goal-title">
                Describe a goal
              </h2>
            </div>
            <form
              className="choose-goal-form"
              onSubmit={(event) => {
                event.preventDefault();
                if (trimmedGoal) onGenerateGoal(trimmedGoal);
              }}
            >
              <label className="sr-only" htmlFor="lantern-goal">
                Describe what you want to understand
              </label>
              <div className="goal-box">
                <textarea
                  ref={goalInput}
                  id="lantern-goal"
                  rows={1}
                  value={goal}
                  placeholder="e.g. How is an expense saved?"
                  onChange={(event) => setGoal(event.target.value)}
                />
                <button type="submit" className="btn primary goal-go" aria-label="Generate tour" disabled={!trimmedGoal}>
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </form>
            <p className="goal-note">
              {hasFlows
                ? "A tour for what the flows above don’t cover."
                : "No flows were proposed — describe what you want to understand."}
            </p>
          </section>
        </div>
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
        <button
          type="button"
          className="ghost-button back-link"
          onClick={() => onAction({ id: "choose-another-flow", label: "Back to flows" })}
        >
          ← Back to flows
        </button>
        <div className="path-header">
          <div>
            <p className="path-kicker eyebrow">Learning path</p>
            <h1 className="surface-heading focus-target" tabIndex={-1}>
              {state.title}
            </h1>
            <p className="surface-subtitle">{state.goal}</p>
          </div>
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
                  className="action-button secondary sm"
                  onClick={() => onStartPathStep(state.pathId, step.index)}
                >
                  Review
                </button>
              ) : step.status === "active" ? (
                <button
                  type="button"
                  className="action-button primary sm"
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
      <p className="generating-flow chip-file">{flowTitle}</p>
      <p className="state-title">Building the route…</p>
      <div className="progress-bar is-indeterminate" role="progressbar" aria-label="Building the route">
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
        <div className="error-card-top">
          <span className="error-icon" aria-hidden="true">
            <Icon name="alert" size={19} />
          </span>
          <p className="error-message">{state.message}</p>
        </div>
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

export function StateView({
  state,
  viewMode = "panel",
  reference = null,
  onBackToStop,
  ...handlers
}: {
  state: UiState;
  viewMode?: ViewMode;
  reference?: ReferenceView | null;
  onBackToStop?: () => void;
} & StateHandlers) {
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
          activeFile={state.activeFile ?? null}
          currentTour={state.currentTour ?? null}
          repoName={state.repoName ?? ""}
          guideBackend={state.guideBackend}
          onChooseFlow={handlers.onChooseFlow}
          onGenerateGoal={handlers.onGenerateGoal}
          onTourFile={handlers.onTourFile}
          onRegenerate={handlers.onRegenerate}
          onResumeTour={handlers.onResumeTour}
        />
      );
    case "path":
      return <PathSurface state={state} onAction={handlers.onAction} onStartPathStep={handlers.onStartPathStep} />;
    case "generating":
      return <GeneratingSurface flowTitle={state.flowTitle} onAction={handlers.onAction} />;
    case "touring":
      return (
        <TouringSurface
          state={state}
          handlers={handlers}
          viewMode={viewMode}
          reference={reference}
          onBackToStop={onBackToStop}
        />
      );
    case "error":
      return <ErrorSurface state={state} onAction={handlers.onAction} />;
  }
}
