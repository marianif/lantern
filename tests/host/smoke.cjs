const vscode = require("vscode");
const assert = require("node:assert");

async function waitForState(api, predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let states = {};
  while (Date.now() < deadline) {
    states = api.getStates();
    if (Object.values(states).some(predicate)) return states;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return states;
}

function parseSpan(span) {
  const match = /^L(\d+)-L?(\d+)$/.exec(span);
  if (!match) return null;
  return { start: Number(match[1]), end: Number(match[2]) };
}

async function waitForTouring(api, key, timeoutMs) {
  const states = await waitForState(api, (s) => s.kind === "choosing" || s.kind === "touring" || s.kind === "error", timeoutMs);
  let state = states[key];
  assert.ok(state, "panel posted a state for the workspace folder; got keys " + JSON.stringify(Object.keys(states)));
  if (state.kind === "touring") return state;
  assert.strictEqual(state.kind, "choosing", "expected choosing/touring, got " + JSON.stringify(state));
  assert.ok(Array.isArray(state.flows) && state.flows.length >= 1 && state.flows.length <= 5, "expected 1-5 usable flows, got " + JSON.stringify(state.flows));
  const flow = state.flows[0];
  console.log("LANTERN_CHOSEN_FLOW=" + JSON.stringify({ id: flow.id, title: flow.title, goal: flow.goal, startNodeId: flow.startNodeId }));
  assert.strictEqual(typeof api.dispatchMessage, "function", "activate exposes dispatchMessage for host tests");
  await api.dispatchMessage(key, { type: "choose-flow", flowId: flow.id });
  const after = await waitForState(api, (s) => s.kind === "touring" || s.kind === "error", timeoutMs);
  console.log("LANTERN_STATES_TOUR=" + JSON.stringify(after));
  state = after[key];
  assert.strictEqual(state.kind, "touring", "expected touring after generation, got " + JSON.stringify(state));
  return state;
}

exports.run = async function () {
  const expected = process.env.LANTERN_SMOKE_EXPECT || "touring";
  const ext = vscode.extensions.getExtension("local.lantern");
  assert.ok(ext, "local.lantern extension is loaded");
  const api = await ext.activate();
  assert.ok(api && typeof api.getStates === "function", "activate returns LanternApi");
  const registered = await vscode.commands.getCommands(true);
  assert.ok(registered.includes("lantern.open"), "expected lantern.open command");
  assert.ok(registered.includes("lantern.selectModel"), "expected lantern.selectModel command");
  assert.ok(registered.includes("lantern.selectBackend"), "expected lantern.selectBackend command");
  console.log("LANTERN_MODEL_COMMAND_OK");
  await vscode.commands.executeCommand("lantern.open");
  const folders = vscode.workspace.workspaceFolders || [];
  assert.strictEqual(folders.length, 1, "expected one workspace folder");
  const key = folders[0].uri.fsPath;

  if (expected === "touring") {
    let state = await waitForTouring(api, key, 330000);
    assert.ok(state.tour.stops.length >= 3 && state.tour.stops.length <= 10, "expected 3-10 stops");
    console.log("LANTERN_TOUR=" + JSON.stringify({
      id: state.tour.id,
      title: state.tour.title,
      stopCount: state.tour.stops.length,
      stops: state.tour.stops.map((s) => ({ order: s.order, nodeId: s.nodeId, title: s.title, relation: s.relationFromPrevious })),
    }));
    console.log("LANTERN_TOUR_VIEW=" + JSON.stringify({
      currentStop: state.currentStop,
      visited: state.visited,
      codePath: state.code && state.code.path,
      codeLines: state.code && state.code.lines.length,
      incoming: state.neighbors.incoming.length,
      outgoing: state.neighbors.outgoing.length,
      stale: state.stale,
      finished: state.finished,
      hasQuestion: Boolean(state.question),
      messages: state.messages.length,
      guideModel: state.guideModel,
      guideBackend: state.guideBackend,
    }));
    assert.ok(state.code && state.code.lines.length > 0, "expected code lines for the current stop");
    assert.ok(Array.isArray(state.neighbors.incoming) && Array.isArray(state.neighbors.outgoing), "expected neighbor lists");
    assert.strictEqual(state.stale, false, "expected a fresh tour not to be stale");
    assert.strictEqual(state.finished, false);
    assert.strictEqual(typeof state.guideModel, "string", "expected guideModel on the touring state");
    assert.strictEqual(typeof state.guideBackend, "string", "expected guideBackend on the touring state");
    assert.ok(state.mapGraph && Array.isArray(state.mapGraph.nodes) && Array.isArray(state.mapGraph.edges), "expected mapGraph on the touring state");
    assert.strictEqual(state.mapGraph.nodes.filter((node) => node.stopIndex !== null).length, state.tour.stops.length, "expected all tour stops in mapGraph");
    assert.ok(state.mapGraph.nodes.some((node) => node.stopIndex === null), "expected current-stop context nodes in mapGraph");
    assert.ok(state.mapGraph.edges.filter((edge) => edge.tour).length >= state.tour.stops.length - 1, "expected tour edges in mapGraph");
    console.log("LANTERN_MAP_GRAPH=" + JSON.stringify({
      nodes: state.mapGraph.nodes.length,
      contextNodes: state.mapGraph.nodes.filter((node) => node.stopIndex === null).length,
      edges: state.mapGraph.edges.length,
      tourEdges: state.mapGraph.edges.filter((edge) => edge.tour).length,
      contextEdges: state.mapGraph.edges.filter((edge) => !edge.tour).length,
      zones: Array.from(new Set(state.mapGraph.nodes.map((node) => node.zone))),
    }));

    // Changing the active backend's model setting and lantern.backend refreshes the open panel state (M5/M6)
    const config = vscode.workspace.getConfiguration("lantern");
    const originalBackend = config.get("backend", "opencode") === "codex" ? "codex" : "opencode";
    const originalModelSetting = originalBackend === "codex" ? "codexModel" : "opencodeModel";
    const originalModel = config.get(originalModelSetting, "");
    const targetModel = originalBackend === "codex"
      ? (originalModel === "gpt-6-codex" ? "gpt-6-luna" : "gpt-6-codex")
      : (originalModel === "opencode-go/deepseek-v4.1-flash" ? "opencode-go/gpt-6-luna" : "opencode-go/deepseek-v4.1-flash");
    const otherBackend = originalBackend === "opencode" ? "codex" : "opencode";
    const otherModelSetting = otherBackend === "codex" ? "codexModel" : "opencodeModel";
    try {
      await config.update(originalModelSetting, targetModel, vscode.ConfigurationTarget.Global);
      const switched = await waitForState(api, (s) => s.kind === "touring" && s.guideModel === targetModel, 10000);
      assert.strictEqual(switched[key].guideModel, targetModel, "expected the guide model indicator to refresh");
      console.log("LANTERN_MODEL_REFRESH_OK guideModel=" + switched[key].guideModel);
      await config.update("backend", otherBackend, vscode.ConfigurationTarget.Global);
      const switchedBackend = await waitForState(api, (s) => s.kind === "touring" && s.guideBackend === otherBackend, 10000);
      assert.strictEqual(switchedBackend[key].guideBackend, otherBackend, "expected the guide backend indicator to refresh");
      assert.strictEqual(switchedBackend[key].guideModel, config.get(otherModelSetting, ""), "expected the active backend's model setting to drive guideModel");
      console.log("LANTERN_BACKEND_REFRESH_OK guideBackend=" + switchedBackend[key].guideBackend + " guideModel=" + JSON.stringify(switchedBackend[key].guideModel));
    } finally {
      await config.update("backend", originalBackend, vscode.ConfigurationTarget.Global);
      await config.update(originalModelSetting, originalModel, vscode.ConfigurationTarget.Global);
      await waitForState(api, (s) => s.kind === "touring" && s.guideBackend === originalBackend && s.guideModel === originalModel, 10000);
    }
    state = api.getStates()[key];

    // select-stop jump and back to stop 0
    if (state.tour.stops.length > 1) {
      const target = state.currentStop === 0 ? 1 : 0;
      await api.dispatchMessage(key, { type: "select-stop", stopIndex: target });
      let jumped = api.getStates()[key];
      assert.strictEqual(jumped.kind, "touring");
      assert.strictEqual(jumped.currentStop, target);
      assert.strictEqual(jumped.code && jumped.code.path, state.tour.stops[target].path);
      console.log("LANTERN_SELECT_STOP_OK currentStop=" + jumped.currentStop + " codePath=" + (jumped.code && jumped.code.path));
      if (target !== 0) {
        await api.dispatchMessage(key, { type: "select-stop", stopIndex: 0 });
        jumped = api.getStates()[key];
        assert.strictEqual(jumped.currentStop, 0);
      }
    }

    // Next: question gate -> answer correctly -> continue, then skip the next question if present
    await api.dispatchMessage(key, { type: "next" });
    state = api.getStates()[key];
    assert.strictEqual(state.kind, "touring");
    if (state.question && !state.question.answered) {
      const pendingQuestion = state.question;
      console.log("LANTERN_QUESTION_PENDING=" + JSON.stringify({ prompt: pendingQuestion.prompt, options: pendingQuestion.options }));
      if (pendingQuestion.map && pendingQuestion.map.candidates.length >= 2) {
        console.log("LANTERN_MAP_QUESTION=" + JSON.stringify({ from: pendingQuestion.map.fromLabel, candidates: pendingQuestion.map.candidates.map((candidate) => candidate.name), correctNodeId: pendingQuestion.map.correctNodeId }));
        await api.dispatchMessage(key, { type: "answer-question-node", nodeId: pendingQuestion.map.correctNodeId });
        state = api.getStates()[key];
        assert.ok(state.question && state.question.answered && state.question.correct === true, "expected correct map answer feedback");
        console.log("LANTERN_MAP_ANSWER_OK");
      } else {
        await api.dispatchMessage(key, { type: "answer-question", optionIndex: pendingQuestion.correctIndex });
        state = api.getStates()[key];
        assert.ok(state.question && state.question.answered && state.question.correct === true, "expected correct answer feedback");
      }
      console.log("LANTERN_QUESTION_ANSWERED_CORRECT");
      await api.dispatchMessage(key, { type: "continue-question" });
      state = api.getStates()[key];
      assert.strictEqual(state.kind, "touring");
      assert.strictEqual(state.currentStop, 1, "expected Continue to advance to stop 1");
      console.log("LANTERN_CONTINUE_OK currentStop=" + state.currentStop);
    } else {
      assert.strictEqual(state.currentStop, 1, "expected Next to advance to stop 1 when no question is present");
      console.log("LANTERN_NEXT_ADVANCED currentStop=" + state.currentStop);
    }

    if (!state.finished && state.currentStop < state.tour.stops.length - 1) {
      await api.dispatchMessage(key, { type: "next" });
      state = api.getStates()[key];
      if (state.question && !state.question.answered) {
        await api.dispatchMessage(key, { type: "skip-question" });
        state = api.getStates()[key];
        assert.ok(state.currentStop === 2 || state.finished, "expected Skip question to advance");
        console.log("LANTERN_SKIP_OK currentStop=" + state.currentStop);
      }
    }

    // open-in-file on the current stop: native editor opens beside with the span selected
    const currentStop = state.tour.stops[state.currentStop];
    const span = parseSpan(currentStop.span);
    await api.dispatchMessage(key, { type: "open-in-file", path: currentStop.path, span: currentStop.span });
    const editor = vscode.window.activeTextEditor;
    assert.ok(editor, "expected an active native editor after open-in-file");
    assert.ok(editor.document.uri.fsPath.endsWith(currentStop.path), "expected " + currentStop.path + ", got " + editor.document.uri.fsPath);
    assert.ok(span, "expected a parseable span");
    assert.strictEqual(editor.selection.start.line, span.start - 1, "expected span start line selected");
    console.log("LANTERN_OPEN_IN_FILE_OK=" + JSON.stringify({ path: currentStop.path, selectionStart: editor.selection.start.line, selectionEnd: editor.selection.end.line }));
    const tabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs.map((tab) => tab.label));
    assert.ok(tabs.includes("Lantern"), "expected the Lantern tab to stay open; got " + JSON.stringify(tabs));

    // Ask OpenCode at the current stop (real agent; skipped when LANTERN_SMOKE_ASK=0)
    if (process.env.LANTERN_SMOKE_ASK !== "0") {
      const askStart = Date.now();
      await api.dispatchMessage(key, { type: "ask", question: "Why does this stop matter in this flow?" });
      const afterAsk = api.getStates()[key];
      const last = afterAsk.messages[afterAsk.messages.length - 1];
      console.log("LANTERN_ASK_RESULT=" + JSON.stringify({
        elapsedMs: Date.now() - askStart,
        messages: afterAsk.messages.slice(-2).map((m) => ({ role: m.role, stopTitle: m.stopTitle, text: (m.text || "").slice(0, 200), detail: m.detail })),
      }));
      assert.strictEqual(afterAsk.kind, "touring");
      assert.strictEqual(afterAsk.asking, null, "expected asking to clear");
      assert.ok(afterAsk.messages.some((m) => m.role === "you"), "expected the student message");
      assert.ok(last && last.role === "guide", "expected a guide answer, got " + JSON.stringify(last));
      assert.ok(last.text.length > 0, "expected a non-empty answer");
      console.log("LANTERN_ASK_OK");
    }

    // Finish: jump to the last stop, Next -> Finish state, then Start over
    await api.dispatchMessage(key, { type: "select-stop", stopIndex: state.tour.stops.length - 1 });
    state = api.getStates()[key];
    assert.strictEqual(state.currentStop, state.tour.stops.length - 1);
    await api.dispatchMessage(key, { type: "next" });
    state = api.getStates()[key];
    assert.strictEqual(state.finished, true, "expected Finish tour to complete the tour");
    console.log("LANTERN_FINISH_OK");
    await api.dispatchMessage(key, { type: "start-over" });
    state = api.getStates()[key];
    assert.strictEqual(state.finished, false);
    assert.strictEqual(state.currentStop, 0);
    assert.deepStrictEqual(state.visited, []);
    console.log("LANTERN_START_OVER_OK");
    console.log("LANTERN_SMOKE_TOUR_OK");
  } else {
    const states = await waitForState(api, (s) => s.kind === "proposing" || s.kind === "error" || s.kind === "choosing" || s.kind === "touring");
    console.log("LANTERN_STATES=" + JSON.stringify(states));
    const state = states[key];
    assert.ok(state, "panel posted a state for the workspace folder; got keys " + JSON.stringify(Object.keys(states)));
    if (expected === "graph-missing") {
      assert.strictEqual(state.kind, "error", "expected error state, got " + JSON.stringify(state));
      assert.strictEqual(state.errorClass, "graph-missing", "expected graph-missing, got " + JSON.stringify(state));
      if (process.env.LANTERN_SMOKE_BUILD === "1") {
        assert.strictEqual(typeof api.dispatchAction, "function", "activate exposes dispatchAction for host tests");
        await api.dispatchAction(key, "build");
        const after = await waitForState(api, (s) => s.kind === "choosing" || s.kind === "proposing" || s.kind === "error", 60000);
        console.log("LANTERN_STATES_AFTER_BUILD=" + JSON.stringify(after));
        const finalState = after[key];
        assert.ok(finalState.kind === "choosing" || finalState.kind === "proposing", "expected choosing/proposing after real trail build, got " + JSON.stringify(finalState));
        console.log("LANTERN_SMOKE_BUILD_OK");
      }
    } else if (expected === "proposing" || expected === "choosing") {
      assert.ok(state.kind === expected || state.kind === "choosing", "expected " + expected + ", got " + JSON.stringify(state));
    } else {
      assert.strictEqual(state.kind, "error", "expected error state, got " + JSON.stringify(state));
      assert.strictEqual(state.errorClass, expected, "expected " + expected + ", got " + JSON.stringify(state));
    }
  }
  const tabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs.map((tab) => tab.label));
  assert.ok(tabs.includes("Lantern"), "expected a Lantern tab; got " + JSON.stringify(tabs));
  console.log("LANTERN_SMOKE_OK " + expected);
};
