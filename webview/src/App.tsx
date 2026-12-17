import { useEffect, useState } from "react";
import type {
  ErrorAction,
  HostToWebviewMessage,
  UiState,
  ViewMode,
  WebviewToHostMessage,
} from "../../src/shared/messages";
import { StateView } from "./components/StateSurfaces";
import type { ReferenceView } from "./components/TouringSurface";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

const vscode = acquireVsCodeApi();

export function App() {
  const [state, setState] = useState<UiState | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("panel");
  const [reference, setReference] = useState<ReferenceView | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      if (event.data && event.data.type === "state") {
        setState(event.data.state);
        setViewMode(event.data.viewMode ?? "panel");
      }
    };
    window.addEventListener("message", onMessage);
    const ready: WebviewToHostMessage = { type: "ready" };
    vscode.postMessage(ready);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const stopKey =
    state?.kind === "touring"
      ? `${state.tour.id}:${state.currentStop}:${state.finished ? "finished" : "active"}`
      : (state?.kind ?? "none");

  useEffect(() => {
    setReference(null);
  }, [stopKey]);

  const post = (message: WebviewToHostMessage) => vscode.postMessage(message);
  const handleAction = (action: ErrorAction) => {
    post({ type: "action", action: action.id, ...(action.setting ? { setting: action.setting } : {}) });
  };
  const handleOpenInFile = (path: string, span: string) => {
    post({ type: "open-in-file", path, span });
    if (viewMode === "sidebar" && state?.kind === "touring" && !state.finished) {
      setReference({ path, span });
    }
  };
  const handleBackToStop = () => {
    setReference(null);
    if (state?.kind === "touring") {
      const stop = state.tour.stops[state.currentStop];
      if (stop) post({ type: "open-in-file", path: stop.path, span: stop.span });
    }
  };

  return (
    <div className={`lantern-root view-${viewMode}`}>
      {state ? (
        <StateView
          state={state}
          viewMode={viewMode}
          reference={reference}
          onBackToStop={handleBackToStop}
          onAction={handleAction}
          onChooseFlow={(flowId) => post({ type: "choose-flow", flowId })}
          onChooseEntryPoint={(nodeId) => post({ type: "choose-entry-point", nodeId })}
          onGenerateGoal={(goal) => post({ type: "generate-goal", goal })}
          onTourFile={(filePath) => post({ type: "tour-file", filePath })}
          onRegenerate={() => post({ type: "regenerate" })}
          onResumeTour={(tourId) => post({ type: "resume-tour", tourId })}
          onCreatePath={() => post({ type: "create-path" })}
          onOpenPath={(pathId) => post({ type: "open-path", pathId })}
          onStartPathStep={(pathId, stepIndex) => post({ type: "start-path-step", pathId, stepIndex })}
          onStartReview={() => post({ type: "start-review" })}
          onSelectStop={(stopIndex) => post({ type: "select-stop", stopIndex })}
          onBack={() => post({ type: "back" })}
          onNext={() => post({ type: "next" })}
          onAnswerQuestion={(optionIndex) => post({ type: "answer-question", optionIndex })}
          onSkipQuestion={() => post({ type: "skip-question" })}
          onContinueQuestion={() => post({ type: "continue-question" })}
          onTeachBack={(response) => post({ type: "teach-back", response })}
          onBuildGlossary={() => post({ type: "build-glossary" })}
          onStartOver={() => post({ type: "start-over" })}
          onAsk={(question) => post({ type: "ask", question })}
          onStopAsk={() => post({ type: "stop-ask" })}
          onOpenInFile={handleOpenInFile}
        />
      ) : null}
    </div>
  );
}
