import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ASK_CONTEXT_BUDGET,
  FILE_TOUR_CONTEXT_BUDGET,
  GLOSSARY_CONTEXT_BUDGET,
  PROPOSAL_CONTEXT_BUDGET,
  TEACH_BACK_CONTEXT_BUDGET,
  TOUR_SLICE_BUDGET,
  buildAskContext,
  buildFileTourContext,
  buildGlossaryContext,
  buildProposalContext,
  buildTeachBackContext,
  buildTourSlice,
  compactNodeLine,
  isModelish,
  mapAskHits,
  readNodeExcerpt,
  trimTrailMap,
} from "../src/agent/context";
import {
  buildAskPrompt,
  buildFileTourPrompt,
  buildGlossaryPrompt,
  buildProposalsPrompt,
  buildRepairPrompt,
  buildTeachBackPrompt,
  buildTourPrompt,
} from "../src/agent/prompts";
import type { TrailAskResult, TrailMap } from "../src/trail/TrailAdapter";
import type { Tour } from "../src/shared/schema";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const mapStub: TrailMap = {
  totals: { files: 3, symbols: 7, edges: 16, languages: ["typescript"] },
  scopes: [
    {
      scope: "src",
      dirs: [
        {
          path: "src",
          files: 3,
          symbols: 7,
          hubs: [{ name: "submitExpense", kind: "function", path: "src/ui.ts", span: "L3-L6", inDegree: 0 }],
        },
      ],
    },
  ],
  hotspots: [],
};

const askStub: TrailAskResult = {
  query: "how is an expense saved",
  mode: "lexical",
  hits: [
    { kind: "symbol", title: "unrelated", pointer: "src/ui.ts:L8-L8", snippet: "function unrelated", score: 1 },
    { kind: "symbol", title: "submitExpense", pointer: "src/ui.ts:L3-L6", snippet: "function submitExpense", score: 0.9 },
    { kind: "symbol", title: "ghost", pointer: "src/nope.ts:L1-L2", snippet: "missing", score: 0.8 },
  ],
};

function fixtureTour(): Tour {
  return {
    schemaVersion: 1,
    id: "00000000-0000-4000-8000-000000000001",
    repoKey: "0123456789abcdef",
    graphStamp: fixture.stamp,
    title: "How an expense is saved",
    goal: "Follow an expense from submit to the Expense model.",
    goalSource: "proposal",
    createdAt: "2026-12-15T12:00:00.000Z",
    stops: [
      {
        order: 0,
        nodeId: "src/ui.ts#submitExpense",
        path: "src/ui.ts",
        span: "L3-L6",
        name: "submitExpense",
        kind: "function",
        title: "The entry point",
        why: "Start here.",
        relationFromPrevious: null,
        question: { prompt: "Where do we go next?", options: ["saveExpense", "unrelated"], correctIndex: 0, explanation: "It calls saveExpense." },
      },
      {
        order: 1,
        nodeId: "src/store.ts#saveExpense",
        path: "src/store.ts",
        span: "L3-L6",
        name: "saveExpense",
        kind: "function",
        title: "Saving the expense",
        why: "saveExpense builds the Expense.",
        relationFromPrevious: "calls",
      },
      {
        order: 2,
        nodeId: "src/model.ts#Expense",
        path: "src/model.ts",
        span: "L1-L4",
        name: "Expense",
        kind: "interface",
        title: "The Expense model",
        why: "The shape.",
        relationFromPrevious: "references",
      },
    ],
  };
}

describe("node heuristics and ask mapping", () => {
  it("formats compact node lines and detects model-ish nodes", () => {
    const node = fixture.snapshot.nodes.get("src/model.ts#Expense")!;
    expect(compactNodeLine(node)).toContain("src/model.ts#Expense | interface | Expense | src/model.ts:L1-L4");
    expect(isModelish(node)).toBe(true);
    expect(isModelish(fixture.snapshot.nodes.get("src/ui.ts#submitExpense")!)).toBe(false);
  });

  it("resolves ask pointers and puts isolated hits last", () => {
    const mapped = mapAskHits(fixture.snapshot, askStub);
    expect(mapped.map((item) => item.node.id)).toEqual(["src/ui.ts#submitExpense", "src/ui.ts#unrelated"]);
    expect(mapped[0].degree).toBeGreaterThan(0);
    expect(mapped[1].degree).toBe(0);
    expect(mapAskHits(fixture.snapshot, undefined)).toEqual([]);
  });

  it("trims oversized map payloads", () => {
    const big: TrailMap = { ...mapStub, hotspots: Array.from({ length: 100 }, (_, i) => ({ id: i, label: "x".repeat(80) })) };
    const trimmed = trimTrailMap(big);
    expect(trimmed.length).toBeLessThanOrEqual(4001);
    expect(trimTrailMap(undefined)).toBe("Map unavailable.");
  });
});

describe("buildProposalContext", () => {
  it("includes repo header, map, entry-point chapters, model nodes, hubs and goal hits within budget", () => {
    const text = buildProposalContext({
      root: FIXTURE_ROOT,
      snapshot: fixture.snapshot,
      map: mapStub,
      askResult: askStub,
      goal: "how is an expense saved",
    });
    expect(text.length).toBeLessThanOrEqual(PROPOSAL_CONTEXT_BUDGET);
    expect(text).toContain("Repository: tiny-repo");
    expect(text).toContain("Graph: 10 nodes, 16 edges, languages: typescript");
    expect(text).toContain("## Map (scopes/dirs/hubs)");
    expect(text).toContain("## Entry-point chapters");
    expect(text).toContain("src/ui.ts#submitExpense | function | submitExpense | src/ui.ts:L3-L6 | UI entry | score=");
    expect(text).toContain("## Model-ish nodes");
    expect(text).toContain("## Hubs");
    expect(text).toContain("src/model.ts#Expense | interface | Expense");
    expect(text).toContain("## Seed hits for goal \"how is an expense saved\"");
    const seedSection = text.split("## Seed hits")[1];
    expect(seedSection.indexOf("src/ui.ts#submitExpense")).toBeLessThan(seedSection.indexOf("src/ui.ts#unrelated"));
  });

  it("omits the seed section when there is no goal and no ask result", () => {
    const text = buildProposalContext({ root: FIXTURE_ROOT, snapshot: fixture.snapshot, map: mapStub });
    expect(text).not.toContain("## Seed hits");
    expect(text.length).toBeLessThanOrEqual(PROPOSAL_CONTEXT_BUDGET);
  });
});

describe("buildTourSlice", () => {
  it("builds a 3-hop slice with model nodes and excerpts within budget", () => {
    const slice = buildTourSlice({ root: FIXTURE_ROOT, snapshot: fixture.snapshot, seedNodeId: "src/ui.ts#submitExpense" });
    expect(slice.text.length).toBeLessThanOrEqual(TOUR_SLICE_BUDGET);
    expect(slice.text).toContain("Seed: src/ui.ts#submitExpense");
    expect(slice.text).toContain("src/store.ts#saveExpense");
    expect(slice.text).toContain("src/model.ts#createExpense");
    expect(slice.text).toContain("src/model.ts#Expense");
    expect(slice.text).toContain("Model-ish nodes:");
    expect(slice.text).toContain("## Source excerpts");
    expect(slice.text).toContain("export function submitExpense");
    expect(slice.offeredNodeIds).toContain("src/ui.ts#submitExpense");
    expect(slice.offeredNodeIds).toContain("src/model.ts#Expense");
  });

  it("throws for a seed not in the graph", () => {
    expect(() => buildTourSlice({ root: FIXTURE_ROOT, snapshot: fixture.snapshot, seedNodeId: "missing#node" })).toThrow(/Seed node not found/);
  });

  it("caps excerpts at 80 lines and marks the cut", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-excerpt-"));
    tempDirs.push(root);
    const file = path.join(root, "big.ts");
    fs.writeFileSync(file, Array.from({ length: 120 }, (_, i) => `line ${i + 1}`).join("\n") + "\n");
    const excerpt = readNodeExcerpt(
      root,
      { id: "big.ts#big", name: "big", kind: "function", path: "big.ts", span: "L1-L100" },
      80,
    );
    expect(excerpt.split("\n")).toHaveLength(81);
    expect(excerpt.endsWith("…")).toBe(true);
  });
});

describe("buildAskContext", () => {
  it("includes tour, stops, current excerpt, neighbors and question within budget", () => {
    const text = buildAskContext({
      root: FIXTURE_ROOT,
      snapshot: fixture.snapshot,
      tour: fixtureTour(),
      stopIndex: 1,
      question: "Why does saveExpense call createExpense?",
    });
    expect(text.length).toBeLessThanOrEqual(ASK_CONTEXT_BUDGET);
    expect(text).toContain("Tour: How an expense is saved");
    expect(text).toContain("Goal: Follow an expense from submit to the Expense model.");
    expect(text).toContain("Stops:");
    expect(text).toContain("Current stop:");
    expect(text).toContain("why: saveExpense builds the Expense.");
    expect(text).toContain("Neighbors:");
    expect(text).toContain("in | calls | src/ui.ts#submitExpense");
    expect(text).toContain("out | calls | src/model.ts#createExpense");
    expect(text).toContain("Source excerpt");
    expect(text).toContain("export function saveExpense");
    expect(text.endsWith("Student question: Why does saveExpense call createExpense?")).toBe(true);
  });

  it("includes the previous exchange on the stop when a session cannot be resumed", () => {
    const text = buildAskContext({
      root: FIXTURE_ROOT,
      snapshot: fixture.snapshot,
      tour: fixtureTour(),
      stopIndex: 1,
      question: "And then?",
      history: [
        { role: "you", text: "Why does saveExpense call createExpense?" },
        { role: "guide", text: "Because it builds the record." },
        { role: "you", text: "   " },
      ],
    });
    expect(text.length).toBeLessThanOrEqual(ASK_CONTEXT_BUDGET);
    expect(text).toContain("Previous exchange on this stop:");
    expect(text).toContain("Student: Why does saveExpense call createExpense?");
    expect(text).toContain("Guide: Because it builds the record.");
    expect(text.endsWith("Student question: And then?")).toBe(true);
  });
});

describe("prompt builders", () => {
  it("fills the proposals, tour, ask and repair templates with instruction and context", () => {
    const proposals = buildProposalsPrompt("CONTEXT", "how is an expense saved");
    expect(proposals).toContain("code-reading guide");
    expect(proposals).toContain("Student goal: how is an expense saved");
    expect(proposals).toContain("Graph context:\nCONTEXT");
    expect(proposals).not.toContain("{{");

    const tour = buildTourPrompt({
      flow: { title: "Save an expense", goal: "From submit to model.", startNodeId: "src/ui.ts#submitExpense" },
      seedNodeId: "src/ui.ts#submitExpense",
      context: "SLICE",
    });
    expect(tour).toContain("Flow: Save an expense");
    expect(tour).toContain("Goal: From submit to model.");
    expect(tour).toContain("Start node: src/ui.ts#submitExpense");
    expect(tour).toContain("Starting map:\nSLICE");
    expect(tour).not.toContain("{{");

    const ask = buildAskPrompt("ASK_CONTEXT");
    expect(ask).toContain("Answer the student's question in English");
    expect(ask).toContain("When the student asks about syntax or a language feature");
    expect(ask).toContain("keep it separate from the architectural explanation");
    expect(ask).toContain("Context:\nASK_CONTEXT");

    const repair = buildRepairPrompt({
      previousOutput: "PREVIOUS",
      issues: [{ code: "V8", message: "the last stop must not have a question." }],
    });
    expect(repair).toContain("- V8: the last stop must not have a question.");
    expect(repair).toContain("Previous output:\nPREVIOUS");
    expect(buildRepairPrompt({ previousOutput: "X", issues: [] })).toContain("JSON object was not found");

    const teachBack = buildTeachBackPrompt("TEACH_CONTEXT");
    expect(teachBack).toContain("reviewing a student's explanation");
    expect(teachBack).toContain("Evaluate the student's explanation");
    expect(teachBack).toContain("Context:\nTEACH_CONTEXT");
    expect(teachBack).not.toContain("{{");
  });
});

describe("buildTeachBackContext", () => {
  it("includes the tour, stop reasons, source excerpts and the student's explanation within budget", () => {
    const context = buildTeachBackContext({
      root: FIXTURE_ROOT,
      tour: fixtureTour(),
      response: "submitExpense saves the record through saveExpense and createExpense.",
    });
    expect(context.length).toBeLessThanOrEqual(TEACH_BACK_CONTEXT_BUDGET);
    expect(context).toContain("Tour: How an expense is saved");
    expect(context).toContain("why: saveExpense builds the Expense.");
    expect(context).toContain("Source excerpts:");
    expect(context).toContain("export function saveExpense");
    expect(context).toContain(
      "Student explanation:\nsubmitExpense saves the record through saveExpense and createExpense.",
    );
  });
});
describe("buildFileTourContext", () => {
  it("lists the symbols of one file with internal relations and numbered source within budget", () => {
    const storeText = buildFileTourContext({ root: FIXTURE_ROOT, snapshot: fixture.snapshot, filePath: "src/store.ts" });
    expect(storeText).toContain("File: src/store.ts (3 symbols in the graph)");
    expect(storeText).toContain("src/store.ts#saveExpense | function | saveExpense | src/store.ts:L3-L6");
    expect(storeText).toContain("src/store.ts#updateExpense");
    expect(storeText).toContain("src/store.ts#reportExpense");
    expect(storeText).not.toContain("src/ui.ts#submitExpense");
    expect(storeText).toContain("## Relations inside this file\nNone found.");
    expect(storeText).toContain("## Source");
    expect(storeText).toContain("1: ");
    expect(storeText.length).toBeLessThanOrEqual(FILE_TOUR_CONTEXT_BUDGET);

    const modelText = buildFileTourContext({ root: FIXTURE_ROOT, snapshot: fixture.snapshot, filePath: "src/model.ts" });
    expect(modelText).toContain("src/model.ts#createExpense -> src/model.ts#Expense | references");
    expect(modelText).not.toContain("src/model.ts |"); // the file-kind node is not offered as a stop
  });

  it("builds the file tour prompt with the path, stop rules and prompt-only role/contract/boundary guidance", () => {
    const prompt = buildFileTourPrompt({ filePath: "src/store.ts", context: "NODE_CONTEXT" });
    expect(prompt).toContain("File: src/store.ts");
    expect(prompt).toContain("3 to 10 stops");
    expect(prompt).toContain("File context:\nNODE_CONTEXT");
    expect(prompt).toContain("at most 400 characters");
    expect(prompt).toContain("its role or layer when relevant");
    expect(prompt).toContain("product behavior from framework wiring");
    expect(prompt).toContain("what goes in and what comes out");
    expect(prompt).toContain("why the part is separate from its caller or callee");
    expect(prompt).toContain("do not invent types, behavior or invariants");
    expect(prompt).not.toContain("{{");
  });
});

describe("buildGlossaryContext and prompt", () => {
  it("includes tour stops, numbered source excerpts and prompt rules within budget", () => {
    const context = buildGlossaryContext({ root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(context.length).toBeLessThanOrEqual(GLOSSARY_CONTEXT_BUDGET);
    expect(context).toContain("Tour: How an expense is saved");
    expect(context).toContain("Numbered source excerpts");
    expect(context).toContain("### Stop 1: submitExpense (src/ui.ts:L3-L6)");
    expect(context).toContain("3: export function submitExpense");
    expect(context).toContain("### Stop 2: saveExpense (src/store.ts:L3-L6)");

    const prompt = buildGlossaryPrompt(context);
    expect(prompt).toContain("Build a short concept glossary");
    expect(prompt).toContain("5 to 10 terms");
    expect(prompt).toContain("Never invent paths or line numbers");
    expect(prompt).toContain("Context:\n" + context.slice(0, 30));
    expect(prompt).not.toContain("{{");
  });
});
