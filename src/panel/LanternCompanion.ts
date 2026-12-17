import * as fs from "node:fs";
import * as path from "node:path";
import * as vscode from "vscode";
import { configureWebview, LanternController, panelKey } from "./LanternController";

function defaultRoot(): string | null {
  const folders = vscode.workspace.workspaceFolders ?? [];
  if (folders.length === 0) return null;
  const activeUri = vscode.window.activeTextEditor?.document.uri;
  if (activeUri && activeUri.scheme === "file") {
    const folder = vscode.workspace.getWorkspaceFolder(activeUri);
    if (folder) return folder.uri.fsPath;
  }
  const withMarker = folders.find((folder) => {
    const root = folder.uri.fsPath;
    return fs.existsSync(path.join(root, ".trail")) || fs.existsSync(path.join(root, "graft"));
  });
  return (withMarker ?? folders[0]).uri.fsPath;
}

async function focusCompanionView(output: vscode.OutputChannel): Promise<void> {
  const commands = ["lantern.companion.focus", "workbench.view.extension.lantern", "workbench.action.focusSecondarySideBar"];
  for (const command of commands) {
    try {
      await vscode.commands.executeCommand(command);
      return;
    } catch (error) {
      output.appendLine(`[companion] focus command failed: ${command} (${error instanceof Error ? error.message : String(error)})`);
    }
  }
}

/** Primary surface: copilot-style companion in the secondary sidebar, paired with the native editor. */
export class LanternCompanionProvider implements vscode.WebviewViewProvider {
  static readonly viewId = "lantern.companion";
  private view: vscode.WebviewView | null = null;
  private detach: (() => void) | null = null;
  private attachedKey: string | null = null;
  private root: string | null | undefined = undefined;
  private pendingFileTour: string | null = null;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly output: vscode.OutputChannel,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.context.extensionUri, "dist", "webview")],
    };
    view.onDidDispose(() => {
      this.view = null;
      this.detach?.();
      this.detach = null;
      this.attachedKey = null;
    });
    void this.attach();
  }

  async open(context: vscode.ExtensionContext, root: string | null, output = this.output): Promise<void> {
    void context;
    void output;
    this.root = root;
    if (this.view) await this.attach();
    await focusCompanionView(this.output);
  }

  async openFileTour(
    context: vscode.ExtensionContext,
    root: string | null,
    relativePath: string,
    output = this.output,
  ): Promise<void> {
    void context;
    void output;
    this.root = root;
    this.pendingFileTour = relativePath;
    if (this.view) {
      await this.attach();
      const controller = LanternController.find(panelKey(root));
      if (controller && this.attachedKey === panelKey(root)) {
        const pending = this.pendingFileTour;
        this.pendingFileTour = null;
        if (pending) await controller.requestFileTour(pending);
      }
    }
    await focusCompanionView(this.output);
  }

  private resolveRoot(): string | null {
    if (this.root !== undefined) return this.root;
    this.root = defaultRoot();
    return this.root;
  }

  private async attach(): Promise<void> {
    const view = this.view;
    if (!view) return;
    const root = this.resolveRoot();
    const key = panelKey(root);
    if (this.detach && this.attachedKey === key) return;
    this.detach?.();
    this.detach = null;
    this.attachedKey = null;
    await configureWebview(this.context, view.webview);
    const controller = LanternController.acquire(this.context, root, this.output);
    this.detach = controller.attach(view.webview, "sidebar");
    this.attachedKey = key;
    this.output.appendLine(`[companion] attached root=${key}`);
    if (this.pendingFileTour) {
      const pending = this.pendingFileTour;
      this.pendingFileTour = null;
      await controller.requestFileTour(pending);
    }
  }
}
