import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { LanternCompanionProvider } from "./panel/LanternCompanion";
import { LanternPanel } from "./panel/LanternPanel";
import { selectGuideBackend, selectGuideModel } from "./panel/modelPicker";
import type { ActionId, SettingId, UiState, WebviewToHostMessage } from "./shared/messages";

export interface LanternApi {
  getStates(): Record<string, UiState>;
  dispatchAction(root: string | null, action: ActionId, setting?: SettingId): Promise<void>;
  dispatchMessage(root: string | null, message: WebviewToHostMessage): Promise<void>;
}

function hasTrailMarker(root: string): boolean {
  return fs.existsSync(path.join(root, ".trail")) || fs.existsSync(path.join(root, "graft"));
}

interface FolderItem extends vscode.QuickPickItem {
  root: string;
}

async function pickWorkspaceRoot(): Promise<string | null> {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 1) return folders[0].uri.fsPath;
  if (folders.length === 0) return null;
  const items: FolderItem[] = folders
    .map((folder) => ({
      label: folder.name,
      description: folder.uri.fsPath,
      root: folder.uri.fsPath,
      hasTrail: hasTrailMarker(folder.uri.fsPath),
    }))
    .sort((a, b) => Number(b.hasTrail) - Number(a.hasTrail))
    .map(({ hasTrail: _hasTrail, ...item }) => item);
  const picked = await vscode.window.showQuickPick(items, { placeHolder: "Choose a project folder for Lantern" });
  return picked?.root ?? null;
}

export function activate(context: vscode.ExtensionContext): LanternApi {
  const output = vscode.window.createOutputChannel("Lantern");
  context.subscriptions.push(output);
  output.appendLine("[activate] Lantern");

  const companion = new LanternCompanionProvider(context, output);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(LanternCompanionProvider.viewId, companion, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
  );

  // Always-visible right-side entry points into the secondary-sidebar companion.
  const companionStatus = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  companionStatus.name = "Lantern";
  companionStatus.text = "$(book) Lantern";
  companionStatus.tooltip = "Open Lantern";
  companionStatus.command = "lantern.open";
  companionStatus.show();
  context.subscriptions.push(companionStatus);

  const openCommand = vscode.commands.registerCommand("lantern.open", async () => {
    const root = await pickWorkspaceRoot();
    output.appendLine(`[open] root=${root ?? "(none)"}`);
    await companion.open(context, root);
  });
  context.subscriptions.push(openCommand);

  const openInEditorCommand = vscode.commands.registerCommand("lantern.openInEditor", async () => {
    const root = await pickWorkspaceRoot();
    output.appendLine(`[open-in-editor] root=${root ?? "(none)"}`);
    await LanternPanel.createOrShow(context, root, output);
  });
  context.subscriptions.push(openInEditorCommand);

  const selectModelCommand = vscode.commands.registerCommand("lantern.selectModel", async () => {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
    await selectGuideModel({ root, log: (line) => output.appendLine(line) });
  });
  context.subscriptions.push(selectModelCommand);

  const selectBackendCommand = vscode.commands.registerCommand("lantern.selectBackend", async () => {
    const root = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null;
    await selectGuideBackend({ root, log: (line) => output.appendLine(line) });
  });
  context.subscriptions.push(selectBackendCommand);

  const tourFileCommand = vscode.commands.registerCommand("lantern.tourFile", async (resource?: vscode.Uri) => {
    const uri = resource instanceof vscode.Uri ? resource : vscode.window.activeTextEditor?.document.uri;
    if (!uri || uri.scheme !== "file") {
      await companion.open(context, vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null);
      return;
    }
    const folders = vscode.workspace.workspaceFolders ?? [];
    const folder = vscode.workspace.getWorkspaceFolder(uri) ?? (folders.length === 1 ? folders[0] : undefined);
    if (!folder) {
      await companion.open(context, null);
      return;
    }
    const root = folder.uri.fsPath;
    const rootAbs = path.resolve(root);
    const targetAbs = path.resolve(uri.fsPath);
    if (targetAbs === rootAbs || !targetAbs.startsWith(rootAbs + path.sep)) {
      await companion.open(context, root);
      return;
    }
    const relative = path.relative(rootAbs, targetAbs).split(path.sep).join("/");
    output.appendLine(`[tour-file] ${relative}`);
    await companion.openFileTour(context, root, relative);
  });
  context.subscriptions.push(tourFileCommand);

  return {
    getStates: () => LanternPanel.getStates(),
    dispatchAction: (root, action, setting) => LanternPanel.dispatchAction(root, action, setting),
    dispatchMessage: (root, message) => LanternPanel.dispatchMessage(root, message),
  };
}

export function deactivate(): void {}
