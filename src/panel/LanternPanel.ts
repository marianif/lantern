import * as path from "node:path";
import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import type { ActionId, HostToWebviewMessage, SettingId, UiState, WebviewToHostMessage } from "../shared/messages";
import { debugState } from "./states";
import { GuideSession } from "./guideSession";
import { TrailAdapter } from "../trail/TrailAdapter";
import { ConfiguredAgentRunner, getAgentBackend } from "../agent/backends";
import { normalizeAgentBackend } from "../shared/backend";
import { selectGuideBackend, selectGuideModel } from "./modelPicker";
import { LanternStore } from "../storage/store";
import { parseSpan } from "../trail/graph";

function buildWebviewHtml(template: string, webview: vscode.Webview, webviewRoot: vscode.Uri): string {
  const nonce = randomBytes(16).toString("base64");
  let html = template;
  html = html.replace(/(src|href)="(\.\/[^"]+)"/g, (_match, attr: string, relative: string) => {
    const clean = relative.replace(/^\.\//, "");
    const resource = vscode.Uri.joinPath(webviewRoot, ...clean.split("/"));
    return `${attr}="${webview.asWebviewUri(resource).toString()}"`;
  });
  html = html.replace(/<script /g, `<script nonce="${nonce}" `);
  const csp = [
    "default-src 'none'",
    `img-src ${webview.cspSource} data:`,
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${nonce}'`,
    `font-src ${webview.cspSource}`,
  ].join("; ");
  html = html.replace("<head>", `<head>\n    <meta http-equiv="Content-Security-Policy" content="${csp}">`);
  return html;
}

function panelKey(root: string | null): string {
  return root ?? "__no_workspace__";
}

export class LanternPanel {
  private static readonly panels = new Map<string, LanternPanel>();
  private static readonly lastStates = new Map<string, UiState>();
  private readonly debug: UiState | undefined;
  private readonly session: GuideSession;
  private readonly root: string | null;
  private started = false;
  private pendingFileTour: string | null = null;

  static getStates(): Record<string, UiState> {
    return Object.fromEntries(LanternPanel.lastStates.entries());
  }

  static async dispatchAction(root: string | null, action: ActionId, setting?: SettingId): Promise<void> {
    await LanternPanel.dispatchMessage(root, { type: "action", action, ...(setting ? { setting } : {}) });
  }

  static async dispatchMessage(root: string | null, message: WebviewToHostMessage): Promise<void> {
    const panel = LanternPanel.panels.get(panelKey(root));
    if (!panel) throw new Error("No Lantern panel is open for this folder.");
    await panel.onMessage(message);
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
      existing.replayState();
      return;
    }
    const panel = await LanternPanel.create(context, root, key, output);
    LanternPanel.panels.set(key, panel);
  }

  static async openFileTour(
    context: vscode.ExtensionContext,
    root: string | null,
    output: vscode.OutputChannel,
    relativePath: string,
  ): Promise<void> {
    const key = panelKey(root);
    const existing = LanternPanel.panels.get(key);
    if (existing) {
      existing.panel.reveal(vscode.ViewColumn.Active);
      await existing.requestFileTour(relativePath);
      return;
    }
    const panel = await LanternPanel.create(context, root, key, output);
    LanternPanel.panels.set(key, panel);
    await panel.requestFileTour(relativePath);
  }

  private async requestFileTour(relativePath: string): Promise<void> {
    if (this.started) {
      await this.session.startFileTour(relativePath);
      return;
    }
    this.pendingFileTour = relativePath;
  }

  private static async create(
    context: vscode.ExtensionContext,
    root: string | null,
    key: string,
    output: vscode.OutputChannel,
  ): Promise<LanternPanel> {
    const webviewRoot = vscode.Uri.joinPath(context.extensionUri, "dist", "webview");
    const panel = vscode.window.createWebviewPanel("lantern.guide", "Lantern", vscode.ViewColumn.Active, {
      enableScripts: true,
      retainContextWhenHidden: true,
      localResourceRoots: [webviewRoot],
    });
    const instance = new LanternPanel(context, root, key, output, panel);
    const templatePath = vscode.Uri.joinPath(webviewRoot, "index.html");
    try {
      const bytes = await vscode.workspace.fs.readFile(templatePath);
      const template = new TextDecoder().decode(bytes);
      panel.webview.html = buildWebviewHtml(template, panel.webview, webviewRoot);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      panel.webview.html = `<!doctype html><html lang="en"><body style="font-family: sans-serif; padding: 24px;"><h1>Lantern</h1><p>Webview assets are missing. Run <code>npm run build</code> and reopen the guide.</p><p>${message}</p></body></html>`;
    }
    return instance;
  }

  private constructor(
    context: vscode.ExtensionContext,
    root: string | null,
    private readonly key: string,
    private readonly output: vscode.OutputChannel,
    private readonly panel: vscode.WebviewPanel,
  ) {
    this.root = root;
    this.debug = debugState(process.env.LANTERN_DEBUG_STATE);
    const store = root ? LanternStore.forRepo(context.globalStorageUri.fsPath, root) : undefined;
    const trail = new TrailAdapter({
      root: root ?? "",
      getTrailSetting: () => vscode.workspace.getConfiguration("lantern").get<string>("trailPath", "trail"),
      log: (line) => this.output.appendLine(line),
    });
    const settingDefaults: Record<string, string> = {
      "lantern.opencodePath": "opencode",
      "lantern.opencodeModel": "",
      "lantern.codexPath": "codex",
      "lantern.codexModel": "",
    };
    const getSetting = (setting: string): string => {
      const key = setting.startsWith("lantern.") ? setting.slice("lantern.".length) : setting;
      return vscode.workspace.getConfiguration("lantern").get<string>(key, settingDefaults[setting] ?? "").trim();
    };
    const getBackendId = () =>
      normalizeAgentBackend(vscode.workspace.getConfiguration("lantern").get<string>("backend", "opencode"));
    const getModel = () => getSetting(getAgentBackend(getBackendId()).modelSetting);
    let activeFile: string | null = null;
    const relativeToRoot = (editor: vscode.TextEditor | undefined): string | null | undefined => {
      if (!editor) return undefined;
      const uri = editor.document.uri;
      if (uri.scheme !== "file") return undefined;
      if (!root) return null;
      const rootAbs = path.resolve(root);
      const absolute = path.resolve(uri.fsPath);
      if (absolute === rootAbs || !absolute.startsWith(rootAbs + path.sep)) return null;
      return path.relative(rootAbs, absolute).split(path.sep).join("/");
    };
    const updateActiveFile = (editor: vscode.TextEditor | undefined): boolean => {
      const relative = relativeToRoot(editor);
      if (relative === undefined) return false;
      if (relative === activeFile) return false;
      activeFile = relative;
      return true;
    };
    updateActiveFile(vscode.window.activeTextEditor);
    const agent = new ConfiguredAgentRunner({
      root: root ?? "",
      getBackendId,
      getSetting,
      log: (line) => this.output.appendLine(line),
    });
    this.session = new GuideSession({
      root,
      trail,
      agent,
      ...(store ? { store } : {}),
      post: (state) => this.postState(state),
      openSettings: (setting: SettingId) => {
        void vscode.commands.executeCommand("workbench.action.openSettings", setting);
      },
      getModel,
      getBackend: getBackendId,
      getActiveFile: () => activeFile,
    });
    const editorListener = vscode.window.onDidChangeActiveTextEditor((editor) => {
      if (updateActiveFile(editor)) this.session.refreshActiveFile();
    });
    const configListener = vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("lantern.backend") ||
        event.affectsConfiguration("lantern.opencodeModel") ||
        event.affectsConfiguration("lantern.codexModel")
      ) {
        this.session.refreshModel();
      }
    });
    this.panel.onDidDispose(() => {
      configListener.dispose();
      editorListener.dispose();
      LanternPanel.panels.delete(this.key);
    });
    this.panel.webview.onDidReceiveMessage((message: unknown) => {
      void this.onMessage(message);
    });
  }

  private postState(state: UiState): void {
    LanternPanel.lastStates.set(this.key, state);
    const message: HostToWebviewMessage = { type: "state", state };
    void this.panel.webview.postMessage(message);
  }

  private replayState(): void {
    if (this.debug) {
      this.postState(this.debug);
    } else {
      this.postState(this.session.getState());
    }
  }

  private async onMessage(raw: unknown): Promise<void> {
    if (!raw || typeof raw !== "object") return;
    const message = raw as WebviewToHostMessage;
    if (message.type === "ready") {
      if (this.debug) {
        this.postState(this.debug);
        return;
      }
      const pendingFile = this.pendingFileTour;
      if (pendingFile) {
        this.pendingFileTour = null;
        this.started = true;
        this.output.appendLine(`[panel] ready; root=${this.key}; file=${pendingFile}`);
        await this.session.startFileTour(pendingFile);
        return;
      }
      if (!this.started) {
        this.started = true;
        this.output.appendLine(`[panel] ready; root=${this.key}`);
        await this.session.start();
      } else {
        this.postState(this.session.getState());
      }
      return;
    }
    if (message.type === "action" && message.action === "select-model") {
      await selectGuideModel({ root: this.root, log: (line) => this.output.appendLine(line) });
      return;
    }
    if (message.type === "action" && message.action === "select-backend") {
      await selectGuideBackend({ root: this.root, log: (line) => this.output.appendLine(line) });
      return;
    }
    if (this.debug) {
      if (message.type === "action" && message.action === "open-settings") {
        void vscode.commands.executeCommand("workbench.action.openSettings", message.setting ?? "lantern.trailPath");
      }
      return;
    }
    if (message.type === "action") {
      this.output.appendLine(`[action] ${message.action}${message.setting ? ` (${message.setting})` : ""}`);
      await this.session.handleAction(message.action, message.setting);
      return;
    }
    if (message.type === "choose-flow") {
      this.output.appendLine(`[choose-flow] ${message.flowId}`);
      await this.session.chooseFlow(message.flowId);
      return;
    }
    if (message.type === "choose-entry-point") {
      this.output.appendLine(`[choose-entry-point] ${message.nodeId}`);
      await this.session.chooseEntryPoint(message.nodeId);
      return;
    }
    if (message.type === "generate-goal") {
      this.output.appendLine(`[generate-goal] ${message.goal.slice(0, 120)}`);
      await this.session.generateFromGoal(message.goal);
      return;
    }
    if (message.type === "tour-file") {
      this.output.appendLine(`[tour-file] ${message.filePath}`);
      await this.session.startFileTour(message.filePath);
      return;
    }
    if (message.type === "regenerate") {
      this.output.appendLine("[regenerate] proposals");
      await this.session.regenerate();
      return;
    }
    if (message.type === "create-path") {
      this.output.appendLine("[create-path]");
      await this.session.createLearningPath();
      return;
    }
    if (message.type === "open-path") {
      this.output.appendLine(`[open-path] ${message.pathId}`);
      await this.session.openPath(message.pathId);
      return;
    }
    if (message.type === "start-path-step") {
      this.output.appendLine(`[start-path-step] ${message.pathId} step=${message.stepIndex}`);
      await this.session.startPathStep(message.pathId, message.stepIndex);
      return;
    }
    if (message.type === "start-review") {
      this.output.appendLine("[start-review]");
      await this.session.startReview();
      return;
    }
    if (message.type === "resume-tour") {
      this.output.appendLine(`[resume-tour] ${message.tourId}`);
      await this.session.resumeTour(message.tourId);
      return;
    }
    if (message.type === "select-stop") {
      await this.session.selectStop(message.stopIndex);
      return;
    }
    if (message.type === "back") {
      await this.session.back();
      return;
    }
    if (message.type === "next") {
      await this.session.next();
      return;
    }
    if (message.type === "answer-question") {
      await this.session.answerQuestion(message.optionIndex);
      return;
    }
    if (message.type === "skip-question") {
      await this.session.skipQuestion();
      return;
    }
    if (message.type === "continue-question") {
      await this.session.continueAfterQuestion();
      return;
    }
    if (message.type === "build-glossary") {
      this.output.appendLine("[build-glossary]");
      await this.session.buildGlossary();
      return;
    }
    if (message.type === "teach-back") {
      this.output.appendLine(`[teach-back] ${message.response.slice(0, 100)}`);
      await this.session.submitTeachBack(message.response);
      return;
    }
    if (message.type === "start-over") {
      await this.session.startOver();
      return;
    }
    if (message.type === "ask") {
      this.output.appendLine(`[ask] ${message.question.slice(0, 120)}`);
      await this.session.ask(message.question);
      return;
    }
    if (message.type === "stop-ask") {
      this.session.stopAsk();
      return;
    }
    if (message.type === "open-in-file") {
      await this.openInFile(message.path, message.span);
      return;
    }
  }

  private async openInFile(relativePath: string, span: string): Promise<void> {
    const root = this.root;
    if (!root) return;
    const parsed = parseSpan(span);
    if (!parsed) return;
    const rootAbs = path.resolve(root);
    const absolute = path.resolve(rootAbs, relativePath);
    if (absolute !== rootAbs && !absolute.startsWith(rootAbs + path.sep)) {
      this.output.appendLine(`[open-in-file] rejected path outside workspace: ${relativePath}`);
      return;
    }
    try {
      const uri = vscode.Uri.file(absolute);
      const document = await vscode.workspace.openTextDocument(uri);
      const startLine = Math.min(Math.max(0, parsed.start - 1), document.lineCount - 1);
      const endLine = Math.min(Math.max(startLine, parsed.end - 1), document.lineCount - 1);
      const editor = await vscode.window.showTextDocument(document, {
        viewColumn: vscode.ViewColumn.Beside,
        preview: false,
        preserveFocus: false,
      });
      const range = new vscode.Range(startLine, 0, endLine, document.lineAt(endLine).text.length);
      editor.selection = new vscode.Selection(range.start, range.end);
      editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      this.output.appendLine(`[open-in-file] ${relativePath} ${span}`);
    } catch (error) {
      this.output.appendLine(
        `[open-in-file] failed for ${relativePath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}