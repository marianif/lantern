import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { GuideSession, type TrailPort } from "../src/panel/guideSession";
import type { SettingId, UiState } from "../src/shared/messages";
import { TrailAdapter, TrailError } from "../src/trail/TrailAdapter";

type TrailStatusValue = { codeMap: { nodes: number; inSync: boolean } | null };

function makePort(options: {
  status?: TrailStatusValue | (() => Promise<TrailStatusValue>);
  build?: () => Promise<void>;
}): TrailPort {
  return {
    status: async () => {
      if (typeof options.status === "function") return options.status();
      return options.status ?? { codeMap: null };
    },
    build: options.build ?? (async () => {}),
  };
}

function session(port: TrailPort, root: string | null = "/repo") {
  const states: UiState[] = [];
  const settings: SettingId[] = [];
  const guide = new GuideSession({
    root,
    trail: port,
    post: (state) => states.push(state),
    openSettings: (setting) => settings.push(setting),
  });
  return { guide, states, settings };
}

const kinds = (states: UiState[]) => states.map((state) => (state.kind === "error" ? `error:${state.errorClass}` : state.kind));

describe("GuideSession F0", () => {
  it("goes checking → proposing when Trail reports a graph", async () => {
    const { guide, states } = session(makePort({ status: { codeMap: { nodes: 3, inSync: true } } }));
    await guide.start();
    expect(kinds(states)).toEqual(["checking", "proposing"]);
  });

  it("goes checking → graph-missing when codeMap is null", async () => {
    const { guide, states } = session(makePort({ status: { codeMap: null } }));
    await guide.start();
    expect(kinds(states)).toEqual(["checking", "error:graph-missing"]);
  });

  it("shows no-workspace when there is no root", async () => {
    const { guide, states } = session(makePort({}), null);
    await guide.start();
    expect(kinds(states)).toEqual(["error:no-workspace"]);
  });

  it("maps trail-missing to the right error surface", async () => {
    const { guide, states } = session(
      makePort({
        status: async () => {
          throw new TrailError("trail-missing", "not found");
        },
      }),
    );
    await guide.start();
    expect(kinds(states)).toEqual(["checking", "error:trail-missing"]);
  });

  it("builds from graph-missing: indexing → checking → proposing", async () => {
    let hasGraph = false;
    const port = makePort({
      status: async () => ({ codeMap: hasGraph ? { nodes: 4, inSync: true } : null }),
      build: async () => {
        hasGraph = true;
      },
    });
    const { guide, states } = session(port);
    await guide.start();
    await guide.handleAction("build");
    expect(kinds(states)).toEqual(["checking", "error:graph-missing", "indexing", "checking", "proposing"]);
  });

  it("maps a failed build to build-failed with detail", async () => {
    const { guide, states } = session(
      makePort({
        build: async () => {
          throw new TrailError("build-failed", "failed", "error: cannot parse file");
        },
      }),
    );
    await guide.handleAction("build");
    expect(kinds(states)).toEqual(["indexing", "error:build-failed"]);
    expect(states[1]).toMatchObject({ detail: "error: cannot parse file" });
  });

  it("opens settings with the requested setting", async () => {
    const { guide, settings } = session(makePort({}));
    await guide.handleAction("open-settings", "lantern.trailPath");
    expect(settings).toEqual(["lantern.trailPath"]);
    await guide.handleAction("retry", undefined);
    expect(settings).toEqual(["lantern.trailPath"]);
  });

  it("retries checking after retry", async () => {
    let calls = 0;
    const port = makePort({
      status: async () => {
        calls++;
        return { codeMap: calls === 1 ? null : { nodes: 1, inSync: true } };
      },
    });
    const { guide, states } = session(port);
    await guide.start();
    await guide.handleAction("retry");
    expect(kinds(states)).toEqual(["checking", "error:graph-missing", "checking", "proposing"]);
  });

  it("works end-to-end with TrailAdapter and a fake trail binary", async () => {
    const binDir = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-bin-"));
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "lantern-root-"));
    try {
      const binary = path.join(binDir, "trail");
      fs.writeFileSync(
        binary,
        `#!/bin/sh
if [ "$1" = "status" ]; then
  if [ -f "$2/.fake-graph" ]; then printf '{"codeMap":{"nodes":1,"inSync":true}}'; else printf '{"codeMap":null}'; fi
  exit 0
fi
if [ "$1" = "build" ]; then touch "$2/.fake-graph"; exit 0; fi
exit 1
`,
      );
      fs.chmodSync(binary, 0o755);
      const trail = new TrailAdapter({ root, getTrailSetting: () => binary, getLoginPath: async () => "/usr/bin:/bin" });
      const { guide, states } = session(trail, root);
      await guide.start();
      await guide.handleAction("build");
      expect(kinds(states)).toEqual(["checking", "error:graph-missing", "indexing", "checking", "proposing"]);
    } finally {
      fs.rmSync(binDir, { recursive: true, force: true });
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
});