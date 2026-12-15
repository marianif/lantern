import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { getLoginPath, resolveBinary } from "../trail/shell";
import { summarizeDetail } from "../panel/states";
import { ASK_TIMEOUT_MS } from "./config";
import { AgentError, AgentCancelledError, type AgentEvent, type AgentRunRequest, type AgentRunner } from "./agent";

export interface OpenCodeAdapterOptions {
  root: string;
  getOpenCodeSetting: () => string;
  getModelSetting?: () => string;
  getLoginPath?: () => Promise<string>;
  log?: (line: string) => void;
}

export class OpenCodeAdapter implements AgentRunner {
  private readonly root: string;
  private readonly getOpenCodeSetting: () => string;
  private readonly getModelSetting: () => string;
  private readonly getPath: () => Promise<string>;
  private readonly log: (line: string) => void;

  constructor(options: OpenCodeAdapterOptions) {
    this.root = options.root;
    this.getOpenCodeSetting = options.getOpenCodeSetting;
    this.getModelSetting = options.getModelSetting ?? (() => "");
    this.getPath = options.getLoginPath ?? getLoginPath;
    this.log = options.log ?? (() => {});
  }

  async *run(req: AgentRunRequest): AsyncGenerator<AgentEvent, void, void> {
    if (req.signal.aborted) throw new AgentCancelledError();
    const pathValue = await this.getPath();
    if (req.signal.aborted) throw new AgentCancelledError();
    const binary = resolveBinary(this.getOpenCodeSetting(), pathValue);
    if (!binary) throw new AgentError("agent-missing", "OpenCode binary not found", undefined, "opencode");

    const args = ["run", "--format", "json", "--title", req.title ?? "Lantern"];
    if (req.sessionId) args.push("--session", req.sessionId);
    const model = this.getModelSetting().trim();
    if (model) args.push("--model", model);
    this.log(`$ opencode ${args.join(" ")}`);

    const child: ChildProcessWithoutNullStreams = spawn(binary, args, {
      cwd: this.root,
      env: { ...process.env, PATH: pathValue },
      stdio: ["pipe", "pipe", "pipe"],
    });

    const queue: AgentEvent[] = [];
    let wake: (() => void) | null = null;
    let finished = false;
    let timedOut = false;
    let aborted = false;
    let stderr = "";
    let buffer = "";
    const spawnErrors: Error[] = [];
    let exitCode: number | null = null;

    const notify = () => {
      if (wake) {
        const resolve = wake;
        wake = null;
        resolve();
      }
    };
    const push = (event: AgentEvent) => {
      queue.push(event);
      notify();
    };

    const handleLine = (line: string) => {
      const trimmed = line.trim();
      if (!trimmed) return;
      let raw: Record<string, unknown>;
      try {
        const parsed: unknown = JSON.parse(trimmed);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return;
        raw = parsed as Record<string, unknown>;
      } catch {
        this.log(`  [opencode] ignored non-JSON line: ${trimmed.slice(0, 120)}`);
        return;
      }
      const type = typeof raw.type === "string" ? raw.type : "";
      if (!type) return;
      const part = (raw.part && typeof raw.part === "object" ? raw.part : {}) as Record<string, unknown>;
      const sessionID =
        typeof raw.sessionID === "string" ? raw.sessionID : typeof part.sessionID === "string" ? part.sessionID : "";
      if (type === "step_start") {
        push({ type: "step_start", sessionID });
      } else if (type === "text") {
        push({ type: "text", sessionID, text: typeof part.text === "string" ? part.text : "" });
      } else if (type === "tool_use") {
        const state = (part.state && typeof part.state === "object" ? part.state : {}) as Record<string, unknown>;
        push({
          type: "tool_use",
          sessionID,
          tool: String(part.tool ?? ""),
          status: String(state.status ?? "unknown"),
        });
      } else if (type === "step_finish") {
        push({
          type: "step_finish",
          sessionID,
          ...(part.tokens !== undefined ? { tokens: part.tokens } : {}),
          ...(typeof part.cost === "number" ? { cost: part.cost } : {}),
        });
      } else if (type === "error") {
        const error = (raw.error && typeof raw.error === "object" ? raw.error : {}) as Record<string, unknown>;
        push({
          type: "error",
          sessionID,
          error: {
            type: String(error.type ?? "error"),
            message: String(error.message ?? "OpenCode error"),
            ...(typeof error.status === "number" ? { status: error.status } : {}),
          },
        });
      }
    };

    child.stdout.on("data", (chunk: Buffer) => {
      buffer += chunk.toString();
      let newline = buffer.indexOf("\n");
      while (newline >= 0) {
        handleLine(buffer.slice(0, newline));
        buffer = buffer.slice(newline + 1);
        newline = buffer.indexOf("\n");
      }
    });
    child.stdout.on("end", () => {
      if (buffer.trim()) handleLine(buffer);
      buffer = "";
    });
    child.stderr.on("data", (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      for (const line of text.split(/\r?\n/)) {
        if (line.trim()) this.log(`  ${line.trim()}`);
      }
    });
    child.stdin.on("error", () => {
      // ignore EPIPE when the child exits before reading the prompt
    });
    child.on("error", (error) => {
      spawnErrors.push(error);
      finished = true;
      notify();
    });
    child.on("close", (code) => {
      exitCode = code;
      finished = true;
      notify();
    });

    let hardKill: NodeJS.Timeout | null = null;
    const killChild = () => {
      if (finished) return;
      child.kill("SIGTERM");
      hardKill = setTimeout(() => {
        if (!finished) child.kill("SIGKILL");
      }, 1500);
      hardKill.unref?.();
    };
    const onAbort = () => {
      aborted = true;
      killChild();
    };
    req.signal.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => {
      timedOut = true;
      killChild();
    }, req.timeoutMs ?? ASK_TIMEOUT_MS);

    try {
      try {
        child.stdin.write(req.prompt);
        child.stdin.end();
      } catch {
        // spawn error will be reported by the child 'error' event
      }
      while (!finished || queue.length > 0) {
        while (queue.length > 0) {
          const event = queue.shift() as AgentEvent;
          yield event;
          if (event.type === "error") {
            throw new AgentError("agent-error", event.error.message, event.error.type);
          }
        }
        if (finished) break;
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      const spawnFailure = spawnErrors[0];
      if (spawnFailure) {
        if ((spawnFailure as NodeJS.ErrnoException).code === "ENOENT") {
          throw new AgentError("agent-missing", "OpenCode binary not found", undefined, "opencode");
        }
        throw new AgentError("agent-error", spawnFailure.message);
      }
      if (aborted || req.signal.aborted) throw new AgentCancelledError();
      if (timedOut) {
        throw new AgentError("agent-timeout", "OpenCode timed out", summarizeDetail(stderr) || undefined);
      }
      if (exitCode !== 0) {
        throw new AgentError(
          "agent-error",
          `OpenCode exited with code ${exitCode ?? "unknown"}`,
          summarizeDetail(stderr) || undefined,
        );
      }
    } finally {
      clearTimeout(timer);
      if (hardKill) clearTimeout(hardKill);
      req.signal.removeEventListener("abort", onAbort);
      if (!finished) child.kill("SIGTERM");
    }
  }
}