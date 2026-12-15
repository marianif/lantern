import { describe, expect, it } from "vitest";
import { debugState, errorState, summarizeDetail } from "../src/panel/states";

describe("errorState", () => {
  it("maps the F0 error classes to the documented copy and actions", () => {
    expect(errorState("no-workspace")).toEqual({
      kind: "error",
      errorClass: "no-workspace",
      message: "Open a project folder to use Lantern.",
      detail: undefined,
      actions: [],
    });
    expect(errorState("trail-missing").message).toBe("Trail is not installed or not on PATH.");
    expect(errorState("trail-missing").actions).toEqual([
      { id: "open-settings", label: "Open settings", setting: "lantern.trailPath" },
    ]);
    expect(errorState("graph-missing").message).toBe("Trail cannot find the code map.");
    expect(errorState("graph-missing").actions).toEqual([{ id: "build", label: "Build with Trail" }]);
    expect(errorState("build-failed", "boom").message).toBe("Trail could not build the code map.");
    expect(errorState("build-failed", "boom").detail).toBe("boom");
    expect(errorState("build-failed", "boom").actions).toEqual([{ id: "build", label: "Retry" }]);
  });

  it("covers every later error class with copy from the docs", () => {
    expect(errorState("agent-missing")).toMatchObject({
      errorClass: "agent-missing",
      message: "OpenCode is not installed or not on PATH.",
    });
    expect(errorState("agent-missing").actions).toEqual([
      { id: "open-settings", label: "Open settings", setting: "lantern.opencodePath" },
      { id: "select-backend", label: "Change backend" },
    ]);
    expect(errorState("agent-missing", undefined, { backend: "codex" })).toMatchObject({
      errorClass: "agent-missing",
      message: "Codex is not installed or not on PATH.",
    });
    expect(errorState("agent-missing", undefined, { backend: "codex" }).actions[0]).toEqual({
      id: "open-settings",
      label: "Open settings",
      setting: "lantern.codexPath",
    });
    expect(errorState("agent-timeout").message).toBe("The guide did not respond in time.");
    expect(errorState("agent-timeout").actions.map((a) => a.label)).toEqual(["Retry", "Change model"]);
    expect(errorState("agent-error").message).toBe("The guide could not complete the request.");
    expect(errorState("agent-error").actions.map((a) => a.id)).toEqual(["retry", "select-model"]);
    expect(errorState("agent-nonjson").message).toBe("The agent's response is not valid.");
    expect(errorState("agent-nonjson").actions.map((a) => a.label)).toEqual(["Retry", "Change model"]);
    expect(errorState("tour-invalid").message).toBe("The tour is invalid: some stops do not exist in the code.");
    expect(errorState("tour-invalid").actions.map((a) => a.label)).toEqual(["Retry", "Choose another flow"]);
    expect(errorState("no-proposals").message).toBe("The agent did not produce any valid paths.");
    expect(errorState("no-proposals").actions.map((a) => a.label)).toEqual(["Retry", "Describe a goal yourself"]);
    expect(errorState("stale").message).toBe("The code changed after this tour was generated.");
    expect(errorState("stale").actions.map((a) => a.label)).toEqual(["Regenerate tour", "Ignore"]);
    expect(errorState("unsupported-graph-layout").message).toBe(
      "This version of Trail is not supported (tested with 0.30.5).",
    );
  });

  it("keeps detail trimmed and drops empty detail", () => {
    expect(errorState("build-failed", "  line one\nline two  ").detail).toBe("line one\nline two");
    expect(errorState("build-failed", "   ").detail).toBeUndefined();
  });
});

describe("summarizeDetail", () => {
  it("keeps the last non-empty lines and truncates", () => {
    const text = "first\n\nsecond\nthird\nfourth\n";
    expect(summarizeDetail(text)).toBe("second · third · fourth");
    expect(summarizeDetail("a".repeat(500)).length).toBe(400);
    expect(summarizeDetail("a".repeat(500)).endsWith("…")).toBe(true);
  });
});

describe("debugState", () => {
  it("maps every development hook value", () => {
    expect(debugState("checking")).toEqual({ kind: "checking" });
    expect(debugState("indexing")).toEqual({ kind: "indexing" });
    expect(debugState("proposing")).toEqual({ kind: "proposing" });
    expect(debugState("choosing")).toMatchObject({
      kind: "choosing",
      recentTours: [],
      guideModel: "",
      guideBackend: "opencode",
    });
    expect(debugState("error-opencode-missing")).toMatchObject({
      kind: "error",
      errorClass: "agent-missing",
      message: "OpenCode is not installed or not on PATH.",
    });
    expect(debugState("error-codex-missing")).toMatchObject({
      kind: "error",
      errorClass: "agent-missing",
      message: "Codex is not installed or not on PATH.",
    });
    expect(debugState("generating")).toEqual({ kind: "generating", flowTitle: "Save an expense" });
    expect(debugState("error-graph-missing")?.kind).toBe("error");
    expect(debugState("error-build-failed")).toMatchObject({
      kind: "error",
      errorClass: "build-failed",
      detail: "trail build exited with code 1",
    });
    expect(debugState("error-trail-missing")).toMatchObject({ errorClass: "trail-missing" });
    expect(debugState("error-no-workspace")).toMatchObject({ errorClass: "no-workspace" });
    expect(debugState("error-unsupported-graph-layout")).toMatchObject({ errorClass: "unsupported-graph-layout" });
    expect(debugState("nope")).toBeUndefined();
    expect(debugState(undefined)).toBeUndefined();
  });
});