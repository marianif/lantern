const vscode = require("vscode");
const assert = require("node:assert");

async function waitForState(api, predicate, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  let states = {};
  while (Date.now() < deadline) {
    states = api.getStates();
    if (Object.values(states).some(predicate)) return states;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return states;
}

exports.run = async function () {
  const expected = process.env.LANTERN_SMOKE_EXPECT || "proposing";
  const ext = vscode.extensions.getExtension("local.lantern");
  assert.ok(ext, "local.lantern extension is loaded");
  const api = await ext.activate();
  assert.ok(api && typeof api.getStates === "function", "activate returns LanternApi");
  await vscode.commands.executeCommand("lantern.open");
  const states = await waitForState(api, (s) => s.kind === "proposing" || s.kind === "error");
  console.log("LANTERN_STATES=" + JSON.stringify(states));
  const folders = vscode.workspace.workspaceFolders || [];
  assert.strictEqual(folders.length, 1, "expected one workspace folder");
  const key = folders[0].uri.fsPath;
  const state = states[key];
  assert.ok(state, "panel posted a state for the workspace folder; got keys " + JSON.stringify(Object.keys(states)));
  if (expected === "proposing") {
    assert.strictEqual(state.kind, "proposing", "expected proposing after real trail status, got " + JSON.stringify(state));
  } else if (expected === "graph-missing") {
    assert.strictEqual(state.kind, "error", "expected error state, got " + JSON.stringify(state));
    assert.strictEqual(state.errorClass, "graph-missing", "expected graph-missing, got " + JSON.stringify(state));
    if (process.env.LANTERN_SMOKE_BUILD === "1") {
      assert.strictEqual(typeof api.dispatchAction, "function", "activate exposes dispatchAction for host tests");
      await api.dispatchAction(key, "build");
      const after = await waitForState(api, (s) => s.kind === "proposing" || s.kind === "error");
      console.log("LANTERN_STATES_AFTER_BUILD=" + JSON.stringify(after));
      assert.strictEqual(after[key].kind, "proposing", "expected proposing after real trail build, got " + JSON.stringify(after[key]));
      console.log("LANTERN_SMOKE_BUILD_OK");
    }
  } else {
    assert.strictEqual(state.kind, "error", "expected error state, got " + JSON.stringify(state));
    assert.strictEqual(state.errorClass, expected, "expected " + expected + ", got " + JSON.stringify(state));
  }
  const tabs = vscode.window.tabGroups.all.flatMap((group) => group.tabs.map((tab) => tab.label));
  assert.ok(tabs.includes("Lantern"), "expected a Lantern tab; got " + JSON.stringify(tabs));
  console.log("LANTERN_SMOKE_OK " + expected);
};