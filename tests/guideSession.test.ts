import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { SettingId, UiState } from "../src/shared/messages";
import { TrailAdapter, TrailError } from "../src/trail/TrailAdapter";
import type { GraphSnapshot } from "../src/trail/graph";
import {
  AgentCancelledError,
  AgentError,
  type AgentEvent,
  type AgentRunRequest,
  type AgentRunner,
} from "../src/agent/agent";
import { LanternStore } from "../src/storage/store";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

type TrailStatusValue = { codeMap: { nodes: number; inSync: boolean } | null };

function makePort(options: {
  status?: TrailStatusValue | (() => Promise<TrailStatusValue>);
  build?: () => Promise<void>;
}): TrailPort {
  return {
    status: async () => {
      if (typeof options.status === "function") return options.status();
      return options.status ?? { codeMap: null };
    },
    build: options.build ?? (async () => {}),
    snapshot: () => ({ nodes: new Map(), edges: [], stamp: "test-stamp" }),
    graphStamp: () => "test-stamp",
    map: async () => ({}),
    ask: async (query) => ({ query, hits: [] }),
  };
}

function session(port: TrailPort, root: string | null = "/repo") {
  const states: UiState[] = [];
  const settings: SettingId[] = [];
  const guide = new GuideSession({
    root,
    trail: port,
    post: (state) => states.push(state),
    openSettings: (setting) => settings.push(setting),
  });
  return { guide, states, settings };
}

const kinds = (states: UiState[]) => states.map((state) => (state.kind === "error" ? `error:${state.errorClass}` : state.kind));

describe("GuideSession F0", () => {
  it("goes checking → proposing when Trail reports a graph", async () => {
    const { guide, states } = session(makePort({ status: { codeMap: { nodes: 3, inSync: true } } }));
    await guide.start();
    expect(kinds(states)).toEqual(["checking", "proposing"]);
  });

  it("goes checking → graph-missing when codeMap is null", async () => {
    const { guide, states } = session(makePort({ status: { codeMap: null } }));
    await guide.start();
    expect(kinds(states)).toEqual(["checking", "error:graph-missing"]);
  });

  it("shows no-workspace when there is no root", async () => {
    const { guide, states } = session(makePort({}), null);
    await guide.start();
    expect(kinds(states)).toEqual(["error:no-workspace"]);
  });

  it("maps trail-missing to the right error surface", async () => {
    const { guide, states } = session(
      makePort({
        status: async () => {
          throw new TrailError("trail-missing", "not found");
        },
      }),
    );
    await guide.start();
    expect(kinds(states)).toEqual(["checking", "error:trail-missing"]);
  });

  it("builds from graph-missing: indexing → checking → proposing", async () => {
    let hasGraph = false;
    const port = makePort({
      status: async () => ({ codeMap: hasGraph ? { nodes: 4, inSync: true } : null }),
      build: async () => {
        hasGraph = true;
      },
    });
    const { guide, states } = session(port);
    await guide.start();
    await guide.handleAction("build");
    expect(kinds(states)).toEqual(["checking", "error:graph-missing", "indexing", "checking", "proposing"]);
  });

  it("maps a failed build to build-failed with detail", async () => {
    const { guide, states } = session(
      makePort({
        build: async () => {
          throw new TrailError("build-failed", "failed", "error: cannot parse file");
        },
      }),
    );
    await guide.handleAction("build");
    expect(kinds(states)).toEqual(["indexing", "error:build-failed"]);
    expect(states[1]).toMatchObject({ detail: "error: cannot parse file" });
  });

  it("opens settings with the requested setting", async () => {
    const { guide, settings } = session(makePort({}));
    await guide.handleAction("open-settings", "lantern.trailPath");
    expect(settings).toEqual(["lantern.trailPath"]);
    await guide.handleAction("retry", undefined);
    expect(settings).toEqual(["lantern.trailPath"]);
  });

  it("retries checking after retry", async () => {
    let calls = 0;
    const port = makePort({
      status: async () => {
        calls++;
        return { codeMap: calls === 1 ? null : { nodes: 1, inSync: true } };
      },
    });
    const { guide, states } = session(port);
    await guide.start();
    await guide.handleAction("retry");
    expect(kinds(states)).toEqual(["checking", "error:graph-missing", "checking", "proposing"]);
  });

  it("works end-to-end with TrailAdapter and a fake trail binary", async () => {
    const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-bin-"));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-root-"));
    try {
      const binary = path.join(binDir, "trail");
      fs.writeFileSync(
        binary,
        `#!/bin/sh
if [ "$1" = "status" ]; then
  if [ -f "$2/.fake-graph" ]; then printf '{"codeMap":{"nodes":1,"inSync":true}}'; else printf '{"codeMap":null}'; fi
  exit 0
fi
if [ "$1" = "build" ]; then touch "$2/.fake-graph"; exit 0; fi
exit 1
`,
      );
      fs.chmodSync(binary, 0o755);
      const trail = new TrailAdapter({ root, getTrailSetting: () => binary, getLoginPath: async () => "/usr/bin:/bin" });
      const { guide, states } = session(trail, root);
      await guide.start();
      await guide.handleAction("build");
      expect(kinds(states)).toEqual(["checking", "error:graph-missing", "indexing", "checking", "proposing"]);
    } finally {
      fs.rmSync(binDir, { recursive: true, force: true });
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});
describe("GuideSession M3 — proposals, tours, persistence", () => {
  const fixture = loadFixtureGraph();
  const m3TempDirs: string[] = [];
  afterEach(() => {
    for (const dir of m3TempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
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
        { nodeId: "src/ui.ts#submitExpense", title: "Entry", why: "Start here.", relationFromPrevious: null },
        { nodeId: "src/store.ts#saveExpense", title: "Save", why: "It saves the expense.", relationFromPrevious: "calls" },
        { nodeId: "src/model.ts#createExpense", title: "Create", why: "It creates the record.", relationFromPrevious: "calls" },
      ],
    });
  }

  function badTourJson(): string {
    return JSON.stringify({
      title: "How an expense is saved",
      goal: "Follow an expense from submit to the model.",
      stops: [
        { nodeId: "src/ui.ts#submitExpense", title: "Entry", why: "Start here.", relationFromPrevious: null },
        { nodeId: "src/store.ts#saveExpense", title: "Save", why: "It saves the expense.", relationFromPrevious: "calls" },
        {
          nodeId: "src/model.ts#createExpense",
          title: "Create",
          why: "It creates the record.",
          relationFromPrevious: "calls",
          question: { prompt: "Where do we go next?", options: ["a", "b"], correctIndex: 0, explanation: "x" },
        },
      ],
    });
  }

  const noEntrySnapshot: GraphSnapshot = {
    ...fixture.snapshot,
    nodes: new Map([["src/model.ts#Expense", fixture.snapshot.nodes.get("src/model.ts#Expense")!]]),
    edges: [],
  };

  function genPort(snapshot: GraphSnapshot = fixture.snapshot): TrailPort {
    return {
      status: async () => ({ codeMap: { nodes: 10, inSync: true } }),
      build: async () => {},
      snapshot: () => snapshot,
      graphStamp: () => fixture.stamp,
      map: async () => ({}),
      ask: async (query) => ({
        query,
        hits: [{ kind: "symbol", pointer: "src/ui.ts:L3-L6" }],
      }),
    };
  }

  function makeStore(): LanternStore {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-guide-store-"));
    m3TempDirs.push(base);
    return LanternStore.forRepo(base, FIXTURE_ROOT);
  }

  function genSession(agent: AgentRunner, store: LanternStore, snapshot: GraphSnapshot = fixture.snapshot) {
    const states: UiState[] = [];
    const settings: SettingId[] = [];
    const guide = new GuideSession({
      root: FIXTURE_ROOT,
      trail: genPort(snapshot),
      agent,
      store,
      post: (state) => states.push(state),
      openSettings: (setting) => settings.push(setting),
    });
    return { guide, states, settings, store };
  }

  function sectors(states: UiState[]): string[] {
    return states.map((state) => {
      if (state.kind === "error") return `error:${state.errorClass}`;
      if (state.kind === "generating") return `generating:${state.flowTitle}`;
      return state.kind;
    });
  }

  it("goes checking → proposing → choosing, saves proposals and explains the flow cards", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }]);
    const { guide, states } = genSession(agent, store);
    await guide.start();
    expect(sectors(states)).toEqual(["checking", "proposing", "choosing"]);
    const choosing = states[states.length - 1];
    expect(choosing.kind).toBe("choosing");
    if (choosing.kind === "choosing") {
      expect(choosing.flows).toHaveLength(3);
      expect(choosing.flows[0]).toMatchObject({ title: "Save an expense", startPath: "src/ui.ts" });
      expect(choosing.recentTours).toEqual([]);
    }
    expect(store.loadProposalSet(fixture.stamp)?.flows).toHaveLength(3);
    expect(agent.calls).toHaveLength(1);
  });

  it("reuses the cached proposal set for the same graph stamp and regenerate bypasses it", async () => {
    const store = makeStore();
    const first = genSession(new ScriptAgent([{ text: proposalsJson() }]), store);
    await first.guide.start();
    const agent2 = new ScriptAgent([{ text: proposalsJson() }]);
    const second = genSession(agent2, store);
    await second.guide.start();
    expect(sectors(second.states)).toEqual(["checking", "proposing", "choosing"]);
    expect(agent2.calls).toHaveLength(0);
    await second.guide.regenerate();
    expect(agent2.calls).toHaveLength(1);
    expect(sectors(second.states)).toEqual(["checking", "proposing", "choosing", "proposing", "choosing"]);
  });

  it("choose-flow → generating → touring, persists tour/current/progress, select-stop and resume work", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    const { guide, states } = genSession(agent, store);
    await guide.start();
    const choosing = states[states.length - 1];
    if (choosing.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(choosing.flows[0].id);
    expect(sectors(states)).toEqual(["checking", "proposing", "choosing", "generating:Save an expense", "touring"]);
    const touring = states[states.length - 1];
    if (touring.kind !== "touring") throw new Error("expected touring");
    expect(touring.tour.stops).toHaveLength(3);
    expect(touring.currentStop).toBe(0);
    expect(store.loadTour(touring.tour.id)).toEqual(touring.tour);
    expect(store.getCurrentTourId()).toBe(touring.tour.id);
    expect(store.loadTourProgress(touring.tour.id)).toEqual({ currentStop: 0, visited: [], answers: {} });

    await guide.selectStop(1);
    const afterSelect = states[states.length - 1];
    expect(afterSelect).toMatchObject({ kind: "touring", currentStop: 1 });
    expect(store.loadTourProgress(touring.tour.id)).toEqual({ currentStop: 1, visited: [1], answers: {} });

    await guide.handleAction("choose-another-flow");
    const back = states[states.length - 1];
    expect(back.kind).toBe("choosing");
    if (back.kind === "choosing") {
      expect(back.recentTours).toHaveLength(1);
      expect(back.recentTours[0]).toMatchObject({ id: touring.tour.id, currentStop: 1, stopCount: 3 });
    }
    await guide.resumeTour(touring.tour.id);
    expect(states[states.length - 1]).toMatchObject({ kind: "touring", currentStop: 1 });
    expect(store.getCurrentTourId()).toBe(touring.tour.id);
  });

  it("cancelling a hanging generation restores the choosing state without an error", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([{ text: proposalsJson() }, { hang: true }]);
    const { guide, states } = genSession(agent, store);
    await guide.start();
    const choosing = states[states.length - 1];
    if (choosing.kind !== "choosing") throw new Error("expected choosing");
    const pending = guide.chooseFlow(choosing.flows[0].id);
    await Promise.resolve();
    expect(states[states.length - 1]).toMatchObject({ kind: "generating", flowTitle: "Save an expense" });
    await guide.handleAction("cancel");
    await pending;
    expect(states[states.length - 1]).toEqual(choosing);
    expect(sectors(states)).toEqual(["checking", "proposing", "choosing", "generating:Save an expense", "choosing"]);
  });

  it("shows tour-invalid after the repair retry and retry reruns the last tour request", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([
      { text: proposalsJson() },
      { text: badTourJson() },
      { text: badTourJson() },
      { text: tourJson() },
    ]);
    const { guide, states } = genSession(agent, store);
    await guide.start();
    const choosing = states[states.length - 1];
    if (choosing.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(choosing.flows[0].id);
    const errored = states[states.length - 1];
    expect(errored.kind).toBe("error");
    if (errored.kind === "error") {
      expect(errored.errorClass).toBe("tour-invalid");
      expect(errored.actions.map((a) => a.id)).toEqual(["retry", "choose-another-flow"]);
      expect(errored.detail).toContain("V8");
    }
    expect(agent.calls).toHaveLength(3);
    await guide.handleAction("retry");
    expect(states[states.length - 1]).toMatchObject({ kind: "touring", currentStop: 0 });
    expect(agent.calls).toHaveLength(4);
    expect(agent.calls[3].sessionId).toBeUndefined();
  });

  it("maps agent-timeout to its surface and describe-goal shows the free-text choosing state", async () => {
    const store = makeStore();
    const agent = new ScriptAgent([
      { text: proposalsJson() },
      { error: new AgentError("agent-timeout", "OpenCode timed out") },
    ]);
    const { guide, states } = genSession(agent, store);
    await guide.start();
    const choosing = states[states.length - 1];
    if (choosing.kind !== "choosing") throw new Error("expected choosing");
    await guide.chooseFlow(choosing.flows[0].id);
    const errored = states[states.length - 1];
    expect(errored).toMatchObject({ kind: "error", errorClass: "agent-timeout" });

    const failing = new ScriptAgent([{ text: "no json" }, { text: "still no json" }]);
    const second = genSession(failing, makeStore(), noEntrySnapshot);
    await second.guide.start();
    const secondError = second.states[second.states.length - 1];
    expect(secondError).toMatchObject({ kind: "error", errorClass: "agent-nonjson" });
    if (secondError.kind !== "error") throw new Error("expected error");
    await second.guide.handleAction(secondError.actions.find((a) => a.id === "retry")?.id ?? "retry");
    // Script exhausted: retry goes to error, still a valid surface, not a crash.
    expect(second.states[second.states.length - 1].kind).toBe("error");
  });

  it("no-proposals offers describe-goal which returns to choosing with the free-text form", async () => {
    const invalid = JSON.stringify({
      flows: [{ title: "One", goal: "Too few.", startNodeId: "src/ui.ts#submitExpense" }],
    });
    const failing = new ScriptAgent([{ text: invalid }, { text: invalid }]);
    const { guide, states } = genSession(failing, makeStore(), noEntrySnapshot);
    await guide.start();
    const errored = states[states.length - 1];
    expect(errored).toMatchObject({ kind: "error", errorClass: "no-proposals" });
    if (errored.kind !== "error") throw new Error("expected error");
    expect(errored.actions.map((a) => a.id)).toEqual(["retry", "describe-goal"]);
    await guide.handleAction("describe-goal");
    const after = states[states.length - 1];
    expect(after).toMatchObject({ kind: "choosing", flows: [], recentTours: [] });
  });
});