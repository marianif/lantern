export type ErrorClass =
  | "no-workspace"
  | "trail-missing"
  | "graph-missing"
  | "build-failed"
  | "opencode-missing"
  | "agent-timeout"
  | "agent-error"
  | "agent-nonjson"
  | "tour-invalid"
  | "no-proposals"
  | "stale"
  | "unsupported-graph-layout";

export type SettingId = "lantern.trailPath" | "lantern.opencodePath";

export type ActionId =
  | "build"
  | "retry"
  | "open-settings"
  | "choose-another-flow"
  | "describe-goal"
  | "regenerate-tour"
  | "ignore";

export interface ErrorAction {
  id: ActionId;
  label: string;
  setting?: SettingId;
}

export interface ErrorState {
  kind: "error";
  errorClass: ErrorClass;
  message: string;
  detail?: string;
  actions: ErrorAction[];
}

export type UiState =
  | { kind: "checking" }
  | { kind: "indexing" }
  | { kind: "proposing" }
  | ErrorState;

export type HostToWebviewMessage = { type: "state"; state: UiState };

export type WebviewToHostMessage =
  | { type: "ready" }
  | { type: "action"; action: ActionId; setting?: SettingId };