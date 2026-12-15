import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { getLoginPath, resolveBinary } from "../trail/shell";
import { summarizeDetail } from "../panel/states";
import { ASK_TIMEOUT_MS } from "./config";
import { AgentError, AgentCancelledError, type AgentEvent, type AgentRunRequest, type AgentRunner } from "./agent";

export interface CodexAdapterOptions {
  root: string;
  getCodexSetting: () => string;
  getModelSetting?: () => string;
  getLoginPath?: () => Promise<string>;
  log?: (line: string) => void;
}

const TOOL_ITEM_TYPES = new Set(["command_execution", "file_change", "mcp_tool_call", "web_search", "todo_list"]);

/**
 * Codex CLI backend: `codex exec --json` (or `codex exec resume <id> --json`).
 * The prompt goes on stdin (`-`), the working root is the repo, and fresh runs
 * use a read-only sandbox so the agent can inspect the repo but never write to it.
 */
export class CodexAdapter implements AgentRunner {
  private readonly root: string;
  private readonly getCodexSetting: () => string;
  private readonly getModelSetting: () => string;
  private readonly getPath: () => Promise<string>;
  private readonly log: (line: string) => void;

  constructor(options: CodexAdapterOptions) {
    this.root = options.root;
    this.getCodexSetting = options.getCodexSetting;
    this.getModelSetting = options.getModelSetting ?? (() => "");
    this.getPath = options.getLoginPath ?? getLoginPath;
    this.log = options.log ?? (() => {});
  }

  buildArgs(sessionId?: string): string[] {
    const model = this.getModelSetting().trim();
    if (sessionId) {
      const args = ["exec", "resume", "--json", "--skip-git-repo-check"];
      if (model) args.push("--model", model);
      args.push(sessionId, "-");
      return args;
    }
    const args = ["exec", "--json", "--skip-git-repo-check", "--sandbox", "read-only"];
    if (model) args.push("--model", model);
    args.push("-");
    return args;
  }

  async *run(req: AgentRunRequest): AsyncGenerator<AgentEvent, void, void> {
    if (req.signal.aborted) throw new AgentCancelledError();
    const pathValue = await this.getPath();
    if (req.signal.aborted) throw new AgentCancelledError();
    const binary = resolveBinary(this.getCodexSetting(), pathValue);
    if (!binary) throw new AgentError("agent-missing", "Codex binary not found", undefined, "codex");

    const args = this.buildArgs(req.sessionId);
    this.log(`$ codex ${args.join(" ")}`);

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
    let sessionID = "";
    let lastErrorMessage = "";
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
        this.log(`  [codex] ignored non-JSON line: ${trimmed.slice(0, 120)}`);
        return;
      }
      const type = typeof raw.type === "string" ? raw.type : "";
      if (type === "thread.started") {
        sessionID = typeof raw.thread_id === "string" ? raw.thread_id : "";
        push({ type: "step_start", sessionID });
        return;
      }
      if (type === "item.completed" || type === "item.started") {
        const item = (raw.item && typeof raw.item === "object" ? raw.item : {}) as Record<string, unknown>;
        const itemType = typeof item.type === "string" ? item.type : "";
        if (itemType === "agent_message") {
          if (type === "item.completed") {
            const text = typeof item.text === "string" ? item.text : "";
            if (text) push({ type: "text", sessionID, text });
          }
          return;
        }
        if (itemType === "error") {
          const message = typeof item.message === "string" ? item.message : "";
          if (message) {
            lastErrorMessage = message;
            this.log(`  [codex] ${message}`);
          }
          return;
        }
        if (type === "item.completed" && TOOL_ITEM_TYPES.has(itemType)) {
          push({ type: "tool_use", sessionID, tool: itemType, status: "completed" });
        }
        return;
      }
      if (type === "turn.completed") {
        const usage = raw.usage && typeof raw.usage === "object" && !Array.isArray(raw.usage) ? raw.usage : undefined;
        push({ type: "step_finish", sessionID, ...(usage ? { tokens: usage } : {}) });
        return;
      }
      if (type === "turn.failed") {
        const error = (raw.error && typeof raw.error === "object" ? raw.error : {}) as Record<string, unknown>;
        const message = typeof error.message === "string" ? error.message : "Codex turn failed";
        lastErrorMessage = message;
        push({ type: "error", sessionID, error: { type: "turn.failed", message } });
        return;
      }
      if (type === "error") {
        // Codex emits transient reconnect/transport errors while it retries; keep the last one for diagnostics.
        const message = typeof raw.message === "string" ? raw.message : "";
        if (message) {
          lastErrorMessage = message;
          this.log(`  [codex] ${message}`);
        }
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
            throw new AgentError("agent-error", event.error.message, event.error.type, "codex");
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
          throw new AgentError("agent-missing", "Codex binary not found", undefined, "codex");
        }
        throw new AgentError("agent-error", spawnFailure.message, undefined, "codex");
      }
      if (aborted || req.signal.aborted) throw new AgentCancelledError();
      if (timedOut) {
        throw new AgentError("agent-timeout", "Codex timed out", summarizeDetail(stderr) || undefined, "codex");
      }
      if (exitCode !== 0) {
        throw new AgentError(
          "agent-error",
          `Codex exited with code ${exitCode ?? "unknown"}`,
          summarizeDetail(stderr) || summarizeDetail(lastErrorMessage) || undefined,
          "codex",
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
