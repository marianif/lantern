import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { ChoosingState, TouringState, UiState } from "../src/shared/messages";
import type { Stop, Tour } from "../src/shared/schema";
import type { AgentEvent, AgentRunRequest, AgentRunner } from "../src/agent/agent";
import { LanternStore } from "../src/storage/store";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const DAY = 24 * 60 * 60 * 1000;
const T0 = new Date("2026-12-16T12:00:00.000Z");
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
    const sessionID = req.sessionId ?? "ses_review";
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
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-review-session-"));
  tempDirs.push(base);
  return LanternStore.forRepo(base, FIXTURE_ROOT);
}

function makeSession(agent: AgentRunner, store: LanternStore, clock: { now: Date }) {
  const states: UiState[] = [];
  const guide = new GuideSession({
    root: FIXTURE_ROOT,
    trail: genPort(),
    agent,
    store,
    post: (state) => states.push(state),
    openSettings: () => {},
    now: () => clock.now,
  });
  return { guide, states };
}

function lastTouring(states: UiState[]): TouringState {
  const state = states[states.length - 1];
  if (state.kind !== "touring") throw new Error(`expected touring, got ${state.kind}`);
  return state;
}

function lastChoosing(states: UiState[]): ChoosingState {
  const state = states[states.length - 1];
  if (state.kind !== "choosing") throw new Error(`expected choosing, got ${state.kind}`);
  return state;
}

function seedTourWithQuestions(store: LanternStore): Tour {
  const nodeIds = [
    "src/ui.ts#submitExpense",
    "src/ui.ts#unrelated",
    "src/store.ts#saveExpense",
    "src/store.ts#reportExpense",
    "src/store.ts#updateExpense",
  ];
  const stops: Stop[] = nodeIds.map((nodeId, index) => {
    const node = fixture.snapshot.nodes.get(nodeId)!;
    return {
      order: index,
      nodeId,
      path: node.path,
      span: node.span,
      name: node.name,
      kind: node.kind,
      title: `Stop ${index}`,
      why: `Why ${index}.`,
      relationFromPrevious: index === 0 ? null : "conceptual",
      ...(index > 0 ? { jumpNote: "Next part in the reading order." } : {}),
      ...(index < 4
        ? {
            question: {
              prompt: "Where do we go next?",
              options: ["first", "second"],
              correctIndex: 0,
              explanation: "Because first.",
            },
          }
        : {}),
    };
  });
  const tour: Tour = {
    schemaVersion: 1,
    id: "seed-tour-1",
    repoKey: store.repoKey,
    graphStamp: fixture.stamp,
    title: "Seed tour",
    goal: "Seed tour goal.",
    goalSource: "proposal",
    createdAt: "2026-12-01T00:00:00.000Z",
    stops,
  };
  store.saveTour(tour);
  return tour;
}

describe("GuideSession — spaced review", () => {
  it("queues wrong and skipped answers for review in 1 day, not correct answers", async () => {
    const store = makeStore();
    const clock = { now: T0 };
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    const { guide, states } = makeSession(agent, store, clock);
    await guide.start();
    const choosing = lastChoosing(states);
    expect(choosing.reviewDue).toBe(0);
    await guide.chooseFlow(choosing.flows[0]!.id);
    const tourId = lastTouring(states).tour.id;

    await guide.next();
    expect(lastTouring(states).question).not.toBeNull();
    await guide.answerQuestion(1); // wrong answer on stop 0
    expect(lastTouring(states).question?.correct).toBe(false);
    let items = store.loadReviewItems();
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      id: `${tourId}:0`,
      tourId,
      stopIndex: 0,
      nodeId: "src/ui.ts#submitExpense",
      box: 0,
      lapses: 1,
      lastResult: "incorrect",
      createdAt: T0.toISOString(),
      dueAt: new Date(T0.getTime() + DAY).toISOString(),
    });

    await guide.continueAfterQuestion();
    await guide.next(); // question on stop 1
    await guide.skipQuestion(); // skipped
    items = store.loadReviewItems();
    expect(items).toHaveLength(2);
    expect(items.find((item) => item.id === `${tourId}:1`)).toMatchObject({
      box: 0,
      lapses: 1,
      lastResult: "skipped",
      dueAt: new Date(T0.getTime() + DAY).toISOString(),
    });

    // Not due yet
    await guide.handleAction("choose-another-flow");
    expect(lastChoosing(states).reviewDue).toBe(0);

    // One day later both are due
    clock.now = new Date(T0.getTime() + DAY);
    await guide.handleAction("choose-another-flow");
    expect(lastChoosing(states).reviewDue).toBe(2);
  });

  it("does not queue correctly answered questions", async () => {
    const store = makeStore();
    const clock = { now: T0 };
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    const { guide, states } = makeSession(agent, store, clock);
    await guide.start();
    const choosing = lastChoosing(states);
    await guide.chooseFlow(choosing.flows[0]!.id);
    await guide.next();
    await guide.answerQuestion(0); // correct answer on stop 0
    expect(lastTouring(states).question?.correct).toBe(true);
    expect(store.loadReviewItems()).toEqual([]);
  });

  it("runs an ephemeral Review due tour, updates the schedule, and finishes without teach-back or start-over", async () => {
    const store = makeStore();
    const clock = { now: T0 };
    const agent = new ScriptAgent([{ text: proposalsJson() }, { text: tourJson() }]);
    const { guide, states } = makeSession(agent, store, clock);
    await guide.start();
    const choosing = lastChoosing(states);
    await guide.chooseFlow(choosing.flows[0]!.id);
    const originalTourId = lastTouring(states).tour.id;
    expect(agent.calls).toHaveLength(2);

    await guide.next();
    await guide.answerQuestion(1); // wrong on stop 0
    await guide.continueAfterQuestion();
    await guide.next();
    await guide.skipQuestion(); // skipped on stop 1
    const toursBefore = store.listTours().length;
    expect(toursBefore).toBe(1);
    expect(store.getCurrentTourId()).toBe(originalTourId);

    clock.now = new Date(T0.getTime() + DAY);
    await guide.handleAction("choose-another-flow");
    expect(lastChoosing(states).reviewDue).toBe(2);

    await guide.startReview();
    let state = lastTouring(states);
    expect(state.review).toBe(true);
    expect(state.tour.title).toBe("Review due");
    expect(state.tour.goalSource).toBe("review");
    expect(state.tour.id.startsWith("review-")).toBe(true);
    expect(state.tour.stops).toHaveLength(2);
    expect(state.tour.stops.every((stop) => Boolean(stop.question))).toBe(true);
    expect(state.tour.stops.map((stop) => stop.nodeId)).toEqual([
      "src/ui.ts#submitExpense",
      "src/store.ts#saveExpense",
    ]);
    expect(state.tour.stops[0]!.relationFromPrevious).toBeNull();
    expect(state.tour.stops[1]!.relationFromPrevious).toBe("conceptual");
    expect(state.tour.stops[1]!.jumpNote).toBe('Review from "How an expense is saved"');
    expect(state.currentStop).toBe(0);
    expect(state.glossary).toBeNull();
    expect(agent.calls).toHaveLength(2); // no agent call for review
    expect(store.listTours().length).toBe(toursBefore); // review tour is not saved
    expect(store.getCurrentTourId()).toBe(originalTourId);
    expect(store.loadTour(state.tour.id)).toBeNull();
    expect(store.loadTourProgress(state.tour.id)).toBeNull();

    // Stop 0: correct review answer widens the interval to 3 days
    await guide.next();
    await guide.answerQuestion(0);
    state = lastTouring(states);
    expect(state.question?.correct).toBe(true);
    let items = store.loadReviewItems();
    expect(items.find((item) => item.id === `${originalTourId}:0`)).toMatchObject({
      box: 1,
      lapses: 1,
      lastResult: "correct",
      lastReviewedAt: clock.now.toISOString(),
      dueAt: new Date(clock.now.getTime() + 3 * DAY).toISOString(),
    });
    expect(store.loadTourProgress(state.tour.id)).toBeNull();
    await guide.continueAfterQuestion();

    // Stop 1: skipped review answer resets to box 0 and due +1 day
    await guide.next();
    await guide.skipQuestion();
    state = lastTouring(states);
    expect(state.finished).toBe(true);
    expect(state.review).toBe(true);
    expect(state.teachBack).toBeNull();
    items = store.loadReviewItems();
    expect(items.find((item) => item.id === `${originalTourId}:1`)).toMatchObject({
      box: 0,
      lapses: 2,
      lastResult: "skipped",
      lastReviewedAt: clock.now.toISOString(),
      dueAt: new Date(clock.now.getTime() + DAY).toISOString(),
    });
    expect(store.loadTourProgress(state.tour.id)).toBeNull();

    // Teach-back and Start over are disabled during review
    const reviewTourId = state.tour.id;
    await guide.submitTeachBack("submitExpense calls saveExpense and createExpense.");
    expect(lastTouring(states).tour.id).toBe(reviewTourId);
    expect(lastTouring(states).teachBack).toBeNull();
    expect(store.loadTeachBack(reviewTourId)).toBeNull();
    await guide.startOver();
    expect(lastTouring(states).finished).toBe(true);

    // Leaving review recomputes due count: nothing due right after finishing
    await guide.handleAction("choose-another-flow");
    let choosingNow = lastChoosing(states);
    expect(choosingNow.reviewDue).toBe(0);

    // After one more day the skipped item is due; the correct one waits 3 days
    clock.now = new Date(clock.now.getTime() + DAY);
    await guide.handleAction("choose-another-flow");
    choosingNow = lastChoosing(states);
    expect(choosingNow.reviewDue).toBe(1);
  });

  it("caps a review at 3 earliest-due distinct stops and leaves the rest queued", async () => {
    const store = makeStore();
    const seeded = seedTourWithQuestions(store);
    const dues = [
      "2026-12-09T00:00:00.000Z",
      "2026-12-12T00:00:00.000Z",
      "2026-12-11T00:00:00.000Z",
      "2026-12-10T00:00:00.000Z",
    ];
    dues.forEach((dueAt, stopIndex) => {
      store.saveReviewItem({
        id: `${seeded.id}:${stopIndex}`,
        tourId: seeded.id,
        stopIndex,
        nodeId: seeded.stops[stopIndex]!.nodeId,
        box: 0,
        dueAt,
        lapses: 1,
        createdAt: "2026-12-01T00:00:00.000Z",
        lastResult: "incorrect",
      });
    });
    const clock = { now: T0 };
    const agent = new ScriptAgent([{ text: proposalsJson() }]);
    const { guide, states } = makeSession(agent, store, clock);
    await guide.start();
    expect(lastChoosing(states).reviewDue).toBe(4);

    await guide.startReview();
    const state = lastTouring(states);
    expect(state.tour.stops).toHaveLength(3);
    // Due order: stop 0 (Dec 9), stop 3 (Dec 10), stop 2 (Dec 11); stop 1 (Dec 12) stays queued
    expect(state.tour.stops.map((stop) => stop.nodeId)).toEqual([
      seeded.stops[0]!.nodeId,
      seeded.stops[3]!.nodeId,
      seeded.stops[2]!.nodeId,
    ]);
    expect(state.tour.stops[1]!.jumpNote).toBe('Review from "Seed tour"');
    expect(store.loadReviewItems().find((item) => item.id === `${seeded.id}:1`)?.box).toBe(0);
    expect(store.listTours()).toHaveLength(1);
  });
});
