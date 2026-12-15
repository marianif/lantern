import type { FlowProposal, Tour } from "./schema";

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
  | "ignore"
  | "cancel";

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

export interface RecentTourSummary {
  id: string;
  title: string;
  currentStop: number;
  stopCount: number;
}

export interface ChoosingState {
  kind: "choosing";
  flows: FlowProposal[];
  recentTours: RecentTourSummary[];
}

export interface GeneratingState {
  kind: "generating";
  flowTitle: string;
}

export interface TouringState {
  kind: "touring";
  tour: Tour;
  currentStop: number;
}

export type UiState =
  | { kind: "checking" }
  | { kind: "indexing" }
  | { kind: "proposing" }
  | ChoosingState
  | GeneratingState
  | TouringState
  | ErrorState;

export type HostToWebviewMessage = { type: "state"; state: UiState };

export type WebviewToHostMessage =
  | { type: "ready" }
  | { type: "action"; action: ActionId; setting?: SettingId }
  | { type: "choose-flow"; flowId: string }
  | { type: "generate-goal"; goal: string }
  | { type: "regenerate" }
  | { type: "resume-tour"; tourId: string }
  | { type: "select-stop"; stopIndex: number };