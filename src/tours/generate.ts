import type { GraphSnapshot } from "../trail/graph";
import type { TrailAskResult, TrailMap } from "../trail/TrailAdapter";
import type { FlowProposal, GoalSource, ProposalSet, Tour } from "../shared/schema";
import type { AgentBackendId } from "../shared/backend";
import { normalizeAgentBackend } from "../shared/backend";
import type { LanternStore } from "../storage/store";
import { AgentCancelledError, AgentError, collectRun, type AgentRunner } from "../agent/agent";
import { PROPOSAL_TIMEOUT_MS, TOUR_TIMEOUT_MS } from "../agent/config";
import { extractJson } from "../agent/json";
import { buildFileTourContext, buildProposalContext, buildTourSlice, fileTourNodes, mapAskHits } from "../agent/context";
import { buildFileTourPrompt, buildProposalsPrompt, buildRepairPrompt, buildTourPrompt } from "../agent/prompts";
import { validateProposalDraft, validateTourDraft, type ValidationIssue } from "./validate";
import type { RepairIssue } from "../agent/prompts";

export interface TrailContextSource {
  snapshot(): GraphSnapshot;
  graphStamp(): string;
  map(): Promise<TrailMap>;
  ask(query: string, limit?: number): Promise<TrailAskResult>;
}

export interface GenerationDeps {
  root: string;
  trail: TrailContextSource;
  agent: AgentRunner;
  store?: LanternStore;
  now?: () => Date;
  newId?: () => string;
  log?: (line: string) => void;
  /** Backend id recorded with the tour's agentSession (defaults to opencode). */
  agentBackend?: AgentBackendId;
}

export type GenerationFailure = "no-proposals" | "tour-invalid" | "agent-nonjson" | "stale" | "file-not-tourable";

export class GenerationError extends Error {
  constructor(
    readonly failureClass: GenerationFailure,
    message: string,
    readonly issues: ValidationIssue[] = [],
  ) {
    super(message);
    this.name = "GenerationError";
  }
}

function repairIssuesFrom(issues: ValidationIssue[]): RepairIssue[] {
  return issues.map((issue) => ({ code: issue.code, message: issue.message }));
}

function issueSummary(issues: ValidationIssue[]): string {
  const text = issues
    .slice(0, 4)
    .map((issue) => `${issue.code}: ${issue.message}`)
    .join(" · ");
  return text.length > 400 ? `${text.slice(0, 399)}…` : text;
}

export interface ProposalRequestOptions {
  goal?: string;
  signal?: AbortSignal;
}

export async function generateProposals(
  deps: GenerationDeps,
  options: ProposalRequestOptions = {},
): Promise<ProposalSet> {
  const signal = options.signal ?? new AbortController().signal;
  const goal = options.goal?.trim();
  const snapshot = deps.trail.snapshot();
  const graphStamp = deps.trail.graphStamp();
  const map = await deps.trail.map();
  let askResult: TrailAskResult | undefined;
  if (goal) askResult = await deps.trail.ask(goal, 8);
  const context = buildProposalContext({ root: deps.root, snapshot, map, ...(askResult ? { askResult } : {}), ...(goal ? { goal } : {}) });
  const firstPrompt = buildProposalsPrompt(context, goal);

  let sessionId: string | undefined;
  let previousOutput = "";
  let repairIssues: RepairIssue[] = [];
  let lastIssues: ValidationIssue[] = [];
  let failureClass: GenerationFailure = "agent-nonjson";

  for (let attempt = 0; attempt <= 1; attempt++) {
    const prompt = attempt === 0 ? firstPrompt : buildRepairPrompt({ previousOutput, issues: repairIssues });
    const run = await collectRun(deps.agent, {
      prompt,
      ...(sessionId ? { sessionId } : {}),
      title: "Lantern — proposals",
      signal,
      timeoutMs: PROPOSAL_TIMEOUT_MS,
    });
    if (run.sessionId) sessionId = run.sessionId;
    previousOutput = run.text;
    const extracted = extractJson(run.text);
    if (extracted === null) {
      failureClass = "agent-nonjson";
      repairIssues = [{ code: "JSON", message: "No JSON object was found in the response. Return the JSON object only." }];
      lastIssues = [{ code: "shape", message: "No JSON object was found in the response." }];
      continue;
    }
    const validation = validateProposalDraft(extracted, {
      snapshot,
      root: deps.root,
      graphStamp,
      currentGraphStamp: deps.trail.graphStamp(),
      ...(deps.now ? { now: deps.now } : {}),
      ...(deps.newId ? { newId: deps.newId } : {}),
    });
    if (validation.ok) {
      deps.store?.saveProposalSet(validation.value);
      return validation.value;
    }
    if (validation.failure === "stale") {
      throw new GenerationError(
        "stale",
        "The code map changed while proposals were being generated.",
        validation.issues,
      );
    }
    failureClass = "no-proposals";
    lastIssues = validation.issues;
    repairIssues = repairIssuesFrom(validation.issues);
  }

  throw new GenerationError(
    failureClass,
    failureClass === "agent-nonjson"
      ? "No valid JSON proposals were produced after the repair retry."
      : `No usable proposals after the repair retry. ${issueSummary(lastIssues)}`.trim(),
    lastIssues,
  );
}

export interface TourRequest {
  flow?: FlowProposal;
  goal?: string;
  goalSource?: GoalSource;
  /** Relative path of the file to tour; implies goalSource "file" and a file-scoped tour. */
  filePath?: string;
  signal?: AbortSignal;
}

export async function generateTour(deps: GenerationDeps, request: TourRequest): Promise<Tour> {
  const signal = request.signal ?? new AbortController().signal;
  const filePath = request.filePath?.trim() || undefined;
  const goal = request.goal?.trim();
  if (!request.flow && !goal && !filePath) {
    throw new GenerationError("tour-invalid", "A flow, a goal or a file is required to generate a tour.");
  }
  const snapshot = deps.trail.snapshot();
  const graphStamp = deps.trail.graphStamp();

  const goalSource: GoalSource = request.goalSource ?? (filePath ? "file" : request.flow ? "proposal" : "student");
  let firstPrompt: string;
  if (filePath) {
    const candidates = fileTourNodes(snapshot, filePath);
    if (candidates.length < 3) {
      throw new GenerationError(
        "file-not-tourable",
        candidates.length === 0
          ? `No symbols were found in ${filePath}.`
          : `Only ${candidates.length} symbol${candidates.length === 1 ? "" : "s"} in ${filePath}; a tour needs at least 3.`,
      );
    }
    const context = buildFileTourContext({ root: deps.root, snapshot, filePath });
    firstPrompt = buildFileTourPrompt({ filePath, context });
  } else {
    let seedNodeId: string;
    if (request.flow) {
      seedNodeId = request.flow.startNodeId;
      if (!snapshot.nodes.has(seedNodeId)) {
        throw new GenerationError("tour-invalid", `The chosen flow starts at a node that is no longer in the graph: ${seedNodeId}`);
      }
    } else {
      const askResult = await deps.trail.ask(goal as string, 8);
      const mapped = mapAskHits(snapshot, askResult);
      if (mapped.length === 0) {
        throw new GenerationError("no-proposals", `No graph node matches the goal: ${goal}`);
      }
      seedNodeId = mapped[0].node.id;
    }
    const slice = buildTourSlice({ root: deps.root, snapshot, seedNodeId });
    firstPrompt = buildTourPrompt({
      ...(request.flow
        ? {
            flow: {
              title: request.flow.title,
              goal: request.flow.goal,
              startNodeId: request.flow.startNodeId,
            },
          }
        : {}),
      ...(goal ? { goal } : {}),
      seedNodeId,
      context: slice.text,
    });
  }

  let sessionId: string | undefined;
  let previousOutput = "";
  let repairIssues: RepairIssue[] = [];
  let lastIssues: ValidationIssue[] = [];
  let failureClass: GenerationFailure = "agent-nonjson";

  for (let attempt = 0; attempt <= 1; attempt++) {
    const prompt = attempt === 0 ? firstPrompt : buildRepairPrompt({ previousOutput, issues: repairIssues });
    const run = await collectRun(deps.agent, {
      prompt,
      ...(sessionId ? { sessionId } : {}),
      title: "Lantern — tour",
      signal,
      timeoutMs: TOUR_TIMEOUT_MS,
    });
    if (run.sessionId) sessionId = run.sessionId;
    previousOutput = run.text;
    const extracted = extractJson(run.text);
    if (extracted === null) {
      failureClass = "agent-nonjson";
      repairIssues = [{ code: "JSON", message: "No JSON object was found in the response. Return the JSON object only." }];
      lastIssues = [{ code: "shape", message: "No JSON object was found in the response." }];
      continue;
    }
    const validation = validateTourDraft(extracted, {
      snapshot,
      root: deps.root,
      graphStamp,
      currentGraphStamp: deps.trail.graphStamp(),
      goalSource,
      ...(filePath ? { filePath } : {}),
      ...(sessionId
        ? { agentSession: { backend: normalizeAgentBackend(deps.agentBackend), sessionId } }
        : {}),
      ...(deps.now ? { now: deps.now } : {}),
      ...(deps.newId ? { newId: deps.newId } : {}),
    });
    if (validation.ok) {
      deps.store?.saveTour(validation.value);
      return validation.value;
    }
    if (validation.failure === "stale") {
      throw new GenerationError(
        "stale",
        "The code map changed while the tour was being generated.",
        validation.issues,
      );
    }
    failureClass = "tour-invalid";
    lastIssues = validation.issues;
    repairIssues = repairIssuesFrom(validation.issues);
  }

  throw new GenerationError(
    failureClass,
    failureClass === "agent-nonjson"
      ? "No valid JSON tour was produced after the repair retry."
      : `The tour was still invalid after the repair retry. ${issueSummary(lastIssues)}`.trim(),
    lastIssues,
  );
}

export function describeGenerationError(error: unknown): string {
  if (error instanceof AgentCancelledError) return "cancelled";
  if (error instanceof AgentError) return `${error.failureClass}: ${error.message}${error.detail ? ` (${error.detail})` : ""}`;
  if (error instanceof GenerationError) return `${error.failureClass}: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}