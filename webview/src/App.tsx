import { useEffect, useState } from "react";
import type { ErrorAction, HostToWebviewMessage, UiState, WebviewToHostMessage } from "../../src/shared/messages";
import { StateView } from "./components/StateSurfaces";

declare function acquireVsCodeApi(): { postMessage(message: unknown): void };

const vscode = acquireVsCodeApi();

export function App() {
  const [state, setState] = useState<UiState | null>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent<HostToWebviewMessage>) => {
      if (event.data && event.data.type === "state") {
        setState(event.data.state);
      }
    };
    window.addEventListener("message", onMessage);
    const ready: WebviewToHostMessage = { type: "ready" };
    vscode.postMessage(ready);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const post = (message: WebviewToHostMessage) => vscode.postMessage(message);
  const handleAction = (action: ErrorAction) => {
    post({ type: "action", action: action.id, ...(action.setting ? { setting: action.setting } : {}) });
  };

  return (
    <div className="lantern-root">
      {state ? (
        <StateView
          state={state}
          onAction={handleAction}
          onChooseFlow={(flowId) => post({ type: "choose-flow", flowId })}
          onGenerateGoal={(goal) => post({ type: "generate-goal", goal })}
          onRegenerate={() => post({ type: "regenerate" })}
          onResumeTour={(tourId) => post({ type: "resume-tour", tourId })}
          onSelectStop={(stopIndex) => post({ type: "select-stop", stopIndex })}
          onBack={() => post({ type: "back" })}
          onNext={() => post({ type: "next" })}
          onAnswerQuestion={(optionIndex) => post({ type: "answer-question", optionIndex })}
          onAnswerNode={(nodeId) => post({ type: "answer-question-node", nodeId })}
          onSkipQuestion={() => post({ type: "skip-question" })}
          onContinueQuestion={() => post({ type: "continue-question" })}
          onStartOver={() => post({ type: "start-over" })}
          onAsk={(question) => post({ type: "ask", question })}
          onStopAsk={() => post({ type: "stop-ask" })}
          onOpenInFile={(path, span) => post({ type: "open-in-file", path, span })}
        />
      ) : null}
    </div>
  );
}
