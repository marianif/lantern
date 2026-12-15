import type { ActionId, ErrorClass, ErrorState, RecentTourSummary, SettingId, UiState } from "../shared/messages";
import type { FlowProposal, TourProgress } from "../shared/schema";
import { AgentCancelledError, AgentError, type AgentRunner } from "../agent/OpenCodeAdapter";
import { TrailError, type TrailAskResult, type TrailMap, type TrailStatus } from "../trail/TrailAdapter";
import type { GraphSnapshot } from "../trail/graph";
import type { LanternStore } from "../storage/store";
import { GenerationError, generateProposals, generateTour } from "../tours/generate";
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
}

const UNSUPPORTED: ErrorClass = "unsupported-graph-layout";

type LastRequest = { type: "proposals" } | { type: "tour"; flow?: FlowProposal; goal?: string };

export class GuideSession {
  private state: UiState = { kind: "checking" };
  private opSeq = 0;
  private lastRequest: LastRequest | null = null;
  private lastFlows: FlowProposal[] = [];
  private previousState: UiState | null = null;
  private abortController: AbortController | null = null;

  constructor(private readonly options: GuideSessionOptions) {}

  getState(): UiState {
    return this.state;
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
      if (error.failureClass === "opencode-missing") return errorState("opencode-missing");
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

  async start(): Promise<void> {
    await this.check();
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
    this.lastFlows = flows;
    this.setState({ kind: "choosing", flows, recentTours: this.recentTours() });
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

  private async startTour(request: { flow?: FlowProposal; goal?: string }): Promise<void> {
    const agent = this.options.agent;
    const root = this.options.root;
    if (!agent || !root) return;
    const runId = ++this.opSeq;
    const controller = new AbortController();
    this.abortController = controller;
    if (this.state.kind === "choosing" || this.state.kind === "touring") {
      this.previousState = this.state;
    }
    const flow = request.flow;
    const goal = request.goal;
    this.lastRequest = { type: "tour", ...(flow ? { flow } : {}), ...(goal ? { goal } : {}) };
    this.setState({ kind: "generating", flowTitle: flow?.title ?? goal ?? "" });
    try {
      const tour = await generateTour(
        {
          root,
          trail: this.options.trail,
          agent,
          ...(this.options.store ? { store: this.options.store } : {}),
        },
        {
          ...(flow ? { flow } : {}),
          ...(goal ? { goal } : {}),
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
      this.setState({ kind: "touring", tour, currentStop: 0 });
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
    const progress = store?.loadTourProgress(tourId);
    const currentStop = progress ? Math.min(Math.max(0, progress.currentStop), tour.stops.length - 1) : 0;
    this.opSeq++;
    this.abortController = null;
    this.previousState = null;
    this.lastRequest = null;
    store?.setCurrentTourId(tourId);
    this.setState({ kind: "touring", tour, currentStop });
  }

  async selectStop(stopIndex: number): Promise<void> {
    if (this.state.kind !== "touring") return;
    if (!Number.isInteger(stopIndex) || stopIndex < 0 || stopIndex >= this.state.tour.stops.length) return;
    const tour = this.state.tour;
    const store = this.options.store;
    const existing = store?.loadTourProgress(tour.id) ?? this.defaultProgress(this.state.currentStop);
    const visited = Array.from(new Set([...existing.visited, stopIndex])).sort((a, b) => a - b);
    const progress: TourProgress = { ...existing, currentStop: stopIndex, visited };
    store?.saveTourProgress(tour.id, progress);
    this.setState({ kind: "touring", tour, currentStop: stopIndex });
  }

  private defaultProgress(currentStop: number): TourProgress {
    return { currentStop, visited: [], answers: {} };
  }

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
        await this.startTour(request.flow ? { flow: request.flow } : { goal: request.goal as string });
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
    // regenerate-tour / ignore belong to the M4 stale banner.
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