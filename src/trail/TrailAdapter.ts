import { spawn } from "node:child_process";
import { getLoginPath, loginShell, resolveBinary } from "./shell";
import { summarizeDetail } from "../panel/states";

export type TrailFailureClass = "trail-missing" | "build-failed" | "unsupported-graph-layout";

export class TrailError extends Error {
  constructor(
    readonly failureClass: TrailFailureClass,
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = "TrailError";
  }
}

export interface TrailStatus {
  codeMap: { nodes: number; inSync: boolean } | null;
  learnings?: unknown;
  workspace?: unknown;
  week?: { savedTokens?: number };
}

export interface TrailAdapterOptions {
  root: string;
  getTrailSetting: () => string;
  getLoginPath?: () => Promise<string>;
  log?: (line: string) => void;
}

interface ProcessResult {
  code: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
}

export class TrailAdapter {
  private readonly root: string;
  private readonly getTrailSetting: () => string;
  private readonly getPath: () => Promise<string>;
  private readonly log: (line: string) => void;

  constructor(options: TrailAdapterOptions) {
    this.root = options.root;
    this.getTrailSetting = options.getTrailSetting;
    this.getPath = options.getLoginPath ?? getLoginPath;
    this.log = options.log ?? (() => {});
  }

  private async resolve(): Promise<{ binary: string; pathValue: string }> {
    const pathValue = await this.getPath();
    const binary = resolveBinary(this.getTrailSetting(), pathValue);
    if (!binary) {
      throw new TrailError("trail-missing", "Trail binary not found");
    }
    return { binary, pathValue };
  }

  private run(args: string[], timeoutMs?: number): Promise<ProcessResult> {
    return this.resolve().then(({ binary, pathValue }) => {
      this.log(`$ trail ${args.join(" ")}`);
      return new Promise<ProcessResult>((resolve, reject) => {
        const child = spawn(binary, args, {
          cwd: this.root,
          env: { ...process.env, PATH: pathValue },
          stdio: ["ignore", "pipe", "pipe"],
        });
        let stdout = "";
        let stderr = "";
        let settled = false;
        const timer = timeoutMs
          ? setTimeout(() => {
              if (settled) return;
              stderr += "\nTimed out waiting for Trail.";
              child.kill("SIGTERM");
              setTimeout(() => child.kill("SIGKILL"), 1500);
            }, timeoutMs)
          : null;
        child.stdout.on("data", (chunk: Buffer) => {
          const text = chunk.toString();
          stdout += text;
          for (const line of text.split(/\r?\n/)) {
            if (line.trim()) this.log(`  ${line}`);
          }
        });
        child.stderr.on("data", (chunk: Buffer) => {
          const text = chunk.toString();
          stderr += text;
          for (const line of text.split(/\r?\n/)) {
            if (line.trim()) this.log(`  ${line}`);
          }
        });
        child.on("error", (error) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            reject(new TrailError("trail-missing", "Trail binary not found"));
          } else {
            reject(error);
          }
        });
        child.on("close", (code, signal) => {
          if (settled) return;
          settled = true;
          if (timer) clearTimeout(timer);
          resolve({ code, signal, stdout, stderr });
        });
      });
    });
  }

  async status(): Promise<TrailStatus> {
    const result = await this.run(["status", this.root, "--json"], 30_000);
    if (result.code !== 0) {
      throw new TrailError(
        "unsupported-graph-layout",
        "trail status failed",
        summarizeDetail(result.stderr || result.stdout) || `exit code ${result.code ?? "unknown"}`,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.stdout);
    } catch {
      throw new TrailError("unsupported-graph-layout", "trail status did not return JSON", summarizeDetail(result.stdout));
    }
    if (!parsed || typeof parsed !== "object" || !("codeMap" in parsed)) {
      throw new TrailError("unsupported-graph-layout", "trail status JSON has no codeMap field");
    }
    return parsed as TrailStatus;
  }

  async build(): Promise<void> {
    const result = await this.run(["build", this.root], 15 * 60_000);
    if (result.code !== 0) {
      const detail = summarizeDetail(result.stderr || result.stdout) || `exit code ${result.code ?? "unknown"}`;
      throw new TrailError("build-failed", "trail build failed", detail);
    }
  }
}

export { loginShell };