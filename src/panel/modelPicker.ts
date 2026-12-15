import * as vscode from "vscode";
import { AGENT_BACKEND_DESCRIPTORS, getAgentBackend, type AgentBackend } from "../agent/backends";
import { modelPickItems, type ModelChoice } from "../agent/models";
import { normalizeAgentBackend, type AgentBackendId } from "../shared/backend";

export interface GuidePickerOptions {
  root: string | null;
  log: (line: string) => void;
}

interface ModelQuickPickItem extends vscode.QuickPickItem {
  modelId?: string;
}

interface BackendQuickPickItem extends vscode.QuickPickItem {
  backendId: AgentBackendId;
}

function lanternConfig(): vscode.WorkspaceConfiguration {
  return vscode.workspace.getConfiguration("lantern");
}

/** `WorkspaceConfiguration.get/update` take the key relative to the `lantern` section. */
function configKey(setting: string): string {
  return setting.startsWith("lantern.") ? setting.slice("lantern.".length) : setting;
}

async function applyGlobalSetting(setting: string, value: string, log: (line: string) => void): Promise<void> {
  const key = configKey(setting);
  const config = lanternConfig();
  await config.update(key, value, vscode.ConfigurationTarget.Global);
  const effective = lanternConfig().get<string>(key, "").trim();
  log(`[picker] ${setting} = ${value || "(empty)"}; effective ${effective || "(empty)"}`);
  if (effective !== value) {
    void vscode.window.showWarningMessage(`This workspace overrides ${setting} in its settings.`);
  }
}

export async function selectGuideBackend(options: GuidePickerOptions): Promise<void> {
  const config = lanternConfig();
  const current = normalizeAgentBackend(config.get<string>("backend", "opencode"));
  const items: BackendQuickPickItem[] = AGENT_BACKEND_DESCRIPTORS.map((backend) => ({
    label: backend.label,
    ...(backend.id === current ? { description: "Current" } : {}),
    backendId: backend.id,
  }));
  const picked = await vscode.window.showQuickPick(items, { placeHolder: "Select the guide backend" });
  if (!picked) return;
  await applyGlobalSetting("backend", picked.backendId, options.log);
}

async function askForModelId(backend: AgentBackend, currentModel: string, listFailed: boolean): Promise<string | undefined> {
  const prompt = listFailed
    ? `Could not list ${backend.label} models. Enter a model id${backend.id === "opencode" ? " (provider/model)" : ""}, or leave empty for the default.`
    : `Enter a model id for ${backend.label}, or leave empty for its default.`;
  return vscode.window.showInputBox({
    prompt,
    value: currentModel,
    placeHolder: backend.modelPlaceholder,
  });
}

export async function selectGuideModel(options: GuidePickerOptions): Promise<void> {
  const config = lanternConfig();
  const backend = getAgentBackend(config.get<string>("backend", "opencode"));
  const currentModel = config.get<string>(configKey(backend.modelSetting), "").trim();
  let selected: string;

  if (backend.capabilities.modelCatalog && backend.listModels) {
    let models: ModelChoice[];
    try {
      const binary = config.get<string>(configKey(backend.binarySetting), backend.defaultBinary);
      const listModels = backend.listModels.bind(backend);
      models = await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Window, title: `Loading ${backend.label} models…` },
        () =>
          listModels({
            ...(options.root ? { root: options.root } : {}),
            getBinarySetting: () => binary,
          }),
      );
    } catch (error) {
      options.log(
        `[picker] could not list ${backend.label} models: ${error instanceof Error ? error.message : String(error)}`,
      );
      const typed = await askForModelId(backend, currentModel, true);
      if (typed === undefined) return;
      await applyGlobalSetting(backend.modelSetting, typed.trim(), options.log);
      return;
    }
    if (models.length === 0) {
      options.log(`[picker] ${backend.label} models returned no models`);
      const typed = await askForModelId(backend, currentModel, true);
      if (typed === undefined) return;
      await applyGlobalSetting(backend.modelSetting, typed.trim(), options.log);
      return;
    }
    const items: ModelQuickPickItem[] = modelPickItems(models, currentModel).map((item) =>
      item.kind === "separator"
        ? { label: item.label, kind: vscode.QuickPickItemKind.Separator }
        : {
            label: item.label,
            ...(item.description ? { description: item.description } : {}),
            modelId: item.modelId ?? "",
          },
    );
    const picked = await vscode.window.showQuickPick(items, {
      placeHolder: "Select the guide model",
      matchOnDescription: true,
    });
    if (!picked || picked.kind === vscode.QuickPickItemKind.Separator || picked.modelId === undefined) return;
    selected = picked.modelId;
  } else {
    const typed = await askForModelId(backend, currentModel, false);
    if (typed === undefined) return;
    selected = typed.trim();
  }
  await applyGlobalSetting(backend.modelSetting, selected, options.log);
}
