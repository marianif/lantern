import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  clearModelCatalogCache,
  listOpenCodeModels,
  modelPickItems,
  parseOpenCodeModels,
} from "../src/agent/models";
import { formatGuideModel } from "../src/shared/model";

const tempDirs: string[] = [];
function tempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}
afterEach(() => {
  clearModelCatalogCache();
  for (const dir of tempDirs.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe("formatGuideModel", () => {
  it("shows the default label for an empty model id", () => {
    expect(formatGuideModel("")).toBe("default model");
    expect(formatGuideModel("   ")).toBe("default model");
    expect(formatGuideModel(undefined)).toBe("default model");
  });

  it("formats provider/model#variant as provider · model#variant", () => {
    expect(formatGuideModel("opencode-go/deepseek-v4.1-flash")).toBe("opencode-go · deepseek-v4.1-flash");
    expect(formatGuideModel("anthropic/claude-sonnet-4#thinking")).toBe("anthropic · claude-sonnet-4#thinking");
    expect(formatGuideModel("bare-model")).toBe("bare-model");
    expect(formatGuideModel("provider/")).toBe("provider/");
  });
});

describe("parseOpenCodeModels", () => {
  it("parses provider/model[#variant] lines, trims, drops invalid lines and dedupes", () => {
    const parsed = parseOpenCodeModels(
      [
        "opencode-go/deepseek-v4.1-flash",
        "",
        "  anthropic/claude-sonnet-4#thinking  ",
        "not-a-model",
        "opencode/",
        "opencode-go/deepseek-v4.1-flash",
        "two tokens/model",
        "opencode/big-pickle",
      ].join("\n"),
    );
    expect(parsed).toEqual([
      { id: "anthropic/claude-sonnet-4#thinking", provider: "anthropic", name: "claude-sonnet-4", variant: "thinking" },
      { id: "opencode/big-pickle", provider: "opencode", name: "big-pickle" },
      { id: "opencode-go/deepseek-v4.1-flash", provider: "opencode-go", name: "deepseek-v4.1-flash" },
    ]);
  });
});

describe("modelPickItems", () => {
  const models = parseOpenCodeModels(
    ["opencode-go/deepseek-v4.1-flash", "opencode/big-pickle", "opencode-go/gpt-6-luna"].join("\n"),
  );

  it("lists the default item first, groups by provider and marks the current model", () => {
    const items = modelPickItems(models, "opencode-go/gpt-6-luna");
    expect(items[0]).toMatchObject({ kind: "item", label: "Use the default model", modelId: "" });
    expect(items[0]?.description).toBe("OpenCode's configured default");
    expect(items.filter((item) => item.kind === "separator").map((item) => item.label)).toEqual([
      "opencode",
      "opencode-go",
    ]);
    const current = items.find((item) => item.modelId === "opencode-go/gpt-6-luna");
    expect(current).toMatchObject({ label: "gpt-6-luna", description: "Current" });
    const other = items.find((item) => item.modelId === "opencode/big-pickle");
    expect(other).toMatchObject({ label: "big-pickle" });
    expect(other?.description).toBeUndefined();
  });

  it("marks the default item as current when no model is selected", () => {
    const items = modelPickItems(models, "");
    expect(items[0]?.description).toBe("Current · OpenCode's configured default");
    expect(items.some((item) => item.description === "Current")).toBe(false);
  });

  it("labels variants and keeps a current model that is not in the catalog", () => {
    const withVariant = parseOpenCodeModels("anthropic/claude-sonnet-4#thinking\n");
    const items = modelPickItems(withVariant, "custom/model-x");
    expect(items[1]).toMatchObject({
      kind: "item",
      label: "custom/model-x",
      description: "Current",
      modelId: "custom/model-x",
    });
    expect(items.find((item) => item.modelId === "anthropic/claude-sonnet-4#thinking")).toMatchObject({
      label: "claude-sonnet-4 (thinking)",
    });
  });
});

describe("listOpenCodeModels", () => {
  function fakeOpenCode(output: string, exitCode = 0): string {
    const binDir = tempDir("lantern-models-bin-");
    const binary = path.join(binDir, "opencode");
    fs.writeFileSync(
      binary,
      `#!/bin/sh
printf '%s\\n' '${output}'
exit ${exitCode}
`,
    );
    fs.chmodSync(binary, 0o755);
    return binary;
  }

  it("spawns opencode models and parses the catalog, caching repeated calls", async () => {
    const binDir = tempDir("lantern-models-bin-");
    const counter = path.join(binDir, "calls.txt");
    const binary = path.join(binDir, "opencode");
    fs.writeFileSync(
      binary,
      `#!/bin/sh
echo x >> "${counter}"
printf '%s\\n' 'opencode-go/deepseek-v4.1-flash' 'opencode/big-pickle'
`,
    );
    fs.chmodSync(binary, 0o755);
    const options = {
      root: tempDir("lantern-models-root-"),
      getOpenCodeSetting: () => binary,
      getLoginPath: async () => "/usr/bin:/bin",
    };
    const first = await listOpenCodeModels(options);
    expect(first.map((model) => model.id)).toEqual(["opencode/big-pickle", "opencode-go/deepseek-v4.1-flash"]);
    await listOpenCodeModels(options);
    expect(fs.readFileSync(counter, "utf8").trim().split("\n")).toHaveLength(1);
    clearModelCatalogCache();
    await listOpenCodeModels(options);
    expect(fs.readFileSync(counter, "utf8").trim().split("\n")).toHaveLength(2);
  });

  it("maps missing, failing and timed-out binaries to AgentError classes", async () => {
    const root = tempDir("lantern-models-root-");
    await expect(
      listOpenCodeModels({
        root,
        getOpenCodeSetting: () => "definitely-not-installed-opencode",
        getLoginPath: async () => "/usr/bin:/bin",
        useCache: false,
      }),
    ).rejects.toMatchObject({ failureClass: "agent-missing", backend: "opencode" });

    const failing = fakeOpenCode("", 2);
    await expect(
      listOpenCodeModels({
        root,
        getOpenCodeSetting: () => failing,
        getLoginPath: async () => "/usr/bin:/bin",
        useCache: false,
      }),
    ).rejects.toMatchObject({ failureClass: "agent-error" });

    const binDir = tempDir("lantern-models-slow-");
    const slow = path.join(binDir, "opencode");
    fs.writeFileSync(slow, "#!/bin/sh\nsleep 2\n");
    fs.chmodSync(slow, 0o755);
    await expect(
      listOpenCodeModels({
        root,
        getOpenCodeSetting: () => slow,
        getLoginPath: async () => "/usr/bin:/bin",
        timeoutMs: 100,
        useCache: false,
      }),
    ).rejects.toMatchObject({ failureClass: "agent-timeout" });
  });
});
