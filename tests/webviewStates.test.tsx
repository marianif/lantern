import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StateView } from "../webview/src/components/StateSurfaces";
import { errorState } from "../src/panel/states";
import type { UiState } from "../src/shared/messages";

function render(state: UiState): string {
  return renderToStaticMarkup(<StateView state={state} onAction={() => {}} />);
}

describe("StateView surfaces (from host messages)", () => {
  it("renders checking", () => {
    const html = render({ kind: "checking" });
    expect(html).toContain("Checking the code map…");
    expect(html).toContain('role="progressbar"');
  });

  it("renders indexing with the note and progress bar", () => {
    const html = render({ kind: "indexing" });
    expect(html).toContain("Building the code map…");
    expect(html).toContain("Trail is indexing the repository.");
    expect(html).toContain('role="progressbar"');
  });

  it("renders proposing with heading, subtitle and 3 skeleton cards", () => {
    const html = render({ kind: "proposing" });
    expect(html).toContain("Choose a path");
    expect(html).toContain("Reading the code map…");
    expect((html.match(/data-skeleton="true"/g) ?? []).length).toBe(3);
  });

  it("renders an error surface with message, detail and actions", () => {
    const html = render(errorState("build-failed", "trail build exited with code 1"));
    expect(html).toContain('role="alert"');
    expect(html).toContain("Trail could not build the code map.");
    expect(html).toContain("trail build exited with code 1");
    expect(html).toContain(">Retry</button>");
    expect(html).toContain("action-button primary");
  });

  it("renders the graph-missing surface with Build with Trail", () => {
    const html = render(errorState("graph-missing"));
    expect(html).toContain("Trail cannot find the code map.");
    expect(html).toContain(">Build with Trail</button>");
  });

  it("renders multiple actions and escapes plain text", () => {
    const html = render(errorState("tour-invalid"));
    expect(html).toContain(">Retry</button>");
    expect(html).toContain(">Choose another flow</button>");
    const escaped = render(errorState("agent-error", "<script>alert(1)</script>"));
    expect(escaped).not.toContain("<script>alert(1)</script>");
    expect(escaped).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });
});