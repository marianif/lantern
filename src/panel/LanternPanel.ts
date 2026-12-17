import * as vscode from "vscode";
import type { ActionId, SettingId, UiState, WebviewToHostMessage } from "../shared/messages";
import { configureWebview, LanternController, panelKey } from "./LanternController";

interface PanelEntry {
  panel: vscode.WebviewPanel;
  detach: () => void;
}

/** Secondary surface: the wide Lantern editor tab (webview code stage + guide companion). */
export class LanternPanel {
  private static readonly panels = new Map<string, PanelEntry>();

  static getStates(): Record<string, UiState> {
    return LanternController.getStates();
  }

  static async dispatchAction(root: string | null, action: ActionId, setting?: SettingId): Promise<void> {
    await LanternController.dispatchAction(root, action, setting);
  }

  static async dispatchMessage(root: string | null, message: WebviewToHostMessage): Promise<void> {
    await LanternController.dispatchMessage(root, message);
  }

  static async createOrShow(
    context: vscode.ExtensionContext,
    root: string | null,
    output: vscode.OutputChannel,
  ): Promise<void> {
    const key = panelKey(root);
    const existing = LanternPanel.panels.get(key);
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    await LanternPanel.create(context, root, key, output);
  }

  static async openFileTour(
    context: vscode.ExtensionContext,
    root: string | null,
    output: vscode.OutputChannel,
    relativePath: string,
  ): Promise<void> {
    const key = panelKey(root);
    const existing = LanternPanel.panels.get(key);
    const controller = LanternController.acquire(context, root, output);
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      await controller.requestFileTour(relativePath);
      return;
    }
    await LanternPanel.create(context, root, key, output);
    await controller.requestFileTour(relativePath);
  }

  private static async create(
    context: vscode.ExtensionContext,
    root: string | null,
    key: string,
    output: vscode.OutputChannel,
  ): Promise<void> {
    const webviewRoot = vscode.Uri.joinPath(context.extensionUri, "dist", "webview");
    const panel = vscode.window.createWebviewPanel("lantern.guide", "Lantern", vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [webviewRoot],
    });
    await configureWebview(context, panel.webview);
    const controller = LanternController.acquire(context, root, output);
    const detach = controller.attach(panel.webview, "panel");
    const entry: PanelEntry = { panel, detach };
    LanternPanel.panels.set(key, entry);
    panel.onDidDispose(() => {
      if (LanternPanel.panels.get(key) === entry) LanternPanel.panels.delete(key);
      detach();
    });
  }
}
