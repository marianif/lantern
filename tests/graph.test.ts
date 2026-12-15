import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { directRelation, findGraphFile, neighbors, parseSpan, parseWiring, sha256Stamp } from "../src/trail/graph";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("wiring snapshot", () => {
  it("parses the fixture graph into a node map with edges and meta", () => {
    const { snapshot, stamp } = loadFixtureGraph();
    expect(snapshot.nodes.size).toBe(10);
    expect(snapshot.edges.length).toBe(16);
    expect(snapshot.meta?.nodeCount).toBe(10);
    expect(snapshot.stamp).toBe(stamp);
    expect(snapshot.nodes.get("src/store.ts#saveExpense")).toMatchObject({
      name: "saveExpense",
      kind: "function",
      path: "src/store.ts",
      span: "L3-L6",
    });
  });

  it("computes a 16-hex sha256 stamp", () => {
    const { bytes, stamp } = loadFixtureGraph();
    expect(stamp).toMatch(/^[0-9a-f]{16}$/);
    expect(stamp).toBe(sha256Stamp(bytes));
  });

  it("rejects invalid wiring JSON and duplicate node ids", () => {
    expect(() => parseWiring("{not json", "0000000000000000")).toThrow();
    expect(() => parseWiring(JSON.stringify({ nodes: [{ id: "a", name: "a", kind: "function", path: "a.ts", span: "L1-L2" }], edges: [] }), "x")).not.toThrow();
    expect(() =>
      parseWiring(
        JSON.stringify({
          nodes: [
            { id: "a", name: "a", kind: "function", path: "a.ts", span: "L1-L2" },
            { id: "a", name: "a2", kind: "function", path: "a.ts", span: "L3-L4" },
          ],
          edges: [],
        }),
        "x",
      ),
    ).toThrow(/Duplicate node id/);
    expect(() => parseWiring(JSON.stringify({ nodes: "nope", edges: [] }), "x")).toThrow();
  });
});

describe("span parsing", () => {
  it("parses Trail span forms", () => {
    expect(parseSpan("L19-L91")).toEqual({ start: 19, end: 91 });
    expect(parseSpan("L13-L13")).toEqual({ start: 13, end: 13 });
    expect(parseSpan("L13-13")).toEqual({ start: 13, end: 13 });
    expect(parseSpan("19-91")).toBeNull();
    expect(parseSpan("L-L")).toBeNull();
    expect(parseSpan("")).toBeNull();
  });
});

describe("graph file discovery", () => {
  it("finds the wired .trail/cache graph", () => {
    expect(findGraphFile(FIXTURE_ROOT)).toBe(path.join(FIXTURE_ROOT, ".trail", "cache", ".graph", "wiring.json"));
  });

  it("falls back to graft/.graph/wiring.json", () => {
    const root = tempDir("lantern-graft-");
    fs.mkdirSync(path.join(root, "graft", ".graph"), { recursive: true });
    const target = path.join(root, "graft", ".graph", "wiring.json");
    fs.copyFileSync(loadFixtureGraph().file, target);
    expect(findGraphFile(root)).toBe(target);
  });

  it("prefers .trail/cache when both layouts exist", () => {
    const root = tempDir("lantern-both-");
    fs.mkdirSync(path.join(root, ".trail", "cache", ".graph"), { recursive: true });
    fs.mkdirSync(path.join(root, "graft", ".graph"), { recursive: true });
    fs.writeFileSync(path.join(root, ".trail", "cache", ".graph", "wiring.json"), "{}");
    fs.writeFileSync(path.join(root, "graft", ".graph", "wiring.json"), "{}");
    expect(findGraphFile(root)).toBe(path.join(root, ".trail", "cache", ".graph", "wiring.json"));
  });

  it("returns null when no graph exists", () => {
    expect(findGraphFile(tempDir("lantern-nograph-"))).toBeNull();
  });
});

describe("neighbors", () => {
  it("returns flow neighbors and excludes contains/imports", () => {
    const { snapshot } = loadFixtureGraph();
    const out = neighbors(snapshot, "src/ui.ts#submitExpense", { direction: "out", relations: ["calls"] });
    expect(out.map((n) => `${n.node.id}:${n.relation}:${n.direction}`).sort()).toEqual([
      "src/store.ts#reportExpense:calls:out",
      "src/store.ts#saveExpense:calls:out",
    ]);
    const defaultBoth = neighbors(snapshot, "src/store.ts#saveExpense");
    expect(defaultBoth.map((n) => `${n.direction}:${n.relation}:${n.node.id}`).sort()).toEqual([
      "in:calls:src/ui.ts#submitExpense",
      "out:calls:src/model.ts#createExpense",
      "out:references:src/model.ts#Expense",
    ]);
    expect(neighbors(snapshot, "src/ui.ts#unrelated")).toEqual([]);
    expect(neighbors(snapshot, "missing")).toEqual([]);
  });

  it("supports direction and relation filters", () => {
    const { snapshot } = loadFixtureGraph();
    expect(neighbors(snapshot, "src/store.ts#saveExpense", { direction: "in" })).toHaveLength(1);
    expect(neighbors(snapshot, "src/store.ts#saveExpense", { relations: ["references"] })).toHaveLength(1);
    expect(neighbors(snapshot, "src/store.ts#saveExpense", { relations: [] })).toEqual([]);
  });
});

describe("directRelation (V6 authority)", () => {
  it("follows the priority calls prev→cur, calls cur→prev, references prev→cur, references cur→prev", () => {
    const { snapshot } = loadFixtureGraph();
    expect(directRelation(snapshot, "src/ui.ts#submitExpense", "src/store.ts#saveExpense")).toBe("calls");
    expect(directRelation(snapshot, "src/store.ts#saveExpense", "src/ui.ts#submitExpense")).toBe("called_by");
    expect(directRelation(snapshot, "src/store.ts#saveExpense", "src/model.ts#Expense")).toBe("references");
    expect(directRelation(snapshot, "src/model.ts#Expense", "src/store.ts#saveExpense")).toBe("referenced_by");
    expect(directRelation(snapshot, "src/ui.ts#unrelated", "src/ui.ts#submitExpense")).toBeNull();
    // contains/imports are not flow transitions
    expect(directRelation(snapshot, "src/ui.ts", "src/ui.ts#submitExpense")).toBeNull();
    expect(directRelation(snapshot, "src/ui.ts", "src/store.ts")).toBeNull();
  });
});