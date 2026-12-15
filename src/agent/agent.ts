import type { AgentBackendId } from "../shared/backend";

export type AgentEvent =
  | { type: "step_start"; sessionID: string }
  | { type: "text"; sessionID: string; text: string }
  | { type: "tool_use"; sessionID: string; tool: string; status: string }
  | { type: "step_finish"; sessionID: string; tokens?: unknown; cost?: number }
  | { type: "error"; sessionID: string; error: { type: string; message: string; status?: number } };

export interface AgentRunRequest {
  prompt: string;
  sessionId?: string;
  title?: string;
  signal: AbortSignal;
  timeoutMs?: number;
}

export interface AgentRunner {
  run(req: AgentRunRequest): AsyncIterable<AgentEvent>;
}

export type AgentFailureClass = "agent-missing" | "agent-timeout" | "agent-error";

export class AgentError extends Error {
  constructor(
    readonly failureClass: AgentFailureClass,
    message: string,
    readonly detail?: string,
    readonly backend?: AgentBackendId,
  ) {
    super(message);
    this.name = "AgentError";
  }
}

export class AgentCancelledError extends Error {
  constructor() {
    super("Agent run cancelled");
    this.name = "AgentCancelledError";
  }
}

export interface CollectedAgentRun {
  text: string;
  sessionId?: string;
  events: AgentEvent[];
}

/** Consume a run collecting concatenated text, the session id and all events. */
export async function collectRun(agent: AgentRunner, req: AgentRunRequest): Promise<CollectedAgentRun> {
  let text = "";
  let sessionId: string | undefined;
  const events: AgentEvent[] = [];
  for await (const event of agent.run(req)) {
    events.push(event);
    if (event.sessionID) sessionId = event.sessionID;
    if (event.type === "text") text += event.text;
  }
  return { text, ...(sessionId !== undefined ? { sessionId } : {}), events };
}
