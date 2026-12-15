import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OpenCodeAdapter } from "../src/agent/OpenCodeAdapter";
import { AgentCancelledError, AgentError, collectRun, type AgentEvent } from "../src/agent/agent";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function scriptedAdapter(script: string, root: string): { adapter: OpenCodeAdapter; binary: string } {
  const binDir = tempDir("lantern-opencode-bin-");
  const binary = path.join(binDir, "opencode");
  fs.writeFileSync(binary, script);
  fs.chmodSync(binary, 0o755);
  const adapter = new OpenCodeAdapter({
    root,
    getOpenCodeSetting: () => binary,
    getModelSetting: () => "provider/model-x",
    getLoginPath: async () => "/usr/bin:/bin",
  });
  return { adapter, binary };
}

const OK_SCRIPT = `#!/bin/sh
printf '%s\\n' "$@" > "$PWD/opencode-args.txt"
cat > "$PWD/opencode-prompt.txt"
printf '%s\\n' '{"type":"step_start","timestamp":1,"sessionID":"ses_fake_1","part":{"id":"p1"}}'
printf '%s\\n' '{"type":"tool_use","timestamp":2,"sessionID":"ses_fake_1","part":{"tool":"execute","state":{"status":"completed"}}}'
printf '%s\\n' '{"type":"text","timestamp":3,"sessionID":"ses_fake_1","part":{"text":"{\\"ok\\":"}}'
printf '%s\\n' '{"type":"text","timestamp":4,"sessionID":"ses_fake_1","part":{"text":"true}"}}'
printf '%s\\n' '{"type":"step_finish","timestamp":5,"sessionID":"ses_fake_1","part":{"tokens":{"input":10,"output":2},"cost":0}}'
`;

describe("OpenCodeAdapter", () => {
  it("spawns opencode run --format json, feeds stdin, forwards flags and parses NDJSON events", async () => {
    const root = tempDir("lantern-opencode-root-");
    const { adapter } = scriptedAdapter(OK_SCRIPT, root);
    const result = await collectRun(adapter, {
      prompt: "hello prompt",
      title: "Lantern — test",
      sessionId: "ses_old",
      signal: new AbortController().signal,
      timeoutMs: 10_000,
    });
    expect(result.text).toBe('{"ok":true}');
    expect(result.sessionId).toBe("ses_fake_1");
    expect(result.events.map((event) => event.type)).toEqual([
      "step_start",
      "tool_use",
      "text",
      "text",
      "step_finish",
    ]);
    expect(result.events[1]).toEqual({ type: "tool_use", sessionID: "ses_fake_1", tool: "execute", status: "completed" });
    expect(result.events[4]).toMatchObject({ type: "step_finish", sessionID: "ses_fake_1", tokens: { input: 10, output: 2 }, cost: 0 });
    expect(fs.readFileSync(path.join(root, "opencode-prompt.txt"), "utf8")).toBe("hello prompt");
    const args = fs.readFileSync(path.join(root, "opencode-args.txt"), "utf8").trim().split("\n");
    expect(args).toEqual([
      "run",
      "--format",
      "json",
      "--title",
      "Lantern — test",
      "--session",
      "ses_old",
      "--model",
      "provider/model-x",
    ]);
  });

  it("omits --session and --model when not provided", async () => {
    const root = tempDir("lantern-opencode-root-");
    const binDir = tempDir("lantern-opencode-bin-");
    const binary = path.join(binDir, "opencode");
    fs.writeFileSync(binary, OK_SCRIPT);
    fs.chmodSync(binary, 0o755);
    const adapter = new OpenCodeAdapter({
      root,
      getOpenCodeSetting: () => binary,
      getLoginPath: async () => "/usr/bin:/bin",
    });
    await collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 10_000 });
    const args = fs.readFileSync(path.join(root, "opencode-args.txt"), "utf8").trim().split("\n");
    expect(args).toEqual(["run", "--format", "json", "--title", "Lantern"]);
  });

  it("maps an error event to AgentError agent-error", async () => {
    const root = tempDir("lantern-opencode-root-");
    const script = `#!/bin/sh
cat >/dev/null
printf '%s\\n' '{"type":"step_start","timestamp":1,"sessionID":"ses_err","part":{}}'
printf '%s\\n' '{"type":"error","timestamp":2,"sessionID":"ses_err","error":{"type":"provider.free-limit","message":"Free usage limit reached","status":429}}'
exit 1
`;
    const { adapter } = scriptedAdapter(script, root);
    const seen: AgentEvent[] = [];
    let caught: unknown;
    try {
      for await (const event of adapter.run({ prompt: "hi", signal: new AbortController().signal, timeoutMs: 10_000 })) {
        seen.push(event);
      }
    } catch (error) {
      caught = error;
    }
    expect(seen.map((e) => e.type)).toEqual(["step_start", "error"]);
    expect(caught).toBeInstanceOf(AgentError);
    expect((caught as AgentError).failureClass).toBe("agent-error");
    expect((caught as AgentError).message).toBe("Free usage limit reached");
    expect((caught as AgentError).detail).toBe("provider.free-limit");
  });

  it("maps non-zero exit without an error event to AgentError with stderr detail", async () => {
    const root = tempDir("lantern-opencode-root-");
    const script = `#!/bin/sh
cat >/dev/null
echo "boom happened" >&2
exit 2
`;
    const { adapter } = scriptedAdapter(script, root);
    await expect(
      collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 10_000 }),
    ).rejects.toMatchObject({ failureClass: "agent-error", detail: "boom happened" });
  });

  it("times out with agent-timeout", async () => {
    const root = tempDir("lantern-opencode-root-");
    const script = `#!/bin/sh
cat >/dev/null
exec sleep 5
`;
    const { adapter } = scriptedAdapter(script, root);
    const started = Date.now();
    await expect(
      collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 120 }),
    ).rejects.toMatchObject({ failureClass: "agent-timeout" });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it("cancels with AgentCancelledError when the signal aborts", async () => {
    const root = tempDir("lantern-opencode-root-");
    const script = `#!/bin/sh
cat >/dev/null
exec sleep 5
`;
    const { adapter } = scriptedAdapter(script, root);
    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    await expect(
      collectRun(adapter, { prompt: "hi", signal: controller.signal, timeoutMs: 10_000 }),
    ).rejects.toBeInstanceOf(AgentCancelledError);
  });

  it("maps a missing binary to agent-missing with the opencode backend", async () => {
    const root = tempDir("lantern-opencode-root-");
    const adapter = new OpenCodeAdapter({
      root,
      getOpenCodeSetting: () => "definitely-not-installed-opencode",
      getLoginPath: async () => "/usr/bin:/bin",
    });
    await expect(
      collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ failureClass: "agent-missing", backend: "opencode" });
  });

  it("throws AgentCancelledError immediately when the signal is already aborted", async () => {
    const root = tempDir("lantern-opencode-root-");
    const { adapter } = scriptedAdapter(OK_SCRIPT, root);
    const controller = new AbortController();
    controller.abort();
    await expect(
      collectRun(adapter, { prompt: "hi", signal: controller.signal, timeoutMs: 1000 }),
    ).rejects.toBeInstanceOf(AgentCancelledError);
  });
});