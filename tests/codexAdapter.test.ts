import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CodexAdapter } from "../src/agent/CodexAdapter";
import { AgentCancelledError, AgentError, collectRun } from "../src/agent/agent";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

function scriptedAdapter(script: string, root: string, model = "provider/model-x"): CodexAdapter {
  const binDir = tempDir("lantern-codex-bin-");
  const binary = path.join(binDir, "codex");
  fs.writeFileSync(binary, script);
  fs.chmodSync(binary, 0o755);
  return new CodexAdapter({
    root,
    getCodexSetting: () => binary,
    getModelSetting: () => model,
    getLoginPath: async () => "/usr/bin:/bin",
  });
}

const OK_SCRIPT = `#!/bin/sh
printf '%s\\n' "$@" > "$PWD/codex-args.txt"
cat > "$PWD/codex-prompt.txt"
printf '%s\\n' '{"type":"thread.started","thread_id":"thr_fake_1"}'
printf '%s\\n' '{"type":"turn.started"}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i1","type":"reasoning","text":"thinking"}}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i2","type":"command_execution","command":"trail status","status":"completed"}}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i3","type":"error","message":"transient fallback"}}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i4","type":"agent_message","text":"{\\"ok\\":"}}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i5","type":"agent_message","text":"true}"}}'
printf '%s\\n' '{"type":"turn.completed","usage":{"input_tokens":10,"output_tokens":2}}'
`;

describe("CodexAdapter", () => {
  it("spawns codex exec --json with read-only sandbox, feeds stdin and parses NDJSON events", async () => {
    const root = tempDir("lantern-codex-root-");
    const adapter = scriptedAdapter(OK_SCRIPT, root);
    const result = await collectRun(adapter, {
      prompt: "hello prompt",
      signal: new AbortController().signal,
      timeoutMs: 10_000,
    });
    expect(result.text).toBe('{"ok":true}');
    expect(result.sessionId).toBe("thr_fake_1");
    expect(result.events.map((event) => event.type)).toEqual([
      "step_start",
      "tool_use",
      "text",
      "text",
      "step_finish",
    ]);
    expect(result.events[1]).toEqual({
      type: "tool_use",
      sessionID: "thr_fake_1",
      tool: "command_execution",
      status: "completed",
    });
    expect(result.events[4]).toMatchObject({
      type: "step_finish",
      sessionID: "thr_fake_1",
      tokens: { input_tokens: 10, output_tokens: 2 },
    });
    expect(fs.readFileSync(path.join(root, "codex-prompt.txt"), "utf8")).toBe("hello prompt");
    const args = fs.readFileSync(path.join(root, "codex-args.txt"), "utf8").trim().split("\n");
    expect(args).toEqual([
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--sandbox",
      "read-only",
      "--model",
      "provider/model-x",
      "-",
    ]);
  });

  it("resumes a session with codex exec resume <id> and omits empty model flags", async () => {
    const root = tempDir("lantern-codex-root-");
    const adapter = scriptedAdapter(
      `#!/bin/sh
printf '%s\\n' "$@" > "$PWD/codex-args.txt"
cat > "$PWD/codex-prompt.txt"
printf '%s\\n' '{"type":"thread.started","thread_id":"thr_resumed"}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":"follow-up"}}'
printf '%s\\n' '{"type":"turn.completed"}'
`,
      root,
      "",
    );
    const result = await collectRun(adapter, {
      prompt: "follow up",
      sessionId: "thr_old",
      signal: new AbortController().signal,
      timeoutMs: 10_000,
    });
    expect(result.text).toBe("follow-up");
    expect(result.sessionId).toBe("thr_resumed");
    const args = fs.readFileSync(path.join(root, "codex-args.txt"), "utf8").trim().split("\n");
    expect(args).toEqual(["exec", "resume", "--json", "--skip-git-repo-check", "thr_old", "-"]);
    expect(adapter.buildArgs("thr_old")).toEqual([
      "exec",
      "resume",
      "--json",
      "--skip-git-repo-check",
      "thr_old",
      "-",
    ]);
  });

  it("ignores transient error events and fails on turn.failed with the CLI message", async () => {
    const root = tempDir("lantern-codex-root-");
    const adapter = scriptedAdapter(
      `#!/bin/sh
cat >/dev/null
printf '%s\\n' '{"type":"thread.started","thread_id":"thr_retry"}'
printf '%s\\n' '{"type":"error","message":"Reconnecting... 1/5 (unexpected status 401)"}'
printf '%s\\n' '{"type":"item.completed","item":{"id":"i1","type":"agent_message","text":"recovered"}}'
printf '%s\\n' '{"type":"turn.completed"}'
`,
      root,
    );
    const ok = await collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 10_000 });
    expect(ok.text).toBe("recovered");

    const failing = scriptedAdapter(
      `#!/bin/sh
cat >/dev/null
printf '%s\\n' '{"type":"thread.started","thread_id":"thr_fail"}'
printf '%s\\n' '{"type":"error","message":"Reconnecting... 5/5"}'
printf '%s\\n' '{"type":"turn.failed","error":{"message":"unexpected status 401 Unauthorized"}}'
exit 1
`,
      root,
    );
    await expect(
      collectRun(failing, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 10_000 }),
    ).rejects.toMatchObject({
      failureClass: "agent-error",
      message: "unexpected status 401 Unauthorized",
      detail: "turn.failed",
      backend: "codex",
    });
  });

  it("maps a non-zero exit without turn.failed to agent-error with the stderr summary", async () => {
    const root = tempDir("lantern-codex-root-");
    const adapter = scriptedAdapter(
      `#!/bin/sh
cat >/dev/null
echo "config error: missing profile" >&2
exit 3
`,
      root,
    );
    await expect(
      collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 10_000 }),
    ).rejects.toMatchObject({
      failureClass: "agent-error",
      message: "Codex exited with code 3",
      detail: "config error: missing profile",
    });
  });

  it("maps a missing binary to agent-missing for codex", async () => {
    const root = tempDir("lantern-codex-root-");
    const adapter = new CodexAdapter({
      root,
      getCodexSetting: () => "definitely-not-installed-codex",
      getLoginPath: async () => "/usr/bin:/bin",
    });
    await expect(
      collectRun(adapter, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toMatchObject({ failureClass: "agent-missing", backend: "codex" });
  });

  it("times out with agent-timeout and aborts with AgentCancelledError", async () => {
    const root = tempDir("lantern-codex-root-");
    const hanging = scriptedAdapter(
      `#!/bin/sh
cat >/dev/null
sleep 2
`,
      root,
    );
    await expect(
      collectRun(hanging, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 100 }),
    ).rejects.toMatchObject({ failureClass: "agent-timeout", backend: "codex" });

    const controller = new AbortController();
    setTimeout(() => controller.abort(), 100);
    await expect(
      collectRun(hanging, { prompt: "hi", signal: controller.signal, timeoutMs: 10_000 }),
    ).rejects.toBeInstanceOf(AgentCancelledError);

    const missing = new CodexAdapter({
      root,
      getCodexSetting: () => "definitely-not-installed-codex",
      getLoginPath: async () => "/usr/bin:/bin",
    });
    await expect(
      collectRun(missing, { prompt: "hi", signal: new AbortController().signal, timeoutMs: 1000 }),
    ).rejects.toBeInstanceOf(AgentError);
  });
});
