import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StateView } from "../webview/src/components/StateSurfaces";
import { errorState } from "../src/panel/states";
import type { ArchitectureMap, NeighborRef, TouringState, UiState } from "../src/shared/messages";
import type { Stop, Tour } from "../src/shared/schema";

const handlers = {
  onAction: () => {},
  onChooseFlow: () => {},
  onGenerateGoal: () => {},
  onRegenerate: () => {},
  onResumeTour: () => {},
  onSelectStop: () => {},
  onBack: () => {},
  onNext: () => {},
  onAnswerQuestion: () => {},
  onAnswerNode: () => {},
  onSkipQuestion: () => {},
  onContinueQuestion: () => {},
  onStartOver: () => {},
  onAsk: () => {},
  onStopAsk: () => {},
  onOpenInFile: () => {},
};

function render(state: UiState): string {
  return renderToStaticMarkup(<StateView state={state} {...handlers} />);
}

function makeStop(order: number, title: string, why: string, extra: Partial<Stop> = {}): Stop {
  return {
    order,
    nodeId: `src/file.ts#fn${order}`,
    path: "src/file.ts",
    span: "L20-L21",
    name: `fn${order}`,
    kind: "function",
    title,
    why,
    relationFromPrevious: order === 0 ? null : "calls",
    ...extra,
  };
}

function makeTour(): Tour {
  return {
    schemaVersion: 1,
    id: "t1",
    repoKey: "0123456789abcdef",
    graphStamp: "7c6e1052fff45890",
    title: "How an expense is saved",
    goal: "Follow an expense.",
    goalSource: "proposal",
    createdAt: "2026-12-15T12:00:00.000Z",
    stops: [
      makeStop(0, "Entry point", "Start here.", {
        nodeId: "src/file.ts#fn0",
        path: "src/file.ts",
        span: "L20-L21",
        question: {
          prompt: "Where do we go next?",
          options: ["Save the expense", "Skip the save", "Unknown helper"],
          correctIndex: 0,
          explanation: "It calls Save the expense first.",
        },
      }),
      makeStop(1, "Save", "It saves the expense.", {
        nodeId: "src/store.ts#fn1",
        path: "src/store.ts",
        span: "L3-L4",
        relationFromPrevious: "calls",
      }),
      makeStop(2, "Model", "It declares the shape.", {
        nodeId: "src/model.ts#fn2",
        path: "src/model.ts",
        span: "L1-L2",
        relationFromPrevious: "conceptual",
        jumpNote: "The saved expense conforms to this interface.",
      }),
    ],
  };
}

function neighbor(index: number, stopIndex: number | null = null, name = `neighbor${index}`): NeighborRef {
  return {
    nodeId: `src/n.ts#n${index}`,
    name,
    path: "src/n.ts",
    span: `L${index + 1}-L${index + 2}`,
    relation: "calls",
    stopIndex,
  };
}

function makeMapGraph(): ArchitectureMap {
  const tour = makeTour();
  const nodes: ArchitectureMap["nodes"] = tour.stops.map((stop, index) => ({
    nodeId: stop.nodeId,
    name: stop.name,
    kind: stop.kind,
    path: stop.path,
    span: stop.span,
    zone: "src",
    stopIndex: index,
  }));
  nodes.push({
    nodeId: "src/n.ts#neighbor0",
    name: "neighbor0",
    kind: "function",
    path: "src/n.ts",
    span: "L1-L2",
    zone: "src/n",
    stopIndex: null,
  });
  const edges: ArchitectureMap["edges"] = [
    { from: tour.stops[0].nodeId, to: tour.stops[1].nodeId, relation: "calls", tour: true },
    {
      from: tour.stops[1].nodeId,
      to: tour.stops[2].nodeId,
      relation: "conceptual",
      tour: true,
      conceptual: true,
      jumpNote: "The saved expense conforms to this interface.",
    },
    { from: tour.stops[0].nodeId, to: "src/n.ts#neighbor0", relation: "calls", tour: false },
  ];
  return { nodes, edges };
}

function makeTouring(overrides: Partial<TouringState> = {}): TouringState {
  const lines = Array.from({ length: 40 }, (_, index) => `const line${index + 1} = ${index + 1};`);
  return {
    kind: "touring",
    tour: makeTour(),
    currentStop: 0,
    visited: [],
    code: { path: "src/file.ts", lines },
    neighbors: { incoming: [], outgoing: [] },
    question: null,
    messages: [],
    asking: null,
    finished: false,
    stale: false,
    guideModel: "opencode-go/deepseek-v4.1-flash",
    guideBackend: "opencode",
    mapGraph: makeMapGraph(),
    ...overrides,
  };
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
    expect(escaped).toContain(">Change model</button>");
  });

  it("renders choosing with flow cards, regenerate, free-text form and resume rows", () => {
    const state: UiState = {
      kind: "choosing",
      flows: [
        { id: "f1", title: "Save an expense", goal: "From submit to the model.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
        { id: "f2", title: "Report an expense", goal: "Format a row for display.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
      ],
      recentTours: [{ id: "t1", title: "How an expense is saved", currentStop: 1, stopCount: 4 }],
      guideModel: "opencode-go/deepseek-v4.1-flash",
      guideBackend: "opencode",
    };
    const html = render(state);
    expect(html).toContain("Choose a path");
    expect(html).toContain("Guide: OpenCode · opencode-go · deepseek-v4.1-flash");
    expect(html).toContain('aria-label="Change guide model. Current: OpenCode · opencode-go · deepseek-v4.1-flash"');
    expect(html).toContain(">Change backend</button>");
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

  it("omits Resume when there are no recent tours and shows the default model label", () => {
    const html = render({ kind: "choosing", flows: [], recentTours: [], guideModel: "", guideBackend: "opencode" });
    expect(html).toContain("Choose a path");
    expect(html).toContain("Guide: OpenCode · default model");
    expect(html).not.toContain(">Resume</h2>");
  });

  it("shows the Codex backend label with its default model", () => {
    const html = render({
      kind: "choosing",
      flows: [],
      recentTours: [],
      guideModel: "",
      guideBackend: "codex",
    });
    expect(html).toContain("Guide: Codex · default model");
  });

  it("renders generating with flow title, building copy, progress bar and Cancel", () => {
    const html = render({ kind: "generating", flowTitle: "Save an expense" });
    expect(html).toContain("Save an expense");
    expect(html).toContain("Building the route…");
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-label="Building the route"');
    expect(html).toContain(">Cancel</button>");
  });
});

describe("TouringSurface M4", () => {
  it("renders header, timeline, guide sections, code window and footer", () => {
    const state = makeTouring({
      visited: [0],
      neighbors: { incoming: [neighbor(0, 1, "loadStore")], outgoing: [neighbor(1, null, "insertExpense")] },
    });
    const html = render(state);
    expect(html).toContain("How an expense is saved");
    expect(html).toContain("Stop 1 of 3");
    expect(html).toContain(">Choose another flow</button>");
    expect(html).toContain("Guide: OpenCode · opencode-go · deepseek-v4.1-flash");
    expect(html).toContain('title="Change guide model"');
    expect(html).toContain(">Change backend</button>");
    expect(html).toContain('aria-label="Architecture map"');
    expect(html).toContain('aria-label="Stop 1: Entry point"');
    expect((html.match(/aria-current="step"/g) ?? []).length).toBe(1);

    expect(html).toContain("Why we are here");
    expect(html).toContain("Entry point");
    expect(html).toContain("Start here.");
    expect(html).toContain("Where we came from");
    expect(html).toContain("Start of the route");
    expect(html).toContain("Who calls it (1)");
    expect(html).toContain("What it calls (1)");
    expect(html).toContain("loadStore");
    expect(html).toContain("src/n.ts:L1-L2");
    expect(html).toContain("insertExpense");

    expect(html).toContain("src/file.ts");
    expect(html).toContain(">Show more context</button>");
    expect(html).toContain(">Open in file</button>");
    expect(html).toContain('aria-label="Code of fn0, src/file.ts, lines 20–21"');
    expect(html).toContain("⋯ 11 lines");
    expect((html.match(/class="code-line highlighted"/g) ?? []).length).toBe(2);
    expect(html).toContain("const line20 = 20;");
    expect(html).not.toContain("const line1 = 1;");

    expect(html).toContain(">Back</button>");
    expect(html).toContain(">Next</button>");
    expect(html).toContain('aria-live="polite"');
  });

  it("shows None for empty neighbor lists, relation badge and jump note, and disables Back on the first stop", () => {
    const first = render(makeTouring());
    expect(first).toContain(">None</p>");
    expect(first).toMatch(/<button[^>]*disabled=""[^>]*>Back<\/button>/);

    const conceptual = render(makeTouring({ currentStop: 2, visited: [0, 1, 2] }));
    expect(conceptual).toContain("Stop 3 of 3");
    expect(conceptual).toContain("conceptual jump");
    expect(conceptual).toContain("The saved expense conforms to this interface.");
    expect(conceptual).toContain(">Finish tour</button>");
    expect(conceptual).toContain(">Save</button>");
    expect(conceptual).toContain("graph-node stop visited");
  });

  it("truncates neighbor lists to 6 items with an and N more button", () => {
    const incoming = Array.from({ length: 8 }, (_, index) => neighbor(index));
    const html = render(makeTouring({ neighbors: { incoming, outgoing: [] } }));
    expect(html).toContain("Who calls it (8)");
    expect(html).toContain("neighbor5");
    expect(html).not.toContain("neighbor6");
    expect(html).toContain(">and 2 more</button>");
  });

  it("renders the pending question block with radio options and Skip question", () => {
    const question = {
      stopIndex: 0,
      prompt: "Where do we go next?",
      options: ["Save the expense", "Skip the save", "Unknown helper"],
      correctIndex: 0,
      explanation: "It calls Save the expense first.",
      answered: false,
    };
    const html = render(makeTouring({ question }));
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain("Where do we go next?");
    expect((html.match(/role="radio"/g) ?? []).length).toBe(3);
    expect(html).toContain(">Skip question</button>");
    expect(html).not.toContain(">Continue</button>");
    expect(html).not.toContain(">Correct<");
  });

  it("renders the answered question feedback (correct and not quite)", () => {
    const base = {
      stopIndex: 0,
      prompt: "Where do we go next?",
      options: ["Save the expense", "Skip the save"],
      correctIndex: 0,
      explanation: "It calls Save the expense first.",
    };
    const correct = render(makeTouring({ question: { ...base, answered: true, chosenIndex: 0, correct: true } }));
    expect(correct).toContain("Correct");
    expect(correct).not.toContain("Not quite");
    expect(correct).toContain("It calls Save the expense first.");
    expect(correct).toContain(">Continue</button>");
    expect(correct).toContain("question-option correct");
    expect(correct).not.toContain(">Skip question</button>");

    const wrong = render(makeTouring({ question: { ...base, answered: true, chosenIndex: 1, correct: false } }));
    expect(wrong).toContain("Not quite");
    expect(wrong).not.toContain(">Correct<");
    expect(wrong).toContain("question-option correct");
    expect(wrong).toContain("question-option incorrect");
  });

  it("renders ask conversation, sanitized markdown links, error retry and composer", () => {
    const state = makeTouring({
      messages: [
        { id: "m1", role: "you", stopIndex: 0, stopTitle: "Entry point", text: "Why this order?" },
        {
          id: "m2",
          role: "guide",
          stopIndex: 0,
          stopTitle: "Entry point",
          text: "Because **save** runs first. See src/store.ts:3-5 and src/ui.ts:10.",
        },
        {
          id: "m3",
          role: "error",
          stopIndex: 0,
          stopTitle: "Entry point",
          text: "The guide is not responding.",
          detail: "socket closed",
          question: "Why this order?",
        },
        { id: "m4", role: "you", stopIndex: 1, stopTitle: "Save", text: "Hidden on another stop" },
      ],
    });
    const html = render(state);
    expect(html).toContain("Why this order?");
    expect(html).toContain("You");
    expect(html).toContain("Guide");
    expect(html).toContain('class="ask-role">Guide');
    expect(html).toContain("· Entry point");
    expect(html).toContain("<strong>save</strong>");
    expect(html).toContain('class="lantern-code-ref" data-path="src/store.ts" data-line="3" data-end-line="5"');
    expect(html).toContain('data-path="src/ui.ts" data-line="10" data-end-line="10"');
    expect(html).toContain("The guide is not responding.");
    expect(html).toContain("socket closed");
    expect(html).toContain(">Retry</button>");
    expect(html).not.toContain("Hidden on another stop");
    expect(html).toContain("Ask the guide…");
    expect(html).toContain('placeholder="Ask something about this stop…"');
    expect(html).toContain(">Send</button>");
  });

  it("shows the thinking indicator and Stop while asking", () => {
    const html = render(makeTouring({ asking: { stopIndex: 0 } }));
    expect(html).toContain("The guide is thinking…");
    expect(html).toContain(">Stop</button>");
    expect(html).not.toContain(">Send</button>");
    expect(html).toMatch(/<textarea[^>]*disabled=""/);
  });

  it("renders the stale banner and ignore/regenerate actions", () => {
    const html = render(makeTouring({ stale: true }));
    expect(html).toContain("The code changed after this tour was generated.");
    expect(html).toContain(">Regenerate tour</button>");
    expect(html).toContain(">Ignore</button>");
  });

  it("renders the finish state with actions and no footer or panes", () => {
    const html = render(makeTouring({ finished: true, currentStop: 2 }));
    expect(html).toContain("Tour complete");
    expect(html).toContain("How an expense is saved");
    expect(html).toContain("3 stops");
    expect(html).toContain(">Start over</button>");
    expect(html).toContain(">Choose another flow</button>");
    expect(html).toContain(">Open last file</button>");
    expect(html).not.toContain("Why we are here");
    expect(html).not.toContain("Ask the guide…");
  });

  it("renders code unavailable when code is null", () => {
    const html = render(makeTouring({ code: null }));
    expect(html).toContain("Code unavailable.");
    expect(html).toContain(">Open in file</button>");
  });

  it("renders the architecture map with zone columns, node states and labelled edges", () => {
    const html = render(makeTouring({ currentStop: 1, visited: [0, 1] }));
    expect(html).toContain('aria-label="Architecture map"');
    expect(html).toContain('class="graph-zone-header"');
    expect(html).toContain(">src</div>");
    expect(html).toContain(">src/n</div>");
    expect(html).toContain("graph-node stop visited");
    expect(html).toContain("graph-node stop current");
    expect(html).toContain("graph-node stop upcoming");
    expect(html).toContain('class="graph-node context"');
    expect(html).toContain('class="graph-edge tour"');
    expect(html).toContain('<text class="graph-edge-label"');
    expect(html).toContain(">calls</text>");
    expect(html).toContain("graph-edge tour conceptual");
    expect(html).toContain(">conceptual jump</text>");
    expect(html).toContain('class="graph-edge context"');
    expect(html).toContain("Fit");
    expect(html).toContain("Current");
    expect(html).toContain("Expand map");
    expect(html).toContain('aria-label="Tour route"');
    expect(html).toContain("The saved expense conforms to this interface.");
    expect((html.match(/aria-current="step"/g) ?? []).length).toBe(1);
  });

  it("renders a map-based prediction question over real candidate nodes", () => {
    const base = {
      stopIndex: 0,
      prompt: "Where do we go next?",
      options: ["Save the expense", "Skip the save"],
      correctIndex: 0,
      explanation: "It calls Save the expense first.",
    };
    const map = {
      fromLabel: "submitExpense",
      correctNodeId: "src/store.ts#saveExpense",
      candidates: [
        { nodeId: "src/store.ts#reportExpense", name: "reportExpense", path: "src/store.ts", span: "L8-L12" },
        { nodeId: "src/store.ts#saveExpense", name: "saveExpense", path: "src/store.ts", span: "L3-L6" },
      ],
    };
    const pending = render(makeTouring({ question: { ...base, answered: false, map } }));
    expect(pending).toContain("Pick the next stop on the map");
    expect(pending).toContain("<strong>submitExpense</strong>");
    expect(pending).toContain("reportExpense");
    expect(pending).toContain("saveExpense");
    expect(pending).toContain("src/store.ts:L8-L12");
    expect(pending).toContain("src/store.ts:L3-L6");
    expect((pending.match(/role="radio"/g) ?? []).length).toBe(2);
    expect(pending).not.toContain("Skip the save");
    expect(pending).toContain(">Skip question</button>");

    const wrong = render(
      makeTouring({
        question: {
          ...base,
          answered: true,
          chosenIndex: -1,
          chosenNodeId: "src/store.ts#reportExpense",
          correct: false,
          map,
        },
      }),
    );
    expect(wrong).toContain("Not quite");
    expect(wrong).toContain("question-option map-candidate incorrect");
    expect(wrong).toContain("question-option map-candidate correct");
    expect(wrong).toContain("It calls Save the expense first.");
    expect(wrong).toContain(">Continue</button>");

    const right = render(
      makeTouring({
        question: { ...base, answered: true, chosenIndex: 0, correct: true, map },
      }),
    );
    expect(right).toContain("Correct");
    expect(right).not.toContain("Not quite");
    expect(right).toContain("question-option map-candidate correct");
    expect(right).not.toContain("question-option map-candidate incorrect");
  });
});
