import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { ChoosingState, TouringState, UiState } from "../src/shared/messages";
import {
  AgentError,
  type AgentEvent,
  type AgentRunRequest,
  type AgentRunner,
} from "../src/agent/agent";
import { GLOSSARY_TIMEOUT_MS } from "../src/agent/config";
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
  constructor(private readonly steps: Array<{ text?: string; error?: Error }>) {}
  async *run(req: AgentRunRequest): AsyncIterable<AgentEvent> {
    this.calls.push(req);
    const step = this.steps[this.index++];
    if (!step) throw new Error(`No scripted response for call ${this.index}`);
    if (step.error) throw step.error;
    const sessionID = req.sessionId ?? "ses_glossary";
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

function glossaryJson(): string {
  return JSON.stringify({
    terms: [
      {
        term: "Expense",
        definition: "The record created and saved by the flow.",
        path: "src/model.ts",
        line: 6,
      },
      {
        term: "Hydration",
        definition: "Rebuilds the stored rows into the application state.",
        path: "src/store.ts",
        line: 3,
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
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-glossary-session-"));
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

async function startTouring(agent: AgentRunner, store: LanternStore) {
  const session = makeSession(agent, store);
  await session.guide.start();
  const choosing = lastChoosing(session.states);
  await session.guide.chooseFlow(choosing.flows[0]!.id);
  return { ...session, tourId: lastTouring(session.states).tour.id };
}

describe("GuideSession — concept glossary", () => {
  it("builds the glossary on demand, persists it, reuses the tour session and restores it on reopen", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }, { text: glossaryJson() }]);
    const { guide, states, tourId } = await startTouring(agent, store);
    expect(lastTouring(states).glossary).toBeNull();

    await guide.buildGlossary();
    const state = lastTouring(states);
    expect(state.glossary?.loading).toBe(false);
    expect(state.glossary?.error).toBeUndefined();
    expect(state.glossary?.terms?.map((term) => term.term)).toEqual(["Expense", "Hydration"]);
    expect(state.glossary?.terms?.[0]).toEqual({
      term: "Expense",
      definition: "The record created and saved by the flow.",
      path: "src/model.ts",
      line: 6,
    });
    expect(agent.calls).toHaveLength(3);
    expect(agent.calls[2]!.title).toBe("Lantern — glossary");
    expect(agent.calls[2]!.timeoutMs).toBe(GLOSSARY_TIMEOUT_MS);
    expect(agent.calls[2]!.sessionId).toBe("ses_glossary");
    expect(agent.calls[2]!.prompt).toContain("Build a short concept glossary");
    expect(agent.calls[2]!.prompt).toContain("Numbered source excerpts");
    expect(store.loadGlossary(tourId)?.terms).toEqual(state.glossary?.terms);

    const reopened = makeSession(new ScriptAgent([]), store);
    await reopened.guide.start();
    const choosing = lastChoosing(reopened.states);
    expect(choosing.currentTour).toMatchObject({ id: tourId, stopCount: 3 });
    await reopened.guide.resumeTour(tourId);
    const restored = lastTouring(reopened.states);
    expect(restored.glossary).toEqual({ terms: state.glossary?.terms, loading: false });
  });

  it("maps a timeout inline and keeps the tour usable for Retry", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([
      { text: proposalsJson() },
      { text: tourJson() },
      { error: new AgentError("agent-timeout", "OpenCode timed out") },
      { text: glossaryJson() },
    ]);
    const { guide, states, tourId } = await startTouring(agent, store);
    await guide.buildGlossary();
    let state = lastTouring(states);
    expect(state.glossary).toMatchObject({ loading: false, error: "The guide is not responding." });
    expect(state.glossary?.terms).toBeUndefined();
    expect(store.loadGlossary(tourId)).toBeNull();

    await guide.buildGlossary();
    state = lastTouring(states);
    expect(state.glossary?.error).toBeUndefined();
    expect(state.glossary?.terms?.map((term) => term.term)).toEqual(["Expense", "Hydration"]);
    expect(agent.calls).toHaveLength(4);
  });

  it("does not build a glossary after the tour is finished", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    const { guide, states } = await startTouring(agent, store);
    await guide.selectStop(2);
    await guide.next();
    expect(lastTouring(states).finished).toBe(true);
    await guide.buildGlossary();
    expect(lastTouring(states).glossary).toBeNull();
    expect(agent.calls).toHaveLength(2);
  });
});
