import { describe, expect, it } from "vitest";
import { validateProgress, validateProposalDraft, validateTourDraft, type DraftContext, type TourContext } from "../src/tours/validate";
import { repoKeyFor } from "../src/storage/paths";
import { loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const ISO = "2026-12-15T12:00:00.000Z";

function ctx(overrides: Partial<TourContext> = {}): TourContext {
  return {
    snapshot: fixture.snapshot,
    root: fixture.root,
    graphStamp: fixture.stamp,
    goalSource: "proposal",
    now: () => new Date(ISO),
    ...overrides,
  };
}

function baseTour(overrides: Partial<DraftContext> = {}): DraftContext {
  return { snapshot: fixture.snapshot, root: fixture.root, graphStamp: fixture.stamp, now: () => new Date(ISO), ...overrides };
}

function validDraft(): any {
  return {
    title: "  How an expense is saved  ",
    goal: "  Follow an expense from submit to the Expense model.  ",
    stops: [
      {
        nodeId: "src/ui.ts#submitExpense",
        title: "  The entry point  ",
        why: "  submitExpense receives the user's input.  ",
        relationFromPrevious: null,
        question: {
          prompt: "Where do we go next?",
          options: ["saveExpense", "reportExpense", "unrelated"],
          correctIndex: 0,
          explanation: "submitExpense calls saveExpense first.",
        },
      },
      {
        nodeId: "src/store.ts#saveExpense",
        title: "Saving the expense",
        why: "saveExpense builds the Expense through createExpense.",
        relationFromPrevious: "calls",
        question: {
          prompt: "Where do we go next?",
          options: ["createExpense", "Expense", "updateExpense"],
          correctIndex: 0,
          explanation: "saveExpense calls createExpense.",
        },
      },
      {
        nodeId: "src/model.ts#createExpense",
        title: "Creating the Expense",
        why: "createExpense builds the object.",
        relationFromPrevious: "calls",
        question: {
          prompt: "Where do we go next?",
          options: ["Expense", "saveExpense", "unrelated"],
          correctIndex: 0,
          explanation: "createExpense references the Expense interface.",
        },
      },
      {
        nodeId: "src/model.ts#Expense",
        title: "The Expense model",
        why: "The model declares what an expense is.",
        relationFromPrevious: "references",
      },
    ],
  };
}

function codes(result: { ok: boolean; issues?: Array<{ code: string }> }): string[] {
  return (result.issues ?? []).map((issue) => issue.code);
}

describe("validateTourDraft — valid enrichment", () => {
  it("enriches a hand-written draft into a Tour with derived node fields and normalized relations", () => {
    const res = validateTourDraft(validDraft(), ctx());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const tour = res.value;
    expect(tour.schemaVersion).toBe(1);
    expect(tour.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(tour.repoKey).toBe(repoKeyFor(fixture.root));
    expect(tour.graphStamp).toBe(fixture.stamp);
    expect(tour.title).toBe("How an expense is saved");
    expect(tour.goal).toBe("Follow an expense from submit to the Expense model.");
    expect(tour.goalSource).toBe("proposal");
    expect(tour.createdAt).toBe(ISO);
    expect(tour.stops.map((s) => s.order)).toEqual([0, 1, 2, 3]);
    expect(tour.stops.map((s) => s.nodeId)).toEqual([
      "src/ui.ts#submitExpense",
      "src/store.ts#saveExpense",
      "src/model.ts#createExpense",
      "src/model.ts#Expense",
    ]);
    expect(tour.stops.map((s) => s.relationFromPrevious)).toEqual([null, "calls", "calls", "references"]);
    expect(tour.stops[0]).toMatchObject({
      path: "src/ui.ts",
      span: "L3-L6",
      name: "submitExpense",
      kind: "function",
      title: "The entry point",
      why: "submitExpense receives the user's input.",
    });
    expect(tour.stops[3]).toMatchObject({ path: "src/model.ts", span: "L1-L4", name: "Expense", kind: "interface" });
    expect(tour.stops[3].question).toBeUndefined();
    expect(tour.stops[0].question?.options).toEqual(["saveExpense", "reportExpense", "unrelated"]);
    expect(tour.stops[3].jumpNote).toBeUndefined();
  });

  it("ignores agent-supplied identifiers and derived fields (V12) and keeps optional session id", () => {
    const draft = validDraft();
    draft.id = "agent-tour-id";
    draft.stops[0].id = "agent-stop-id";
    draft.stops[0].path = "evil.ts";
    draft.stops[0].span = "L999-L1000";
    const res = validateTourDraft(draft, ctx({ newId: () => "00000000-0000-4000-8000-000000000001", agentSession: { backend: "opencode", sessionId: "ses_123" }, goalSource: "student" }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(res.value.agentSession).toEqual({ backend: "opencode", sessionId: "ses_123" });
    expect(res.value.goalSource).toBe("student");
    expect(res.value.stops[0].path).toBe("src/ui.ts");
    expect(res.value.stops[0].span).toBe("L3-L6");
  });

  it("normalizes called_by and referenced_by from graph edges", () => {
    const calledBy = validDraft();
    calledBy.stops = [
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Calm.", relationFromPrevious: null },
      { nodeId: "src/ui.ts#submitExpense", title: "Submit", why: "Caller.", relationFromPrevious: "calls" },
      { nodeId: "src/store.ts#reportExpense", title: "Report", why: "Called by submit.", relationFromPrevious: "calls" },
    ];
    const r1 = validateTourDraft(calledBy, ctx());
    expect(r1.ok).toBe(true);
    if (r1.ok) expect(r1.value.stops.map((s) => s.relationFromPrevious)).toEqual([null, "called_by", "calls"]);

    const referencedBy = validDraft();
    referencedBy.stops = [
      { nodeId: "src/model.ts#Expense", title: "Model", why: "Shape.", relationFromPrevious: null },
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "References it.", relationFromPrevious: "conceptual", jumpNote: "wrong" },
      { nodeId: "src/model.ts#createExpense", title: "Create", why: "Called.", relationFromPrevious: "calls" },
    ];
    const r2 = validateTourDraft(referencedBy, ctx());
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.value.stops.map((s) => s.relationFromPrevious)).toEqual([null, "referenced_by", "calls"]);
  });

  it("overwrites a declared structural relation with the true graph relation", () => {
    const draft = validDraft();
    draft.stops[1].relationFromPrevious = "references";
    draft.stops[1].question = undefined;
    const res = validateTourDraft(draft, ctx());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.stops[1].relationFromPrevious).toBe("calls");
  });

  it("accepts a declared conceptual relation when the edge exists but uses the graph relation", () => {
    const draft = validDraft();
    draft.stops[1].relationFromPrevious = "conceptual";
    draft.stops[1].jumpNote = "Both were found in the ui file.";
    const res = validateTourDraft(draft, ctx());
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.value.stops[1].relationFromPrevious).toBe("calls");
      expect(res.value.stops[1].jumpNote).toBeUndefined();
    }
  });
});

describe("validateTourDraft — rule codes", () => {
  it("shape errors fail with code shape", () => {
    const res = validateTourDraft({ title: "x" }, ctx());
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.failure).toBe("tour-invalid");
      expect(codes(res)).toContain("shape");
    }
  });

  it("V1 rejects a node not in the graph", () => {
    const draft = validDraft();
    draft.stops[0].nodeId = "src/ui.ts#missing";
    const res = validateTourDraft(draft, ctx());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.some((i) => i.code === "V1" && i.stopIndex === 0)).toBe(true);
  });

  it("V2 rejects duplicate nodes", () => {
    const draft = validDraft();
    draft.stops[1].nodeId = draft.stops[0].nodeId;
    const res = validateTourDraft(draft, ctx());
    expect(res.ok).toBe(false);
    if (!res.ok) expect(codes(res)).toContain("V2");
  });

  it("V3 rejects fewer than 3 and more than 10 stops", () => {
    const short = validDraft();
    short.stops = short.stops.slice(0, 2);
    const r1 = validateTourDraft(short, ctx());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(codes(r1)).toContain("V3");

    const long = validDraft();
    long.stops = Array.from({ length: 11 }, () => ({ nodeId: "src/ui.ts#unrelated", title: "x", why: "y", relationFromPrevious: "conceptual", jumpNote: "n" }));
    long.stops[0].relationFromPrevious = null;
    const r2 = validateTourDraft(long, ctx());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(codes(r2)).toContain("V3");
  });

  it("V4 rejects a span outside the file and a missing file", () => {
    const nodes = new Map(fixture.snapshot.nodes);
    nodes.set("src/store.ts#saveExpense", { ...nodes.get("src/store.ts#saveExpense")!, span: "L3-L999" });
    const r1 = validateTourDraft(validDraft(), ctx({ snapshot: { ...fixture.snapshot, nodes } }));
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.issues.some((i) => i.code === "V4" && i.stopIndex === 1)).toBe(true);

    const nodes2 = new Map(fixture.snapshot.nodes);
    nodes2.set("src/store.ts#saveExpense", { ...nodes2.get("src/store.ts#saveExpense")!, path: "src/nope.ts" });
    const r2 = validateTourDraft(validDraft(), ctx({ snapshot: { ...fixture.snapshot, nodes: nodes2 } }));
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.issues.some((i) => i.code === "V4" && i.stopIndex === 1)).toBe(true);
  });

  it("V4 accepts a span ending on the trailing-newline segment (Trail file node)", () => {
    const draft = validDraft();
    draft.stops = [
      { nodeId: "src/ui.ts#submitExpense", title: "Entry", why: "Start.", relationFromPrevious: null },
      { nodeId: "src/ui.ts", title: "UI file", why: "File node.", relationFromPrevious: "conceptual", jumpNote: "The file contains the function." },
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Next.", relationFromPrevious: "conceptual", jumpNote: "The UI file calls into the store." },
    ];
    const res = validateTourDraft(draft, ctx());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.stops[1].span).toBe("L1-L9");
  });

  it("V5 requires null on the first stop and non-null on later stops", () => {
    const d1 = validDraft();
    d1.stops[0].relationFromPrevious = "calls";
    const r1 = validateTourDraft(d1, ctx());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.issues.some((i) => i.code === "V5" && i.stopIndex === 0)).toBe(true);

    const d2 = validDraft();
    d2.stops[1].relationFromPrevious = null;
    const r2 = validateTourDraft(d2, ctx());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.issues.some((i) => i.code === "V5" && i.stopIndex === 1)).toBe(true);
  });

  it("V6 accepts conceptual jump with note and rejects missing note or unsupported structural relation", () => {
    const make = (stop1: Record<string, unknown>) => {
      const d = validDraft();
      d.stops = [
        { nodeId: "src/ui.ts#unrelated", title: "Start", why: "Start here.", relationFromPrevious: null },
        { nodeId: "src/ui.ts#submitExpense", title: "Submit", why: "Next.", relationFromPrevious: "conceptual", ...stop1 },
        { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Called.", relationFromPrevious: "calls" },
      ];
      return d;
    };
    const ok = validateTourDraft(make({ jumpNote: "Both are exported from the UI entry file." }), ctx());
    expect(ok.ok).toBe(true);
    if (ok.ok) {
      expect(ok.value.stops[1].relationFromPrevious).toBe("conceptual");
      expect(ok.value.stops[1].jumpNote).toBe("Both are exported from the UI entry file.");
    }

    const missing = validateTourDraft(make({}), ctx());
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.issues.some((i) => i.code === "V6" && i.stopIndex === 1)).toBe(true);

    const structural = validateTourDraft(make({ jumpNote: undefined, relationFromPrevious: "calls" }), ctx());
    expect(structural.ok).toBe(false);
    if (!structural.ok) expect(structural.issues.some((i) => i.code === "V6" && i.stopIndex === 1)).toBe(true);
  });

  it("V7 enforces text limits", () => {
    const longTitle = validDraft();
    longTitle.title = "x".repeat(81);
    const r1 = validateTourDraft(longTitle, ctx());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(codes(r1)).toContain("V7");

    const emptyWhy = validDraft();
    emptyWhy.stops[0].why = "   ";
    const r2 = validateTourDraft(emptyWhy, ctx());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(codes(r2)).toContain("V7");

    const longGoal = validDraft();
    longGoal.goal = "g".repeat(201);
    expect(validateTourDraft(longGoal, ctx()).ok).toBe(false);
    if (!validateTourDraft(longGoal, ctx()).ok) expect(codes(validateTourDraft(longGoal, ctx()))).toContain("V7");

    const longJump = validDraft();
    const d = validDraft();
    d.stops = [
      { nodeId: "src/ui.ts#unrelated", title: "Start", why: "Start here.", relationFromPrevious: null },
      { nodeId: "src/ui.ts#submitExpense", title: "Submit", why: "Next.", relationFromPrevious: "conceptual", jumpNote: "n".repeat(241) },
      { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Called.", relationFromPrevious: "calls" },
    ];
    const r4 = validateTourDraft(d, ctx());
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(codes(r4)).toContain("V7");
  });

  it("V8 validates the question shape and forbids a question on the last stop", () => {
    const oneOption = validDraft();
    oneOption.stops[0].question.options = ["only"];
    oneOption.stops[0].question.correctIndex = 0;
    const r1 = validateTourDraft(oneOption, ctx());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.issues.some((i) => i.code === "V8" && i.stopIndex === 0)).toBe(true);

    const badIndex = validDraft();
    badIndex.stops[0].question.correctIndex = 3;
    const r2 = validateTourDraft(badIndex, ctx());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.issues.some((i) => i.code === "V8" && i.stopIndex === 0)).toBe(true);

    const duplicateOptions = validDraft();
    duplicateOptions.stops[0].question.options = ["same", "same"];
    duplicateOptions.stops[0].question.correctIndex = 0;
    const r3 = validateTourDraft(duplicateOptions, ctx());
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(codes(r3)).toContain("V8");

    const lastQuestion = validDraft();
    lastQuestion.stops[3].question = { prompt: "Where do we go next?", options: ["a", "b"], correctIndex: 0, explanation: "x" };
    const r4 = validateTourDraft(lastQuestion, ctx());
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(r4.issues.some((i) => i.code === "V8" && i.stopIndex === 3)).toBe(true);

    const emptyPrompt = validDraft();
    emptyPrompt.stops[0].question.prompt = "   ";
    const r5 = validateTourDraft(emptyPrompt, ctx());
    expect(r5.ok).toBe(false);
    if (!r5.ok) expect(codes(r5)).toContain("V8");
  });

  it("V9 rejects raw HTML in student-facing fields", () => {
    const d1 = validDraft();
    d1.stops[0].why = "Use <b>bold</b> here.";
    const r1 = validateTourDraft(d1, ctx());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.issues.some((i) => i.code === "V9" && i.stopIndex === 0)).toBe(true);

    const d2 = validDraft();
    d2.stops[0].question.options[0] = "<script>alert(1)</script>";
    const r2 = validateTourDraft(d2, ctx());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(codes(r2)).toContain("V9");

    const d3 = validDraft();
    d3.title = "<i>Title</i>";
    const r3 = validateTourDraft(d3, ctx());
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(codes(r3)).toContain("V9");
  });

  it("V11 reports stale when the stamp changed", () => {
    const r1 = validateTourDraft(validDraft(), ctx({ currentGraphStamp: "ffffffffffffffff" }));
    expect(r1.ok).toBe(false);
    if (!r1.ok) {
      expect(r1.failure).toBe("stale");
      expect(codes(r1)).toEqual(["V11"]);
    }
    const r2 = validateTourDraft(validDraft(), ctx({ graphStamp: "0000000000000000" }));
    expect(r2.ok).toBe(false);
    if (!r2.ok) {
      expect(r2.failure).toBe("stale");
      expect(codes(r2)).toEqual(["V11"]);
    }
  });
});

describe("validateProgress — V10", () => {
  const tourResult = validateTourDraft(validDraft(), ctx());
  if (!tourResult.ok) throw new Error("fixture tour should validate");
  const tour = tourResult.value;

  it("accepts a valid progress and normalizes numeric answer keys", () => {
    const res = validateProgress({ currentStop: 1, visited: [0, 1], answers: { "0": { chosenIndex: 0, correct: true } } }, tour);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toEqual({ currentStop: 1, visited: [0, 1], answers: { 0: { chosenIndex: 0, correct: true } } });
    const skipped = validateProgress({ currentStop: 1, visited: [], answers: { "0": { chosenIndex: -1, correct: false, skipped: true } } }, tour);
    expect(skipped.ok).toBe(true);
  });

  it("rejects bad currentStop, visited, answer keys, questions and chosenIndex", () => {
    expect(validateProgress({ currentStop: 99, visited: [], answers: {} }, tour).ok).toBe(false);
    const badVisited = validateProgress({ currentStop: 0, visited: [1, 0], answers: {} }, tour);
    expect(badVisited.ok).toBe(false);
    if (!badVisited.ok) expect(codes(badVisited)).toContain("V10");
    const noQuestion = validateProgress({ currentStop: 0, visited: [], answers: { "3": { chosenIndex: 0, correct: false } } }, tour);
    expect(noQuestion.ok).toBe(false);
    if (!noQuestion.ok) expect(codes(noQuestion)).toContain("V10");
    const outOfRange = validateProgress({ currentStop: 0, visited: [], answers: { "0": { chosenIndex: 9, correct: false } } }, tour);
    expect(outOfRange.ok).toBe(false);
    if (!outOfRange.ok) expect(codes(outOfRange)).toContain("V10");
    const badShape = validateProgress({ currentStop: "x" }, tour);
    expect(badShape.ok).toBe(false);
    if (!badShape.ok) expect(codes(badShape)).toContain("shape");
  });
});

describe("validateProposalDraft", () => {
  function proposalDraft(): any {
    return {
      flows: [
        { title: "Save an expense", goal: "From submit to the Expense model.", startNodeId: "src/ui.ts#submitExpense" },
        { title: "Report an expense", goal: "Format an expense for display.", startNodeId: "src/store.ts#reportExpense" },
        { title: "The Expense model", goal: "Where the shape is declared.", startNodeId: "src/model.ts#Expense" },
      ],
    };
  }

  it("enriches a valid proposal draft with generated ids and derived startPath", () => {
    const res = validateProposalDraft(proposalDraft(), baseTour());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.graphStamp).toBe(fixture.stamp);
    expect(res.value.generatedAt).toBe(ISO);
    expect(res.value.flows).toHaveLength(3);
    expect(res.value.flows[0]).toMatchObject({
      title: "Save an expense",
      goal: "From submit to the Expense model.",
      startNodeId: "src/ui.ts#submitExpense",
      startPath: "src/ui.ts",
    });
    for (const flow of res.value.flows) {
      expect(flow.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    }
    const injected = proposalDraft();
    injected.flows[0].id = "agent-id";
    const r2 = validateProposalDraft(injected, baseTour({ newId: () => "00000000-0000-4000-8000-000000000009" }));
    expect(r2.ok).toBe(true);
    if (r2.ok) expect(r2.value.flows[0].id).toBe("00000000-0000-4000-8000-000000000009");
  });

  it("drops flows whose start node is not in the graph, requires one usable flow", () => {
    const draft = proposalDraft();
    draft.flows[1].startNodeId = "src/nope.ts#missing";
    const res = validateProposalDraft(draft, baseTour());
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.value.flows.map((f) => f.startNodeId)).toEqual(["src/ui.ts#submitExpense", "src/model.ts#Expense"]);

    draft.flows[0].startNodeId = "missing";
    draft.flows[2].startNodeId = "missing";
    const none = validateProposalDraft(draft, baseTour());
    expect(none.ok).toBe(false);
    if (!none.ok) {
      expect(none.failure).toBe("proposals-invalid");
      expect(codes(none)).toContain("V1");
    }
  });

  it("V3 enforces 3–5 offered flows", () => {
    const two = proposalDraft();
    two.flows = two.flows.slice(0, 2);
    const r1 = validateProposalDraft(two, baseTour());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(codes(r1)).toContain("V3");

    const six = proposalDraft();
    six.flows = [...six.flows, ...six.flows, ...six.flows].slice(0, 6);
    const r2 = validateProposalDraft(six, baseTour());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(codes(r2)).toContain("V3");
  });

  it("V7 and V9 apply to flow text; stale and shape fail with the right failures", () => {
    const longTitle = proposalDraft();
    longTitle.flows[0].title = "t".repeat(61);
    const r1 = validateProposalDraft(longTitle, baseTour());
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(codes(r1)).toContain("V7");

    const html = proposalDraft();
    html.flows[0].goal = "<b>goal</b>";
    const r2 = validateProposalDraft(html, baseTour());
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(codes(r2)).toContain("V9");

    const r3 = validateProposalDraft(proposalDraft(), baseTour({ currentGraphStamp: "ffffffffffffffff" }));
    expect(r3.ok).toBe(false);
    if (!r3.ok) expect(r3.failure).toBe("stale");

    const r4 = validateProposalDraft({ flows: "nope" }, baseTour());
    expect(r4.ok).toBe(false);
    if (!r4.ok) expect(codes(r4)).toContain("shape");
  });
});
describe("validateTourDraft — V13 file scope", () => {
  function fileDraft(): any {
    return {
      title: "Inside the store",
      goal: "Read src/store.ts from save to report.",
      stops: [
        { nodeId: "src/store.ts#saveExpense", title: "Save", why: "Starts the store API.", relationFromPrevious: null },
        { nodeId: "src/store.ts#updateExpense", title: "Update", why: "Updates an existing record.", relationFromPrevious: "conceptual", jumpNote: "Next function in the file." },
        { nodeId: "src/store.ts#reportExpense", title: "Report", why: "Formats the record.", relationFromPrevious: "conceptual", jumpNote: "Last function in the file." },
      ],
    };
  }

  it("attaches the file scope and accepts stops inside that file", () => {
    const res = validateTourDraft(fileDraft(), ctx({ filePath: "src/store.ts", goalSource: "file" }));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.scope).toEqual({ kind: "file", path: "src/store.ts" });
    expect(res.value.goalSource).toBe("file");
    expect(res.value.stops.map((stop) => stop.path)).toEqual(["src/store.ts", "src/store.ts", "src/store.ts"]);
  });

  it("rejects a stop outside the scoped file", () => {
    const draft = fileDraft();
    draft.stops[1].nodeId = "src/ui.ts#submitExpense";
    draft.stops[2].nodeId = "src/model.ts#Expense";
    const res = validateTourDraft(draft, ctx({ filePath: "src/store.ts", goalSource: "file" }));
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(codes(res)).toContain("V13");
  });
});
