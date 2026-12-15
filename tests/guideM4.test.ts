import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { TouringState, UiState } from "../src/shared/messages";
import {
  AgentCancelledError,
  AgentError,
  type AgentEvent,
  type AgentRunRequest,
  type AgentRunner,
} from "../src/agent/agent";
import { ASK_TIMEOUT_MS } from "../src/agent/config";
import { zoneForPath } from "../src/panel/mapGraph";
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
  constructor(private readonly steps: Array<{ text?: string; error?: Error; hang?: boolean }>) {}
  async *run(req: AgentRunRequest): AsyncIterable<AgentEvent> {
    this.calls.push(req);
    const step = this.steps[this.index++];
    if (!step) throw new Error(`No scripted response for call ${this.index}`);
    if (step.hang) {
      await new Promise<void>((_resolve, reject) => {
        if (req.signal.aborted) reject(new AgentCancelledError());
        else req.signal.addEventListener("abort", () => reject(new AgentCancelledError()), { once: true });
      });
      return;
    }
    if (step.error) throw step.error;
    const sessionID = req.sessionId ?? "ses_guide";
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
      {
        nodeId: "src/ui.ts#submitExpense",
        title: "Entry point",
        why: "submitExpense starts the flow.",
        relationFromPrevious: null,
        question: {
          prompt: "Where do we go next?",
          options: ["saveExpense", "reportExpense"],
          correctIndex: 0,
          explanation: "submitExpense calls saveExpense.",
        },
      },
      {
        nodeId: "src/store.ts#saveExpense",
        title: "Save the expense",
        why: "saveExpense builds the record.",
        relationFromPrevious: "calls",
        question: {
          prompt: "Where do we go next?",
          options: ["updateExpense", "createExpense"],
          correctIndex: 1,
          explanation: "saveExpense calls createExpense.",
        },
      },
      {
        nodeId: "src/model.ts#createExpense",
        title: "Create the expense",
        why: "createExpense returns the object.",
        relationFromPrevious: "calls",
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
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-m4-store-"));
  tempDirs.push(base);
  return LanternStore.forRepo(base, FIXTURE_ROOT);
}

function makeSession(
  agent: AgentRunner,
  store: LanternStore,
  getModel?: () => string,
  getBackend?: () => string,
) {
  const states: UiState[] = [];
  const guide = new GuideSession({
    root: FIXTURE_ROOT,
    trail: genPort(),
    agent,
    store,
    post: (state) => states.push(state),
    openSettings: () => {},
    ...(getModel ? { getModel } : {}),
    ...(getBackend ? { getBackend } : {}),
  });
  return { guide, states };
}

async function startTouring(steps: Array<{ text?: string; error?: Error; hang?: boolean }> = []) {
  const store = makeStore();
  const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }, ...steps]);
  const { guide, states } = makeSession(agent, store);
  await guide.start();
  const choosing = states[states.length - 1];
  if (choosing.kind !== "choosing") throw new Error(`expected choosing, got ${choosing.kind}`);
  await guide.chooseFlow(choosing.flows[0]!.id);
  return { guide, states, store, agent, tourState: latestTouring(states) };
}

function latestTouring(states: UiState[]): TouringState {
  const last = states[states.length - 1];
  if (!last || last.kind !== "touring") throw new Error(`expected touring, got ${last?.kind}`);
  return last;
}

describe("GuideSession M4 — code, neighbors, questions, navigation", () => {
  it("touring state carries code lines, neighbors with stop links and no question before Next", async () => {
    const { tourState, store } = await startTouring();
    expect(tourState.currentStop).toBe(0);
    expect(tourState.visited).toEqual([]);
    expect(tourState.question).toBeNull();
    expect(tourState.finished).toBe(false);
    expect(tourState.stale).toBe(false);
    expect(tourState.messages).toEqual([]);
    expect(tourState.asking).toBeNull();
    expect(tourState.code?.path).toBe("src/ui.ts");
    expect(tourState.code?.lines).toContain("export function submitExpense(id: string, amount: number): string {");
    expect(tourState.neighbors.incoming).toEqual([]);
    const outgoing = tourState.neighbors.outgoing.map((item) => [item.nodeId, item.stopIndex] as const).sort();
    expect(outgoing).toEqual([
      ["src/store.ts#reportExpense", null],
      ["src/store.ts#saveExpense", 1],
    ]);
    expect(store.getCurrentTourId()).toBe(tourState.tour.id);
  });

  it("Next opens the question, answers are recorded, Continue advances, Skip advances, and Finish completes", async () => {
    const { guide, states, store, tourState } = await startTouring();
    const tourId = tourState.tour.id;

    await guide.next();
    const opened = latestTouring(states);
    expect(opened.currentStop).toBe(0);
    expect(opened.question).toMatchObject({
      stopIndex: 0,
      prompt: "Where do we go next?",
      options: ["saveExpense", "reportExpense"],
      correctIndex: 0,
      answered: false,
    });
    expect(store.loadTourProgress(tourId)?.answers).toEqual({});

    await guide.next();
    expect(latestTouring(states).currentStop).toBe(0);

    await guide.answerQuestion(1);
    const answered = latestTouring(states);
    expect(answered.question).toMatchObject({ answered: true, chosenIndex: 1, correct: false });
    expect(store.loadTourProgress(tourId)?.answers[0]).toEqual({ chosenIndex: 1, correct: false });

    await guide.answerQuestion(0);
    expect(latestTouring(states).question).toMatchObject({ chosenIndex: 1, correct: false });

    await guide.continueAfterQuestion();
    const second = latestTouring(states);
    expect(second.currentStop).toBe(1);
    expect(second.question).toBeNull();
    expect(second.visited).toEqual([1]);
    expect(second.code?.path).toBe("src/store.ts");
    expect(second.code?.lines).toContain("export function saveExpense(id: string, amount: number): Expense {");
    expect(second.neighbors.incoming.map((item) => [item.nodeId, item.stopIndex])).toEqual([["src/ui.ts#submitExpense", 0]]);
    expect(store.loadTourProgress(tourId)).toMatchObject({ currentStop: 1, visited: [1] });

    await guide.next();
    expect(latestTouring(states).question?.answered).toBe(false);
    await guide.skipQuestion();
    const third = latestTouring(states);
    expect(third.currentStop).toBe(2);
    expect(third.visited).toEqual([1, 2]);
    expect(third.question).toBeNull();
    expect(store.loadTourProgress(tourId)?.answers[1]).toEqual({ chosenIndex: -1, correct: false, skipped: true });

    await guide.next();
    const finished = latestTouring(states);
    expect(finished.finished).toBe(true);
    expect(finished.currentStop).toBe(2);

    await guide.startOver();
    const restarted = latestTouring(states);
    expect(restarted.finished).toBe(false);
    expect(restarted.currentStop).toBe(0);
    expect(restarted.visited).toEqual([]);
    expect(restarted.question).toBeNull();
    expect(restarted.code?.path).toBe("src/ui.ts");
    expect(store.loadTourProgress(tourId)).toEqual({ currentStop: 0, visited: [], answers: {} });
  });

  it("records a correct answer and advances only via Continue", async () => {
    const { guide, states, store, tourState } = await startTouring();
    await guide.next();
    await guide.answerQuestion(0);
    expect(latestTouring(states).question).toMatchObject({ answered: true, chosenIndex: 0, correct: true });
    expect(store.loadTourProgress(tourState.tour.id)?.answers[0]).toEqual({ chosenIndex: 0, correct: true });
    await guide.continueAfterQuestion();
    expect(latestTouring(states).currentStop).toBe(1);
  });

  it("selectStop jumps directly, Back moves one stop, and direct jumps do not gate on questions", async () => {
    const { guide, states, store, tourState } = await startTouring();
    await guide.selectStop(2);
    const jumped = latestTouring(states);
    expect(jumped.currentStop).toBe(2);
    expect(jumped.question).toBeNull();
    expect(jumped.finished).toBe(false);
    expect(jumped.visited).toEqual([2]);

    await guide.back();
    expect(latestTouring(states)).toMatchObject({ currentStop: 1, visited: [1, 2] });
    await guide.back();
    expect(latestTouring(states)).toMatchObject({ currentStop: 0, visited: [0, 1, 2] });
    await guide.back();
    expect(latestTouring(states).currentStop).toBe(0);

    await guide.next();
    expect(latestTouring(states).question?.answered).toBe(false);
    await guide.selectStop(0);
    expect(latestTouring(states).question?.answered).toBe(false);
    await guide.selectStop(1);
    expect(latestTouring(states)).toMatchObject({ currentStop: 1, question: null });
    expect(store.loadTourProgress(tourState.tour.id)).toMatchObject({ currentStop: 1, visited: [0, 1, 2] });
  });
});

describe("GuideSession M4 — reopen, stale, regenerate", () => {
  it("restores the current tour at its saved stop on a new session without calling the agent", async () => {
    const { store, tourState, guide } = await startTouring();
    await guide.selectStop(1);
    const tourId = tourState.tour.id;
    const freshAgent = new ScriptAgent([]);
    const fresh = makeSession(freshAgent, store);
    await fresh.guide.start();
    const restored = latestTouring(fresh.states);
    expect(restored.tour.id).toBe(tourId);
    expect(restored.currentStop).toBe(1);
    expect(restored.code?.path).toBe("src/store.ts");
    expect(restored.visited).toEqual([1]);
    expect(freshAgent.calls).toHaveLength(0);
  });

  it("shows the stale banner on stamp mismatch, Ignore hides it, Regenerate replaces the tour", async () => {
    const { store, tourState, guide } = await startTouring();
    const oldTour = { ...tourState.tour, graphStamp: "0000000000000000" };
    store.saveTour(oldTour);
    store.setCurrentTourId(oldTour.id);
    const agent = new ScriptAgent([{ text: tourJson() }]);
    const fresh = makeSession(agent, store);
    await fresh.guide.start();
    const stale = latestTouring(fresh.states);
    expect(stale.stale).toBe(true);
    expect(stale.tour.id).toBe(oldTour.id);

    await fresh.guide.handleAction("ignore");
    expect(latestTouring(fresh.states).stale).toBe(false);

    await fresh.guide.handleAction("regenerate-tour");
    const regenerated = latestTouring(fresh.states);
    expect(regenerated.stale).toBe(false);
    expect(regenerated.tour.id).not.toBe(oldTour.id);
    expect(regenerated.tour.graphStamp).toBe(fixture.stamp);
    expect(regenerated.tour.goalSource).toBe("proposal");
    expect(regenerated.currentStop).toBe(0);
    expect(store.getCurrentTourId()).toBe(regenerated.tour.id);
    expect(store.loadTour(regenerated.tour.id)?.graphStamp).toBe(fixture.stamp);
    expect(agent.calls).toHaveLength(1);
    expect(agent.calls[0]?.prompt).toContain("Start node: src/ui.ts#submitExpense");
    // guide from startTouring is reused by the store but its own tour is independent
    expect(guide.getState().kind).toBe("touring");
  });

  it("flags stale when a stored stop span no longer fits its file", async () => {
    const { store, tourState } = await startTouring();
    const broken = structuredClone(tourState.tour);
    broken.stops[0]!.span = "L3-L999";
    store.saveTour(broken);
    store.setCurrentTourId(broken.id);
    const fresh = makeSession(new ScriptAgent([]), store);
    await fresh.guide.start();
    expect(latestTouring(fresh.states).stale).toBe(true);
  });
});

describe("GuideSession M4 — ask", () => {
  it("sends context, shows asking state and user message, then appends the answer anchored to the stop and session", async () => {
    const { guide, states, agent, tourState } = await startTouring([
      { text: "Because `saveExpense` calls `createExpense`. See src/store.ts:3-6." },
    ]);
    const tourId = tourState.tour.id;
    const pending = guide.ask("Why does saveExpense call createExpense?");
    const askingState = latestTouring(states);
    expect(askingState.asking).toEqual({ stopIndex: 0 });
    expect(askingState.messages).toHaveLength(1);
    expect(askingState.messages[0]).toMatchObject({
      role: "you",
      stopIndex: 0,
      stopTitle: "Entry point",
      text: "Why does saveExpense call createExpense?",
    });
    await pending;
    const answered = latestTouring(states);
    expect(answered.asking).toBeNull();
    expect(answered.messages).toHaveLength(2);
    expect(answered.messages[1]).toMatchObject({
      role: "guide",
      stopIndex: 0,
      stopTitle: "Entry point",
    });
    expect(answered.messages[1]?.text).toContain("src/store.ts:3-6");
    expect(answered.tour.id).toBe(tourId);
    expect(answered.question).toBeNull();
    const askCall = agent.calls[2]!;
    expect(askCall.title).toBe("Lantern — ask");
    expect(askCall.sessionId).toBe("ses_guide");
    expect(askCall.timeoutMs).toBe(ASK_TIMEOUT_MS);
    expect(askCall.prompt).toContain("Student question: Why does saveExpense call createExpense?");
    expect(askCall.prompt).toContain("export function submitExpense");

    await guide.selectStop(1);
    const moved = latestTouring(states);
    expect(moved.messages).toHaveLength(2);
    expect(moved.messages[0]).toMatchObject({ stopIndex: 0, stopTitle: "Entry point" });
  });

  it("maps timeout and agent errors to inline ask messages with Retry data, keeping tour and progress", async () => {
    const { guide, states, store, tourState } = await startTouring([
      { error: new AgentError("agent-timeout", "OpenCode timed out") },
      { error: new AgentError("agent-error", "Free usage limit", "provider.free-limit") },
    ]);
    await guide.ask("Will this time out?");
    const timedOut = latestTouring(states);
    expect(timedOut.asking).toBeNull();
    expect(timedOut.messages.at(-1)).toMatchObject({
      role: "error",
      text: "The guide is not responding.",
      question: "Will this time out?",
      stopIndex: 0,
      stopTitle: "Entry point",
    });
    expect(timedOut.messages.at(-1)?.detail).toBeUndefined();
    expect(timedOut.tour.id).toBe(tourState.tour.id);

    await guide.ask("Will this error?");
    const errored = latestTouring(states);
    expect(errored.messages.at(-1)).toMatchObject({
      role: "error",
      text: "The guide could not complete the request.",
      detail: "provider.free-limit",
      question: "Will this error?",
    });
    expect(store.loadTourProgress(tourState.tour.id)).toEqual({ currentStop: 0, visited: [], answers: {} });
  });

  it("uses neutral copy when the guide returns an empty answer", async () => {
    const { guide, states } = await startTouring([{ text: "   " }]);
    await guide.ask("Anything?");
    expect(latestTouring(states).messages.at(-1)).toMatchObject({
      role: "guide",
      text: "The guide returned an empty answer.",
    });
  });

  it("blocks a second ask while one is pending and Stop cancels it without an error message", async () => {
    const { guide, states, agent } = await startTouring([{ hang: true }]);
    const pending = guide.ask("First question");
    expect(latestTouring(states).asking).toEqual({ stopIndex: 0 });
    await guide.ask("Second question");
    expect(agent.calls).toHaveLength(3);
    expect(latestTouring(states).messages.filter((m) => m.role === "you")).toHaveLength(1);

    guide.stopAsk();
    await pending;
    const stopped = latestTouring(states);
    expect(stopped.asking).toBeNull();
    expect(stopped.messages).toHaveLength(1);
    expect(stopped.messages.some((m) => m.role === "error")).toBe(false);
  });
});

describe("GuideSession M5 — guide model indicator", () => {
  it("exposes guideModel on choosing and touring and refreshes it when the model changes", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    let model = "opencode-go/deepseek-v4.1-flash";
    const { guide, states } = makeSession(agent, store, () => model);
    await guide.start();
    const choosing = states[states.length - 1];
    expect(choosing).toMatchObject({ kind: "choosing", guideModel: "opencode-go/deepseek-v4.1-flash" });
    model = "opencode-go/gpt-6-luna";
    guide.refreshModel();
    const refreshed = states[states.length - 1];
    expect(refreshed).toMatchObject({ kind: "choosing", guideModel: "opencode-go/gpt-6-luna" });
    if (refreshed.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(refreshed.flows[0]!.id);
    expect(latestTouring(states).guideModel).toBe("opencode-go/gpt-6-luna");
    model = "";
    guide.refreshModel();
    expect(latestTouring(states).guideModel).toBe("");
  });

  it("defaults guideModel to the empty string without a getModel option", async () => {
    const { tourState } = await startTouring();
    expect(tourState.guideModel).toBe("");
    expect(tourState.guideBackend).toBe("opencode");
  });
});

describe("GuideSession M6 — agent backends and sessions", () => {
  it("refreshes guideBackend together with guideModel on configuration changes", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    let backend = "opencode";
    let model = "opencode-go/deepseek-v4.1-flash";
    const { guide, states } = makeSession(agent, store, () => model, () => backend);
    await guide.start();
    expect(states[states.length - 1]).toMatchObject({ kind: "choosing", guideBackend: "opencode" });
    backend = "codex";
    model = "";
    guide.refreshModel();
    const refreshed = states[states.length - 1];
    expect(refreshed).toMatchObject({ kind: "choosing", guideBackend: "codex", guideModel: "" });
    if (refreshed.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(refreshed.flows[0]!.id);
    const tourState = latestTouring(states);
    expect(tourState.guideBackend).toBe("codex");
    expect(tourState.tour.agentSession).toEqual({ backend: "codex", sessionId: "ses_guide" });
  });

  it("resumes the stored session on the same backend and starts a new session with history when the backend changes", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([
      { text: proposalsJson() },
      { text: tourJson() },
      { text: "First answer." },
      { text: "Second answer." },
    ]);
    let backend = "opencode";
    const { guide, states } = makeSession(agent, store, () => "", () => backend);
    await guide.start();
    const choosing = states[states.length - 1];
    if (choosing.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(choosing.flows[0]!.id);

    await guide.ask("Why one?");
    expect(agent.calls[2]!.sessionId).toBe("ses_guide");
    expect(agent.calls[2]!.prompt).not.toContain("Previous exchange on this stop:");

    backend = "codex";
    await guide.ask("And why two?");
    const call = agent.calls[3]!;
    expect(call.sessionId).toBeUndefined();
    expect(call.prompt).toContain("Previous exchange on this stop:");
    expect(call.prompt).toContain("Student: Why one?");
    expect(call.prompt).toContain("Guide: First answer.");
    expect(call.prompt).toContain("Student question: And why two?");
    const tour = latestTouring(states).tour;
    expect(tour.agentSession).toEqual({ backend: "codex", sessionId: "ses_guide" });
    expect(store.loadTour(tour.id)?.agentSession).toEqual({ backend: "codex", sessionId: "ses_guide" });
  });

  it("maps agent-missing to the backend-specific error surface and inline ask copy", async () => {
    const store = makeStore();
    const failing = new ScriptAgent([
      { text: proposalsJson() },
      { error: new AgentError("agent-missing", "Codex binary not found", undefined, "codex") },
    ]);
    const { guide, states } = makeSession(failing, store, () => "", () => "codex");
    await guide.start();
    const choosing = states[states.length - 1];
    if (choosing.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(choosing.flows[0]!.id);
    const errorStateValue = states[states.length - 1];
    expect(errorStateValue).toMatchObject({
      kind: "error",
      errorClass: "agent-missing",
      message: "Codex is not installed or not on PATH.",
    });
    if (errorStateValue.kind !== "error") throw new Error("expected error");
    expect(errorStateValue.actions[0]).toEqual({
      id: "open-settings",
      label: "Open settings",
      setting: "lantern.codexPath",
    });
    expect(errorStateValue.actions[1]).toMatchObject({ id: "select-backend", label: "Change backend" });

    const { guide: asking, states: askStates } = await startTouring([
      { error: new AgentError("agent-missing", "Codex binary not found", undefined, "codex") },
    ]);
    await asking.ask("Anyone there?");
    expect(latestTouring(askStates).messages.at(-1)).toMatchObject({
      role: "error",
      text: "The guide is not installed or not on PATH.",
      question: "Anyone there?",
    });
  });
});

describe("GuideSession M7 — flow map question", () => {
  it("builds candidates from graph neighbors, ignores unknown nodes and records a wrong map answer", async () => {
    const { guide, states, store } = await startTouring();
    await guide.next();
    const question = latestTouring(states).question;
    expect(question?.answered).toBe(false);
    const map = question?.map;
    expect(map).toBeTruthy();
    if (!map) throw new Error("expected a next-stop map");
    expect(map.fromLabel).toBe("submitExpense");
    expect(map.correctNodeId).toBe("src/store.ts#saveExpense");
    const names = map.candidates.map((candidate) => candidate.name);
    expect(names).toContain("saveExpense");
    expect(names).toContain("reportExpense");
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
    expect(map.candidates.length).toBeGreaterThanOrEqual(2);
    expect(map.candidates.length).toBeLessThanOrEqual(4);

    await guide.answerQuestionNode("src/store.ts#doesNotExist");
    expect(latestTouring(states).question?.answered).toBe(false);

    const wrongNode = map.candidates.find((candidate) => candidate.nodeId !== map.correctNodeId);
    if (!wrongNode) throw new Error("expected a wrong candidate");
    await guide.answerQuestionNode(wrongNode.nodeId);
    const wrong = latestTouring(states).question;
    expect(wrong).toMatchObject({
      answered: true,
      correct: false,
      chosenIndex: -1,
      chosenNodeId: wrongNode.nodeId,
    });
    expect(store.loadTourProgress(latestTouring(states).tour.id)?.answers[0]).toEqual({
      chosenIndex: -1,
      correct: false,
      chosenNodeId: wrongNode.nodeId,
    });
    await guide.answerQuestionNode(map.correctNodeId);
    expect(latestTouring(states).question?.chosenNodeId).toBe(wrongNode.nodeId);
    await guide.continueAfterQuestion();
    expect(latestTouring(states).currentStop).toBe(1);
  });

  it("records a correct map answer with the original option index", async () => {
    const { guide, states } = await startTouring();
    await guide.next();
    const map = latestTouring(states).question?.map;
    if (!map) throw new Error("expected a next-stop map");
    await guide.answerQuestionNode(map.correctNodeId);
    expect(latestTouring(states).question).toMatchObject({
      answered: true,
      correct: true,
      chosenIndex: 0,
    });
    expect(latestTouring(states).question?.chosenNodeId).toBeUndefined();
  });
});

describe("GuideSession M7b — architecture map", () => {
  it("builds zone columns, tour stops, current-stop context neighbors and edges", async () => {
    expect(zoneForPath("src/db/sqlite.ts")).toBe("src/db");
    expect(zoneForPath("src/features/expense/save.ts")).toBe("src/features");
    expect(zoneForPath("src/ui.ts")).toBe("src");
    expect(zoneForPath("README.md")).toBe("(root)");

    const { guide, states } = await startTouring();
    const state = latestTouring(states);
    expect(state.mapGraph.nodes.filter((node) => node.stopIndex !== null)).toHaveLength(3);
    expect(state.mapGraph.nodes.every((node) => node.zone.length > 0)).toBe(true);
    const contextNames = state.mapGraph.nodes.filter((node) => node.stopIndex === null).map((node) => node.name);
    expect(contextNames).toContain("reportExpense");
    expect(state.mapGraph.nodes.some((node) => node.name === "saveExpense" && node.stopIndex === 1)).toBe(true);
    expect(state.mapGraph.nodes.some((node) => node.name === "reportExpense" && node.stopIndex === null)).toBe(true);
    const tourEdges = state.mapGraph.edges.filter((edge) => edge.tour);
    expect(tourEdges.map((edge) => [edge.from, edge.to, edge.relation])).toEqual([
      ["src/ui.ts#submitExpense", "src/store.ts#saveExpense", "calls"],
      ["src/store.ts#saveExpense", "src/model.ts#createExpense", "calls"],
    ]);
    const contextEdges = state.mapGraph.edges.filter((edge) => !edge.tour);
    expect(contextEdges.length).toBeGreaterThan(0);
    expect(contextEdges.every((edge) => edge.from === "src/ui.ts#submitExpense" || edge.to === "src/ui.ts#submitExpense")).toBe(
      true,
    );
    // no duplicate edges for pairs already represented by the tour
    expect(contextEdges.some((edge) => edge.to === "src/store.ts#saveExpense" || edge.from === "src/store.ts#saveExpense")).toBe(
      false,
    );

    await guide.selectStop(1);
    const moved = latestTouring(states);
    expect(moved.mapGraph.nodes.filter((node) => node.stopIndex !== null)).toHaveLength(3);
    expect(moved.mapGraph.nodes.length).toBeGreaterThanOrEqual(3);
  });
});
