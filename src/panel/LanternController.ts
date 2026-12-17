import * as path from "node:path";
import * as vscode from "vscode";
import { randomBytes } from "node:crypto";
import type { ActionId, HostToWebviewMessage, SettingId, UiState, ViewMode, WebviewToHostMessage } from "../shared/messages";
import { debugState } from "./states";
import { GuideSession } from "./guideSession";
import { TrailAdapter } from "../trail/TrailAdapter";
import { ConfiguredAgentRunner, getAgentBackend } from "../agent/backends";
import { normalizeAgentBackend } from "../shared/backend";
import { selectGuideBackend, selectGuideModel } from "./modelPicker";
import { LanternStore } from "../storage/store";
import { parseSpan } from "../trail/graph";

interface WebviewTarget {
  id: number;
  webview: vscode.Webview;
  mode: ViewMode;
  ready: boolean;
  dispose: () => void;
}

function panelKey(root: string | null): string {
  return root ?? "__no_workspace__";
}

export function buildWebviewHtml(template: string, webview: vscode.Webview, webviewRoot: vscode.Uri): string {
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

export async function configureWebview(context: vscode.ExtensionContext, webview: vscode.Webview): Promise<void> {
  const webviewRoot = vscode.Uri.joinPath(context.extensionUri, "dist", "webview");
  const templatePath = vscode.Uri.joinPath(webviewRoot, "index.html");
  try {
    const bytes = await vscode.workspace.fs.readFile(templatePath);
    const template = new TextDecoder().decode(bytes);
    webview.html = buildWebviewHtml(template, webview, webviewRoot);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    webview.html = `<!doctype html><html lang="en"><body style="font-family: sans-serif; padding: 24px;"><h1>Lantern</h1><p>Webview assets are missing. Run <code>npm run build</code> and reopen the guide.</p><p>${message}</p></body></html>`;
  }
}

/**
 * One shared host per workspace folder: owns the GuideSession, routes messages from any attached
 * webview (secondary-sidebar companion or editor tab) and drives the native editor code stage when
 * a sidebar target is attached.
 */
export class LanternController {
  private static readonly controllers = new Map<string, LanternController>();
  private static readonly lastStates = new Map<string, UiState>();

  private readonly targets = new Set<WebviewTarget>();
  private readonly disposables: vscode.Disposable[] = [];
  private readonly session: GuideSession;
  private readonly debug: UiState | undefined;
  private readonly root: string | null;
  private readonly output: vscode.OutputChannel;
  private started = false;
  private pendingFileTour: string | null = null;
  private nextTargetId = 1;
  private disposed = false;
  private stopDecoration: vscode.TextEditorDecorationType | null = null;
  private lastNativeStopKey: string | null = null;

  static getStates(): Record<string, UiState> {
    return Object.fromEntries(LanternController.lastStates.entries());
  }

  static find(root: string | null): LanternController | undefined {
    return LanternController.controllers.get(panelKey(root));
  }

  static acquire(
    context: vscode.ExtensionContext,
    root: string | null,
    output: vscode.OutputChannel,
  ): LanternController {
    const key = panelKey(root);
    const existing = LanternController.controllers.get(key);
    if (existing && !existing.disposed) return existing;
    const controller = new LanternController(context, root, key, output);
    LanternController.controllers.set(key, controller);
    return controller;
  }

  static async dispatchAction(root: string | null, action: ActionId, setting?: SettingId): Promise<void> {
    const controller = LanternController.find(root);
    if (!controller) throw new Error("No Lantern guide is open for this folder.");
    await controller.handleMessage({ type: "action", action, ...(setting ? { setting } : {}) }, "api");
  }

  static async dispatchMessage(root: string | null, message: WebviewToHostMessage): Promise<void> {
    const controller = LanternController.find(root);
    if (!controller) throw new Error("No Lantern guide is open for this folder.");
    await controller.handleMessage(message, "api");
  }

  private constructor(
    context: vscode.ExtensionContext,
    root: string | null,
    private readonly key: string,
    output: vscode.OutputChannel,
  ) {
    this.root = root;
    this.output = output;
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
    this.disposables.push(editorListener, configListener);
  }

  /** Attach a webview surface (sidebar companion or editor tab) to this controller. */
  attach(webview: vscode.Webview, mode: ViewMode): () => void {
    const target: WebviewTarget = {
      id: this.nextTargetId++,
      webview,
      mode,
      ready: false,
      dispose: () => undefined,
    };
    const subscription = webview.onDidReceiveMessage((raw: unknown) => {
      void this.onTargetMessage(target, raw);
    });
    target.dispose = () => {
      subscription.dispose();
      this.targets.delete(target);
      if (this.targets.size === 0) this.dispose();
    };
    this.targets.add(target);
    this.output.appendLine(`[target] attached mode=${mode} root=${this.key}`);
    return target.dispose;
  }

  async requestFileTour(relativePath: string): Promise<void> {
    if (this.started) {
      await this.session.startFileTour(relativePath);
      return;
    }
    this.pendingFileTour = relativePath;
  }

  /** Reveal the stop span in the native editor (sidebar target) or select it explicitly (API/panel). */
  async openInNativeEditor(relativePath: string, span: string, options: { preserveFocus: boolean; decorate: boolean }): Promise<void> {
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
      const range = new vscode.Range(startLine, 0, endLine, document.lineAt(endLine).text.length);
      const existing = vscode.window.visibleTextEditors.find(
        (candidate) => path.resolve(candidate.document.uri.fsPath) === absolute,
      );
      const editor = existing
        ? await vscode.window.showTextDocument(document, {
            viewColumn: existing.viewColumn ?? vscode.ViewColumn.Beside,
            preview: false,
            preserveFocus: options.preserveFocus,
          })
        : await vscode.window.showTextDocument(document, {
            viewColumn: vscode.ViewColumn.Beside,
            preview: false,
            preserveFocus: options.preserveFocus,
          });
      editor.selection = new vscode.Selection(range.start, range.end);
      editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
      if (options.decorate) this.applyStopDecoration(editor, range);
      this.output.appendLine(`[open-in-file] ${relativePath} ${span}`);
    } catch (error) {
      this.output.appendLine(
        `[open-in-file] failed for ${relativePath}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private decorationType(): vscode.TextEditorDecorationType {
    if (!this.stopDecoration) {
      this.stopDecoration = vscode.window.createTextEditorDecorationType({
        isWholeLine: true,
        backgroundColor: new vscode.ThemeColor("editor.selectionBackground"),
        borderWidth: "0 0 0 3px",
        borderStyle: "solid",
        borderColor: new vscode.ThemeColor("focusBorder"),
        overviewRulerColor: new vscode.ThemeColor("editor.selectionBackground"),
        overviewRulerLane: vscode.OverviewRulerLane.Center,
      });
    }
    return this.stopDecoration;
  }

  private clearStopDecorations(): void {
    const type = this.stopDecoration;
    if (!type) return;
    for (const editor of vscode.window.visibleTextEditors) editor.setDecorations(type, []);
  }

  private applyStopDecoration(editor: vscode.TextEditor, range: vscode.Range): void {
    const type = this.decorationType();
    this.clearStopDecorations();
    editor.setDecorations(type, [{ range }]);
  }

  private hasSidebarTarget(): boolean {
    for (const target of this.targets) {
      if (target.mode === "sidebar" && target.ready) return true;
    }
    return false;
  }

  private syncNativeStop(state: UiState): void {
    if (!this.hasSidebarTarget()) return;
    if (state.kind !== "touring" || state.finished) {
      this.lastNativeStopKey = null;
      this.clearStopDecorations();
      return;
    }
    const stop = state.tour.stops[state.currentStop];
    if (!stop) return;
    const nativeKey = `${state.tour.id}:${state.currentStop}:${stop.path}:${stop.span}`;
    if (nativeKey === this.lastNativeStopKey) return;
    this.lastNativeStopKey = nativeKey;
    void this.openInNativeEditor(stop.path, stop.span, { preserveFocus: true, decorate: true });
  }

  private postState(state: UiState): void {
    if (this.disposed) return;
    LanternController.lastStates.set(this.key, state);
    for (const target of this.targets) {
      if (!target.ready) continue;
      const message: HostToWebviewMessage = { type: "state", state, viewMode: target.mode };
      void target.webview.postMessage(message);
    }
    this.syncNativeStop(state);
  }

  private async onTargetMessage(target: WebviewTarget, raw: unknown): Promise<void> {
    if (!raw || typeof raw !== "object") return;
    const message = raw as WebviewToHostMessage;
    if (message.type === "ready") {
      target.ready = true;
      if (this.debug) {
        const debugMessage: HostToWebviewMessage = { type: "state", state: this.debug, viewMode: target.mode };
        void target.webview.postMessage(debugMessage);
        return;
      }
      const pendingFile = this.pendingFileTour;
      if (pendingFile) {
        this.pendingFileTour = null;
        this.started = true;
        this.output.appendLine(`[guide] ready; root=${this.key}; file=${pendingFile}`);
        await this.session.startFileTour(pendingFile);
        return;
      }
      if (!this.started) {
        this.started = true;
        this.output.appendLine(`[guide] ready; root=${this.key}`);
        await this.session.start();
      } else {
        const state = this.session.getState();
        const message: HostToWebviewMessage = { type: "state", state, viewMode: target.mode };
        void target.webview.postMessage(message);
      }
      return;
    }
    await this.handleMessage(message, target.mode);
  }

  private async handleMessage(message: WebviewToHostMessage, sourceMode: ViewMode | "api"): Promise<void> {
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
      const fromSidebar = sourceMode === "sidebar";
      if (fromSidebar) {
        this.lastNativeStopKey = null;
        await this.openInNativeEditor(message.path, message.span, { preserveFocus: true, decorate: true });
      } else {
        await this.openInNativeEditor(message.path, message.span, { preserveFocus: false, decorate: false });
      }
      return;
    }
  }

  private dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const disposable of this.disposables) disposable.dispose();
    this.stopDecoration?.dispose();
    this.stopDecoration = null;
    LanternController.controllers.delete(this.key);
    this.output.appendLine(`[target] controller disposed root=${this.key}`);
  }
}

export { panelKey };
