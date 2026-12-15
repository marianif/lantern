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

  const handleAction = (action: ErrorAction) => {
    const message: WebviewToHostMessage = { type: "action", action: action.id, setting: action.setting };
    vscode.postMessage(message);
  };

  return <div className="lantern-root">{state ? <StateView state={state} onAction={handleAction} /> : null}</div>;
}