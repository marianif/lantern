import type { ActionId, ErrorClass, ErrorState, SettingId, UiState } from "../shared/messages";
import { TrailError, type TrailStatus } from "../trail/TrailAdapter";
import { errorState, summarizeDetail } from "./states";

export interface TrailPort {
  status(): Promise<TrailStatus>;
  build(): Promise<void>;
}

export interface GuideSessionOptions {
  root: string | null;
  trail: TrailPort;
  post: (state: UiState) => void;
  openSettings: (setting: SettingId) => void;
}

const UNSUPPORTED: ErrorClass = "unsupported-graph-layout";

export class GuideSession {
  private state: UiState = { kind: "checking" };
  private opSeq = 0;

  constructor(private readonly options: GuideSessionOptions) {}

  getState(): UiState {
    return this.state;
  }

  private setState(state: UiState): void {
    this.state = state;
    this.options.post(state);
  }

  private toErrorState(error: unknown): ErrorState {
    if (error instanceof TrailError) {
      const detail = error.detail ? summarizeDetail(error.detail) : undefined;
      if (error.failureClass === "trail-missing") return errorState("trail-missing");
      if (error.failureClass === "graph-missing") return errorState("graph-missing");
      if (error.failureClass === "build-failed") return errorState("build-failed", detail);
      return errorState(UNSUPPORTED, detail);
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
      } else {
        this.setState({ kind: "proposing" });
      }
    } catch (error) {
      if (runId !== this.opSeq) return;
      this.setState(this.toErrorState(error));
    }
  }

  async handleAction(action: ActionId, setting?: SettingId): Promise<void> {
    if (action === "open-settings") {
      this.options.openSettings(setting ?? "lantern.trailPath");
      return;
    }
    if (action === "build") {
      await this.build();
      return;
    }
    if (action === "retry") {
      await this.check();
      return;
    }
    // Other actions belong to later increments; ignored in the M1 shell.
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