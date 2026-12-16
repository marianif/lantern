import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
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

export function activate(context: vscode.ExtensionContext): LanternApi {
  const output = vscode.window.createOutputChannel("Lantern");
  context.subscriptions.push(output);
  output.appendLine("[activate] Lantern");

  const openCommand = vscode.commands.registerCommand("lantern.open", async () => {
    const folders = vscode.workspace.workspaceFolders ?? [];
    let root: string | null = null;
    if (folders.length === 1) {
      root = folders[0].uri.fsPath;
    } else if (folders.length > 1) {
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
      if (!picked) return;
      root = picked.root;
    }
    output.appendLine(`[open] root=${root ?? "(none)"}`);
    await LanternPanel.createOrShow(context, root, output);
  });
  context.subscriptions.push(openCommand);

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
      await LanternPanel.createOrShow(context, vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? null, output);
      return;
    }
    const folders = vscode.workspace.workspaceFolders ?? [];
    const folder = vscode.workspace.getWorkspaceFolder(uri) ?? (folders.length === 1 ? folders[0] : undefined);
    if (!folder) {
      await LanternPanel.createOrShow(context, null, output);
      return;
    }
    const root = folder.uri.fsPath;
    const rootAbs = path.resolve(root);
    const targetAbs = path.resolve(uri.fsPath);
    if (targetAbs === rootAbs || !targetAbs.startsWith(rootAbs + path.sep)) {
      await LanternPanel.createOrShow(context, root, output);
      return;
    }
    const relative = path.relative(rootAbs, targetAbs).split(path.sep).join("/");
    output.appendLine(`[tour-file] ${relative}`);
    await LanternPanel.openFileTour(context, root, output, relative);
  });
  context.subscriptions.push(tourFileCommand);

  return {
    getStates: () => LanternPanel.getStates(),
    dispatchAction: (root, action, setting) => LanternPanel.dispatchAction(root, action, setting),
    dispatchMessage: (root, message) => LanternPanel.dispatchMessage(root, message),
  };
}

export function deactivate(): void {}