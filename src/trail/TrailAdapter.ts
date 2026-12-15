import { spawn } from "node:child_process";
import fs from "node:fs";
import { z } from "zod";
import { getLoginPath, loginShell, resolveBinary } from "./shell";
import {
  findGraphFile,
  neighbors,
  parseWiring,
  sha256Stamp,
  type GraphSnapshot,
  type NeighborOptions,
  type SnapshotNeighbor,
} from "./graph";
import { summarizeDetail } from "../panel/states";

export type TrailFailureClass = "trail-missing" | "graph-missing" | "build-failed" | "unsupported-graph-layout";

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

export interface LoadedGraph {
  snapshot: GraphSnapshot;
  graphFile: string;
  graphStamp: string;
}

export interface CallersOptions {
  direction?: "in" | "out";
  depth?: number | "all";
  inPath?: string;
}

const callerSymbolSchema = z
  .object({
    id: z.string(),
    name: z.string(),
    kind: z.string(),
    path: z.string(),
    span: z.string(),
  })
  .passthrough();
const callerHitSchema = z
  .object({
    id: z.string(),
    relation: z.string(),
    depth: z.number().optional(),
    name: z.string(),
    kind: z.string(),
    path: z.string(),
    span: z.string(),
  })
  .passthrough();
const callersResultSchema = z
  .object({
    query: z.string(),
    matches: z.array(z.object({ symbol: callerSymbolSchema, hits: z.array(callerHitSchema) }).passthrough()),
    saved: z.unknown().optional(),
  })
  .passthrough();
export type CallersResult = z.infer<typeof callersResultSchema>;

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
  private graphCache: { file: string; mtimeMs: number; size: number; snapshot: GraphSnapshot } | null = null;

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

  /** Load the graph snapshot and its 16-hex stamp; cached by (file, mtimeMs, size). */
  loadGraph(): LoadedGraph {
    const graphFile = findGraphFile(this.root);
    if (!graphFile) {
      throw new TrailError("graph-missing", "Trail graph not found");
    }
    let stat: fs.Stats;
    try {
      stat = fs.statSync(graphFile);
    } catch {
      throw new TrailError("graph-missing", "Trail graph not found");
    }
    if (
      this.graphCache &&
      this.graphCache.file === graphFile &&
      this.graphCache.mtimeMs === stat.mtimeMs &&
      this.graphCache.size === stat.size
    ) {
      return { snapshot: this.graphCache.snapshot, graphFile, graphStamp: this.graphCache.snapshot.stamp };
    }
    try {
      const bytes = fs.readFileSync(graphFile);
      const stamp = sha256Stamp(bytes);
      const snapshot = parseWiring(bytes, stamp);
      this.graphCache = { file: graphFile, mtimeMs: stat.mtimeMs, size: stat.size, snapshot };
      return { snapshot, graphFile, graphStamp: stamp };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new TrailError("unsupported-graph-layout", "Trail graph file is not readable", detail);
    }
  }

  snapshot(): GraphSnapshot {
    return this.loadGraph().snapshot;
  }

  graphStamp(): string {
    return this.loadGraph().graphStamp;
  }

  neighbors(nodeId: string, options?: NeighborOptions): SnapshotNeighbor[] {
    return neighbors(this.loadGraph().snapshot, nodeId, options);
  }

  async callers(symbol: string, options: CallersOptions = {}): Promise<CallersResult> {
    const args = ["callers", symbol, this.root, "--json", "--no-refresh"];
    if (options.direction) args.push("--direction", options.direction);
    if (options.depth !== undefined) args.push("--depth", String(options.depth));
    if (options.inPath) args.push("--in", options.inPath);
    const result = await this.run(args, 30_000);
    if (result.code !== 0) {
      throw new TrailError(
        "unsupported-graph-layout",
        "trail callers failed",
        summarizeDetail(result.stderr || result.stdout) || `exit code ${result.code ?? "unknown"}`,
      );
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(result.stdout);
    } catch {
      throw new TrailError("unsupported-graph-layout", "trail callers did not return JSON", summarizeDetail(result.stdout));
    }
    const checked = callersResultSchema.safeParse(parsed);
    if (!checked.success) {
      throw new TrailError("unsupported-graph-layout", "trail callers returned an unexpected shape");
    }
    return checked.data;
  }
}

export { loginShell };