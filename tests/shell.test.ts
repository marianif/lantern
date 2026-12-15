import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { captureLoginShellPath, expandHome, pickPathFromShellOutput, resolveBinary } from "../src/trail/shell";

const tempDirs: string[] = [];
function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-shell-"));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("pickPathFromShellOutput", () => {
  it("picks the last PATH-like line", () => {
    expect(pickPathFromShellOutput("nvm: loaded\n/usr/local/bin:/usr/bin:/bin\n")).toBe("/usr/local/bin:/usr/bin:/bin");
    expect(pickPathFromShellOutput("only a message\n")).toBeNull();
  });
});

describe("resolveBinary", () => {
  it("finds an executable on PATH and ignores non-executable files", () => {
    const dir = tempDir();
    const tool = path.join(dir, "my-trail");
    fs.writeFileSync(tool, "#!/bin/sh\nexit 0\n");
    fs.chmodSync(tool, 0o755);
    const plain = path.join(dir, "not-executable");
    fs.writeFileSync(plain, "x");
    fs.chmodSync(plain, 0o644);
    expect(resolveBinary("my-trail", `${dir}:/usr/bin`)).toBe(tool);
    expect(resolveBinary("not-executable", dir)).toBeNull();
    expect(resolveBinary("missing", dir)).toBeNull();
    expect(resolveBinary("", dir)).toBeNull();
  });

  it("accepts an absolute or home-relative setting path", () => {
    const dir = tempDir();
    const tool = path.join(dir, "trail");
    fs.writeFileSync(tool, "#!/bin/sh\n");
    fs.chmodSync(tool, 0o755);
    expect(resolveBinary(tool, "/usr/bin")).toBe(tool);
    expect(expandHome("~/x")).toBe(path.join(os.homedir(), "x"));
    expect(resolveBinary(path.join(dir, "missing"), "/usr/bin")).toBeNull();
  });
});

describe("captureLoginShellPath", () => {
  it("captures a PATH-like string from the login shell", async () => {
    const captured = await captureLoginShellPath(8000);
    expect(captured).toBeTruthy();
    expect(captured).toContain("/");
    expect(captured).toContain(":");
  }, 10000);
});