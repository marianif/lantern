import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { discoverEntryPoints } from "../src/trail/entryPoints";
import type { GraphEdge, GraphNode, GraphSnapshot } from "../src/trail/graph";
import { FIXTURE_ROOT, loadFixtureGraph } from "./helpers";

const fixture = loadFixtureGraph();
const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function node(
  id: string,
  name: string,
  kind: string,
  filePath: string,
  span: string,
  extra: Partial<GraphNode> = {},
): GraphNode {
  return { id, name, kind, path: filePath, span, ...extra };
}

function edge(source: string, target: string, relation: string): GraphEdge {
  return { source, target, relation, confidence: "extracted" };
}

function createSyntheticRepo() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-entrypoints-"));
  tempDirs.push(root);
  const files: Record<string, string[]> = {
    "src/main.ts": [
      'import { format } from "./format";',
      "export async function main() {",
      '  return format("boot");',
      "}",
    ],
    "src/orders.controller.ts": [
      '@Controller("orders")',
      "export class OrdersController {",
      '  @Get(":id")',
      "  findOne(id: string) {",
      "    return format(id);",
      "  }",
      "}",
    ],
    "src/lambda/handler.ts": [
      "export const handler = async (event: unknown) => {",
      "  return event;",
      "};",
    ],
    "src/ui/root.tsx": [
      'import { createRoot } from "react-dom/client";',
      'createRoot(document.getElementById("root")!).render(<App />);',
      "function App() {",
      "  return null;",
      "}",
    ],
    "src/format.ts": ["export function format(value: string): string {", "  return value.trim();", "}"],
    "src/helpers.ts": ["export function misc() {", "  return 1;", "}"],
    "src/app/settings.tsx": ["export default function SettingsScreen() {", "  return null;", "}"],
    "website-next/app/api/orders/route.ts": ['export async function GET() {', '  return new Response("ok");', "}"],
    "src/tests/app.test.ts": ["export function testRoute() {", '  app.get("/x", testRoute);', "}"],
    "vite.config.ts": ["export function config() {", "  return {};", "}"],
  };
  for (const [relative, lines] of Object.entries(files)) {
    const absolute = path.join(root, relative);
    fs.mkdirSync(path.dirname(absolute), { recursive: true });
    fs.writeFileSync(absolute, `${lines.join("\n")}\n`);
  }
  const nodes: GraphNode[] = [
    node("src/main.ts#main", "main", "function", "src/main.ts", "L2-L4", { exported: true }),
    node("src/orders.controller.ts#OrdersController", "OrdersController", "class", "src/orders.controller.ts", "L1-L7", {
      exported: true,
    }),
    node("src/orders.controller.ts#findOne", "findOne", "method", "src/orders.controller.ts", "L3-L6", { exported: false }),
    node("src/lambda/handler.ts#handler", "handler", "function", "src/lambda/handler.ts", "L1-L3", { exported: true }),
    node("src/ui/root.tsx#bootstrap", "bootstrap", "function", "src/ui/root.tsx", "L1-L2", { exported: false }),
    node("src/format.ts#format", "format", "function", "src/format.ts", "L1-L3", { exported: true }),
    node("src/helpers.ts#misc", "misc", "function", "src/helpers.ts", "L1-L3", { exported: true }),
    node("src/app/settings.tsx#SettingsScreen", "SettingsScreen", "function", "src/app/settings.tsx", "L1-L3", {
      exported: true,
    }),
    node("website-next/app/api/orders/route.ts#GET", "GET", "function", "website-next/app/api/orders/route.ts", "L1-L3", {
      exported: true,
    }),
    node("src/tests/app.test.ts#testRoute", "testRoute", "function", "src/tests/app.test.ts", "L1-L3", { exported: true }),
    node("vite.config.ts#config", "config", "function", "vite.config.ts", "L1-L3", { exported: true }),
    node("src/types.ts#Order", "Order", "interface", "src/types.ts", "L1-L1", { exported: true }),
  ];
  const edges: GraphEdge[] = [
    edge("src/main.ts#main", "src/format.ts#format", "calls"),
    edge("src/orders.controller.ts#findOne", "src/format.ts#format", "calls"),
    edge("src/orders.controller.ts", "src/orders.controller.ts#OrdersController", "contains"),
  ];
  const snapshot: GraphSnapshot = {
    nodes: new Map(nodes.map((item) => [item.id, item])),
    edges,
    stamp: "test-stamp",
    meta: { languages: ["typescript"] },
  };
  return { root, snapshot };
}

describe("discoverEntryPoints", () => {
  it("detects source-confirmed entry points with reasons and ranks them deterministically", () => {
    const { root, snapshot } = createSyntheticRepo();
    const results = discoverEntryPoints({ root, snapshot, limit: 10 });
    expect(results.map((entry) => entry.nodeId)).toEqual([
      "website-next/app/api/orders/route.ts#GET",
      "src/orders.controller.ts#OrdersController",
      "src/ui/root.tsx#bootstrap",
      "src/orders.controller.ts#findOne",
      "src/lambda/handler.ts#handler",
      "src/main.ts#main",
      "src/app/settings.tsx#SettingsScreen",
      "src/helpers.ts#misc",
      "src/format.ts#format",
    ]);
    expect(results.map((entry) => entry.reason)).toEqual([
      "HTTP route",
      "HTTP route",
      "UI root",
      "HTTP route",
      "Request handler",
      "Main entry point",
      "UI route",
      "Exported symbol with no internal callers",
      "Exported symbol",
    ]);
    const scores = results.map((entry) => entry.score);
    expect(scores).toEqual([...scores].sort((a, b) => b - a));
    expect(scores[0]).toBeGreaterThan(scores[5]!);
    expect(scores[5]).toBeGreaterThan(scores[6]!);
    expect(results[1]).toMatchObject({
      nodeId: "src/orders.controller.ts#OrdersController",
      name: "OrdersController",
      kind: "class",
      path: "src/orders.controller.ts",
      span: "L1-L7",
    });
    expect(results[6]).toMatchObject({
      nodeId: "src/app/settings.tsx#SettingsScreen",
      reason: "UI route",
    });
    expect(discoverEntryPoints({ root, snapshot, limit: 10 })).toEqual(results);
    expect(discoverEntryPoints({ root, snapshot, limit: 2 }).map((entry) => entry.nodeId)).toEqual([
      "website-next/app/api/orders/route.ts#GET",
      "src/orders.controller.ts#OrdersController",
    ]);
  });

  it("excludes tests, config files, build output, unsupported kinds and returns nothing for limit 0", () => {
    const { root, snapshot } = createSyntheticRepo();
    const results = discoverEntryPoints({ root, snapshot, limit: 50 });
    const ids = results.map((entry) => entry.nodeId);
    expect(ids).not.toContain("src/tests/app.test.ts#testRoute");
    expect(ids).not.toContain("vite.config.ts#config");
    expect(ids).not.toContain("src/types.ts#Order");
    expect(results).toHaveLength(9);
    expect(discoverEntryPoints({ root, snapshot, limit: 0 })).toEqual([]);
  });

  it("discovers the UI entry on the tiny fixture graph", () => {
    const results = discoverEntryPoints({ root: FIXTURE_ROOT, snapshot: fixture.snapshot, limit: 4 });
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0]).toMatchObject({
      nodeId: "src/ui.ts#submitExpense",
      name: "submitExpense",
      path: "src/ui.ts",
      span: "L3-L6",
      reason: "UI entry",
    });
    expect(results.map((entry) => entry.nodeId)).not.toContain("src/model.ts#Expense");
  });
});
