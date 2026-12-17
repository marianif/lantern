import { useState, type KeyboardEvent } from "react";
import type {
  ActiveFileChoice,
  EntryPointView,
  ErrorAction,
  ErrorState,
  LearningPathSummary,
  PathState,
  UiState,
  ViewMode,
} from "../../../src/shared/messages";
import type { AgentBackendId } from "../../../src/shared/backend";
import { GuideModelButton } from "./GuideModelButton";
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

type ChooseTab = "entry" | "paths" | "goal" | "recent";

const TAB_LABELS: Record<ChooseTab, string> = {
  entry: "Entry points",
  paths: "Learning paths",
  goal: "Describe a goal",
  recent: "Recent tours",
};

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

function EntryPointsSection({
  entryPoints,
  onChooseEntryPoint,
  showHeading,
}: {
  entryPoints: EntryPointView[];
  onChooseEntryPoint: (nodeId: string) => void;
  showHeading: boolean;
}) {
  return (
    <section className="choose-section entry-section" aria-labelledby={showHeading ? "lantern-entrypoints-heading" : undefined}>
      {showHeading ? (
        <div className="section-head">
          <h2 id="lantern-entrypoints-heading" className="section-title">
            Entry points
          </h2>
          <span className="helper">Chosen by Trail, not the agent</span>
        </div>
      ) : null}
      {entryPoints.length === 0 ? (
        <p className="empty-note">No entry points were found in this code map.</p>
      ) : (
        <ul className="entry-list" aria-label="Entry points">
          {entryPoints.map((entry) => (
            <li key={entry.nodeId} className="entry-row">
              <span className="entry-symbol" aria-hidden="true">
                {entry.name.slice(0, 2).toUpperCase()}
              </span>
              <div className="entry-main">
                <div className="entry-name-line">
                  <span className="entry-name">{entry.name}</span>
                  <span className="badge is-neutral">{entry.reason}</span>
                </div>
                <span className="entry-path">
                  {entry.path}:{entry.span}
                </span>
              </div>
              <button
                type="button"
                className="action-button secondary sm"
                aria-label={`Start entry point ${entry.name}`}
                onClick={() => onChooseEntryPoint(entry.nodeId)}
              >
                Start
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LearningPathsSection({
  paths,
  onOpenPath,
  showHeading,
}: {
  paths: LearningPathSummary[];
  onOpenPath: (pathId: string) => void;
  showHeading: boolean;
}) {
  return (
    <section className="choose-section paths-section" aria-labelledby={showHeading ? "lantern-paths-heading" : undefined}>
      {showHeading ? (
        <div className="section-head">
          <h2 id="lantern-paths-heading" className="section-title">
            Learning paths
          </h2>
        </div>
      ) : null}
      {paths.length === 0 ? (
        <p className="empty-note">No saved learning paths yet.</p>
      ) : (
        <ul className="path-card-list">
          {paths.map((path) => (
            <li key={path.id} className="path-card">
              <div className="path-card-head">
                <h3 className="path-name">{path.title}</h3>
                <span className="badge is-neutral">
                  {path.stepCount} {path.stepCount === 1 ? "step" : "steps"}
                </span>
              </div>
              <div className="path-segs" aria-hidden="true">
                {Array.from({ length: path.stepCount }, (_, index) => (
                  <i
                    key={index}
                    className={
                      index < path.completedSteps ? "is-done" : index === path.completedSteps ? "is-current" : ""
                    }
                  />
                ))}
              </div>
              <p className="path-meta">
                {path.completedSteps} of {path.stepCount} steps done · {path.goal}
              </p>
              <button type="button" className="action-button secondary sm" onClick={() => onOpenPath(path.id)}>
                Open path
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function GoalForm({
  goal,
  setGoal,
  onGenerateGoal,
}: {
  goal: string;
  setGoal: (value: string) => void;
  onGenerateGoal: (goal: string) => void;
}) {
  const trimmed = goal.trim();
  return (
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
      <div className="goal-shell">
        <textarea
          id="lantern-goal"
          className="goal-input"
          rows={2}
          value={goal}
          placeholder="e.g. How is an expense saved?"
          onChange={(event) => setGoal(event.target.value)}
        />
        <button type="submit" className="action-button primary sm" disabled={!trimmed}>
          Generate tour
        </button>
      </div>
    </form>
  );
}

function RecentToursSection({
  recentTours,
  onResumeTour,
  showHeading,
}: {
  recentTours: Array<{ id: string; title: string; currentStop: number; stopCount: number }>;
  onResumeTour: (tourId: string) => void;
  showHeading: boolean;
}) {
  return (
    <section className="choose-section recent-section" aria-labelledby={showHeading ? "lantern-recent-heading" : undefined}>
      {showHeading ? (
        <div className="section-head">
          <h2 id="lantern-recent-heading" className="section-title">
            Recent tours
          </h2>
        </div>
      ) : null}
      {recentTours.length === 0 ? (
        <p className="empty-note">No recent tours yet.</p>
      ) : (
        <ul className="recent-list" aria-label="Recent tours">
          {recentTours.map((tour) => (
            <li key={tour.id} className="recent-row">
              <div className="recent-main">
                <span className="recent-name">{tour.title}</span>
                <span className="recent-sub">
                  Stop {tour.currentStop + 1} of {tour.stopCount}
                </span>
              </div>
              <button
                type="button"
                className="action-button secondary sm"
                aria-label={`Continue ${tour.title}`}
                onClick={() => onResumeTour(tour.id)}
              >
                Continue
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ChooseTabs({
  keys,
  active,
  onChange,
}: {
  keys: ChooseTab[];
  active: ChooseTab;
  onChange: (tab: ChooseTab) => void;
}) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = keys.indexOf(active);
    if (current < 0) return;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % keys.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (current - 1 + keys.length) % keys.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = keys.length - 1;
    if (next === null) return;
    event.preventDefault();
    const nextKey = keys[next];
    onChange(nextKey);
    event.currentTarget.querySelector<HTMLButtonElement>(`[data-choose-tab="${nextKey}"]`)?.focus();
  };
  return (
    <div className="tablist choose-tabs" role="tablist" aria-label="Other starting points" onKeyDown={handleKeyDown}>
      {keys.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          id={`choose-tab-${key}`}
          data-choose-tab={key}
          aria-selected={active === key ? "true" : "false"}
          aria-controls={`choose-panel-${key}`}
          tabIndex={active === key ? 0 : -1}
          onClick={() => onChange(key)}
        >
          {TAB_LABELS[key]}
        </button>
      ))}
    </div>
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
  viewMode = "panel",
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
  viewMode?: ViewMode;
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
  const isSidebar = viewMode === "sidebar";
  const entries = entryPoints ?? [];
  const due = reviewDue ?? 0;
  const activeAvailable = Boolean(activeFile?.available);
  const entryOnly = flows.length === 0 && entries.length > 0;
  const minimal =
    flows.length > 0 &&
    !activeAvailable &&
    due === 0 &&
    entries.length === 0 &&
    paths.length === 0 &&
    recentTours.length === 0;
  const initialTab: ChooseTab = entries.length > 0 ? "entry" : paths.length > 0 ? "paths" : recentTours.length > 0 ? "recent" : "goal";
  const [activeTab, setActiveTab] = useState<ChooseTab>(entryOnly ? (paths.length > 0 ? "paths" : recentTours.length > 0 ? "recent" : "goal") : initialTab);

  const secondaryKeys: ChooseTab[] = entryOnly ? ["paths", "goal", "recent"] : ["entry", "paths", "goal", "recent"];

  const entrySection = (
    <EntryPointsSection entryPoints={entries} onChooseEntryPoint={onChooseEntryPoint} showHeading={!isSidebar} />
  );
  const pathsSection = (
    <LearningPathsSection paths={paths} onOpenPath={onOpenPath} showHeading={!isSidebar} />
  );
  const recentSection = (
    <RecentToursSection recentTours={recentTours} onResumeTour={onResumeTour} showHeading={!isSidebar} />
  );
  const goalSection = (
    <section className="choose-section goal-section" aria-label="Describe a goal">
      {!isSidebar ? (
        <div className="section-head">
          <h2 className="section-title">Describe a goal</h2>
        </div>
      ) : null}
      <GoalForm goal={goal} setGoal={setGoal} onGenerateGoal={onGenerateGoal} />
    </section>
  );

  const secondaryWide = (
    <div className="choose-secondary-column">
      {!entryOnly ? entrySection : null}
      {pathsSection}
      {goalSection}
      {recentSection}
    </div>
  );

  const secondaryTabs = (
    <section className="choose-secondary" aria-label="Or start from">
      <p className="section-kicker">Or start from</p>
      <ChooseTabs keys={secondaryKeys} active={activeTab} onChange={setActiveTab} />
      {!entryOnly ? (
        <div
          className="choose-panel"
          id="choose-panel-entry"
          role="tabpanel"
          aria-labelledby="choose-tab-entry"
          hidden={activeTab !== "entry"}
        >
          <EntryPointsSection entryPoints={entries} onChooseEntryPoint={onChooseEntryPoint} showHeading={false} />
        </div>
      ) : null}
      <div
        className="choose-panel"
        id="choose-panel-paths"
        role="tabpanel"
        aria-labelledby="choose-tab-paths"
        hidden={activeTab !== "paths"}
      >
        <LearningPathsSection paths={paths} onOpenPath={onOpenPath} showHeading={false} />
      </div>
      <div
        className="choose-panel"
        id="choose-panel-goal"
        role="tabpanel"
        aria-labelledby="choose-tab-goal"
        hidden={activeTab !== "goal"}
      >
        <GoalForm goal={goal} setGoal={setGoal} onGenerateGoal={onGenerateGoal} />
      </div>
      <div
        className="choose-panel"
        id="choose-panel-recent"
        role="tabpanel"
        aria-labelledby="choose-tab-recent"
        hidden={activeTab !== "recent"}
      >
        <RecentToursSection recentTours={recentTours} onResumeTour={onResumeTour} showHeading={false} />
      </div>
    </section>
  );

  const activeFileTicket =
    activeAvailable && activeFile ? (
      <section className="resume-ticket active-file-ticket" aria-labelledby="active-file-label">
        <div className="resume-top">
          <span className="eyebrow" id="active-file-label">
            Active file
          </span>
          <span className="resume-glyph" aria-hidden="true">
            <Icon name="file" size={18} />
          </span>
        </div>
        <div className="resume-row">
          <div className="resume-main">
            <span className="ticket-path">{activeFile.path}</span>
            <span className="helper">Start with the file you are reading.</span>
          </div>
          <button
            type="button"
            className="action-button primary"
            aria-label={`Start a tour of ${activeFile.path}`}
            onClick={() => onTourFile(activeFile.path)}
          >
            Start
          </button>
        </div>
      </section>
    ) : null;

  const reviewRow =
    due > 0 ? (
      <div className="review-line">
        <span className="review-count" aria-hidden="true">
          {due}
        </span>
        <div className="row-main">
          <span className="row-title">Review due</span>
          <span className="row-sub">
            {due} missed question{due === 1 ? "" : "s"} from past tours
          </span>
        </div>
        <button
          type="button"
          className="ghost-button sm"
          aria-label={`Review due: ${due} missed question${due === 1 ? "" : "s"} from past tours`}
          onClick={onStartReview}
        >
          Review due
        </button>
      </div>
    ) : null;

  const flowsLedger =
    flows.length > 0 ? (
      <section className="choose-block flows-block" aria-labelledby="flows-title">
        <div className="section-head">
          <h2 className="section-title" id="flows-title">
            Flows
          </h2>
          <span className="helper">Proposed by {guideBackend === "codex" ? "Codex" : "OpenCode"}</span>
        </div>
        <div className="flow-ledger-group">
          {flows.map((flow, index) => (
            <article key={flow.id} className={`flow-ledger${index === 0 ? " is-featured" : ""}`}>
              <span className="flow-index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <div className="flow-content">
                <div className="flow-row-head">
                  <h3 className="flow-name">{flow.title}</h3>
                  {index > 0 ? (
                    <button
                      type="button"
                      className="ghost-button sm"
                      aria-label={`Start flow ${flow.title}`}
                      onClick={() => onChooseFlow(flow.id)}
                    >
                      Start →
                    </button>
                  ) : null}
                </div>
                <p className="flow-desc">{flow.goal}</p>
                <p className="flow-start">Starts at {flow.startPath}</p>
                {index === 0 ? (
                  <div className="flow-foot">
                    <button
                      type="button"
                      className={`action-button ${minimal ? "primary" : "secondary"} sm`}
                      aria-label={`Start flow ${flow.title}`}
                      onClick={() => onChooseFlow(flow.id)}
                    >
                      Start
                    </button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </section>
    ) : null;

  const createPathRow =
    flows.length >= 2 ? (
      <div className="path-create-row">
        <button type="button" className="action-button secondary sm" onClick={onCreatePath}>
          Start a learning path
        </button>
        <span className="helper">
          Walk {Math.min(4, flows.length)} flows in order, then explain them back.
        </span>
      </div>
    ) : null;

  const header = (
    <header className="choose-head">
      <h1 className="surface-heading focus-target" tabIndex={-1}>
        Choose a path
      </h1>
      <div className="choose-head-actions">
        <GuideModelButton backend={guideBackend} model={guideModel} onClick={onChangeModel} />
        <button type="button" className="ghost-button" onClick={onChangeBackend}>
          Change backend
        </button>
        <button type="button" className="ghost-button" onClick={onRegenerate}>
          Regenerate
        </button>
      </div>
    </header>
  );

  if (entryOnly) {
    return (
      <main className={`lantern-state choosing-state${isSidebar ? " is-sidebar" : " is-wide"}`}>
        <div className="choosing-inner">
          {header}
          <div className="choose-layout">
            <div className="choose-primary-column">
              {activeFileTicket}
              {reviewRow}
              <p className="choose-note">No flows were proposed for this repository. Entry points come straight from the code map.</p>
              {isSidebar ? (
                <>
                  <EntryPointsSection entryPoints={entries} onChooseEntryPoint={onChooseEntryPoint} showHeading />
                  {secondaryTabs}
                </>
              ) : (
                <EntryPointsSection entryPoints={entries} onChooseEntryPoint={onChooseEntryPoint} showHeading />
              )}
            </div>
            {!isSidebar ? <div className="choose-secondary-column">{pathsSection}{goalSection}{recentSection}</div> : null}
          </div>
        </div>
      </main>
    );
  }

  if (minimal) {
    return (
      <main className={`lantern-state choosing-state${isSidebar ? " is-sidebar" : " is-wide"}`}>
        <div className="choosing-inner">
          {header}
          {flowsLedger}
          {createPathRow}
          <section className="choose-block empty-list" aria-label="Other starting points">
            <ul>
              <li>
                <span className="empty-name">Review due</span>
                <span className="empty-sub">Nothing due right now.</span>
              </li>
              <li>
                <span className="empty-name">Entry points</span>
                <span className="empty-sub">No entry points were found in this code map.</span>
              </li>
              <li>
                <span className="empty-name">Learning paths</span>
                <span className="empty-sub">No saved learning paths yet.</span>
              </li>
              <li>
                <span className="empty-name">Recent tours</span>
                <span className="empty-sub">No recent tours yet.</span>
              </li>
            </ul>
          </section>
          <section className="choose-block goal-min-block" aria-labelledby="goal-min-title">
            <div className="section-head">
              <h2 className="section-title" id="goal-min-title">
                Describe a goal
              </h2>
            </div>
            <GoalForm goal={goal} setGoal={setGoal} onGenerateGoal={onGenerateGoal} />
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className={`lantern-state choosing-state${isSidebar ? " is-sidebar" : " is-wide"}`}>
      <div className="choosing-inner">
        {header}
        <div className="choose-layout">
          <div className="choose-primary-column">
            {activeFileTicket}
            {reviewRow}
            {flowsLedger}
            {createPathRow}
            {isSidebar ? secondaryTabs : null}
          </div>
          {!isSidebar ? secondaryWide : null}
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
          paths={state.paths}
          activeFile={state.activeFile ?? null}
          reviewDue={state.reviewDue ?? 0}
          entryPoints={state.entryPoints ?? []}
          guideModel={state.guideModel}
          guideBackend={state.guideBackend}
          viewMode={viewMode}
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
