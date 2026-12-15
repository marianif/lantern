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

exports.run = async function () {
  const expected = process.env.LANTERN_SMOKE_EXPECT || "touring";
  const ext = vscode.extensions.getExtension("local.lantern");
  assert.ok(ext, "local.lantern extension is loaded");
  const api = await ext.activate();
  assert.ok(api && typeof api.getStates === "function", "activate returns LanternApi");
  await vscode.commands.executeCommand("lantern.open");
  const folders = vscode.workspace.workspaceFolders || [];
  assert.strictEqual(folders.length, 1, "expected one workspace folder");
  const key = folders[0].uri.fsPath;

  if (expected === "touring") {
    let states = await waitForState(api, (s) => s.kind === "choosing" || s.kind === "error", 180000);
    console.log("LANTERN_STATES_PROPOSALS=" + JSON.stringify(states));
    const choosing = states[key];
    assert.ok(choosing, "panel posted a state for the workspace folder; got keys " + JSON.stringify(Object.keys(states)));
    assert.strictEqual(choosing.kind, "choosing", "expected choosing after proposals, got " + JSON.stringify(choosing));
    assert.ok(Array.isArray(choosing.flows) && choosing.flows.length >= 1 && choosing.flows.length <= 5, "expected 1-5 usable flows, got " + JSON.stringify(choosing.flows));
    const flow = choosing.flows[0];
    console.log("LANTERN_CHOSEN_FLOW=" + JSON.stringify({ id: flow.id, title: flow.title, goal: flow.goal, startNodeId: flow.startNodeId }));
    assert.strictEqual(typeof api.dispatchMessage, "function", "activate exposes dispatchMessage for host tests");
    await api.dispatchMessage(key, { type: "choose-flow", flowId: flow.id });
    const after = await waitForState(api, (s) => s.kind === "touring" || s.kind === "error", 330000);
    console.log("LANTERN_STATES_TOUR=" + JSON.stringify(after));
    const touring = after[key];
    assert.ok(touring, "panel posted a state after tour generation");
    assert.strictEqual(touring.kind, "touring", "expected touring after generation, got " + JSON.stringify(touring));
    assert.ok(touring.tour.stops.length >= 3 && touring.tour.stops.length <= 10, "expected 3-10 stops");
    console.log("LANTERN_TOUR=" + JSON.stringify({
      id: touring.tour.id,
      title: touring.tour.title,
      stopCount: touring.tour.stops.length,
      stops: touring.tour.stops.map((s) => ({ order: s.order, nodeId: s.nodeId, title: s.title, relation: s.relationFromPrevious })),
    }));
    console.log("LANTERN_SMOKE_TOUR_OK");
    assert.strictEqual(touring.currentStop, 0);
    await api.dispatchMessage(key, { type: "select-stop", stopIndex: 1 });
    const moved = api.getStates()[key];
    assert.strictEqual(moved.kind, "touring");
    assert.strictEqual(moved.currentStop, 1);
    console.log("LANTERN_SELECT_STOP_OK");
  } else {
    const states = await waitForState(api, (s) => s.kind === "proposing" || s.kind === "error" || s.kind === "choosing");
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
        if (finalState.kind === "proposing" && api.dispatchMessage) {
          // With the M3 agent the tab may move on from proposing to choosing; allow either.
        }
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