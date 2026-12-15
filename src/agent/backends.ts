import {
  AGENT_BACKENDS,
  AGENT_BACKEND_SETTINGS,
  normalizeAgentBackend,
  type AgentBackendId,
} from "../shared/backend";
import { CodexAdapter } from "./CodexAdapter";
import { OpenCodeAdapter } from "./OpenCodeAdapter";
import { listOpenCodeModels, type ModelChoice } from "./models";
import type { AgentEvent, AgentRunRequest, AgentRunner } from "./agent";

export interface BackendCapabilities {
  sessions: boolean;
  tools: boolean;
  modelCatalog: boolean;
}

export interface BackendRunnerOptions {
  root: string;
  getBinarySetting: () => string;
  getModelSetting: () => string;
  getLoginPath?: () => Promise<string>;
  log?: (line: string) => void;
}

export interface BackendModelsOptions {
  root?: string;
  getBinarySetting: () => string;
  getLoginPath?: () => Promise<string>;
}

export interface AgentBackend {
  id: AgentBackendId;
  label: string;
  binarySetting: string;
  modelSetting: string;
  defaultBinary: string;
  modelPlaceholder: string;
  capabilities: BackendCapabilities;
  createRunner(options: BackendRunnerOptions): AgentRunner;
  listModels?(options: BackendModelsOptions): Promise<ModelChoice[]>;
}

export const AGENT_BACKEND_REGISTRY: Record<AgentBackendId, AgentBackend> = {
  opencode: {
    id: "opencode",
    label: "OpenCode",
    binarySetting: AGENT_BACKEND_SETTINGS.opencode.binary,
    modelSetting: AGENT_BACKEND_SETTINGS.opencode.model,
    defaultBinary: "opencode",
    modelPlaceholder: "e.g. opencode-go/deepseek-v4.1-flash",
    capabilities: { sessions: true, tools: true, modelCatalog: true },
    createRunner: (options) =>
      new OpenCodeAdapter({
        root: options.root,
        getOpenCodeSetting: options.getBinarySetting,
        getModelSetting: options.getModelSetting,
        ...(options.getLoginPath ? { getLoginPath: options.getLoginPath } : {}),
        ...(options.log ? { log: options.log } : {}),
      }),
    listModels: (options) =>
      listOpenCodeModels({
        ...(options.root ? { root: options.root } : {}),
        getOpenCodeSetting: options.getBinarySetting,
        ...(options.getLoginPath ? { getLoginPath: options.getLoginPath } : {}),
      }),
  },
  codex: {
    id: "codex",
    label: "Codex",
    binarySetting: AGENT_BACKEND_SETTINGS.codex.binary,
    modelSetting: AGENT_BACKEND_SETTINGS.codex.model,
    defaultBinary: "codex",
    modelPlaceholder: "Codex model id",
    capabilities: { sessions: true, tools: true, modelCatalog: false },
    createRunner: (options) =>
      new CodexAdapter({
        root: options.root,
        getCodexSetting: options.getBinarySetting,
        getModelSetting: options.getModelSetting,
        ...(options.getLoginPath ? { getLoginPath: options.getLoginPath } : {}),
        ...(options.log ? { log: options.log } : {}),
      }),
  },
};

export const AGENT_BACKEND_DESCRIPTORS: AgentBackend[] = AGENT_BACKENDS.map(
  (id) => AGENT_BACKEND_REGISTRY[id],
);

export function getAgentBackend(id: string | null | undefined): AgentBackend {
  return AGENT_BACKEND_REGISTRY[normalizeAgentBackend(id)];
}

export interface ConfiguredRunnerOptions {
  root: string;
  getBackendId: () => string | undefined;
  getSetting: (setting: string) => string;
  getLoginPath?: () => Promise<string>;
  log?: (line: string) => void;
}

/** Runner that picks the backend from settings on every call and caches one adapter per backend id. */
export class ConfiguredAgentRunner implements AgentRunner {
  private readonly runners = new Map<AgentBackendId, AgentRunner>();

  constructor(private readonly options: ConfiguredRunnerOptions) {}

  private runnerFor(backend: AgentBackend): AgentRunner {
    let runner = this.runners.get(backend.id);
    if (!runner) {
      runner = backend.createRunner({
        root: this.options.root,
        getBinarySetting: () => this.options.getSetting(backend.binarySetting),
        getModelSetting: () => this.options.getSetting(backend.modelSetting),
        ...(this.options.getLoginPath ? { getLoginPath: this.options.getLoginPath } : {}),
        ...(this.options.log ? { log: this.options.log } : {}),
      });
      this.runners.set(backend.id, runner);
    }
    return runner;
  }

  run(req: AgentRunRequest): AsyncIterable<AgentEvent> {
    return this.runnerFor(getAgentBackend(this.options.getBackendId())).run(req);
  }
}
