import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { ChoosingState, TouringState, UiState } from "../src/shared/messages";
import type { AgentEvent, AgentRunRequest, AgentRunner } from "../src/agent/agent";
import { LanternStore } from "../src/storage/store";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

class ScriptAgent implements AgentRunner {
  calls: AgentRunRequest[] = [];
  private index = 0;
  constructor(private readonly steps: Array<{ text?: string }>) {}
  async *run(req: AgentRunRequest): AsyncIterable<AgentEvent> {
    this.calls.push(req);
    const step = this.steps[this.index++];
    if (!step) throw new Error(`No scripted response for call ${this.index}`);
    const sessionID = req.sessionId ?? "ses_entry";
    yield { type: "step_start", sessionID };
    if (step.text !== undefined) yield { type: "text", sessionID, text: step.text };
    yield { type: "step_finish", sessionID };
  }
}

function proposalsJson(): string {
  return JSON.stringify({
    flows: [
      { title: "Save an expense", goal: "Follow submitExpense to the model.", startNodeId: "src/ui.ts#submitExpense" },
      { title: "Report an expense", goal: "Format an expense.", startNodeId: "src/store.ts#reportExpense" },
      { title: "The Expense model", goal: "Where the shape is declared.", startNodeId: "src/model.ts#Expense" },
    ],
  });
}

function tourJson(): string {
  return JSON.stringify({
    title: "How an expense is saved",
    goal: "Follow an expense from submit to the model.",
    stops: [
      { nodeId: "src/ui.ts#submitExpense", title: "Entry point", why: "submitExpense starts the flow.", relationFromPrevious: null },
      { nodeId: "src/store.ts#saveExpense", title: "Save the expense", why: "saveExpense builds the record.", relationFromPrevious: "calls" },
      { nodeId: "src/model.ts#createExpense", title: "Create the expense", why: "createExpense returns the object.", relationFromPrevious: "calls" },
    ],
  });
}

function genPort(): TrailPort {
  return {
    status: async () => ({ codeMap: { nodes: 10, inSync: true } }),
    build: async () => {},
    snapshot: () => fixture.snapshot,
    graphStamp: () => fixture.stamp,
    map: async () => ({}),
    ask: async (query) => ({ query, hits: [{ kind: "symbol", pointer: "src/ui.ts:L3-L6" }] }),
  };
}

function makeStore(): LanternStore {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-entry-session-"));
  tempDirs.push(base);
  return LanternStore.forRepo(base, FIXTURE_ROOT);
}

function makeSession(agent: AgentRunner, store: LanternStore) {
  const states: UiState[] = [];
  const guide = new GuideSession({
    root: FIXTURE_ROOT,
    trail: genPort(),
    agent,
    store,
    post: (state) => states.push(state),
    openSettings: () => {},
  });
  return { guide, states };
}

function lastChoosing(states: UiState[]): ChoosingState {
  const state = states[states.length - 1];
  if (state.kind !== "choosing") throw new Error(`expected choosing, got ${state.kind}`);
  return state;
}

function lastTouring(states: UiState[]): TouringState {
  const state = states[states.length - 1];
  if (state.kind !== "touring") throw new Error(`expected touring, got ${state.kind}`);
  return state;
}

describe("GuideSession — deterministic entry points", () => {
  it("exposes discovered entry-point chapters in choosing and starts a flow from the chosen node", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    const { guide, states } = makeSession(agent, store);
    await guide.start();
    const choosing = lastChoosing(states);
    expect(Array.isArray(choosing.entryPoints)).toBe(true);
    expect(choosing.entryPoints!.length).toBeGreaterThanOrEqual(1);
    expect(choosing.entryPoints!.length).toBeLessThanOrEqual(4);
    expect(choosing.entryPoints).toContainEqual({
      nodeId: "src/ui.ts#submitExpense",
      name: "submitExpense",
      path: "src/ui.ts",
      span: "L3-L6",
      reason: "UI entry",
    });

    await guide.chooseEntryPoint("src/nope.ts#missing");
    expect(states[states.length - 1]!.kind).toBe("choosing");
    expect(agent.calls).toHaveLength(1);

    await guide.chooseEntryPoint("src/ui.ts#submitExpense");
    const touring = lastTouring(states);
    expect(touring.tour.goalSource).toBe("proposal");
    expect(touring.tour.stops.map((stop) => stop.nodeId)).toEqual([
      "src/ui.ts#submitExpense",
      "src/store.ts#saveExpense",
      "src/model.ts#createExpense",
    ]);
    expect(agent.calls).toHaveLength(2);
    expect(agent.calls[1].prompt).toContain("Flow: Start at submitExpense");
    expect(agent.calls[1].prompt).toContain("Goal: Read the flow that starts at submitExpense (UI entry).");
    expect(agent.calls[1].prompt).toContain("Start node: src/ui.ts#submitExpense");
  });

  it("falls back to entry-point chapters when proposals fail after repair, without showing an error", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: "not json" }, { text: "still not json" }, { text: tourJson() }]);
    const { guide, states } = makeSession(agent, store);
    await guide.start();
    const choosing = lastChoosing(states);
    expect(choosing.flows).toEqual([]);
    expect(choosing.entryPoints!.some((entry) => entry.nodeId === "src/ui.ts#submitExpense")).toBe(true);
    expect(states.some((state) => state.kind === "error")).toBe(false);
    expect(agent.calls).toHaveLength(2);

    await guide.chooseEntryPoint("src/ui.ts#submitExpense");
    lastTouring(states);
    expect(agent.calls).toHaveLength(3);
    expect(agent.calls[2].prompt).toContain("Flow: Start at submitExpense");
  });
});
