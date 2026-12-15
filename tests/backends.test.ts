import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  AGENT_BACKEND_DESCRIPTORS,
  ConfiguredAgentRunner,
  getAgentBackend,
} from "../src/agent/backends";
import { collectRun } from "../src/agent/agent";
import { formatGuideEngine, normalizeAgentBackend } from "../src/shared/backend";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function fakeBinary(dir: string, name: string, script: string): string {
  const binary = path.join(dir, name);
  fs.writeFileSync(binary, script);
  fs.chmodSync(binary, 0o755);
  return binary;
}

describe("backend metadata", () => {
  it("normalizes unknown backend ids to opencode and lists descriptors with capabilities", () => {
    expect(normalizeAgentBackend("codex")).toBe("codex");
    expect(normalizeAgentBackend("opencode")).toBe("opencode");
    expect(normalizeAgentBackend("nope")).toBe("opencode");
    expect(normalizeAgentBackend(undefined)).toBe("opencode");
    expect(getAgentBackend("codex").label).toBe("Codex");
    expect(getAgentBackend("unknown").id).toBe("opencode");
    expect(AGENT_BACKEND_DESCRIPTORS.map((backend) => backend.id)).toEqual(["opencode", "codex"]);
    expect(getAgentBackend("opencode").capabilities).toEqual({ sessions: true, tools: true, modelCatalog: true });
    expect(getAgentBackend("codex").capabilities).toEqual({ sessions: true, tools: true, modelCatalog: false });
  });

  it("formats the header label with backend and model", () => {
    expect(formatGuideEngine("opencode", "opencode-go/deepseek-v4.1-flash")).toBe(
      "OpenCode · opencode-go · deepseek-v4.1-flash",
    );
    expect(formatGuideEngine("opencode", "")).toBe("OpenCode · default model");
    expect(formatGuideEngine("codex", "")).toBe("Codex · default model");
    expect(formatGuideEngine("codex", "gpt-6-codex")).toBe("Codex · gpt-6-codex");
  });
});

describe("ConfiguredAgentRunner", () => {
  it("selects the runner from the current backend and reads binary/model settings at run time", async () => {
    const root = tempDir("lantern-backends-root-");
    const binDir = tempDir("lantern-backends-bin-");
    const opencodeScript = fakeBinary(
      binDir,
      "opencode",
      `#!/bin/sh
printf '%s\\n' "$@" > "$PWD/opencode-args.txt"
cat >/dev/null
printf '%s\\n' '{"type":"step_start","sessionID":"ses_open"}'
printf '%s\\n' '{"type":"text","sessionID":"ses_open","part":{"text":"open answer"}}'
printf '%s\\n' '{"type":"step_finish","sessionID":"ses_open"}'
`,
    );
    const codexScript = fakeBinary(
      binDir,
      "codex",
      `#!/bin/sh
printf '%s\\n' "$@" > "$PWD/codex-args.txt"
cat >/dev/null
printf '%s\\n' '{"type":"thread.started","thread_id":"thr_codex"}'
printf '%s\\n' '{"type":"item.completed","item":{"type":"agent_message","text":"codex answer"}}'
printf '%s\\n' '{"type":"turn.completed"}'
`,
    );
    const settings: Record<string, string> = {
      "lantern.opencodePath": opencodeScript,
      "lantern.opencodeModel": "opencode-go/deepseek-v4.1-flash",
      "lantern.codexPath": codexScript,
      "lantern.codexModel": "",
    };
    let backend = "opencode";
    const logs: string[] = [];
    const runner = new ConfiguredAgentRunner({
      root,
      getBackendId: () => backend,
      getSetting: (setting) => settings[setting] ?? "",
      getLoginPath: async () => "/usr/bin:/bin",
      log: (line) => logs.push(line),
    });
    const req = { prompt: "hello", signal: new AbortController().signal, timeoutMs: 10_000 };

    const first = await collectRun(runner, req);
    expect(first.text).toBe("open answer");
    expect(first.sessionId).toBe("ses_open");
    let args = fs.readFileSync(path.join(root, "opencode-args.txt"), "utf8").trim().split("\n");
    expect(args).toContain("--model");
    expect(args[args.indexOf("--model") + 1]).toBe("opencode-go/deepseek-v4.1-flash");

    backend = "codex";
    settings["lantern.codexModel"] = "gpt-6-codex";
    const second = await collectRun(runner, req);
    expect(second.text).toBe("codex answer");
    expect(second.sessionId).toBe("thr_codex");
    args = fs.readFileSync(path.join(root, "codex-args.txt"), "utf8").trim().split("\n");
    expect(args).toEqual([
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--model",
      "gpt-6-codex",
      "-",
    ]);

    backend = "opencode";
    settings["lantern.opencodeModel"] = "opencode-go/gpt-6-luna";
    await collectRun(runner, req);
    args = fs.readFileSync(path.join(root, "opencode-args.txt"), "utf8").trim().split("\n");
    expect(args[args.indexOf("--model") + 1]).toBe("opencode-go/gpt-6-luna");
    expect(logs.some((line) => line.startsWith("$ codex exec"))).toBe(true);
    expect(logs.some((line) => line.startsWith("$ opencode run"))).toBe(true);
  });
});
