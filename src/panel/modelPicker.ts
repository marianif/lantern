import * as vscode from "vscode";
import { listOpenCodeModels, modelPickItems, type ModelChoice } from "../agent/models";

export interface SelectGuideModelOptions {
  root: string | null;
  log: (line: string) => void;
}

interface ModelQuickPickItem extends vscode.QuickPickItem {
  modelId?: string;
}

async function applySelection(modelId: string, log: (line: string) => void): Promise<void> {
  const config = vscode.workspace.getConfiguration("lantern");
  await config.update("opencodeModel", modelId, vscode.ConfigurationTarget.Global);
  const effective = vscode.workspace.getConfiguration("lantern").get<string>("opencodeModel", "").trim();
  log(`[model-picker] selected ${modelId || "(default)"}; effective ${effective || "(default)"}`);
  if (effective !== modelId) {
    void vscode.window.showWarningMessage("This workspace overrides lantern.opencodeModel in its settings.");
  }
}

async function askForModelId(currentModel: string): Promise<string | undefined> {
  return vscode.window.showInputBox({
    prompt: "Could not list OpenCode models. Enter a model id (provider/model), or leave empty for the default.",
    value: currentModel,
    placeHolder: "e.g. opencode-go/deepseek-v4.1-flash",
  });
}

export async function selectGuideModel(options: SelectGuideModelOptions): Promise<void> {
  const config = vscode.workspace.getConfiguration("lantern");
  const currentModel = config.get<string>("opencodeModel", "").trim();
  const opencodePath = config.get<string>("opencodePath", "opencode");
  let models: ModelChoice[];
  try {
    models = await vscode.window.withProgress(
      { location: vscode.ProgressLocation.Window, title: "Loading OpenCode models…" },
      () =>
        listOpenCodeModels({
          ...(options.root ? { root: options.root } : {}),
          getOpenCodeSetting: () => opencodePath,
        }),
    );
  } catch (error) {
    options.log(`[model-picker] could not list models: ${error instanceof Error ? error.message : String(error)}`);
    const typed = await askForModelId(currentModel);
    if (typed === undefined) return;
    await applySelection(typed.trim(), options.log);
    return;
  }
  if (models.length === 0) {
    options.log("[model-picker] opencode models returned no models");
    const typed = await askForModelId(currentModel);
    if (typed === undefined) return;
    await applySelection(typed.trim(), options.log);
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
  await applySelection(picked.modelId, options.log);
}
