import type { AgentBackendId } from "./backend";
import type { FlowProposal, GlossaryTerm, Tour } from "./schema";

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
  | "file-not-tourable"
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

export interface LearningPathSummary {
  id: string;
  title: string;
  goal: string;
  completedSteps: number;
  stepCount: number;
}

export interface ActiveFileChoice {
  path: string;
  available: boolean;
}

export interface EntryPointView {
  nodeId: string;
  name: string;
  path: string;
  span: string;
  reason: string;
}

export interface CurrentTourSummary {
  id: string;
  title: string;
  currentStop: number;
  stopCount: number;
  stopTitle: string;
  stopSpan: string;
}

export interface ChoosingState {
  kind: "choosing";
  flows: FlowProposal[];
  recentTours: RecentTourSummary[];
  currentTour?: CurrentTourSummary | null;
  repoName?: string;
  paths: LearningPathSummary[];
  activeFile?: ActiveFileChoice | null;
  reviewDue?: number;
  entryPoints?: EntryPointView[];
  guideModel: string;
  guideBackend: AgentBackendId;
}

export interface PathStepView {
  index: number;
  title: string;
  goal: string;
  status: "completed" | "active" | "upcoming";
  hasTour: boolean;
}

export interface PathState {
  kind: "path";
  pathId: string;
  title: string;
  goal: string;
  steps: PathStepView[];
  completed: boolean;
  activeStepIndex: number;
}

export interface LearningPathContext {
  pathId: string;
  title: string;
  stepIndex: number;
  stepCount: number;
}

export interface TeachBackBlock {
  response: string;
  feedback?: string;
  submittedAt?: string;
  evaluating: boolean;
  error?: string;
  errorDetail?: string;
}

export interface GlossaryBlock {
  terms?: GlossaryTerm[];
  loading: boolean;
  error?: string;
  errorDetail?: string;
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
  learningPath: LearningPathContext | null;
  teachBack: TeachBackBlock | null;
  review?: boolean;
  glossary?: GlossaryBlock | null;
}

export type UiState =
  | { kind: "checking" }
  | { kind: "indexing" }
  | { kind: "proposing" }
  | ChoosingState
  | GeneratingState
  | PathState
  | TouringState
  | ErrorState;

export type ViewMode = "sidebar" | "panel";

export type HostToWebviewMessage = { type: "state"; state: UiState; viewMode?: ViewMode };

export type WebviewToHostMessage =
  | { type: "ready" }
  | { type: "action"; action: ActionId; setting?: SettingId }
  | { type: "choose-flow"; flowId: string }
  | { type: "choose-entry-point"; nodeId: string }
  | { type: "generate-goal"; goal: string }
  | { type: "tour-file"; filePath: string }
  | { type: "regenerate" }
  | { type: "create-path" }
  | { type: "open-path"; pathId: string }
  | { type: "start-path-step"; pathId: string; stepIndex: number }
  | { type: "start-review" }
  | { type: "resume-tour"; tourId: string }
  | { type: "select-stop"; stopIndex: number }
  | { type: "back" }
  | { type: "next" }
  | { type: "answer-question"; optionIndex: number }
  | { type: "skip-question" }
  | { type: "continue-question" }
  | { type: "teach-back"; response: string }
  | { type: "build-glossary" }
  | { type: "start-over" }
  | { type: "ask"; question: string }
  | { type: "stop-ask" }
  | { type: "open-in-file"; path: string; span: string };
