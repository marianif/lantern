import { describe, expect, it } from "vitest";
import { buildLearningPath, sortFlowsForLearningPath } from "../src/panel/learningPaths";
import type { FlowProposal } from "../src/shared/schema";
import { loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();

function flow(id: string, title: string, startNodeId: string): FlowProposal {
  return { id, title, goal: `Goal for ${title}.`, startNodeId, startPath: "src/ui.ts" };
}

describe("learning path builder", () => {
  const flows = [
    flow("d", "The shape", "src/model.ts#Expense"),
    flow("c", "Save", "src/store.ts#saveExpense"),
    flow("b", "Report", "src/store.ts#reportExpense"),
    flow("a", "Entry", "src/ui.ts#submitExpense"),
  ];

  it("orders flows by graph reachability between start nodes", () => {
    const ordered = sortFlowsForLearningPath(flows, fixture.snapshot);
    expect(ordered.map((item) => item.id)).toEqual(["a", "c", "b", "d"]);
  });

  it("keeps proposal order without a graph snapshot", () => {
    expect(sortFlowsForLearningPath(flows, null).map((item) => item.id)).toEqual(["d", "c", "b", "a"]);
  });

  it("builds a 2–4 step path with a deterministic shape and injected ids/time", () => {
    const extra = flow("e", "Extra", "src/ui.ts#unrelated");
    const path = buildLearningPath(
      [...flows, extra],
      { root: fixture.root, snapshot: fixture.snapshot, now: () => new Date("2026-12-16T10:00:00.000Z"), newId: () => "path-1" },
    );
    expect(path).toMatchObject({
      id: "path-1",
      createdAt: "2026-12-16T10:00:00.000Z",
      title: "Main flows of this repository",
    });
    expect(path?.goal).toBe("Walk 4 real flows in dependency order, then explain the system back in your own words.");
    expect(path?.steps).toHaveLength(4);
    expect(path?.steps.map((step) => step.id)).toEqual(["a", "c", "b", "d"]);
    expect(path?.steps[0]).toEqual({
      id: "a",
      title: "Entry",
      goal: "Goal for Entry.",
      startNodeId: "src/ui.ts#submitExpense",
      startPath: "src/ui.ts",
    });
  });

  it("returns null when fewer than two flows are available", () => {
    expect(buildLearningPath([flows[0]], { root: fixture.root, snapshot: fixture.snapshot })).toBeNull();
    expect(buildLearningPath([], { root: fixture.root, snapshot: null })).toBeNull();
  });
});
