import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TrailAdapter } from "../src/trail/TrailAdapter";
import { getLoginPath, resetLoginPathCache, resolveBinary } from "../src/trail/shell";

const tempDirs: string[] = [];
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("TrailAdapter with the real trail CLI", () => {
  it("reports no graph, builds it on a temp repo, then reports nodes", async () => {
    resetLoginPathCache();
    const loginPath = await getLoginPath();
    const trailBinary = resolveBinary("trail", loginPath);
    if (!trailBinary) {
      console.warn("trail not found on login PATH; skipping real CLI test");
      return;
    }
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-real-trail-"));
    tempDirs.push(root);
    fs.writeFileSync(path.join(root, "hello.js"), "console.log('hi');\n");
    const trail = new TrailAdapter({ root, getTrailSetting: () => "trail" });
    expect(await trail.status()).toMatchObject({ codeMap: null });
    await trail.build();
    const status = await trail.status();
    expect(status.codeMap).not.toBeNull();
    expect(status.codeMap?.nodes).toBeGreaterThanOrEqual(1);
    const loaded = trail.loadGraph();
    expect(loaded.graphFile.endsWith(path.join(".graph", "wiring.json"))).toBe(true);
    expect(loaded.graphStamp).toMatch(/^[0-9a-f]{16}$/);
    expect(loaded.snapshot.nodes.size).toBeGreaterThanOrEqual(1);
  }, 60000);
});