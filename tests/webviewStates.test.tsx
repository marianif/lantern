import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StateView } from "../webview/src/components/StateSurfaces";
import { errorState } from "../src/panel/states";
import type { UiState } from "../src/shared/messages";

const handlers = {
  onAction: () => {},
  onChooseFlow: () => {},
  onGenerateGoal: () => {},
  onRegenerate: () => {},
  onResumeTour: () => {},
  onSelectStop: () => {},
};

function render(state: UiState): string {
  return renderToStaticMarkup(<StateView state={state} {...handlers} />);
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
describe("StateView M3 surfaces", () => {
  it("renders choosing with flow cards, regenerate, free-text form and resume rows", () => {
    const state: UiState = {
      kind: "choosing",
      flows: [
        { id: "f1", title: "Save an expense", goal: "From submit to the model.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
        { id: "f2", title: "Report an expense", goal: "Format a row for display.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
      ],
      recentTours: [{ id: "t1", title: "How an expense is saved", currentStop: 1, stopCount: 4 }],
    };
    const html = render(state);
    expect(html).toContain("Choose a path");
    expect(html).toContain(">Regenerate</button>");
    expect(html).toContain("Save an expense");
    expect(html).toContain("From submit to the model.");
    expect(html).toContain("Starts at src/ui.ts");
    expect(html).toContain("Or describe what you want to understand…");
    expect(html).toContain('placeholder="e.g. How is an expense saved?"');
    expect(html).toContain(">Generate tour</button>");
    expect(html).toContain(">Resume</h2>");
    expect(html).toContain("How an expense is saved");
    expect(html).toContain("Stop 2 of 4");
    expect(html).toContain(">Continue</button>");
    expect((html.match(/class="flow-card"/g) ?? []).length).toBe(2);
  });

  it("omits Resume when there are no recent tours", () => {
    const html = render({ kind: "choosing", flows: [], recentTours: [] });
    expect(html).toContain("Choose a path");
    expect(html).not.toContain(">Resume</h2>");
  });

  it("renders generating with flow title, building copy, progress bar and Cancel", () => {
    const html = render({ kind: "generating", flowTitle: "Save an expense" });
    expect(html).toContain("Save an expense");
    expect(html).toContain("Building the route…");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Building the route"');
    expect(html).toContain(">Cancel</button>");
  });

  it("renders the touring timeline with aria-current on the current stop and the selected stop summary", () => {
    const makeStop = (order: number, title: string, why: string) => ({
      order,
      nodeId: `src/file.ts#fn${order}`,
      path: "src/file.ts",
      span: `L${order + 1}-L${order + 3}`,
      name: `fn${order}`,
      kind: "function",
      title,
      why,
      relationFromPrevious: order === 0 ? null : "calls",
    });
    const state = {
      kind: "touring",
      currentStop: 1,
      tour: {
        schemaVersion: 1,
        id: "t1",
        repoKey: "0123456789abcdef",
        graphStamp: "7c6e1052fff45890",
        title: "How an expense is saved",
        goal: "Follow an expense.",
        goalSource: "proposal",
        createdAt: "2026-12-15T12:00:00.000Z",
        stops: [makeStop(0, "Entry", "Start here."), makeStop(1, "Save", "It saves the expense."), makeStop(2, "Create", "It creates the record.")],
      },
    } as unknown as UiState;
    const html = render(state);
    expect(html).toContain("How an expense is saved");
    expect(html).toContain("Stop 2 of 3");
    expect(html).toContain('aria-label="Stop 1: Entry"');
    expect(html).toContain('aria-label="Stop 2: Save"');
    expect(html).toContain('aria-label="Stop 3: Create"');
    expect((html.match(/aria-current="step"/g) ?? []).length).toBe(1);
    expect(html).toContain("Why we are here");
    expect(html).toContain("It saves the expense.");
    expect(html).toContain("src/file.ts:L2-L4");
    expect(html).toContain(">Choose another flow</button>");
  });
});