import type { AgentBackendId } from "./backend";
import type { FlowProposal, Tour } from "./schema";

export type ErrorClass =
  | "no-workspace"
  | "trail-missing"
  | "graph-missing"
  | "build-failed"
  | "agent-missing"
  | "agent-timeout"
  | "agent-error"
  | "agent-nonjson"
  | "tour-invalid"
  | "no-proposals"
  | "stale"
  | "unsupported-graph-layout";

export type SettingId = "lantern.trailPath" | "lantern.opencodePath" | "lantern.codexPath";

export type ActionId =
  | "build"
  | "retry"
  | "open-settings"
  | "choose-another-flow"
  | "describe-goal"
  | "regenerate-tour"
  | "ignore"
  | "cancel"
  | "select-model"
  | "select-backend";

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
  guideModel: string;
  guideBackend: AgentBackendId;
}

export interface GeneratingState {
  kind: "generating";
  flowTitle: string;
}

export interface TourCodeView {
  path: string;
  lines: string[];
}

export interface NeighborRef {
  nodeId: string;
  name: string;
  path: string;
  span: string;
  relation: "calls" | "references";
  stopIndex: number | null;
}

export interface TourNeighbors {
  incoming: NeighborRef[];
  outgoing: NeighborRef[];
}

export interface ArchitectureMapNode {
  nodeId: string;
  name: string;
  kind: string;
  path: string;
  span: string;
  zone: string;
  stopIndex: number | null;
}

export interface ArchitectureMapEdge {
  from: string;
  to: string;
  relation: string;
  tour: boolean;
  conceptual?: boolean;
  jumpNote?: string;
}

export interface ArchitectureMap {
  nodes: ArchitectureMapNode[];
  edges: ArchitectureMapEdge[];
}

export interface NextStopCandidate {
  nodeId: string;
  name: string;
  path: string;
  span: string;
}

export interface NextStopMap {
  fromLabel: string;
  candidates: NextStopCandidate[];
  correctNodeId: string;
}

export interface QuestionBlock {
  stopIndex: number;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  answered: boolean;
  chosenIndex?: number;
  correct?: boolean;
  skipped?: boolean;
  chosenNodeId?: string;
  map?: NextStopMap;
}

export interface AskMessage {
  id: string;
  role: "you" | "guide" | "error";
  stopIndex: number;
  stopTitle: string;
  text: string;
  detail?: string;
  question?: string;
}

export interface AskingState {
  stopIndex: number;
}

export interface TouringState {
  kind: "touring";
  tour: Tour;
  currentStop: number;
  visited: number[];
  code: TourCodeView | null;
  neighbors: TourNeighbors;
  question: QuestionBlock | null;
  messages: AskMessage[];
  asking: AskingState | null;
  finished: boolean;
  stale: boolean;
  guideModel: string;
  guideBackend: AgentBackendId;
  mapGraph: ArchitectureMap;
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
  | { type: "select-stop"; stopIndex: number }
  | { type: "back" }
  | { type: "next" }
  | { type: "answer-question"; optionIndex: number }
  | { type: "answer-question-node"; nodeId: string }
  | { type: "skip-question" }
  | { type: "continue-question" }
  | { type: "start-over" }
  | { type: "ask"; question: string }
  | { type: "stop-ask" }
  | { type: "open-in-file"; path: string; span: string };
