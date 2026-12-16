import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  AgentCancelledError,
  AgentError,
  type AgentEvent,
  type AgentRunRequest,
  type AgentRunner,
} from "../src/agent/agent";
import { PROPOSAL_TIMEOUT_MS, TOUR_TIMEOUT_MS } from "../src/agent/config";
import type { TrailAskResult, TrailMap } from "../src/trail/TrailAdapter";
import { GenerationError, generateProposals, generateTour, type TrailContextSource } from "../src/tours/generate";
import { LanternStore } from "../src/storage/store";
import { loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

interface ScriptStep {
  text?: string;
  error?: Error;
  onRun?: (req: AgentRunRequest) => void;
}

class ScriptedAgent implements AgentRunner {
  calls: AgentRunRequest[] = [];
  constructor(private readonly steps: ScriptStep[]) {}
  async *run(req: AgentRunRequest): AsyncIterable<AgentEvent> {
    const step = this.steps[this.calls.length];
    this.calls.push(req);
    if (!step) throw new Error(`No scripted response for call ${this.calls.length}`);
    step.onRun?.(req);
    if (step.error) throw step.error;
    const sessionID = req.sessionId ?? "ses_fake_1";
    yield { type: "step_start", sessionID };
    if (step.text !== undefined) yield { type: "text", sessionID, text: step.text };
    yield { type: "step_finish", sessionID };
  }
}

function makeTrail(askResult?: TrailAskResult) {
  let stamp = fixture.stamp;
  const askCalls: Array<{ query: string; limit?: number }> = [];
  const trail: TrailContextSource = {
    snapshot: () => fixture.snapshot,
    graphStamp: () => stamp,
    map: async () => ({}) as TrailMap,
    ask: async (query, limit) => {
      askCalls.push({ query, ...(limit !== undefined ? { limit } : {}) });
      return askResult ?? { query, hits: [] };
    },
  };
  return { trail, setStamp: (next: string) => (stamp = next), askCalls };
}

function makeStore() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-store-"));
  tempDirs.push(base);
  return LanternStore.forRepo(base, fixture.root);
}

const NOW = new Date("2026-12-15T12:00:00.000Z");
let counter = 0;
const nextId = () => `00000000-0000-4000-8000-${String(++counter).padStart(12, "0")}`;

function validProposals(): Record<string, unknown> {
  return {
    flows: [
      { title: "Save an expense", goal: "Follow submitExpense to the model.", startNodeId: "src/ui.ts#submitExpense" },
      { title: "Report an expense", goal: "Format an expense.", startNodeId: "src/store.ts#reportExpense" },
      { title: "The Expense model", goal: "Where the shape is declared.", startNodeId: "src/model.ts#Expense" },
    ],
  };
}

const flow = {
  id: "00000000-0000-4000-8000-000000000099",
  title: "Save an expense",
  goal: "Follow submitExpense to the model.",
  startNodeId: "src/ui.ts#submitExpense",
  startPath: "src/ui.ts",
};

function validTourDraft(): Record<string, unknown> {
  return {
    title: "How an expense is saved",
    goal: "Follow an expense from submit to the model.",
    stops: [
      { nodeId: "src/ui.ts#submitExpense", title: "Entry", why: "Start here.", relationFromPrevious: null },
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "It saves the expense.", relationFromPrevious: "calls" },
      { nodeId: "src/model.ts#createExpense", title: "Create", why: "It creates the record.", relationFromPrevious: "calls" },
    ],
  };
}

function deps(agent: AgentRunner, trail: TrailContextSource, store?: LanternStore) {
  return {
    root: fixture.root,
    trail,
    agent,
    ...(store ? { store } : {}),
    now: () => NOW,
    newId: nextId,
  };
}

describe("generateProposals", () => {
  it("runs the agent once with the proposal prompt, validates, persists and uses the injected stamp", async () => {
    const trail = makeTrail();
    const store = makeStore();
    const agent = new ScriptedAgent([{ text: JSON.stringify(validProposals()) }]);
    const set = await generateProposals(deps(agent, trail.trail, store));
    expect(set.flows).toHaveLength(3);
    expect(set.graphStamp).toBe(fixture.stamp);
    expect(set.generatedAt).toBe(NOW.toISOString());
    expect(set.flows[0]).toMatchObject({ title: "Save an expense", startPath: "src/ui.ts" });
    expect(set.flows[0].id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(agent.calls).toHaveLength(1);
    expect(agent.calls[0].title).toBe("Lantern — proposals");
    expect(agent.calls[0].timeoutMs).toBe(PROPOSAL_TIMEOUT_MS);
    expect(agent.calls[0].prompt).toContain("Graph context:");
    expect(agent.calls[0].prompt).toContain("## Hub");
    expect(store.loadProposalSet(fixture.stamp)).toEqual(set);
  });

  it("includes the student goal and ask seed hits when a goal is given (fenced JSON accepted)", async () => {
    const askResult: TrailAskResult = {
      query: "how is an expense saved",
      hits: [{ kind: "symbol", pointer: "src/ui.ts:L3-L6", title: "submitExpense" }],
    };
    const trail = makeTrail(askResult);
    const agent = new ScriptedAgent([{ text: "```json\n" + JSON.stringify(validProposals()) + "\n```" }]);
    await generateProposals(deps(agent, trail.trail), { goal: "  how is an expense saved  " });
    expect(trail.askCalls).toEqual([{ query: "how is an expense saved", limit: 8 }]);
    expect(agent.calls[0].prompt).toContain("Student goal: how is an expense saved");
    expect(agent.calls[0].prompt).toContain('Seed hits for goal "how is an expense saved"');
    expect(agent.calls[0].prompt).toContain("src/ui.ts#submitExpense");
  });

  it("repairs invalid JSON once in the same session, then succeeds", async () => {
    const trail = makeTrail();
    const agent = new ScriptedAgent([
      { text: "Sorry, I cannot produce JSON." },
      { text: JSON.stringify(validProposals()) },
    ]);
    const set = await generateProposals(deps(agent, trail.trail));
    expect(set.flows).toHaveLength(3);
    expect(agent.calls).toHaveLength(2);
    expect(agent.calls[1].sessionId).toBe("ses_fake_1");
    expect(agent.calls[1].title).toBe("Lantern — proposals");
    expect(agent.calls[1].prompt).toContain("Previous output:\nSorry, I cannot produce JSON.");
    expect(agent.calls[1].prompt).toContain("Validation errors:");
  });

  it("fails with agent-nonjson after one repair when no JSON is ever produced", async () => {
    const trail = makeTrail();
    const agent = new ScriptedAgent([{ text: "nope" }, { text: "still nope" }]);
    let caught: unknown;
    try {
      await generateProposals(deps(agent, trail.trail));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GenerationError);
    expect((caught as GenerationError).failureClass).toBe("agent-nonjson");
    expect(agent.calls).toHaveLength(2);
  });

  it("repairs validation errors and fails with no-proposals after the retry, including V3 in the repair prompt", async () => {
    const trail = makeTrail();
    const invalid = { flows: [{ title: "Only one", goal: "Too few.", startNodeId: "src/ui.ts#submitExpense" }] };
    const repaired = new ScriptedAgent([{ text: JSON.stringify(invalid) }, { text: JSON.stringify(validProposals()) }]);
    const ok = await generateProposals(deps(repaired, trail.trail));
    expect(ok.flows).toHaveLength(3);
    expect(repaired.calls).toHaveLength(2);
    expect(repaired.calls[1].prompt).toContain("V3");

    const failing = new ScriptedAgent([{ text: JSON.stringify(invalid) }, { text: JSON.stringify(invalid) }]);
    let caught: unknown;
    try {
      await generateProposals(deps(failing, trail.trail));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GenerationError);
    expect((caught as GenerationError).failureClass).toBe("no-proposals");
    expect((caught as GenerationError).issues.some((issue) => issue.code === "V3")).toBe(true);
    expect(failing.calls).toHaveLength(2);
  });

  it("propagates stale without retrying", async () => {
    const trail = makeTrail();
    const agent = new ScriptedAgent([
      {
        text: JSON.stringify(validProposals()),
        onRun: () => trail.setStamp("ffffffffffffffff"),
      },
    ]);
    await expect(generateProposals(deps(agent, trail.trail))).rejects.toMatchObject({ failureClass: "stale" });
    expect(agent.calls).toHaveLength(1);
  });
});

describe("generateTour", () => {
  it("builds the slice for a flow, runs the agent, validates, saves and stores the session id", async () => {
    const trail = makeTrail();
    const store = makeStore();
    const agent = new ScriptedAgent([{ text: JSON.stringify(validTourDraft()) }]);
    const tour = await generateTour(deps(agent, trail.trail, store), { flow });
    expect(tour.stops.map((stop) => stop.nodeId)).toEqual([
      "src/ui.ts#submitExpense",
      "src/store.ts#saveExpense",
      "src/model.ts#createExpense",
    ]);
    expect(tour.stops.map((stop) => stop.relationFromPrevious)).toEqual([null, "calls", "calls"]);
    expect(tour.agentSession).toEqual({ backend: "opencode", sessionId: "ses_fake_1" });
    const codexAgent = new ScriptedAgent([{ text: JSON.stringify(validTourDraft()) }]);
    const codexTour = await generateTour(
      { ...deps(codexAgent, trail.trail), agentBackend: "codex" },
      { flow },
    );
    expect(codexTour.agentSession).toEqual({ backend: "codex", sessionId: "ses_fake_1" });
    expect(tour.graphStamp).toBe(fixture.stamp);
    expect(agent.calls).toHaveLength(1);
    expect(agent.calls[0].title).toBe("Lantern — tour");
    expect(agent.calls[0].timeoutMs).toBe(TOUR_TIMEOUT_MS);
    expect(agent.calls[0].prompt).toContain("Flow: Save an expense");
    expect(agent.calls[0].prompt).toContain("Start node: src/ui.ts#submitExpense");
    expect(agent.calls[0].prompt).toContain("Starting map:\nSeed: src/ui.ts#submitExpense");
    expect(store.loadTour(tour.id)).toEqual(tour);
  });

  it("repairs an invalid draft (last-stop question V8) once and succeeds", async () => {
    const trail = makeTrail();
    const bad = validTourDraft() as { stops: Array<Record<string, unknown>> };
    bad.stops[2].question = { prompt: "Where do we go next?", options: ["a", "b"], correctIndex: 0, explanation: "x" };
    const agent = new ScriptedAgent([{ text: JSON.stringify(bad) }, { text: JSON.stringify(validTourDraft()) }]);
    const tour = await generateTour(deps(agent, trail.trail), { flow });
    expect(tour.stops).toHaveLength(3);
    expect(agent.calls).toHaveLength(2);
    expect(agent.calls[1].sessionId).toBe("ses_fake_1");
    expect(agent.calls[1].prompt).toContain("V8");
    expect(agent.calls[1].prompt).toContain("previous output"); // template mention or content; content is JSON below
    expect(agent.calls[1].prompt).toContain('"title":"How an expense is saved"');
  });

  it("fails with tour-invalid after the repair retry and keeps the validation issues", async () => {
    const trail = makeTrail();
    const bad = validTourDraft() as { stops: Array<Record<string, unknown>> };
    bad.stops[2].question = { prompt: "Where do we go next?", options: ["a", "b"], correctIndex: 0, explanation: "x" };
    const agent = new ScriptedAgent([{ text: JSON.stringify(bad) }, { text: JSON.stringify(bad) }]);
    let caught: unknown;
    try {
      await generateTour(deps(agent, trail.trail), { flow });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GenerationError);
    expect((caught as GenerationError).failureClass).toBe("tour-invalid");
    expect((caught as GenerationError).issues.some((issue) => issue.code === "V8")).toBe(true);
    expect(agent.calls).toHaveLength(2);
  });

  it("fails with agent-nonjson after one repair when the tour is never JSON", async () => {
    const trail = makeTrail();
    const agent = new ScriptedAgent([{ text: "plain prose" }, { text: "still prose" }]);
    await expect(generateTour(deps(agent, trail.trail), { flow })).rejects.toMatchObject({ failureClass: "agent-nonjson" });
    expect(agent.calls).toHaveLength(2);
  });

  it("throws stale without repair when the graph stamp changes during generation", async () => {
    const trail = makeTrail();
    const agent = new ScriptedAgent([
      {
        text: JSON.stringify(validTourDraft()),
        onRun: () => trail.setStamp("ffffffffffffffff"),
      },
    ]);
    let caught: unknown;
    try {
      await generateTour(deps(agent, trail.trail), { flow });
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GenerationError);
    expect((caught as GenerationError).failureClass).toBe("stale");
    expect((caught as GenerationError).issues.map((issue) => issue.code)).toContain("V11");
    expect(agent.calls).toHaveLength(1);
  });

  it("derives the seed from the best-connected ask hit for a student goal", async () => {
    const askResult: TrailAskResult = {
      query: "how is an expense saved",
      hits: [
        { kind: "symbol", pointer: "src/ui.ts:L8-L8" },
        { kind: "symbol", pointer: "src/ui.ts:L3-L6" },
      ],
    };
    const trail = makeTrail(askResult);
    const agent = new ScriptedAgent([{ text: JSON.stringify(validTourDraft()) }]);
    const tour = await generateTour(deps(agent, trail.trail), { goal: "how is an expense saved" });
    expect(trail.askCalls).toEqual([{ query: "how is an expense saved", limit: 8 }]);
    expect(agent.calls[0].prompt).toContain("Start node: src/ui.ts#submitExpense");
    expect(tour.goalSource).toBe("student");
  });

  it("fails with no-proposals when no ask hit maps to a graph node", async () => {
    const trail = makeTrail({ query: "nothing", hits: [{ kind: "symbol", pointer: "src/nope.ts:L1-L2" }] });
    const agent = new ScriptedAgent([]);
    await expect(generateTour(deps(agent, trail.trail), { goal: "nothing" })).rejects.toMatchObject({
      failureClass: "no-proposals",
    });
    expect(agent.calls).toHaveLength(0);
  });

  it("propagates AgentCancelledError and AgentError without retrying", async () => {
    const trail = makeTrail();
    const cancelled = new ScriptedAgent([{ error: new AgentCancelledError() }]);
    await expect(generateTour(deps(cancelled, trail.trail), { flow })).rejects.toBeInstanceOf(AgentCancelledError);
    expect(cancelled.calls).toHaveLength(1);

    const errored = new ScriptedAgent([{ error: new AgentError("agent-timeout", "OpenCode timed out") }]);
    await expect(generateTour(deps(errored, trail.trail), { flow })).rejects.toMatchObject({ failureClass: "agent-timeout" });
    expect(errored.calls).toHaveLength(1);
  });
});
function validFileTourDraft(): Record<string, unknown> {
  return {
    title: "Inside the store",
    goal: "Read src/store.ts from save to report.",
    stops: [
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Starts the store API.", relationFromPrevious: null },
      { nodeId: "src/store.ts#updateExpense", title: "Update", why: "Updates a record.", relationFromPrevious: "conceptual", jumpNote: "Next function in the file." },
      { nodeId: "src/store.ts#reportExpense", title: "Report", why: "Formats a record.", relationFromPrevious: "conceptual", jumpNote: "Last function in the file." },
    ],
  };
}

describe("generateTour — file tour", () => {
  it("uses the file context and prompt, validates the file scope, saves it with goalSource file", async () => {
    const trail = makeTrail();
    const store = makeStore();
    const agent = new ScriptedAgent([{ text: JSON.stringify(validFileTourDraft()) }]);
    const tour = await generateTour(deps(agent, trail.trail, store), { filePath: "src/store.ts" });
    expect(tour.scope).toEqual({ kind: "file", path: "src/store.ts" });
    expect(tour.goalSource).toBe("file");
    expect(tour.stops.map((stop) => stop.nodeId)).toEqual([
      "src/store.ts#saveExpense",
      "src/store.ts#updateExpense",
      "src/store.ts#reportExpense",
    ]);
    expect(agent.calls).toHaveLength(1);
    expect(agent.calls[0].title).toBe("Lantern — tour");
    expect(agent.calls[0].timeoutMs).toBe(TOUR_TIMEOUT_MS);
    expect(agent.calls[0].prompt).toContain("Plan a guided reading tour of ONE file");
    expect(agent.calls[0].prompt).toContain("File: src/store.ts");
    expect(agent.calls[0].prompt).toContain("src/store.ts#saveExpense | function | saveExpense | src/store.ts:L3-L6");
    expect(agent.calls[0].prompt).not.toContain("src/ui.ts#submitExpense");
    expect(store.loadTour(tour.id)).toEqual(tour);
  });

  it("fails with file-not-tourable before calling the agent when the file has fewer than 3 symbols", async () => {
    const trail = makeTrail();
    const agent = new ScriptedAgent([]);
    await expect(generateTour(deps(agent, trail.trail), { filePath: "src/model.ts" })).rejects.toMatchObject({
      failureClass: "file-not-tourable",
      message: "Only 2 symbols in src/model.ts; a tour needs at least 3.",
    });
    await expect(generateTour(deps(agent, trail.trail), { filePath: "README.md" })).rejects.toMatchObject({
      failureClass: "file-not-tourable",
      message: "No symbols were found in README.md.",
    });
    expect(agent.calls).toHaveLength(0);
  });
});
