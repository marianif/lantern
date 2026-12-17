import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { AgentEvent, AgentRunRequest, AgentRunner } from "../src/agent/agent";
import { GLOSSARY_TIMEOUT_MS } from "../src/agent/config";
import { generateGlossary, GlossaryGenerationError } from "../src/glossary/generate";
import { validateGlossaryDraft } from "../src/glossary/validate";
import { LanternStore } from "../src/storage/store";
import type { Tour } from "../src/shared/schema";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const tempDirs: string[] = [];
const NOW = new Date("2026-12-17T10:00:00.000Z");
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function fixtureTour(): Tour {
  return {
    schemaVersion: 1,
    id: "00000000-0000-4000-8000-000000000001",
    repoKey: "0123456789abcdef",
    graphStamp: fixture.stamp,
    title: "How an expense is saved",
    goal: "Follow an expense from submit to the model.",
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
        nodeId: "src/model.ts#createExpense",
        path: "src/model.ts",
        span: "L6-L8",
        name: "createExpense",
        kind: "function",
        title: "Creating the record",
        why: "createExpense builds the object.",
        relationFromPrevious: "calls",
      },
    ],
  };
}

function rawTerms(): Record<string, unknown> {
  return {
    terms: [
      {
        term: "  Hydration ",
        definition: "  Rebuilds the store from the saved rows.  ",
        path: " src/store.ts ",
        line: 3,
      },
      {
        term: "Reducer",
        definition: "A function that applies an action to the store state.",
        path: "src/model.ts",
        line: 6,
      },
    ],
  };
}

class ScriptedAgent implements AgentRunner {
  calls: AgentRunRequest[] = [];
  constructor(private readonly steps: Array<{ text?: string; error?: Error }>) {}
  async *run(req: AgentRunRequest): AsyncIterable<AgentEvent> {
    this.calls.push(req);
    const step = this.steps[this.calls.length - 1];
    if (!step) throw new Error(`No scripted response for call ${this.calls.length}`);
    if (step.error) throw step.error;
    const sessionID = req.sessionId ?? "ses_fake_glossary";
    yield { type: "step_start", sessionID };
    if (step.text !== undefined) yield { type: "text", sessionID, text: step.text };
    yield { type: "step_finish", sessionID };
  }
}

describe("validateGlossaryDraft", () => {
  it("trims terms and accepts anchors inside a tour stop span", () => {
    const res = validateGlossaryDraft(rawTerms(), {
      root: FIXTURE_ROOT,
      tour: fixtureTour(),
      now: () => NOW,
    });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value).toEqual({
      terms: [
        {
          term: "Hydration",
          definition: "Rebuilds the store from the saved rows.",
          path: "src/store.ts",
          line: 3,
        },
        {
          term: "Reducer",
          definition: "A function that applies an action to the store state.",
          path: "src/model.ts",
          line: 6,
        },
      ],
      generatedAt: NOW.toISOString(),
    });
  });

  it("rejects anchors outside tour stops, duplicate terms, bad lengths, raw HTML and malformed shapes", () => {
    const outsideSpan = rawTerms();
    (outsideSpan.terms as Array<Record<string, unknown>>)[0]!.path = "src/model.ts";
    (outsideSpan.terms as Array<Record<string, unknown>>)[0]!.line = 3; // model stop span is L6-L8
    let res = validateGlossaryDraft(outsideSpan, { root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.map((issue) => issue.code)).toContain("anchor");

    const wrongPath = rawTerms();
    (wrongPath.terms as Array<Record<string, unknown>>)[0]!.path = "src/not-in-tour.ts";
    res = validateGlossaryDraft(wrongPath, { root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.map((issue) => issue.code)).toContain("anchor");

    const duplicate = rawTerms();
    (duplicate.terms as Array<Record<string, unknown>>)[1]!.term = "hydration";
    res = validateGlossaryDraft(duplicate, { root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.map((issue) => issue.code)).toContain("duplicate");

    const badText = rawTerms();
    (badText.terms as Array<Record<string, unknown>>)[0]!.definition = "<b>too long</b>" + "x".repeat(310);
    res = validateGlossaryDraft(badText, { root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      const codes = res.issues.map((issue) => issue.code);
      expect(codes).toContain("text");
      expect(codes).toContain("length");
    }

    const empty = { terms: [] };
    res = validateGlossaryDraft(empty, { root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.map((issue) => issue.code)).toContain("length");

    const malformed = { terms: "nope" };
    res = validateGlossaryDraft(malformed, { root: FIXTURE_ROOT, tour: fixtureTour() });
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.issues.map((issue) => issue.code)).toContain("shape");
  });
});

describe("generateGlossary", () => {
  const request = () => ({ tour: fixtureTour(), signal: new AbortController().signal });

  it("runs the guide with the glossary prompt, accepts valid JSON and returns the session id", async () => {
    const agent = new ScriptedAgent([{ text: JSON.stringify(rawTerms()) }]);
    const result = await generateGlossary(
      { root: FIXTURE_ROOT, agent, now: () => NOW },
      request(),
    );
    expect(result.record.terms.map((term) => term.term)).toEqual(["Hydration", "Reducer"]);
    expect(result.record.generatedAt).toBe(NOW.toISOString());
    expect(result.sessionId).toBe("ses_fake_glossary");
    expect(agent.calls).toHaveLength(1);
    expect(agent.calls[0]!.title).toBe("Lantern — glossary");
    expect(agent.calls[0]!.timeoutMs).toBe(GLOSSARY_TIMEOUT_MS);
    expect(agent.calls[0]!.prompt).toContain("Build a short concept glossary");
    expect(agent.calls[0]!.prompt).toContain("Numbered source excerpts");
  });

  it("repairs one invalid draft in the same session, then succeeds", async () => {
    const invalid = rawTerms();
    (invalid.terms as Array<Record<string, unknown>>)[0]!.line = 999;
    const agent = new ScriptedAgent([
      { text: JSON.stringify(invalid) },
      { text: JSON.stringify(rawTerms()) },
    ]);
    const result = await generateGlossary({ root: FIXTURE_ROOT, agent, now: () => NOW }, request());
    expect(result.record.terms).toHaveLength(2);
    expect(agent.calls).toHaveLength(2);
    expect(agent.calls[1]!.sessionId).toBe("ses_fake_glossary");
    expect(agent.calls[1]!.prompt).toContain("anchor");
    expect(agent.calls[1]!.prompt).toContain("Validation errors");
  });

  it("throws GlossaryGenerationError after two invalid drafts", async () => {
    const invalid = rawTerms();
    (invalid.terms as Array<Record<string, unknown>>)[0]!.path = "src/not-in-tour.ts";
    const agent = new ScriptedAgent([
      { text: JSON.stringify(invalid) },
      { text: JSON.stringify(invalid) },
    ]);
    let caught: unknown;
    try {
      await generateGlossary({ root: FIXTURE_ROOT, agent, now: () => NOW }, request());
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(GlossaryGenerationError);
    expect((caught as GlossaryGenerationError).issues.some((issue) => issue.code === "anchor")).toBe(true);
    expect(agent.calls).toHaveLength(2);
  });

  it("repairs a non-JSON reply once before failing", async () => {
    const agent = new ScriptedAgent([{ text: "plain prose" }, { text: "still prose" }]);
    await expect(generateGlossary({ root: FIXTURE_ROOT, agent }, request())).rejects.toBeInstanceOf(
      GlossaryGenerationError,
    );
    expect(agent.calls).toHaveLength(2);
  });
});

describe("glossary storage", () => {
  it("saves and loads a glossary per tour and returns null for missing or malformed records", () => {
    const base = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-glossary-store-"));
    tempDirs.push(base);
    const store = LanternStore.forRepo(base, FIXTURE_ROOT);
    const record = {
      terms: [
        {
          term: "Hydration",
          definition: "Rebuilds the store from the saved rows.",
          path: "src/store.ts",
          line: 3,
        },
      ],
      generatedAt: NOW.toISOString(),
    };
    store.saveGlossary("tour-1", record);
    expect(store.loadGlossary("tour-1")).toEqual(record);
    expect(store.loadGlossary("missing")).toBeNull();
    const dir = path.join(base, "repos", store.repoKey, "glossaries");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "bad.json"), "{not json");
    expect(store.loadGlossary("bad")).toBeNull();
  });
});
