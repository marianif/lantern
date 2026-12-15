import { describe, expect, it } from "vitest";
import { layoutArchitectureMap } from "../webview/src/graphLayout";
import type { ArchitectureMap } from "../src/shared/messages";

function sampleMap(): ArchitectureMap {
  return {
    nodes: [
      { nodeId: "b#2", name: "later", kind: "function", path: "src/db/sqlite.ts", span: "L2-L3", zone: "src/db", stopIndex: 0 },
      { nodeId: "a#1", name: "first", kind: "function", path: "src/store/store.ts", span: "L1-L2", zone: "src/store", stopIndex: 1 },
      { nodeId: "b#ctx", name: "helper", kind: "function", path: "src/db/helpers.ts", span: "L4-L5", zone: "src/db", stopIndex: null },
      { nodeId: "c#ctx", name: "external", kind: "interface", path: "src/model.ts", span: "L1-L1", zone: "src", stopIndex: null },
    ],
    edges: [
      { from: "b#2", to: "a#1", relation: "calls", tour: true },
      { from: "b#2", to: "c#ctx", relation: "references", tour: false },
      { from: "b#2", to: "b#ctx", relation: "calls", tour: false },
      { from: "missing", to: "a#1", relation: "calls", tour: false },
    ],
  };
}

describe("layoutArchitectureMap", () => {
  it("orders zone columns by earliest tour stop, then name, and puts stops before context nodes", () => {
    const layout = layoutArchitectureMap(sampleMap());
    expect(layout.zones.map((zone) => zone.zone)).toEqual(["src/db", "src/store", "src"]);
    expect(layout.zones[0].x).toBeLessThan(layout.zones[1].x);
    expect(layout.zones[1].x).toBeLessThan(layout.zones[2].x);
    const dbNodes = layout.nodes.filter((node) => node.zone === "src/db");
    expect(dbNodes.map((node) => node.nodeId)).toEqual(["b#2", "b#ctx"]);
    expect(dbNodes[0].y).toBeLessThan(dbNodes[1].y);
    expect(dbNodes[0].height).toBeGreaterThan(dbNodes[1].height);
    for (const node of layout.nodes) {
      expect(node.x).toBeGreaterThanOrEqual(0);
      expect(node.y).toBeGreaterThanOrEqual(0);
      expect(node.x + node.width).toBeLessThanOrEqual(layout.width);
      expect(node.y + node.height).toBeLessThanOrEqual(layout.height);
    }
  });

  it("does not overlap nodes inside a column", () => {
    const layout = layoutArchitectureMap(sampleMap());
    for (const zone of layout.zones) {
      const nodes = layout.nodes.filter((node) => node.zone === zone.zone).sort((a, b) => a.y - b.y);
      for (let index = 1; index < nodes.length; index++) {
        expect(nodes[index].y).toBeGreaterThanOrEqual(nodes[index - 1].y + nodes[index - 1].height);
      }
    }
  });

  it("builds cubic paths and label anchors for cross-column and same-column edges, skipping unknown nodes", () => {
    const layout = layoutArchitectureMap(sampleMap());
    expect(layout.edges).toHaveLength(3);
    const tourEdge = layout.edges.find((item) => item.edge.tour);
    expect(tourEdge).toBeTruthy();
    expect(tourEdge?.path).toMatch(/^M [\d.-]+ [\d.-]+ C /);
    expect(Number.isFinite(tourEdge?.labelX)).toBe(true);
    expect(Number.isFinite(tourEdge?.labelY)).toBe(true);
    const sameColumn = layout.edges.find((item) => item.edge.to === "b#ctx");
    expect(sameColumn).toBeTruthy();
    expect(sameColumn?.path).toMatch(/^M [\d.-]+ [\d.-]+ C /);
    const again = layoutArchitectureMap(sampleMap());
    expect(again).toEqual(layout);
  });
});
