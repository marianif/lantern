import type { FlowProposal } from "../shared/schema";
import type { ActionId, ErrorAction, ErrorClass, ErrorState, SettingId, UiState } from "../shared/messages";

const OPEN_TRAIL_SETTINGS: ErrorAction = { id: "open-settings", label: "Open settings", setting: "lantern.trailPath" };
const OPEN_OPENCODE_SETTINGS: ErrorAction = { id: "open-settings", label: "Open settings", setting: "lantern.opencodePath" };
const RETRY: ErrorAction = { id: "retry", label: "Retry" };
const CHANGE_MODEL: ErrorAction = { id: "select-model", label: "Change model" };

const COPY: Record<ErrorClass, { message: string; actions: ErrorAction[] }> = {
  "no-workspace": {
    message: "Open a project folder to use Lantern.",
    actions: [],
  },
  "trail-missing": {
    message: "Trail is not installed or not on PATH.",
    actions: [OPEN_TRAIL_SETTINGS],
  },
  "graph-missing": {
    message: "Trail cannot find the code map.",
    actions: [{ id: "build", label: "Build with Trail" }],
  },
  "build-failed": {
    message: "Trail could not build the code map.",
    actions: [{ id: "build", label: "Retry" }],
  },
  "opencode-missing": {
    message: "OpenCode is not installed or not on PATH.",
    actions: [OPEN_OPENCODE_SETTINGS],
  },
  "agent-timeout": {
    message: "The guide did not respond in time.",
    actions: [RETRY, CHANGE_MODEL],
  },
  "agent-error": {
    message: "The guide could not complete the request.",
    actions: [RETRY, CHANGE_MODEL],
  },
  "agent-nonjson": {
    message: "The agent's response is not valid.",
    actions: [RETRY, CHANGE_MODEL],
  },
  "tour-invalid": {
    message: "The tour is invalid: some stops do not exist in the code.",
    actions: [RETRY, { id: "choose-another-flow", label: "Choose another flow" }],
  },
  "no-proposals": {
    message: "The agent did not produce any valid paths.",
    actions: [RETRY, { id: "describe-goal", label: "Describe a goal yourself" }],
  },
  stale: {
    message: "The code changed after this tour was generated.",
    actions: [{ id: "regenerate-tour", label: "Regenerate tour" }, { id: "ignore", label: "Ignore" }],
  },
  "unsupported-graph-layout": {
    message: "This version of Trail is not supported (tested with 0.30.5).",
    actions: [OPEN_TRAIL_SETTINGS],
  },
};

export function errorState(errorClass: ErrorClass, detail?: string): ErrorState {
  const entry = COPY[errorClass];
  return {
    kind: "error",
    errorClass,
    message: entry.message,
    detail: detail && detail.trim() ? detail.trim() : undefined,
    actions: entry.actions,
  };
}

export function summarizeDetail(text: string, maxChars = 400): string {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const summary = lines.slice(-3).join(" · ");
  return summary.length > maxChars ? `${summary.slice(0, maxChars - 1)}…` : summary;
}

const SAMPLE_FLOWS: FlowProposal[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    title: "Save an expense",
    goal: "From the entry point to the Expense model.",
    startNodeId: "src/ui.ts#submitExpense",
    startPath: "src/ui.ts",
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    title: "The Expense model",
    goal: "Where the data shape is declared.",
    startNodeId: "src/model.ts#Expense",
    startPath: "src/model.ts",
  },
];

export function debugState(name: string | undefined): UiState | undefined {
  if (!name) return undefined;
  switch (name) {
    case "checking":
      return { kind: "checking" };
    case "indexing":
      return { kind: "indexing" };
    case "proposing":
      return { kind: "proposing" };
    case "choosing":
      return { kind: "choosing", flows: SAMPLE_FLOWS, recentTours: [], guideModel: "" };
    case "generating":
      return { kind: "generating", flowTitle: "Save an expense" };
    case "error-trail-missing":
      return errorState("trail-missing");
    case "error-graph-missing":
      return errorState("graph-missing");
    case "error-build-failed":
      return errorState("build-failed", "trail build exited with code 1");
    case "error-opencode-missing":
      return errorState("opencode-missing");
    case "error-agent-timeout":
      return errorState("agent-timeout");
    case "error-agent-error":
      return errorState("agent-error", "provider unavailable");
    case "error-agent-nonjson":
      return errorState("agent-nonjson");
    case "error-tour-invalid":
      return errorState("tour-invalid");
    case "error-no-proposals":
      return errorState("no-proposals");
    case "error-unsupported-graph-layout":
      return errorState("unsupported-graph-layout");
    case "error-no-workspace":
      return errorState("no-workspace");
    default:
      return undefined;
  }
}

export function actionSetting(action: ActionId, setting?: SettingId): SettingId | undefined {
  if (action === "open-settings") return setting ?? "lantern.trailPath";
  return setting;
}