import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type {
  ActionId,
  ActiveFileChoice,
  AskMessage,
  AskingState,
  CurrentTourSummary,
  ErrorClass,
  EntryPointView,
  ErrorState,
  GlossaryBlock,
  LearningPathContext,
  LearningPathSummary,
  NeighborRef,
  PathState,
  PathStepView,
  QuestionBlock,
  RecentTourSummary,
  SettingId,
  TeachBackBlock,
  TourCodeView,
  TouringState,
  TourNeighbors,
  UiState,
} from "../shared/messages";
import type { FlowProposal, GlossaryTerm, GoalSource, LearningPath, ReviewItem, Stop, Tour, TourProgress } from "../shared/schema";
import {
  REVIEW_MAX_ITEMS,
  dueReviewItems,
  recordReviewAnswer,
  recordReviewMiss,
  reviewItemId,
} from "../review/schedule";
import { normalizeAgentBackend, type AgentBackendId } from "../shared/backend";
import { AgentCancelledError, AgentError, collectRun, type AgentRunner } from "../agent/agent";
import { getAgentBackend } from "../agent/backends";
import { ASK_TIMEOUT_MS, TEACH_BACK_TIMEOUT_MS } from "../agent/config";
import { buildAskContext, buildTeachBackContext, type AskHistoryTurn } from "../agent/context";
import { buildAskPrompt, buildTeachBackPrompt } from "../agent/prompts";
import { TrailError, type TrailAskResult, type TrailMap, type TrailStatus } from "../trail/TrailAdapter";
import { neighbors, parseSpan, type GraphSnapshot } from "../trail/graph";
import { discoverEntryPoints } from "../trail/entryPoints";
import type { LanternStore } from "../storage/store";
import { GenerationError, generateProposals, generateTour } from "../tours/generate";
import { generateGlossary, GlossaryGenerationError } from "../glossary/generate";
import { buildLearningPath } from "./learningPaths";
import { errorState, summarizeDetail } from "./states";

export interface TrailPort {
  status(): Promise<TrailStatus>;
  build(): Promise<void>;
  snapshot(): GraphSnapshot;
  graphStamp(): string;
  map(): Promise<TrailMap>;
  ask(query: string, limit?: number): Promise<TrailAskResult>;
}

export interface GuideSessionOptions {
  root: string | null;
  trail: TrailPort;
  post: (state: UiState) => void;
  openSettings: (setting: SettingId) => void;
  agent?: AgentRunner;
  store?: LanternStore;
  getModel?: () => string;
  getBackend?: () => string;
  /** Workspace-relative path of the file the student was last reading, if any. */
  getActiveFile?: () => string | null;
  /** Clock used for spaced review scheduling; defaults to the wall clock. */
  now?: () => Date;
}

const UNSUPPORTED: ErrorClass = "unsupported-graph-layout";

interface TourStartRequest {
  flow?: FlowProposal;
  goal?: string;
  goalSource?: GoalSource;
  filePath?: string;
}

type LastRequest = { type: "proposals" } | ({ type: "tour" } & TourStartRequest);

const DEFAULT_PROGRESS: TourProgress = { currentStop: 0, visited: [], answers: {} };
const ENTRY_POINT_CHOICE_LIMIT = 4;

interface ReviewCandidate {
  item: ReviewItem;
  source: Tour;
  stopIndex: number;
}

export class GuideSession {
  private state: UiState = { kind: "checking" };
  private opSeq = 0;
  private lastRequest: LastRequest | null = null;
  private lastFlows: FlowProposal[] = [];
  private previousState: UiState | null = null;
  private abortController: AbortController | null = null;

  // Tour session state (in memory; progress and tours are persisted by the store).
  private tour: Tour | null = null;
  private currentStop = 0;
  private progress: TourProgress | null = null;
  private pendingQuestionStop: number | null = null;
  private finished = false;
  private askMessages: AskMessage[] = [];
  private asking: AskingState | null = null;
  private askAbort: AbortController | null = null;
  private tourStale = false;
  private readonly ignoredStaleTourIds = new Set<string>();
  private teachBack: (TeachBackBlock & { tourId: string }) | null = null;
  private teachBackSeq = 0;
  private glossary: (GlossaryBlock & { tourId: string }) | null = null;
  private glossarySeq = 0;
  /** Present while an ephemeral Review due mini-tour is active; maps stop order to review item id. */
  private review: { itemIds: string[] } | null = null;

  constructor(private readonly options: GuideSessionOptions) {}

  private currentTime(): Date {
    return (this.options.now ?? (() => new Date()))();
  }

  getState(): UiState {
    return this.state;
  }

  private guideModel(): string {
    return (this.options.getModel?.() ?? "").trim();
  }

  private guideBackend(): AgentBackendId {
    return normalizeAgentBackend(this.options.getBackend?.());
  }

  /** Refresh the guide backend/model indicator after configuration changes. */
  refreshModel(): void {
    const state = this.state;
    if (state.kind === "choosing" || state.kind === "touring") {
      this.setState({ ...state, guideModel: this.guideModel(), guideBackend: this.guideBackend() });
    }
  }

  private activeFileContext(): ActiveFileChoice | null {
    const raw = this.options.getActiveFile?.();
    const file = raw?.trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!file) return null;
    let symbols = 0;
    try {
      const snapshot = this.options.trail.snapshot();
      for (const node of snapshot.nodes.values()) {
        if (node.path === file && node.kind !== "file") symbols++;
      }
    } catch {
      symbols = 0;
    }
    return { path: file, available: symbols >= 3 };
  }

  /** Refresh the active-file affordance in choosing after the student switches editor. */
  refreshActiveFile(): void {
    const state = this.state;
    if (state.kind !== "choosing") return;
    const next = this.activeFileContext();
    const previous = state.activeFile ?? null;
    if ((previous?.path ?? null) === (next?.path ?? null) && (previous?.available ?? false) === (next?.available ?? false)) {
      return;
    }
    this.setState({ ...state, activeFile: next });
  }

  private setState(state: UiState): void {
    this.state = state;
    this.options.post(state);
  }

  private issueDetail(error: GenerationError): string | undefined {
    if (error.issues.length === 0) return undefined;
    return summarizeDetail(
      error.issues
        .slice(0, 4)
        .map((issue) => `${issue.code}: ${issue.message}`)
        .join(" · "),
    );
  }

  private toErrorState(error: unknown): ErrorState {
    if (error instanceof TrailError) {
      const detail = error.detail ? summarizeDetail(error.detail) : undefined;
      if (error.failureClass === "trail-missing") return errorState("trail-missing");
      if (error.failureClass === "graph-missing") return errorState("graph-missing");
      if (error.failureClass === "build-failed") return errorState("build-failed", detail);
      return errorState(UNSUPPORTED, detail);
    }
    if (error instanceof AgentError) {
      if (error.failureClass === "agent-missing") {
        return errorState("agent-missing", undefined, { backend: error.backend ?? this.guideBackend() });
      }
      if (error.failureClass === "agent-timeout") return errorState("agent-timeout");
      const detail = error.detail ? summarizeDetail(error.detail) : error.message;
      return errorState("agent-error", detail);
    }
    if (error instanceof GenerationError) {
      if (error.failureClass === "file-not-tourable") {
        return errorState(
          "file-not-tourable",
          error.issues.length > 0 ? this.issueDetail(error) : summarizeDetail(error.message),
        );
      }
      if (error.failureClass === "no-proposals") return errorState("no-proposals", this.issueDetail(error));
      if (error.failureClass === "agent-nonjson") return errorState("agent-nonjson", this.issueDetail(error));
      if (error.failureClass === "tour-invalid") return errorState("tour-invalid", this.issueDetail(error));
      return errorState("stale", this.issueDetail(error));
    }
    const detail = error instanceof Error ? error.message : String(error);
    return errorState(UNSUPPORTED, detail);
  }

  // ---------------------------------------------------------------- F0 / F1 / F2

  async start(): Promise<void> {
    await this.check();
  }

  private normalizeProgress(raw: TourProgress | null, tour: Tour): TourProgress {
    if (!raw) return { currentStop: 0, visited: [], answers: {} };
    const currentStop =
      Number.isInteger(raw.currentStop) && raw.currentStop >= 0 && raw.currentStop < tour.stops.length
        ? raw.currentStop
        : 0;
    const visited = Array.isArray(raw.visited)
      ? Array.from(
          new Set(raw.visited.filter((value) => Number.isInteger(value) && value >= 0 && value < tour.stops.length)),
        ).sort((a, b) => a - b)
      : [];
    const answers: TourProgress["answers"] = {};
    if (raw.answers && typeof raw.answers === "object") {
      for (const [key, value] of Object.entries(raw.answers)) {
        const order = Number(key);
        if (Number.isInteger(order) && order >= 0 && order < tour.stops.length) answers[order] = value;
      }
    }
    return {
      currentStop,
      visited,
      answers,
      ...(raw.completed === true ? { completed: true } : {}),
    };
  }

  private async check(): Promise<void> {
    const runId = ++this.opSeq;
    if (!this.options.root) {
      this.setState(errorState("no-workspace"));
      return;
    }
    this.setState({ kind: "checking" });
    try {
      const status = await this.options.trail.status();
      if (runId !== this.opSeq) return;
      if (status.codeMap === null) {
        this.setState(errorState("graph-missing"));
        return;
      }
      const store = this.options.store;
      const currentId = store?.getCurrentTourId() ?? null;
      const savedTour = currentId ? (store?.loadTour(currentId) ?? null) : null;
      if (savedTour) {
        const progress = this.normalizeProgress(store?.loadTourProgress(savedTour.id) ?? null, savedTour);
        this.abortAskSilently();
        this.askMessages = [];
        this.tour = savedTour;
        this.currentStop = progress.currentStop;
        this.progress = progress;
        this.pendingQuestionStop = null;
        this.finished = Boolean(progress.completed);
        this.tourStale = this.computeStale(savedTour);
        store?.setCurrentTourId(savedTour.id);
      }
      // Startup always lands on Choose a path; an interrupted tour stays reachable from Resume
      // and only reopens when the student explicitly continues it.
      this.setState({ kind: "proposing" });
      if (!this.options.agent) {
        if (savedTour) {
          const stamp = this.safeGraphStamp();
          const cached = stamp ? (store?.loadProposalSet(stamp)?.flows ?? []) : [];
          this.showChoosing(cached);
        }
        return;
      }
      await this.loadProposals(runId, false);
    } catch (error) {
      if (runId !== this.opSeq) return;
      this.setState(this.toErrorState(error));
    }
  }

  private currentTourSummary(): CurrentTourSummary | null {
    const store = this.options.store;
    const id = store?.getCurrentTourId() ?? null;
    if (!store || !id) return null;
    const tour = store.loadTour(id);
    if (!tour) return null;
    const progress = this.normalizeProgress(store.loadTourProgress(id) ?? null, tour);
    if (progress.completed) return null;
    const stop = tour.stops[progress.currentStop];
    if (!stop) return null;
    return {
      id: tour.id,
      title: tour.title,
      currentStop: progress.currentStop,
      stopCount: tour.stops.length,
      stopTitle: stop.title,
      stopSpan: stop.span,
    };
  }

  private recentTours(): RecentTourSummary[] {
    const store = this.options.store;
    if (!store) return [];
    return store.listTours().slice(0, 5).map((tour) => {
      const progress = store.loadTourProgress(tour.id);
      const currentStop = progress ? Math.min(Math.max(0, progress.currentStop), tour.stops.length - 1) : 0;
      return { id: tour.id, title: tour.title, currentStop, stopCount: tour.stops.length };
    });
  }

  private recentPaths(): LearningPathSummary[] {
    const store = this.options.store;
    if (!store) return [];
    return store.listLearningPaths().slice(0, 5).map((learningPath) => {
      const steps = this.buildPathSteps(learningPath);
      return {
        id: learningPath.id,
        title: learningPath.title,
        goal: learningPath.goal,
        completedSteps: steps.filter((step) => step.status === "completed").length,
        stepCount: steps.length,
      };
    });
  }

  private entryPointViews(): EntryPointView[] {
    const root = this.options.root;
    if (!root) return [];
    try {
      const snapshot = this.options.trail.snapshot();
      return discoverEntryPoints({ root, snapshot, limit: ENTRY_POINT_CHOICE_LIMIT }).map(
        ({ nodeId, name, path, span, reason }) => ({ nodeId, name, path, span, reason }),
      );
    } catch {
      return [];
    }
  }

  private showChoosing(flows: FlowProposal[]): void {
    this.abortAskSilently();
    this.glossarySeq++;
    if (this.glossary?.loading) this.glossary = null;
    if (this.review) {
      this.review = null;
      this.tour = null;
      this.progress = null;
      this.finished = false;
      this.pendingQuestionStop = null;
      this.tourStale = false;
      this.askMessages = [];
      this.asking = null;
      this.teachBack = null;
    }
    this.lastFlows = flows;
    this.setState({
      kind: "choosing",
      flows,
      recentTours: this.recentTours(),
      currentTour: this.currentTourSummary(),
      repoName: this.options.root ? path.basename(this.options.root) : "",
      paths: this.recentPaths(),
      activeFile: this.activeFileContext(),
      reviewDue: this.dueReviewCandidates().length,
      entryPoints: this.entryPointViews(),
      guideModel: this.guideModel(),
      guideBackend: this.guideBackend(),
    });
  }

  private dueReviewCandidates(): ReviewCandidate[] {
    const store = this.options.store;
    if (!store) return [];
    const candidates: ReviewCandidate[] = [];
    for (const item of dueReviewItems(store.loadReviewItems(), this.currentTime())) {
      const source = store.loadTour(item.tourId);
      const stop = source?.stops[item.stopIndex];
      if (!source || !stop || stop.question === undefined) continue;
      candidates.push({ item, source, stopIndex: item.stopIndex });
    }
    return candidates;
  }

  private enqueueReviewMiss(tour: Tour, stopIndex: number, result: "incorrect" | "skipped"): void {
    const stop = tour.stops[stopIndex];
    const store = this.options.store;
    if (!stop?.question || !store || this.review) return;
    const id = reviewItemId(tour.id, stopIndex);
    const existing = store.loadReviewItems().find((item) => item.id === id);
    store.saveReviewItem(
      recordReviewMiss(
        { tourId: tour.id, stopIndex, nodeId: stop.nodeId },
        existing,
        this.currentTime(),
        result,
      ),
    );
  }

  private recordReviewOutcome(stopIndex: number, result: "correct" | "incorrect" | "skipped"): void {
    const store = this.options.store;
    const itemId = this.review?.itemIds[stopIndex];
    if (!store || !itemId) return;
    const item = store.loadReviewItems().find((candidate) => candidate.id === itemId);
    if (!item) return;
    store.saveReviewItem(recordReviewAnswer(item, result, this.currentTime()));
  }

  private async loadProposals(runId: number, ignoreCache: boolean): Promise<void> {
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return;
    const snapshot = this.options.trail.snapshot();
    const stamp = this.options.trail.graphStamp();
    if (!ignoreCache) {
      const cached = this.options.store?.loadProposalSet(stamp);
      if (cached) {
        if (runId !== this.opSeq) return;
        this.lastRequest = null;
        this.showChoosing(cached.flows);
        return;
      }
    }
    try {
      const set = await generateProposals(
        {
          root,
          trail: this.options.trail,
          agent,
          agentBackend: this.guideBackend(),
          ...(this.options.store ? { store: this.options.store } : {}),
        },
        {},
      );
      if (runId !== this.opSeq) return;
      this.lastRequest = null;
      this.lastFlows = set.flows;
      this.showChoosing(set.flows);
    } catch (error) {
      if (runId !== this.opSeq) return;
      if (error instanceof AgentCancelledError) return;
      if (
        error instanceof GenerationError &&
        (error.failureClass === "no-proposals" || error.failureClass === "agent-nonjson")
      ) {
        const entryPoints = this.entryPointViews();
        if (entryPoints.length > 0) {
          this.lastRequest = null;
          this.lastFlows = [];
          this.showChoosing([]);
          return;
        }
      }
      this.lastRequest = { type: "proposals" };
      this.setState(this.toErrorState(error));
    }
  }

  private async runProposals(ignoreCache: boolean): Promise<void> {
    if (!this.options.agent) {
      this.setState({ kind: "proposing" });
      return;
    }
    const runId = ++this.opSeq;
    this.setState({ kind: "proposing" });
    await this.loadProposals(runId, ignoreCache);
  }

  private async startTour(request: TourStartRequest): Promise<Tour | undefined> {
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return undefined;
    this.abortAskSilently();
    const runId = ++this.opSeq;
    const controller = new AbortController();
    this.abortController = controller;
    if (this.state.kind === "choosing" || this.state.kind === "touring" || this.state.kind === "path") {
      this.previousState = this.state;
    }
    const flow = request.flow;
    const goal = request.goal;
    const filePath = request.filePath?.trim() || undefined;
    this.review = null;
    this.lastRequest = {
      type: "tour",
      ...(flow ? { flow } : {}),
      ...(goal ? { goal } : {}),
      ...(request.goalSource ? { goalSource: request.goalSource } : {}),
      ...(filePath ? { filePath } : {}),
    };
    this.setState({ kind: "generating", flowTitle: flow?.title ?? goal ?? filePath ?? "" });
    try {
      const tour = await generateTour(
        {
          root,
          trail: this.options.trail,
          agent,
          agentBackend: this.guideBackend(),
          ...(this.options.store ? { store: this.options.store } : {}),
        },
        {
          ...(flow ? { flow } : {}),
          ...(goal ? { goal } : {}),
          ...(request.goalSource ? { goalSource: request.goalSource } : {}),
          ...(filePath ? { filePath } : {}),
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted || runId !== this.opSeq) return undefined;
      this.abortController = null;
      this.previousState = null;
      this.lastRequest = null;
      const progress: TourProgress = { currentStop: 0, visited: [], answers: {} };
      this.options.store?.saveTourProgress(tour.id, progress);
      this.options.store?.setCurrentTourId(tour.id);
      this.tour = tour;
      this.currentStop = 0;
      this.progress = progress;
      this.pendingQuestionStop = null;
      this.finished = false;
      this.teachBack = null;
      this.glossary = null;
      this.glossarySeq++;
      this.askMessages = [];
      this.asking = null;
      this.tourStale = this.computeStale(tour);
      this.postTouring();
      return tour;
    } catch (error) {
      if (controller.signal.aborted || runId !== this.opSeq) return undefined;
      this.abortController = null;
      if (error instanceof AgentCancelledError) return undefined;
      this.setState(this.toErrorState(error));
      return undefined;
    }
  }

  async chooseFlow(flowId: string): Promise<void> {
    const flows = this.state.kind === "choosing" ? this.state.flows : this.lastFlows;
    const flow = flows.find((item) => item.id === flowId);
    if (!flow) return;
    await this.startTour({ flow });
  }

  async chooseEntryPoint(nodeId: string): Promise<void> {
    if (this.state.kind !== "choosing") return;
    const entry = (this.state.entryPoints ?? []).find((item) => item.nodeId === nodeId);
    if (!entry) return;
    const label = entry.name.length > 45 ? `${entry.name.slice(0, 44)}…` : entry.name;
    const flow: FlowProposal = {
      id: randomUUID(),
      title: `Start at ${label}`.slice(0, 60),
      goal: `Read the flow that starts at ${label} (${entry.reason}).`.slice(0, 140),
      startNodeId: entry.nodeId,
      startPath: entry.path,
    };
    await this.startTour({ flow });
  }

  async generateFromGoal(goal: string): Promise<void> {
    const trimmed = goal.trim();
    if (!trimmed) return;
    await this.startTour({ goal: trimmed });
  }

  async startFileTour(filePath: string): Promise<void> {
    const normalized = filePath.trim().replace(/\\/g, "/").replace(/^\.\//, "");
    if (!normalized) return;
    if (!this.options.root) {
      this.setState(errorState("no-workspace"));
      return;
    }
    await this.startTour({ filePath: normalized });
  }

  async startReview(): Promise<void> {
    if (this.state.kind !== "choosing") return;
    const store = this.options.store;
    if (!store) return;
    const candidates = this.dueReviewCandidates();
    if (candidates.length === 0) {
      this.setState({ ...this.state, reviewDue: 0 });
      return;
    }
    const picked: ReviewCandidate[] = [];
    const seenNodes = new Set<string>();
    for (const candidate of candidates) {
      const stop = candidate.source.stops[candidate.stopIndex];
      if (!stop || seenNodes.has(stop.nodeId)) continue;
      seenNodes.add(stop.nodeId);
      picked.push(candidate);
      if (picked.length >= REVIEW_MAX_ITEMS) break;
    }
    if (picked.length === 0) return;
    const now = this.currentTime();
    const stops: Stop[] = picked.map((candidate, index) => {
      const sourceStop = candidate.source.stops[candidate.stopIndex] as Stop;
      const { jumpNote: _previousJumpNote, ...base } = sourceStop;
      const transition = index === 0 ? null : "conceptual";
      let jumpNote: string | undefined;
      if (index > 0) {
        const title =
          candidate.source.title.length > 180 ? `${candidate.source.title.slice(0, 179)}…` : candidate.source.title;
        jumpNote = `Review from "${title}"`;
      }
      return {
        ...base,
        order: index,
        relationFromPrevious: transition,
        ...(jumpNote ? { jumpNote } : {}),
      };
    });
    const tour: Tour = {
      schemaVersion: 1,
      id: `review-${randomUUID()}`,
      repoKey: store.repoKey,
      graphStamp: this.safeGraphStamp() ?? "",
      title: "Review due",
      goal: `Recall ${stops.length} concept${stops.length === 1 ? "" : "s"} you missed in earlier tours.`,
      goalSource: "review",
      createdAt: now.toISOString(),
      stops,
    };
    this.abortAskSilently();
    this.opSeq++;
    this.abortController = null;
    this.previousState = null;
    this.lastRequest = null;
    this.review = { itemIds: picked.map((candidate) => candidate.item.id) };
    this.tour = tour;
    this.currentStop = 0;
    this.progress = { currentStop: 0, visited: [], answers: {} };
    this.finished = false;
    this.pendingQuestionStop = null;
    this.tourStale = false;
    this.askMessages = [];
    this.asking = null;
    this.teachBack = null;
    this.glossary = null;
    this.glossarySeq++;
    this.postTouring();
  }

  async regenerate(): Promise<void> {
    await this.runProposals(true);
  }

  async createLearningPath(): Promise<void> {
    if (this.state.kind !== "choosing") return;
    const root = this.options.root;
    const flows = this.state.flows;
    if (!root || flows.length < 2) return;
    let snapshot: GraphSnapshot | null = null;
    try {
      snapshot = this.options.trail.snapshot();
    } catch {
      snapshot = null;
    }
    const path = buildLearningPath(flows, { root, snapshot });
    if (!path) return;
    this.options.store?.saveLearningPath(path);
    this.abortAskSilently();
    this.opSeq++;
    this.setState(this.buildPathState(path));
  }

  async openPath(pathId: string): Promise<void> {
    const path = this.options.store?.loadLearningPath(pathId);
    if (!path) return;
    this.abortAskSilently();
    this.opSeq++;
    this.setState(this.buildPathState(path));
  }

  async startPathStep(pathId: string, stepIndex: number): Promise<void> {
    const store = this.options.store;
    const path = store?.loadLearningPath(pathId);
    if (!path) return;
    const step = path.steps[stepIndex];
    if (!step) return;
    if (step.tourId) {
      const existing = store?.loadTour(step.tourId);
      if (existing) {
        await this.resumeTour(existing.id);
        return;
      }
    }
    const flow: FlowProposal = {
      id: step.id,
      title: step.title,
      goal: step.goal,
      startNodeId: step.startNodeId,
      startPath: step.startPath,
    };
    const tour = await this.startTour({ flow });
    if (tour) {
      step.tourId = tour.id;
      store?.saveLearningPath(path);
      if (this.state.kind === "touring" && this.tour?.id === tour.id) this.postTouring();
    }
  }

  async resumeTour(tourId: string): Promise<void> {
    const store = this.options.store;
    const tour = store?.loadTour(tourId);
    if (!tour) return;
    const progress = this.normalizeProgress(store?.loadTourProgress(tourId) ?? null, tour);
    this.abortAskSilently();
    this.opSeq++;
    this.abortController = null;
    this.previousState = null;
    this.lastRequest = null;
    this.review = null;
    if (this.tour?.id !== tour.id) {
      this.askMessages = [];
      this.teachBack = null;
      this.glossary = null;
      this.glossarySeq++;
    }
    this.tour = tour;
    this.currentStop = progress.currentStop;
    this.progress = progress;
    this.pendingQuestionStop = null;
    this.finished = Boolean(progress.completed);
    this.tourStale = this.computeStale(tour);
    store?.setCurrentTourId(tourId);
    this.postTouring();
  }

  // ---------------------------------------------------------------- F3 / F5 / F6

  private computeStale(tour: Tour): boolean {
    const root = this.options.root;
    if (!root) return false;
    try {
      const snapshot = this.options.trail.snapshot();
      if (this.options.trail.graphStamp() !== tour.graphStamp) return true;
      for (const stop of tour.stops) {
        const node = snapshot.nodes.get(stop.nodeId);
        if (!node || node.path !== stop.path) return true;
        const parsed = parseSpan(stop.span);
        if (!parsed) return true;
        const absolute = path.join(root, stop.path);
        let lines: string[];
        try {
          lines = fs.readFileSync(absolute, "utf8").split("\n");
        } catch {
          return true;
        }
        if (parsed.start < 1 || parsed.start > parsed.end || parsed.end > lines.length) return true;
      }
      return false;
    } catch {
      return true;
    }
  }

  private loadCode(relativePath: string): TourCodeView | null {
    const root = this.options.root;
    if (!root) return null;
    try {
      const text = fs.readFileSync(path.join(root, relativePath), "utf8");
      const lines = text.endsWith("\n") ? text.slice(0, -1).split("\n") : text.split("\n");
      return { path: relativePath, lines };
    } catch {
      return null;
    }
  }

  private buildNeighbors(tour: Tour, nodeId: string): TourNeighbors {
    const incoming: NeighborRef[] = [];
    const outgoing: NeighborRef[] = [];
    try {
      const snapshot = this.options.trail.snapshot();
      for (const item of neighbors(snapshot, nodeId, { direction: "both" })) {
        const stopIndex = tour.stops.findIndex((stop) => stop.nodeId === item.node.id);
        const ref: NeighborRef = {
          nodeId: item.node.id,
          name: item.node.name,
          path: item.node.path,
          span: item.node.span,
          relation: item.relation,
          stopIndex: stopIndex >= 0 ? stopIndex : null,
        };
        if (item.direction === "in") incoming.push(ref);
        else outgoing.push(ref);
      }
    } catch {
      // graph unavailable: empty neighbor lists
    }
    return { incoming, outgoing };
  }

  private buildQuestion(tour: Tour, stopIndex: number): QuestionBlock | null {
    const stop = tour.stops[stopIndex];
    if (this.pendingQuestionStop !== stopIndex || !stop?.question || !this.progress) return null;
    const question = stop.question;
    const answer = this.progress.answers[stopIndex];
    const block: QuestionBlock = {
      stopIndex,
      prompt: question.prompt,
      options: question.options,
      correctIndex: question.correctIndex,
      explanation: question.explanation,
      answered: answer !== undefined,
    };
    if (answer) {
      block.chosenIndex = answer.chosenIndex;
      block.correct = answer.correct;
      if (answer.skipped) block.skipped = true;
    }
    return block;
  }

  private buildPathSteps(path: LearningPath): PathStepView[] {
    const store = this.options.store;
    const rows = path.steps.map((step, index) => ({
      index,
      title: step.title,
      goal: step.goal,
      hasTour: Boolean(step.tourId),
      completed: Boolean(step.tourId && store?.loadTourProgress(step.tourId)?.completed === true),
    }));
    const active = rows.findIndex((row) => !row.completed);
    return rows.map(({ completed, ...row }) => ({
      ...row,
      status: completed ? "completed" : row.index === active ? "active" : "upcoming",
    }));
  }

  private buildPathState(path: LearningPath): PathState {
    const steps = this.buildPathSteps(path);
    const active = steps.findIndex((step) => step.status === "active");
    return {
      kind: "path",
      pathId: path.id,
      title: path.title,
      goal: path.goal,
      steps,
      completed: active === -1,
      activeStepIndex: active === -1 ? steps.length : active,
    };
  }

  private contextForTour(tourId: string): LearningPathContext | null {
    const store = this.options.store;
    if (!store) return null;
    for (const path of store.listLearningPaths()) {
      const stepIndex = path.steps.findIndex((step) => step.tourId === tourId);
      if (stepIndex >= 0) {
        return { pathId: path.id, title: path.title, stepIndex, stepCount: path.steps.length };
      }
    }
    return null;
  }

  private buildGlossaryView(tour: Tour): GlossaryBlock | null {
    if (this.glossary && this.glossary.tourId === tour.id) {
      return {
        ...(this.glossary.terms !== undefined ? { terms: this.glossary.terms } : {}),
        loading: this.glossary.loading,
        ...(this.glossary.error !== undefined ? { error: this.glossary.error } : {}),
        ...(this.glossary.errorDetail !== undefined ? { errorDetail: this.glossary.errorDetail } : {}),
      };
    }
    const record = this.options.store?.loadGlossary(tour.id);
    return record ? { terms: record.terms, loading: false } : null;
  }

  private buildTeachBackView(tour: Tour): TeachBackBlock | null {
    if (this.teachBack && this.teachBack.tourId === tour.id) {
      return {
        response: this.teachBack.response,
        ...(this.teachBack.feedback !== undefined ? { feedback: this.teachBack.feedback } : {}),
        ...(this.teachBack.submittedAt !== undefined ? { submittedAt: this.teachBack.submittedAt } : {}),
        evaluating: this.teachBack.evaluating,
        ...(this.teachBack.error !== undefined ? { error: this.teachBack.error } : {}),
        ...(this.teachBack.errorDetail !== undefined ? { errorDetail: this.teachBack.errorDetail } : {}),
      };
    }
    const record = this.options.store?.loadTeachBack(tour.id);
    return record
      ? { response: record.response, feedback: record.feedback, submittedAt: record.submittedAt, evaluating: false }
      : null;
  }

  private makeTouringState(): TouringState {
    const tour = this.tour as Tour;
    const stop = tour.stops[this.currentStop];
    const progress = this.progress ?? DEFAULT_PROGRESS;
    return {
      kind: "touring",
      tour,
      currentStop: this.currentStop,
      visited: progress.visited,
      code: this.loadCode(stop.path),
      neighbors: this.buildNeighbors(tour, stop.nodeId),
      question: this.buildQuestion(tour, this.currentStop),
      messages: this.askMessages.map((message) => ({ ...message })),
      asking: this.asking ? { ...this.asking } : null,
      finished: this.finished,
      stale: this.tourStale && !this.ignoredStaleTourIds.has(tour.id) && !this.review,
      guideModel: this.guideModel(),
      guideBackend: this.guideBackend(),
      learningPath: this.contextForTour(tour.id),
      teachBack: this.finished && !this.review ? this.buildTeachBackView(tour) : null,
      glossary: this.review ? null : this.buildGlossaryView(tour),
      ...(this.review ? { review: true } : {}),
    };
  }

  private postTouring(): void {
    if (!this.tour) return;
    this.setState(this.makeTouringState());
  }

  private saveProgress(): void {
    if (this.tour && this.progress && !this.review) {
      this.options.store?.saveTourProgress(this.tour.id, { ...this.progress, answers: { ...this.progress.answers } });
    }
  }

  private goToStop(stopIndex: number): void {
    if (!this.tour || !this.progress) return;
    this.currentStop = stopIndex;
    this.pendingQuestionStop = null;
    this.finished = false;
    const visited = Array.from(new Set([...this.progress.visited, stopIndex])).sort((a, b) => a - b);
    this.progress = { ...this.progress, currentStop: stopIndex, visited };
    this.saveProgress();
    this.postTouring();
  }

  private advanceAfterStop(): void {
    if (!this.tour) return;
    const last = this.tour.stops.length - 1;
    this.pendingQuestionStop = null;
    if (this.currentStop >= last) {
      this.finished = true;
      if (this.progress) {
        this.progress = { ...this.progress, currentStop: this.currentStop, completed: true };
        this.saveProgress();
      }
      this.postTouring();
      return;
    }
    this.goToStop(this.currentStop + 1);
  }

  async next(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    const stop = this.tour.stops[this.currentStop];
    if (!stop) return;
    if (stop.question && this.progress.answers[this.currentStop] === undefined) {
      if (this.pendingQuestionStop !== this.currentStop) {
        this.pendingQuestionStop = this.currentStop;
        this.postTouring();
      }
      return;
    }
    this.advanceAfterStop();
  }

  async back(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    if (this.currentStop <= 0) return;
    this.goToStop(this.currentStop - 1);
  }

  async selectStop(stopIndex: number): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour) return;
    if (!Number.isInteger(stopIndex) || stopIndex < 0 || stopIndex >= this.tour.stops.length) return;
    if (stopIndex === this.currentStop && !this.finished) return;
    if (!this.progress) this.progress = this.normalizeProgress(null, this.tour);
    this.goToStop(stopIndex);
  }

  async answerQuestion(optionIndex: number): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    if (this.pendingQuestionStop !== this.currentStop) return;
    const question = this.tour.stops[this.currentStop]?.question;
    if (!question || this.progress.answers[this.currentStop] !== undefined) return;
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= question.options.length) return;
    const correct = optionIndex === question.correctIndex;
    this.progress = {
      ...this.progress,
      answers: { ...this.progress.answers, [this.currentStop]: { chosenIndex: optionIndex, correct } },
    };
    this.saveProgress();
    if (this.review) this.recordReviewOutcome(this.currentStop, correct ? "correct" : "incorrect");
    else if (!correct) this.enqueueReviewMiss(this.tour, this.currentStop, "incorrect");
    this.postTouring();
  }

  async skipQuestion(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    if (this.pendingQuestionStop !== this.currentStop) return;
    const question = this.tour.stops[this.currentStop]?.question;
    if (!question || this.progress.answers[this.currentStop] !== undefined) return;
    this.progress = {
      ...this.progress,
      answers: {
        ...this.progress.answers,
        [this.currentStop]: { chosenIndex: -1, correct: false, skipped: true },
      },
    };
    this.saveProgress();
    if (this.review) this.recordReviewOutcome(this.currentStop, "skipped");
    else this.enqueueReviewMiss(this.tour, this.currentStop, "skipped");
    this.advanceAfterStop();
  }

  async continueAfterQuestion(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    if (this.pendingQuestionStop !== this.currentStop) return;
    const answer = this.progress.answers[this.currentStop];
    if (!answer || answer.skipped) return;
    this.advanceAfterStop();
  }

  async startOver(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || this.review) return;
    this.abortAskSilently();
    this.progress = { currentStop: 0, visited: [], answers: {} };
    this.currentStop = 0;
    this.pendingQuestionStop = null;
    this.finished = false;
    this.saveProgress();
    this.postTouring();
  }

  // ---------------------------------------------------------------- F4 ask

  private abortAskSilently(): void {
    if (this.askAbort) {
      const controller = this.askAbort;
      this.askAbort = null;
      controller.abort();
    }
    this.asking = null;
  }

  async ask(question: string): Promise<void> {
    const trimmed = question.trim();
    if (!trimmed) return;
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return;
    if (this.asking || this.askAbort) return;
    const tour = this.tour;
    const stopIndex = this.currentStop;
    const stop = tour.stops[stopIndex];
    if (!stop) return;
    const stopTitle = stop.title;
    const backend = this.guideBackend();
    const descriptor = getAgentBackend(backend);
    const storedSession = tour.agentSession;
    const resumeSessionId =
      descriptor.capabilities.sessions && storedSession?.backend === backend ? storedSession.sessionId : undefined;
    const history: AskHistoryTurn[] = resumeSessionId
      ? []
      : this.askMessages
          .filter((message) => message.stopIndex === stopIndex && message.role !== "error")
          .slice(-6)
          .map((message) => ({
            role: message.role === "guide" ? ("guide" as const) : ("you" as const),
            text: message.text,
          }));
    this.askMessages.push({ id: randomUUID(), role: "you", stopIndex, stopTitle, text: trimmed });
    const controller = new AbortController();
    this.askAbort = controller;
    this.asking = { stopIndex };
    this.postTouring();
    try {
      const snapshot = this.options.trail.snapshot();
      const context = buildAskContext({
        root,
        snapshot,
        tour,
        stopIndex,
        question: trimmed,
        ...(history.length > 0 ? { history } : {}),
      });
      const prompt = buildAskPrompt(context);
      const run = await collectRun(agent, {
        prompt,
        ...(resumeSessionId ? { sessionId: resumeSessionId } : {}),
        title: "Lantern — ask",
        signal: controller.signal,
        timeoutMs: ASK_TIMEOUT_MS,
      });
      if (controller.signal.aborted || this.askAbort !== controller) return;
      if (this.tour?.id !== tour.id || this.state.kind !== "touring") return;
      this.askAbort = null;
      this.asking = null;
      if (
        run.sessionId &&
        (!tour.agentSession || tour.agentSession.backend !== backend || tour.agentSession.sessionId !== run.sessionId)
      ) {
        tour.agentSession = { backend, sessionId: run.sessionId };
        this.options.store?.saveTour(tour);
      }
      const answer = run.text.trim();
      this.askMessages.push({
        id: randomUUID(),
        role: "guide",
        stopIndex,
        stopTitle,
        text: answer || "The guide returned an empty answer.",
      });
      this.postTouring();
    } catch (error) {
      if (controller.signal.aborted || this.askAbort !== controller) return;
      if (error instanceof AgentCancelledError) return;
      this.askAbort = null;
      this.asking = null;
      let text = "The guide could not complete the request.";
      let detail: string | undefined;
      if (error instanceof AgentError) {
        if (error.failureClass === "agent-missing") {
          text = "The guide is not installed or not on PATH.";
        } else if (error.failureClass === "agent-timeout") {
          text = "The guide is not responding.";
        } else {
          detail = error.detail ? summarizeDetail(error.detail) : error.message;
        }
      } else if (error instanceof Error) {
        detail = summarizeDetail(error.message);
      }
      this.askMessages.push({
        id: randomUUID(),
        role: "error",
        stopIndex,
        stopTitle,
        text,
        ...(detail ? { detail } : {}),
        question: trimmed,
      });
      if (this.tour?.id === tour.id && this.state.kind === "touring") this.postTouring();
    }
  }

  stopAsk(): void {
    if (!this.askAbort) return;
    const controller = this.askAbort;
    this.askAbort = null;
    this.asking = null;
    controller.abort();
    if (this.state.kind === "touring" && this.tour) this.postTouring();
  }

  async buildGlossary(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || this.finished || this.review) return;
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return;
    if (this.glossary?.tourId === this.tour.id && this.glossary.loading) return;
    const tour = this.tour;
    const seq = ++this.glossarySeq;
    this.glossary = { tourId: tour.id, loading: true };
    this.postTouring();
    try {
      const backend = this.guideBackend();
      const descriptor = getAgentBackend(backend);
      const resumeId =
        descriptor.capabilities.sessions && tour.agentSession?.backend === backend
          ? tour.agentSession.sessionId
          : undefined;
      const { record, sessionId } = await generateGlossary(
        { root, agent },
        {
          tour,
          ...(resumeId ? { sessionId: resumeId } : {}),
          signal: new AbortController().signal,
        },
      );
      if (seq !== this.glossarySeq || this.tour?.id !== tour.id) return;
      if (
        sessionId &&
        (!tour.agentSession ||
          tour.agentSession.backend !== backend ||
          tour.agentSession.sessionId !== sessionId)
      ) {
        tour.agentSession = { backend, sessionId };
        this.options.store?.saveTour(tour);
      }
      this.options.store?.saveGlossary(tour.id, record);
      this.glossary = { tourId: tour.id, terms: record.terms, loading: false };
      if (this.state.kind === "touring" && this.tour?.id === tour.id) this.postTouring();
    } catch (error) {
      if (seq !== this.glossarySeq || this.tour?.id !== tour.id) return;
      let message = "The guide could not build the glossary.";
      let detail: string | undefined;
      if (error instanceof AgentError) {
        if (error.failureClass === "agent-missing") message = "The guide is not installed or not on PATH.";
        else if (error.failureClass === "agent-timeout") message = "The guide is not responding.";
        else detail = error.detail ? summarizeDetail(error.detail) : error.message;
      } else if (error instanceof GlossaryGenerationError) {
        detail = summarizeDetail(error.message);
      } else if (error instanceof Error) {
        detail = summarizeDetail(error.message);
      }
      this.glossary = {
        tourId: tour.id,
        loading: false,
        error: message,
        ...(detail ? { errorDetail: detail } : {}),
      };
      if (this.state.kind === "touring" && this.tour?.id === tour.id) this.postTouring();
    }
  }

  async submitTeachBack(response: string): Promise<void> {
    const trimmed = response.trim();
    if (!trimmed) return;
    if (this.state.kind !== "touring" || !this.tour || !this.finished || this.review) return;
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return;
    if (this.teachBack?.tourId === this.tour.id && this.teachBack.evaluating) return;
    const tour = this.tour;
    const seq = ++this.teachBackSeq;
    this.teachBack = { tourId: tour.id, response: trimmed, evaluating: true };
    this.postTouring();
    try {
      const context = buildTeachBackContext({ root, tour, response: trimmed });
      const prompt = buildTeachBackPrompt(context);
      const backend = this.guideBackend();
      const descriptor = getAgentBackend(backend);
      const resumeId =
        descriptor.capabilities.sessions && tour.agentSession?.backend === backend
          ? tour.agentSession.sessionId
          : undefined;
      const run = await collectRun(agent, {
        prompt,
        ...(resumeId ? { sessionId: resumeId } : {}),
        title: "Lantern — teach back",
        signal: new AbortController().signal,
        timeoutMs: TEACH_BACK_TIMEOUT_MS,
      });
      if (seq !== this.teachBackSeq || this.tour?.id !== tour.id) return;
      if (
        run.sessionId &&
        (!tour.agentSession ||
          tour.agentSession.backend !== backend ||
          tour.agentSession.sessionId !== run.sessionId)
      ) {
        tour.agentSession = { backend, sessionId: run.sessionId };
        this.options.store?.saveTour(tour);
      }
      const feedback = run.text.trim() || "The guide returned an empty review.";
      const submittedAt = new Date().toISOString();
      this.options.store?.saveTeachBack(tour.id, { response: trimmed, feedback, submittedAt });
      this.teachBack = { tourId: tour.id, response: trimmed, feedback, submittedAt, evaluating: false };
      if (this.state.kind === "touring" && this.tour?.id === tour.id) this.postTouring();
    } catch (error) {
      if (seq !== this.teachBackSeq || this.tour?.id !== tour.id) return;
      let message = "The guide could not review the explanation.";
      let detail: string | undefined;
      if (error instanceof AgentError) {
        if (error.failureClass === "agent-missing") message = "The guide is not installed or not on PATH.";
        else if (error.failureClass === "agent-timeout") message = "The guide is not responding.";
        else detail = error.detail ? summarizeDetail(error.detail) : error.message;
      } else if (error instanceof Error) {
        detail = summarizeDetail(error.message);
      }
      this.teachBack = {
        tourId: tour.id,
        response: trimmed,
        evaluating: false,
        error: message,
        ...(detail ? { errorDetail: detail } : {}),
      };
      if (this.state.kind === "touring" && this.tour?.id === tour.id) this.postTouring();
    }
  }

  // ---------------------------------------------------------------- actions

  private cancelGeneration(): void {
    const controller = this.abortController;
    this.abortController = null;
    if (controller) controller.abort();
    this.opSeq++;
    this.lastRequest = null;
    const previous = this.previousState;
    this.previousState = null;
    if (previous) {
      this.setState(previous);
    } else {
      this.showChoosing(this.lastFlows);
    }
  }

  private async regenerateCurrentTour(): Promise<void> {
    if (!this.tour || this.review) return;
    const previous = this.tour;
    if (previous.scope?.kind === "file") {
      await this.startTour({ filePath: previous.scope.path, goalSource: "file" });
      return;
    }
    const flow: FlowProposal = {
      id: previous.id,
      title: previous.title,
      goal: previous.goal,
      startNodeId: previous.stops[0].nodeId,
      startPath: previous.stops[0].path,
    };
    await this.startTour({ flow, goalSource: previous.goalSource });
  }

  async handleAction(action: ActionId, setting?: SettingId): Promise<void> {
    if (action === "open-settings") {
      this.options.openSettings(setting ?? "lantern.trailPath");
      return;
    }
    if (action === "cancel") {
      this.cancelGeneration();
      return;
    }
    if (action === "build") {
      await this.build();
      return;
    }
    if (action === "retry") {
      if (this.lastRequest?.type === "tour") {
        const request = this.lastRequest;
        await this.startTour({
          ...(request.flow ? { flow: request.flow } : {}),
          ...(request.goal ? { goal: request.goal } : {}),
          ...(request.goalSource ? { goalSource: request.goalSource } : {}),
          ...(request.filePath ? { filePath: request.filePath } : {}),
        });
        return;
      }
      if (this.lastRequest?.type === "proposals") {
        await this.runProposals(true);
        return;
      }
      await this.check();
      return;
    }
    if (action === "choose-another-flow") {
      this.opSeq++;
      this.abortAskSilently();
      const stamp = this.safeGraphStamp();
      const cached = stamp ? this.options.store?.loadProposalSet(stamp) : null;
      if (cached) {
        this.showChoosing(cached.flows);
        return;
      }
      if (this.options.agent) {
        await this.runProposals(false);
      } else {
        this.setState({ kind: "proposing" });
      }
      return;
    }
    if (action === "describe-goal") {
      this.opSeq++;
      this.showChoosing(this.lastFlows);
      return;
    }
    if (action === "ignore") {
      if (this.state.kind === "touring" && this.tour) {
        this.ignoredStaleTourIds.add(this.tour.id);
        this.postTouring();
      }
      return;
    }
    if (action === "regenerate-tour") {
      if (this.state.kind === "touring" && this.tour) {
        await this.regenerateCurrentTour();
      }
      return;
    }
  }

  private safeGraphStamp(): string | null {
    try {
      return this.options.trail.graphStamp();
    } catch {
      return null;
    }
  }

  private async build(): Promise<void> {
    if (!this.options.root) {
      this.setState(errorState("no-workspace"));
      return;
    }
    const runId = ++this.opSeq;
    this.setState({ kind: "indexing" });
    try {
      await this.options.trail.build();
      if (runId !== this.opSeq) return;
      await this.check();
    } catch (error) {
      if (runId !== this.opSeq) return;
      this.setState(this.toErrorState(error));
    }
  }
}
