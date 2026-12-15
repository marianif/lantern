import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { TrailAdapter, TrailError } from "../src/trail/TrailAdapter";

const tempDirs: string[] = [];
function makeTemp(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

const FAKE_TRAIL = `#!/bin/sh
mode="$1"
root="$2"
if [ "$mode" = "status" ]; then
  if [ -f "$root/.fake-broken" ]; then
    echo "boom" >&2
    exit 2
  fi
  if [ -f "$root/.fake-invalid" ]; then
    printf 'not json'
    exit 0
  fi
  if [ -f "$root/.fake-graph" ]; then
    printf '{"codeMap":{"nodes":3,"inSync":true}}'
  else
    printf '{"codeMap":null}'
  fi
  exit 0
fi
if [ "$mode" = "build" ]; then
  if [ -f "$root/.fake-build-fail" ]; then
    echo "error: cannot parse file" >&2
    exit 1
  fi
  echo "parsing 1/1: hello.js"
  touch "$root/.fake-graph"
  exit 0
fi
echo "unexpected command" >&2
exit 9
`;

function fixture(): { root: string; binary: string } {
  const binDir = makeTemp("lantern-bin-");
  const root = makeTemp("lantern-root-");
  const binary = path.join(binDir, "trail");
  fs.writeFileSync(binary, FAKE_TRAIL);
  fs.chmodSync(binary, 0o755);
  return { root, binary };
}

function adapter(root: string, binarySetting: string, log?: string[]): TrailAdapter {
  return new TrailAdapter({
    root,
    getTrailSetting: () => binarySetting,
    getLoginPath: async () => "/usr/bin:/bin",
    log: log ? (line) => log.push(line) : undefined,
  });
}

describe("TrailAdapter M1", () => {
  it("reports a missing graph as codeMap null, then build creates the graph", async () => {
    const { root, binary } = fixture();
    const logs: string[] = [];
    const trail = adapter(root, binary, logs);
    expect(await trail.status()).toMatchObject({ codeMap: null });
    await trail.build();
    expect(await trail.status()).toEqual({ codeMap: { nodes: 3, inSync: true } });
    expect(logs.some((line) => line.startsWith("$ trail status"))).toBe(true);
    expect(logs.some((line) => line.startsWith("$ trail build"))).toBe(true);
    expect(logs.some((line) => line.includes("parsing 1/1"))).toBe(true);
  });

  it("rejects with trail-missing when the binary cannot be resolved", async () => {
    const { root } = fixture();
    const trail = adapter(root, "definitely-not-a-real-binary");
    await expect(trail.status()).rejects.toMatchObject({ failureClass: "trail-missing" });
  });

  it("rejects with trail-missing when the binary setting is empty", async () => {
    const { root } = fixture();
    const trail = adapter(root, "");
    await expect(trail.build()).rejects.toBeInstanceOf(TrailError);
  });

  it("maps non-zero status and invalid JSON to unsupported-graph-layout", async () => {
    const { root, binary } = fixture();
    fs.writeFileSync(path.join(root, ".fake-broken"), "");
    await expect(adapter(root, binary).status()).rejects.toMatchObject({
      failureClass: "unsupported-graph-layout",
      detail: "boom",
    });
    fs.rmSync(path.join(root, ".fake-broken"));
    fs.writeFileSync(path.join(root, ".fake-invalid"), "");
    await expect(adapter(root, binary).status()).rejects.toMatchObject({
      failureClass: "unsupported-graph-layout",
    });
  });

  it("maps a failed build to build-failed with an stderr summary", async () => {
    const { root, binary } = fixture();
    fs.writeFileSync(path.join(root, ".fake-build-fail"), "");
    await expect(adapter(root, binary).build()).rejects.toMatchObject({
      failureClass: "build-failed",
      detail: "error: cannot parse file",
    });
  });
});