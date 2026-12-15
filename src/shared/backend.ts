import { formatGuideModel } from "./model";

export const AGENT_BACKENDS = ["opencode", "codex"] as const;
export type AgentBackendId = (typeof AGENT_BACKENDS)[number];

export const AGENT_BACKEND_LABELS: Record<AgentBackendId, string> = {
  opencode: "OpenCode",
  codex: "Codex",
};

export const AGENT_BACKEND_SETTINGS: Record<
  AgentBackendId,
  { binary: "lantern.opencodePath" | "lantern.codexPath"; model: "lantern.opencodeModel" | "lantern.codexModel" }
> = {
  opencode: { binary: "lantern.opencodePath", model: "lantern.opencodeModel" },
  codex: { binary: "lantern.codexPath", model: "lantern.codexModel" },
};

export function isAgentBackendId(value: unknown): value is AgentBackendId {
  return typeof value === "string" && (AGENT_BACKENDS as readonly string[]).includes(value);
}

export function normalizeAgentBackend(value: string | null | undefined): AgentBackendId {
  return isAgentBackendId(value) ? value : "opencode";
}

/** Header label: `Codex · default model` or `OpenCode · opencode-go · deepseek-v4.1-flash`. */
export function formatGuideEngine(backend: AgentBackendId, modelId: string | null | undefined): string {
  return `${AGENT_BACKEND_LABELS[backend]} · ${formatGuideModel(modelId)}`;
}
