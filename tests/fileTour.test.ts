import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { ChoosingState, ErrorState, TouringState, UiState } from "../src/shared/messages";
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
    const sessionID = req.sessionId ?? "ses_file";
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

function fileTourJson(): string {
  return JSON.stringify({
    title: "Inside the store",
    goal: "Read src/store.ts from save to report.",
    stops: [
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Starts the store API.", relationFromPrevious: null },
      {
        nodeId: "src/store.ts#updateExpense",
        title: "Update",
        why: "Updates a record.",
        relationFromPrevious: "conceptual",
        jumpNote: "Next function in the file.",
      },
      {
        nodeId: "src/store.ts#reportExpense",
        title: "Report",
        why: "Formats a record.",
        relationFromPrevious: "conceptual",
        jumpNote: "Last function in the file.",
      },
    ],
  });
}

function invalidFileTourJson(): string {
  return JSON.stringify({
    title: "Inside the store",
    goal: "Read src/store.ts from save to report.",
    stops: [
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Starts the store API.", relationFromPrevious: null },
      {
        nodeId: "src/store.ts#updateExpense",
        title: "Update",
        why: "Updates a record.",
        relationFromPrevious: "conceptual",
        jumpNote: "Next function in the file.",
      },
      {
        nodeId: "src/model.ts#Expense",
        title: "Outside",
        why: "Leaves the file.",
        relationFromPrevious: "conceptual",
        jumpNote: "Outside the file.",
      },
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
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-file-tour-"));
  tempDirs.push(base);
  return LanternStore.forRepo(base, FIXTURE_ROOT);
}

function makeSession(agent: AgentRunner, store: LanternStore, getActiveFile?: () => string | null) {
  const states: UiState[] = [];
  const guide = new GuideSession({
    root: FIXTURE_ROOT,
    trail: genPort(),
    agent,
    store,
    post: (state) => states.push(state),
    openSettings: () => {},
    ...(getActiveFile ? { getActiveFile } : {}),
  });
  return { guide, states };
}

function lastTouring(states: UiState[]): TouringState {
  const state = states[states.length - 1];
  if (state.kind !== "touring") throw new Error(`expected touring, got ${state.kind}`);
  return state;
}

describe("GuideSession — file tour", () => {
  it("exposes the active file in choosing, with availability from the graph, and refreshes on editor changes", async () => {
    let active = "src/store.ts";
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }]);
    const { guide, states } = makeSession(agent, store, () => active);
    await guide.start();
    const choosing = states[states.length - 1] as ChoosingState;
    expect(choosing.kind).toBe("choosing");
    expect(choosing.activeFile).toEqual({ path: "src/store.ts", available: true });

    active = "src/model.ts";
    guide.refreshActiveFile();
    const unavailable = states[states.length - 1] as ChoosingState;
    expect(unavailable.kind).toBe("choosing");
    expect(unavailable.activeFile).toEqual({ path: "src/model.ts", available: false });

    active = "src/store.ts";
    guide.refreshActiveFile();
    expect((states[states.length - 1] as ChoosingState).activeFile).toEqual({ path: "src/store.ts", available: true });
    expect(agent.calls).toHaveLength(1);
  });

  it("starts a file tour from choosing, persists its file scope and restores it on reopen", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: fileTourJson() }]);
    const { guide, states } = makeSession(agent, store, () => "src/store.ts");
    await guide.start();
    await guide.startFileTour("src/store.ts");
    const state = lastTouring(states);
    expect(state.tour.scope).toEqual({ kind: "file", path: "src/store.ts" });
    expect(state.tour.goalSource).toBe("file");
    expect(state.tour.stops.map((stop) => stop.nodeId)).toEqual([
      "src/store.ts#saveExpense",
      "src/store.ts#updateExpense",
      "src/store.ts#reportExpense",
    ]);
    expect(agent.calls).toHaveLength(2);
    expect(agent.calls[1].prompt).toContain("Plan a guided reading tour of ONE file");
    expect(agent.calls[1].prompt).toContain("File: src/store.ts");
    expect(agent.calls[1].prompt).not.toContain("src/ui.ts#submitExpense");
    expect(store.loadTour(state.tour.id)).toEqual(state.tour);
    expect(store.getCurrentTourId()).toBe(state.tour.id);

    const reopened = makeSession(new ScriptAgent([]), store);
    await reopened.guide.start();
    const choosing = reopened.states[reopened.states.length - 1]!;
    expect(choosing.kind).toBe("choosing");
    if (choosing.kind === "choosing") {
      expect(choosing.currentTour).toMatchObject({
        id: state.tour.id,
        title: state.tour.title,
        currentStop: 0,
        stopCount: 3,
        stopTitle: state.tour.stops[0]!.title,
        stopSpan: state.tour.stops[0]!.span,
      });
      expect(choosing.recentTours.some((tour) => tour.id === state.tour.id)).toBe(true);
    }
    await reopened.guide.resumeTour(state.tour.id);
    const restored = lastTouring(reopened.states);
    expect(restored.tour.scope).toEqual({ kind: "file", path: "src/store.ts" });
    expect(restored.currentStop).toBe(0);
  });

  it("maps a file with fewer than 3 symbols to the file-not-tourable error without calling the agent", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }]);
    const { guide, states } = makeSession(agent, store);
    await guide.start();
    await guide.startFileTour("src/model.ts");
    const state = states[states.length - 1] as ErrorState;
    expect(state.kind).toBe("error");
    expect(state.errorClass).toBe("file-not-tourable");
    expect(state.message).toBe("This file cannot be toured with the current code map.");
    expect(state.detail).toBe("Only 2 symbols in src/model.ts; a tour needs at least 3.");
    expect(state.actions).toEqual([{ id: "choose-another-flow", label: "Choose another flow" }]);
    expect(agent.calls).toHaveLength(1);
  });

  it("keeps the file scope on retry after an invalid draft and on regenerate", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([
      { text: proposalsJson() },
      { text: invalidFileTourJson() },
      { text: invalidFileTourJson() },
      { text: fileTourJson() },
      { text: fileTourJson() },
    ]);
    const { guide, states } = makeSession(agent, store);
    await guide.start();
    await guide.startFileTour("src/store.ts");
    const failed = states[states.length - 1] as ErrorState;
    expect(failed.kind).toBe("error");
    expect(failed.errorClass).toBe("tour-invalid");
    expect(agent.calls).toHaveLength(3);
    expect(agent.calls[2].prompt).toContain("V13");

    await guide.handleAction("retry");
    const retried = lastTouring(states);
    expect(retried.tour.scope).toEqual({ kind: "file", path: "src/store.ts" });
    expect(agent.calls).toHaveLength(4);
    expect(agent.calls[3].prompt).toContain("File: src/store.ts");

    await guide.handleAction("regenerate-tour");
    const regenerated = lastTouring(states);
    expect(regenerated.tour.scope).toEqual({ kind: "file", path: "src/store.ts" });
    expect(regenerated.tour.id).not.toBe(retried.tour.id);
    expect(agent.calls).toHaveLength(5);
    expect(agent.calls[4].prompt).toContain("File: src/store.ts");
  });
});
