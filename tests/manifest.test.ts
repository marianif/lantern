import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
  activationEvents: string[];
  contributes: {
    commands: Array<{ command: string; title: string; icon?: string }>;
    viewsContainers?: Record<string, Array<{ id: string; title: string; icon: string }>>;
    views?: Record<string, Array<{ type: string; id: string; name: string }>>;
    menus: Record<string, Array<{ command: string; when?: string; group?: string }>>;
  };
};

describe("extension manifest — right-side entry points", () => {
  it("keeps the companion in the secondary sidebar and activates it on view open", () => {
    expect(manifest.contributes.viewsContainers?.secondarySidebar).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "lantern", title: "Lantern" })]),
    );
    expect(manifest.contributes.views?.lantern).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: "webview", id: "lantern.companion" })]),
    );
    expect(manifest.activationEvents).toContain("onView:lantern.companion");
  });

  it("contributes the Open guide icon to the right side of the title bar and activates at startup for the status bar item", () => {
    const open = manifest.contributes.commands.find((command) => command.command === "lantern.open");
    expect(open?.icon).toBe("$(book)");
    expect(manifest.contributes.menus.titleBar).toEqual(
      expect.arrayContaining([expect.objectContaining({ command: "lantern.open", group: "navigation" })]),
    );
    expect(manifest.contributes.menus["editor/title"]).toBeUndefined();
    expect((manifest as unknown as { enabledApiProposals?: string[] }).enabledApiProposals).toContain("contribTitleBar");
    expect(manifest.activationEvents).toContain("onStartupFinished");
  });
});
