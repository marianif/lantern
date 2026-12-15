import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type {
  ActionId,
  AskMessage,
  AskingState,
  ErrorClass,
  ErrorState,
  NeighborRef,
  PracticeBlock,
  QuestionBlock,
  RecentTourSummary,
  SettingId,
  TourCodeView,
  TouringState,
  TourNeighbors,
  UiState,
} from "../shared/messages";
import type { FlowProposal, GoalSource, Tour, TourProgress } from "../shared/schema";
import { normalizeAgentBackend, type AgentBackendId } from "../shared/backend";
import { AgentCancelledError, AgentError, collectRun, type AgentRunner } from "../agent/agent";
import { getAgentBackend } from "../agent/backends";
import { ASK_TIMEOUT_MS } from "../agent/config";
import { buildAskContext, type AskHistoryTurn } from "../agent/context";
import { buildAskPrompt } from "../agent/prompts";
import { TrailError, type TrailAskResult, type TrailMap, type TrailStatus } from "../trail/TrailAdapter";
import { neighbors, parseSpan, type GraphSnapshot } from "../trail/graph";
import type { LanternStore } from "../storage/store";
import { GenerationError, generateProposals, generateTour } from "../tours/generate";
import { errorState, summarizeDetail } from "./states";
import { buildPracticeTask } from "./practice";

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
}

const UNSUPPORTED: ErrorClass = "unsupported-graph-layout";

interface TourStartRequest {
  flow?: FlowProposal;
  goal?: string;
  goalSource?: GoalSource;
}

type LastRequest = { type: "proposals" } | ({ type: "tour" } & TourStartRequest);

const DEFAULT_PROGRESS: TourProgress = { currentStop: 0, visited: [], answers: {} };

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

  constructor(private readonly options: GuideSessionOptions) {}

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
    const practice: NonNullable<TourProgress["practice"]> = {};
    if (raw.practice && typeof raw.practice === "object") {
      for (const [key, value] of Object.entries(raw.practice)) {
        const order = Number(key);
        if (!Number.isInteger(order) || order < 0 || order >= tour.stops.length) continue;
        if (
          value &&
          typeof value === "object" &&
          typeof value.completed === "boolean" &&
          (value.verifiedBy === "editor" || value.verifiedBy === "self")
        ) {
          practice[order] = { completed: value.completed, verifiedBy: value.verifiedBy };
        }
      }
    }
    return {
      currentStop,
      visited,
      answers,
      ...(Object.keys(practice).length > 0 ? { practice } : {}),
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
        this.finished = false;
        this.tourStale = this.computeStale(savedTour);
        store?.setCurrentTourId(savedTour.id);
        this.postTouring();
        return;
      }
      this.setState({ kind: "proposing" });
      if (!this.options.agent) return;
      await this.loadProposals(runId, false);
    } catch (error) {
      if (runId !== this.opSeq) return;
      this.setState(this.toErrorState(error));
    }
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

  private showChoosing(flows: FlowProposal[]): void {
    this.abortAskSilently();
    this.lastFlows = flows;
    this.setState({
      kind: "choosing",
      flows,
      recentTours: this.recentTours(),
      guideModel: this.guideModel(),
      guideBackend: this.guideBackend(),
    });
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

  private async startTour(request: TourStartRequest): Promise<void> {
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return;
    this.abortAskSilently();
    const runId = ++this.opSeq;
    const controller = new AbortController();
    this.abortController = controller;
    if (this.state.kind === "choosing" || this.state.kind === "touring") {
      this.previousState = this.state;
    }
    const flow = request.flow;
    const goal = request.goal;
    this.lastRequest = {
      type: "tour",
      ...(flow ? { flow } : {}),
      ...(goal ? { goal } : {}),
      ...(request.goalSource ? { goalSource: request.goalSource } : {}),
    };
    this.setState({ kind: "generating", flowTitle: flow?.title ?? goal ?? "" });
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
          signal: controller.signal,
        },
      );
      if (controller.signal.aborted || runId !== this.opSeq) return;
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
      this.askMessages = [];
      this.asking = null;
      this.tourStale = this.computeStale(tour);
      this.postTouring();
    } catch (error) {
      if (controller.signal.aborted || runId !== this.opSeq) return;
      this.abortController = null;
      if (error instanceof AgentCancelledError) return;
      this.setState(this.toErrorState(error));
    }
  }

  async chooseFlow(flowId: string): Promise<void> {
    const flows = this.state.kind === "choosing" ? this.state.flows : this.lastFlows;
    const flow = flows.find((item) => item.id === flowId);
    if (!flow) return;
    await this.startTour({ flow });
  }

  async generateFromGoal(goal: string): Promise<void> {
    const trimmed = goal.trim();
    if (!trimmed) return;
    await this.startTour({ goal: trimmed });
  }

  async regenerate(): Promise<void> {
    await this.runProposals(true);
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
    if (this.tour?.id !== tour.id) this.askMessages = [];
    this.tour = tour;
    this.currentStop = progress.currentStop;
    this.progress = progress;
    this.pendingQuestionStop = null;
    this.finished = false;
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

  private buildPractice(tour: Tour, stopIndex: number): PracticeBlock | null {
    let snapshot: GraphSnapshot | null = null;
    try {
      snapshot = this.options.trail.snapshot();
    } catch {
      snapshot = null;
    }
    const task = buildPracticeTask(tour, stopIndex, snapshot);
    if (!task) return null;
    const record = this.progress?.practice?.[stopIndex];
    return {
      task,
      completed: Boolean(record?.completed),
      ...(record ? { verifiedBy: record.verifiedBy } : {}),
    };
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
      practice: this.buildPractice(tour, this.currentStop),
      question: this.buildQuestion(tour, this.currentStop),
      messages: this.askMessages.map((message) => ({ ...message })),
      asking: this.asking ? { ...this.asking } : null,
      finished: this.finished,
      stale: this.tourStale && !this.ignoredStaleTourIds.has(tour.id),
      guideModel: this.guideModel(),
      guideBackend: this.guideBackend(),
    };
  }

  private postTouring(): void {
    if (!this.tour) return;
    this.setState(this.makeTouringState());
  }

  private saveProgress(): void {
    if (this.tour && this.progress) {
      this.options.store?.saveTourProgress(this.tour.id, {
        ...this.progress,
        answers: { ...this.progress.answers },
        ...(this.progress.practice ? { practice: { ...this.progress.practice } } : {}),
      });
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
        this.progress = { ...this.progress, currentStop: this.currentStop };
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
    this.advanceAfterStop();
  }

  async continueAfterQuestion(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    if (this.pendingQuestionStop !== this.currentStop) return;
    const answer = this.progress.answers[this.currentStop];
    if (!answer || answer.skipped) return;
    this.advanceAfterStop();
  }

  async confirmPractice(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    const stopIndex = this.currentStop;
    if (this.progress.practice?.[stopIndex]?.completed) return;
    const practice = this.buildPractice(this.tour, stopIndex);
    if (!practice) return;
    this.progress = {
      ...this.progress,
      practice: { ...(this.progress.practice ?? {}), [stopIndex]: { completed: true, verifiedBy: "self" } },
    };
    this.saveProgress();
    this.postTouring();
  }

  checkPracticeInEditor(absolutePath: string, startLine: number, endLine: number): void {
    if (this.state.kind !== "touring" || !this.tour || !this.progress || this.finished) return;
    const root = this.options.root;
    if (!root) return;
    if (!Number.isInteger(startLine) || !Number.isInteger(endLine)) return;
    const stopIndex = this.currentStop;
    if (this.progress.practice?.[stopIndex]?.completed) return;
    const practice = this.buildPractice(this.tour, stopIndex);
    if (!practice) return;
    const actual = path.resolve(absolutePath);
    const first = Math.min(startLine, endLine);
    const last = Math.max(startLine, endLine);
    let matched = false;
    for (const target of practice.task.accepted) {
      if (path.resolve(root, target.path) !== actual) continue;
      const span = parseSpan(target.span);
      if (!span) continue;
      const spanStart = span.start - 1;
      const spanEnd = span.end - 1;
      if (first <= spanEnd && last >= spanStart) {
        matched = true;
        break;
      }
    }
    if (!matched) return;
    this.progress = {
      ...this.progress,
      practice: { ...(this.progress.practice ?? {}), [stopIndex]: { completed: true, verifiedBy: "editor" } },
    };
    this.saveProgress();
    this.postTouring();
  }

  async startOver(): Promise<void> {
    if (this.state.kind !== "touring" || !this.tour) return;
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
    if (!this.tour) return;
    const previous = this.tour;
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
