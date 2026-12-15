import { spawn } from "node:child_process";
import { getLoginPath, resolveBinary } from "../trail/shell";
import { AgentError } from "./agent";

export interface ModelChoice {
  id: string;
  provider: string;
  name: string;
  variant?: string;
}

/** Parse `opencode models` output: one `provider/model[#variant]` id per line. */
export function parseOpenCodeModels(stdout: string): ModelChoice[] {
  const seen = new Set<string>();
  const choices: ModelChoice[] = [];
  for (const raw of stdout.split(/\r?\n/)) {
    const id = raw.trim();
    if (!id || /\s/.test(id)) continue;
    const slash = id.indexOf("/");
    if (slash <= 0 || slash === id.length - 1) continue;
    const provider = id.slice(0, slash);
    const rest = id.slice(slash + 1);
    const hash = rest.indexOf("#");
    const name = hash >= 0 ? rest.slice(0, hash) : rest;
    const variant = hash >= 0 && hash < rest.length - 1 ? rest.slice(hash + 1) : undefined;
    if (!name || seen.has(id)) continue;
    seen.add(id);
    choices.push({ id, provider, name, ...(variant ? { variant } : {}) });
  }
  return choices.sort((a, b) => a.provider.localeCompare(b.provider) || a.id.localeCompare(b.id));
}

export interface ListModelsOptions {
  root?: string;
  getOpenCodeSetting: () => string;
  getLoginPath?: () => Promise<string>;
  timeoutMs?: number;
  useCache?: boolean;
}

const MODEL_CACHE_TTL_MS = 60_000;
let modelCache: { key: string; expiresAt: number; models: ModelChoice[] } | null = null;

/** Test-only: drop the cached model catalog. */
export function clearModelCatalogCache(): void {
  modelCache = null;
}

export async function listOpenCodeModels(options: ListModelsOptions): Promise<ModelChoice[]> {
  const key = `${options.getOpenCodeSetting()}|${options.root ?? ""}`;
  if (options.useCache !== false && modelCache && modelCache.key === key && modelCache.expiresAt > Date.now()) {
    return modelCache.models;
  }
  const getPath = options.getLoginPath ?? getLoginPath;
  const pathValue = await getPath();
  const binary = resolveBinary(options.getOpenCodeSetting(), pathValue);
  if (!binary) throw new AgentError("agent-missing", "OpenCode binary not found", undefined, "opencode");
  const models = await new Promise<ModelChoice[]>((resolve, reject) => {
    const child = spawn(binary, ["models"], {
      ...(options.root ? { cwd: options.root } : {}),
      env: { ...process.env, PATH: pathValue },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    let timer: NodeJS.Timeout | undefined;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      fn();
    };
    timer = setTimeout(
      () => {
        child.kill("SIGTERM");
        finish(() =>
          reject(new AgentError("agent-timeout", "opencode models timed out", stderr.trim() || undefined)),
        );
      },
      options.timeoutMs ?? 20_000,
    );
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on("error", (error) => {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        finish(() => reject(new AgentError("agent-missing", "OpenCode binary not found", undefined, "opencode")));
      } else {
        finish(() => reject(new AgentError("agent-error", error.message)));
      }
    });
    child.on("close", (code) => {
      if (code === 0) {
        finish(() => resolve(parseOpenCodeModels(stdout)));
      } else {
        finish(() =>
          reject(
            new AgentError(
              "agent-error",
              `opencode models exited with code ${code ?? "unknown"}`,
              stderr.trim() || undefined,
            ),
          ),
        );
      }
    });
  });
  if (options.useCache !== false) {
    modelCache = { key, expiresAt: Date.now() + MODEL_CACHE_TTL_MS, models };
  }
  return models;
}

export type ModelPickKind = "item" | "separator";

export interface ModelPickItem {
  kind: ModelPickKind;
  label: string;
  description?: string;
  modelId?: string;
}

/** QuickPick model: default item, then one group per provider with the current model marked. */
export function modelPickItems(models: ModelChoice[], currentModel: string): ModelPickItem[] {
  const current = currentModel.trim();
  const items: ModelPickItem[] = [
    {
      kind: "item",
      label: "Use the default model",
      description:
        current === "" ? "Current · OpenCode's configured default" : "OpenCode's configured default",
      modelId: "",
    },
  ];
  const knownCurrent = current !== "" && models.some((model) => model.id === current);
  if (current !== "" && !knownCurrent) {
    items.push({ kind: "item", label: current, description: "Current", modelId: current });
  }
  const byProvider = new Map<string, ModelChoice[]>();
  for (const model of models) {
    const list = byProvider.get(model.provider) ?? [];
    list.push(model);
    byProvider.set(model.provider, list);
  }
  for (const provider of Array.from(byProvider.keys()).sort()) {
    items.push({ kind: "separator", label: provider });
    const group = (byProvider.get(provider) ?? []).sort((a, b) => a.id.localeCompare(b.id));
    for (const model of group) {
      const label = model.variant ? `${model.name} (${model.variant})` : model.name;
      items.push({
        kind: "item",
        label,
        ...(model.id === current ? { description: "Current" } : {}),
        modelId: model.id,
      });
    }
  }
  return items;
}
