import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TrailAdapter, TrailError } from "../src/trail/TrailAdapter";
import { FIXTURE_ROOT } from "./helpers";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function adapter(root: string, binary = "trail"): TrailAdapter {
  return new TrailAdapter({ root, getTrailSetting: () => binary, getLoginPath: async () => "/usr/bin:/bin" });
}

describe("TrailAdapter graph snapshot", () => {
  it("loads the fixture snapshot, stamp and graph file", () => {
    const trail = adapter(FIXTURE_ROOT);
    const loaded = trail.loadGraph();
    expect(loaded.graphFile).toBe(path.join(FIXTURE_ROOT, ".trail", "cache", ".graph", "wiring.json"));
    expect(loaded.graphStamp).toMatch(/^[0-9a-f]{16}$/);
    expect(loaded.snapshot.stamp).toBe(loaded.graphStamp);
    expect(loaded.snapshot.nodes.size).toBe(10);
    expect(trail.snapshot()).toBe(loaded.snapshot);
    expect(trail.graphStamp()).toBe(loaded.graphStamp);
  });

  it("finds the graft fallback layout", () => {
    const root = tempDir("lantern-adapter-graft-");
    fs.mkdirSync(path.join(root, "graft", ".graph"), { recursive: true });
    fs.copyFileSync(path.join(FIXTURE_ROOT, ".trail", "cache", ".graph", "wiring.json"), path.join(root, "graft", ".graph", "wiring.json"));
    const loaded = adapter(root).loadGraph();
    expect(loaded.graphFile).toBe(path.join(root, "graft", ".graph", "wiring.json"));
    expect(loaded.snapshot.nodes.size).toBe(10);
  });

  it("invalidates the snapshot cache when the graph file changes", () => {
    const root = tempDir("lantern-adapter-cache-");
    const graphFile = path.join(root, ".trail", "cache", ".graph", "wiring.json");
    fs.mkdirSync(path.dirname(graphFile), { recursive: true });
    fs.copyFileSync(path.join(FIXTURE_ROOT, ".trail", "cache", ".graph", "wiring.json"), graphFile);
    const trail = adapter(root);
    const first = trail.loadGraph();
    expect(first.snapshot.nodes.size).toBe(10);
    const parsed = JSON.parse(fs.readFileSync(graphFile, "utf8"));
    parsed.nodes.push({ id: "src/extra.ts#extra", name: "extra", kind: "function", path: "src/ui.ts", span: "L8-L8" });
    fs.writeFileSync(graphFile, JSON.stringify(parsed));
    const second = trail.loadGraph();
    expect(second.graphStamp).not.toBe(first.graphStamp);
    expect(second.snapshot.nodes.size).toBe(11);
    expect(trail.graphStamp()).toBe(second.graphStamp);
  });

  it("raises graph-missing when no graph exists", () => {
    const root = tempDir("lantern-adapter-missing-");
    const trail = adapter(root);
    let caught: unknown;
    try {
      trail.loadGraph();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TrailError);
    expect((caught as TrailError).failureClass).toBe("graph-missing");
  });

  it("raises unsupported-graph-layout for a malformed graph file", () => {
    const root = tempDir("lantern-adapter-bad-");
    const graphFile = path.join(root, ".trail", "cache", ".graph", "wiring.json");
    fs.mkdirSync(path.dirname(graphFile), { recursive: true });
    fs.writeFileSync(graphFile, "{broken");
    let caught: unknown;
    try {
      adapter(root).loadGraph();
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TrailError);
    expect((caught as TrailError).failureClass).toBe("unsupported-graph-layout");
  });

  it("exposes neighbor queries over the snapshot", () => {
    const trail = adapter(FIXTURE_ROOT);
    const out = trail.neighbors("src/ui.ts#submitExpense", { direction: "out", relations: ["calls"] });
    expect(out.map((n) => n.node.id).sort()).toEqual(["src/store.ts#reportExpense", "src/store.ts#saveExpense"]);
    expect(trail.neighbors("src/ui.ts#unrelated")).toEqual([]);
  });
});

describe("TrailAdapter callers wrapper", () => {
  it("runs trail callers with JSON flags and parses the documented shape", async () => {
    const root = tempDir("lantern-callers-root-");
    fs.copyFileSync(path.join(FIXTURE_ROOT, "src", "ui.ts"), path.join(root, "ui.ts"));
    const binDir = tempDir("lantern-callers-bin-");
    const binary = path.join(binDir, "trail");
    fs.writeFileSync(
      binary,
      `#!/bin/sh
printf '%s\\n' "$@" > "$3/.callers-args"
cat <<'JSON'
{"query":"submitExpense","matches":[{"symbol":{"id":"src/ui.ts#submitExpense","name":"submitExpense","kind":"function","path":"src/ui.ts","span":"L3-L6"},"hits":[{"id":"src/store.ts#saveExpense","relation":"calls","depth":1,"name":"saveExpense","kind":"function","path":"src/store.ts","span":"L3-L6"}]}],"saved":{"files":1,"baselineChars":10}}
JSON
`,
    );
    fs.chmodSync(binary, 0o755);
    const trail = adapter(root, binary);
    const result = await trail.callers("submitExpense", { direction: "out", depth: 2, inPath: "src" });
    expect(result.query).toBe("submitExpense");
    expect(result.matches).toHaveLength(1);
    expect(result.matches[0].symbol.id).toBe("src/ui.ts#submitExpense");
    expect(result.matches[0].hits[0]).toMatchObject({ id: "src/store.ts#saveExpense", relation: "calls", depth: 1 });
    const args = fs.readFileSync(path.join(root, ".callers-args"), "utf8").trim().split("\n");
    expect(args).toEqual(["callers", "submitExpense", root, "--json", "--no-refresh", "--direction", "out", "--depth", "2", "--in", "src"]);
  });
});
describe("TrailAdapter map and ask wrappers", () => {
  it("runs trail map/ask with --json --no-refresh and validates shapes", async () => {
    const root = tempDir("lantern-mapask-root-");
    const binDir = tempDir("lantern-mapask-bin-");
    const binary = path.join(binDir, "trail");
    fs.writeFileSync(
      binary,
      `#!/bin/sh
if [ "$1" = "map" ]; then
  cat <<'JSON'
{"totals":{"files":3,"symbols":7,"edges":16,"languages":["typescript"]},"scopes":[{"scope":"src","dirs":[{"path":"src","files":3,"symbols":7,"hubs":[{"name":"submitExpense","kind":"function","path":"src/ui.ts","span":"L3-L6","inDegree":0}]}]}],"hotspots":[]}
JSON
  exit 0
fi
if [ "$1" = "ask" ]; then
  printf '%s\\n' "$@" > "$3/.ask-args"
  cat <<'JSON'
{"query":"how","mode":"lexical","hits":[{"kind":"symbol","title":"submitExpense","pointer":"src/ui.ts:L3-L6","snippet":"function submitExpense","score":0.9,"scope":""}]}
JSON
  exit 0
fi
exit 9
`,
    );
    fs.chmodSync(binary, 0o755);
    const trail = adapter(root, binary);
    const map = await trail.map();
    expect(map.totals).toMatchObject({ files: 3, symbols: 7, edges: 16 });
    expect(map.scopes?.[0]?.dirs?.[0]?.hubs?.[0]?.name).toBe("submitExpense");
    const ask = await trail.ask("how", 5);
    expect(ask.query).toBe("how");
    expect(ask.hits[0]).toMatchObject({ pointer: "src/ui.ts:L3-L6", title: "submitExpense" });
    const args = fs.readFileSync(path.join(root, ".ask-args"), "utf8").trim().split("\n");
    expect(args).toEqual(["ask", "how", root, "--json", "--no-refresh", "-n", "5"]);
  });
});