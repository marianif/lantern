import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StateView } from "../webview/src/components/StateSurfaces";
import { errorState } from "../src/panel/states";
import type { NeighborRef, TouringState, UiState } from "../src/shared/messages";
import type { Stop, Tour } from "../src/shared/schema";

const handlers = {
  onAction: () => {},
  onChooseFlow: () => {},
  onChooseEntryPoint: () => {},
  onGenerateGoal: () => {},
  onTourFile: () => {},
  onStartReview: () => {},
  onRegenerate: () => {},
  onResumeTour: () => {},
  onCreatePath: () => {},
  onOpenPath: () => {},
  onStartPathStep: () => {},
  onSelectStop: () => {},
  onBack: () => {},
  onNext: () => {},
  onAnswerQuestion: () => {},
  onSkipQuestion: () => {},
  onContinueQuestion: () => {},
  onStartOver: () => {},
  onTeachBack: () => {},
  onBuildGlossary: () => {},
  onAsk: () => {},
  onStopAsk: () => {},
  onOpenInFile: () => {},
};

function render(state: UiState, viewMode: "sidebar" | "panel" = "panel"): string {
  return renderToStaticMarkup(<StateView state={state} viewMode={viewMode} {...handlers} />);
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
    learningPath: null,
    teachBack: null,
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
      paths: [],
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
    expect(html).toContain(">Recent tours</h2>");
    expect(html).toContain("How an expense is saved");
    expect(html).toContain("Stop 2 of 4");
    expect(html).toContain(">Continue</button>");
    expect((html.match(/class="flow-ledger(?: is-featured)?"/g) ?? []).length).toBe(2);
    expect(html).toContain("Starts at src/ui.ts");
    expect(html).not.toContain("Start here");
  });

  it("shows the calm recent-tours empty state and the default model label when there are no recent tours", () => {
    const html = render({ kind: "choosing", flows: [], recentTours: [], paths: [], guideModel: "", guideBackend: "opencode" });
    expect(html).toContain("Choose a path");
    expect(html).toContain("Guide: OpenCode · default model");
    expect(html).toContain("No recent tours yet.");
    expect(html).not.toContain(">Continue</button>");
  });

  it("renders the sidebar companion choosing with tabs for the secondary starting points", () => {
    const html = render(
      {
        kind: "choosing",
        flows: [
          { id: "f1", title: "Save an expense", goal: "From submit.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
          { id: "f2", title: "Report an expense", goal: "Format a row.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
        ],
        recentTours: [],
        paths: [],
        activeFile: { path: "src/ui.ts", available: true },
        guideModel: "",
        guideBackend: "opencode",
      },
      "sidebar",
    );
    expect(html).toContain('class="lantern-state choosing-state is-sidebar"');
    expect(html).toContain('role="tablist"');
    expect(html).toContain("Or start from");
    expect(html).toContain('role="tab" id="choose-tab-entry"');
    expect(html).toContain("Active file");
    expect(html).toContain("Start with the file you are reading.");
    expect(html).not.toContain("choose-secondary-column");
  });

  it("renders the minimal choosing state with quiet empty rows and one Describe a goal heading", () => {
    const html = render(
      {
        kind: "choosing",
        flows: [{ id: "f1", title: "Save an expense", goal: "From submit.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" }],
        recentTours: [],
        paths: [],
        guideModel: "",
        guideBackend: "opencode",
      },
      "sidebar",
    );
    expect(html).toContain("Nothing due right now.");
    expect(html).toContain("No entry points were found in this code map.");
    expect(html).toContain("No saved learning paths yet.");
    expect(html).toContain("No recent tours yet.");
    expect((html.match(/>Describe a goal<\/h2>/g) ?? []).length).toBe(1);
    expect(html).not.toContain("Start a learning path");
  });

  it("renders the entry-point fallback without flow cards and with the calm note", () => {
    const html = render(
      {
        kind: "choosing",
        flows: [],
        recentTours: [],
        paths: [],
        entryPoints: [
          { nodeId: "src/orders.controller.ts#OrdersController", name: "OrdersController", path: "src/orders.controller.ts", span: "L1-L7", reason: "HTTP route" },
        ],
        guideModel: "",
        guideBackend: "opencode",
      },
      "sidebar",
    );
    expect(html).toContain("No flows were proposed for this repository. Entry points come straight from the code map.");
    expect(html).toContain("OrdersController");
    expect(html).toContain("src/orders.controller.ts:L1-L7");
    expect(html).not.toContain("flow-ledger");
    expect(html).not.toContain("Start a learning path");
  });

  it("shows the Codex backend label with its default model", () => {
    const html = render({
      kind: "choosing",
      flows: [],
      recentTours: [],
      paths: [],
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
  it("renders header, guide sections, code window and footer without a timeline", () => {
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
    expect(html).not.toContain("Tour stops");
    expect(html).not.toContain("timeline-item");
    expect(html).not.toContain('aria-current="step"');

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
    expect(conceptual).not.toContain("timeline-item");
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
});

describe("StateView M9/M10 — learning paths and teach back", () => {
  it("offers Start a learning path when there are flows and lists saved paths", () => {
    const createHtml = render({
      kind: "choosing",
      flows: [
        { id: "f1", title: "Save an expense", goal: "From submit.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
        { id: "f2", title: "Report an expense", goal: "Format a row.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
      ],
      recentTours: [],
      paths: [],
      guideModel: "",
      guideBackend: "opencode",
    });
    expect(createHtml).toContain(">Start a learning path</button>");
    expect(createHtml).toContain("Walk 2 flows in order, then explain them back.");
    expect(createHtml).not.toContain(">Learning paths</h2>");

    const pathsHtml = render({
      kind: "choosing",
      flows: [],
      recentTours: [],
      paths: [
        {
          id: "p1",
          title: "Main flows of this repository",
          goal: "Walk 2 real flows in dependency order, then explain the system back in your own words.",
          completedSteps: 1,
          stepCount: 2,
        },
      ],
      guideModel: "",
      guideBackend: "opencode",
    });
    expect(pathsHtml).toContain(">Learning paths</h2>");
    expect(pathsHtml).toContain("Main flows of this repository");
    expect(pathsHtml).toContain("1 of 2 steps done");
    expect(pathsHtml).toContain(">Open path</button>");
    expect(pathsHtml).not.toContain(">Start a learning path</button>");
  });

  it("renders the learning path overview with step statuses and actions", () => {
    const state: UiState = {
      kind: "path",
      pathId: "p1",
      title: "Main flows of this repository",
      goal: "Walk 3 real flows in dependency order, then explain the system back in your own words.",
      steps: [
        { index: 0, title: "Save an expense", goal: "From submit to the model.", status: "completed", hasTour: true },
        { index: 1, title: "Report an expense", goal: "Format a row for display.", status: "active", hasTour: false },
        { index: 2, title: "The Expense model", goal: "Where the shape is declared.", status: "upcoming", hasTour: false },
      ],
      completed: false,
      activeStepIndex: 1,
    };
    const html = render(state);
    expect(html).toContain("Learning path");
    expect(html).toContain("Main flows of this repository");
    expect(html).toContain("Back to flows");
    expect(html).toContain("Completed");
    expect(html).toContain("Next up");
    expect(html).toContain("Upcoming");
    expect(html).toContain(">Review</button>");
    expect(html).toContain(">Start</button>");
    expect(html).not.toContain(">Continue</button>");
    expect(html).not.toContain("Learning path complete");

    const completed = render({
      ...state,
      completed: true,
      activeStepIndex: 3,
      steps: state.steps.map((step) => ({ ...step, status: "completed" as const, hasTour: true })),
    });
    expect(completed).toContain("Learning path complete");
    expect(completed).not.toContain(">Start</button>");
    expect((completed.match(/>Review<\/button>/g) ?? []).length).toBe(3);
  });

  it("renders Continue path on TourComplete only when the tour belongs to a path", () => {
    const withoutPath = render(makeTouring({ finished: true, currentStop: 2 }));
    expect(withoutPath).not.toContain(">Continue path</button>");
    expect(withoutPath).not.toContain("Learning path · Step");

    const withPath = render(
      makeTouring({
        finished: true,
        currentStop: 2,
        learningPath: { pathId: "p1", title: "Main flows of this repository", stepIndex: 1, stepCount: 3 },
      }),
    );
    expect(withPath).toContain("Learning path · Step 2 of 3: Main flows of this repository");
    expect(withPath).toContain(">Continue path</button>");
  });

  it("renders the explain-it-back form, evaluating, error retry and sanitized feedback", () => {
    const base = render(makeTouring({ finished: true, currentStop: 2 }));
    expect(base).toContain("Explain it back");
    expect(base).toContain("In 2–3 sentences: what does this flow do, in what order, and why does each step matter?");
    expect(base).toContain('placeholder="Write how this flow works in your own words…"');
    expect(base).toContain(">Submit explanation</button>");

    const evaluating = render(
      makeTouring({
        finished: true,
        currentStop: 2,
        teachBack: { response: "submitExpense calls saveExpense.", evaluating: true },
      }),
    );
    expect(evaluating).toContain("submitExpense calls saveExpense.");
    expect(evaluating).toContain("The guide is reading your explanation…");
    expect(evaluating).not.toContain(">Submit explanation</button>");

    const errored = render(
      makeTouring({
        finished: true,
        currentStop: 2,
        teachBack: {
          response: "submitExpense calls saveExpense.",
          evaluating: false,
          error: "The guide is not responding.",
          errorDetail: "timeout",
        },
      }),
    );
    expect(errored).toContain("The guide is not responding.");
    expect(errored).toContain("timeout");
    expect(errored).toContain(">Retry</button>");

    const feedback = render(
      makeTouring({
        finished: true,
        currentStop: 2,
        teachBack: {
          response: "submitExpense calls saveExpense.",
          feedback: "**Strong**\n\nYou traced the call. Check src/store.ts:3-5 for the model. <script>x</script>",
          submittedAt: "2026-12-16T10:00:00.000Z",
          evaluating: false,
        },
      }),
    );
    expect(feedback).toContain("Your explanation");
    expect(feedback).toContain("<strong>Strong</strong>");
    expect(feedback).toContain('class="lantern-code-ref" data-path="src/store.ts" data-line="3" data-end-line="5"');
    expect(feedback).not.toContain("<script>x</script>");
    expect(feedback).toContain(">Try again</button>");
    expect(feedback).not.toContain(">Submit explanation</button>");
  });
});

describe("StateView — file tour affordance", () => {
  const base = {
    kind: "choosing" as const,
    flows: [
      { id: "f1", title: "Save an expense", goal: "From submit.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
      { id: "f2", title: "Report an expense", goal: "Format a row.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
    ],
    recentTours: [],
    paths: [],
    guideModel: "",
    guideBackend: "opencode" as const,
  };

  it("offers the active-file ticket when the active file has enough symbols", () => {
    const html = render({ ...base, activeFile: { path: "src/store.ts", available: true } });
    expect(html).toContain("Active file");
    expect(html).toContain("src/store.ts");
    expect(html).toContain("Start with the file you are reading.");
    expect(html).toContain('aria-label="Start a tour of src/store.ts"');
  });

  it("hides the active-file ticket when the active file is unavailable or absent", () => {
    const unavailable = render({ ...base, activeFile: { path: "package.json", available: false } });
    expect(unavailable).not.toContain("Start with the file you are reading.");
    const none = render({ ...base, activeFile: null });
    expect(none).not.toContain("Start with the file you are reading.");
    const omitted = render(base);
    expect(omitted).not.toContain("Start with the file you are reading.");
  });
});

describe("StateView — spaced review", () => {
  const baseChoosing = {
    kind: "choosing" as const,
    flows: [
      { id: "f1", title: "Save an expense", goal: "From submit.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" },
      { id: "f2", title: "Report an expense", goal: "Format a row.", startNodeId: "src/store.ts#reportExpense", startPath: "src/store.ts" },
    ],
    recentTours: [],
    paths: [],
    guideModel: "",
    guideBackend: "opencode" as const,
  };

  it("renders the Review due row with pluralized missed-question copy when items are due", () => {
    const two = render({ ...baseChoosing, reviewDue: 2 });
    expect(two).toContain(">Review due</button>");
    expect(two).toContain("2 missed questions from past tours");
    const one = render({ ...baseChoosing, reviewDue: 1 });
    expect(one).toContain("1 missed question from past tours");
    expect(one).not.toContain("1 missed questions");
    expect(render({ ...baseChoosing, reviewDue: 0 })).not.toContain(">Review due</button>");
    expect(render(baseChoosing)).not.toContain(">Review due</button>");
    expect(render(baseChoosing)).not.toContain("missed question");
  });

  it("hides Start over and Explain it back on a review finish and pluralizes one stop", () => {
    const html = render(makeTouring({ finished: true, currentStop: 2, review: true, teachBack: null }));
    expect(html).toContain("Tour complete");
    expect(html).toContain("How an expense is saved");
    expect(html).toContain("3 stops");
    expect(html).toContain(">Choose another flow</button>");
    expect(html).toContain(">Open last file</button>");
    expect(html).not.toContain(">Start over</button>");
    expect(html).not.toContain("Explain it back");
    expect(html).not.toContain("Submit explanation");

    const tour = makeTour();
    const single = render(
      makeTouring({
        finished: true,
        currentStop: 0,
        review: true,
        teachBack: null,
        tour: { ...tour, stops: [tour.stops[0]!] },
      }),
    );
    expect(single).toContain("1 stop");
    expect(single).not.toContain("1 stops");
  });
});

describe("StateView — deterministic entry points", () => {
  const base = {
    kind: "choosing" as const,
    flows: [],
    recentTours: [],
    paths: [],
    guideModel: "",
    guideBackend: "opencode" as const,
  };

  it("renders entry-point rows with name, reason and path span", () => {
    const html = render({
      ...base,
      entryPoints: [
        { nodeId: "src/orders.controller.ts#OrdersController", name: "OrdersController", path: "src/orders.controller.ts", span: "L1-L7", reason: "HTTP route" },
        { nodeId: "src/lambda/handler.ts#handler", name: "handler", path: "src/lambda/handler.ts", span: "L1-L3", reason: "Request handler" },
      ],
    });
    expect(html).toContain("Entry points");
    expect(html).toContain("Chosen by Trail, not the agent");
    expect(html).toContain("OrdersController");
    expect(html).toContain("HTTP route");
    expect(html).toContain("src/orders.controller.ts:L1-L7");
    expect(html).toContain("handler");
    expect(html).toContain("Request handler");
    expect(html).toContain("src/lambda/handler.ts:L1-L3");
  });

  it("shows the calm entry-point empty state when no chapter is discovered", () => {
    const html = render({
      ...base,
      flows: [{ id: "f1", title: "Save an expense", goal: "From submit.", startNodeId: "src/ui.ts#submitExpense", startPath: "src/ui.ts" }],
      activeFile: { path: "src/ui.ts", available: true },
      entryPoints: [],
    });
    expect(html).toContain("No entry points were found in this code map.");
    expect(html).not.toContain("OrdersController");
    expect(html).not.toContain("entry-row");
  });
});

describe("StateView M15 — glossary and syntax side-note", () => {
  it("renders glossary idle, loading, error retry and ready terms with references", () => {
    const idle = render(makeTouring({ glossary: null }));
    expect(idle).toContain("Glossary");
    expect(idle).toContain(">Build glossary</button>");

    const loading = render(makeTouring({ glossary: { loading: true } }));
    expect(loading).toContain("Building the glossary…");
    expect(loading).not.toContain(">Build glossary</button>");

    const errored = render(
      makeTouring({
        glossary: { loading: false, error: "The guide is not responding.", errorDetail: "timeout" },
      }),
    );
    expect(errored).toContain("The guide is not responding.");
    expect(errored).toContain("timeout");
    expect(errored).toContain(">Retry</button>");

    const ready = render(
      makeTouring({
        glossary: {
          loading: false,
          terms: [
            {
              term: "Hydration",
              definition: "Rebuilds the store from the saved rows.",
              path: "src/db/sqlite.ts",
              line: 32,
            },
          ],
        },
      }),
    );
    expect(ready).toContain("Hydration");
    expect(ready).toContain("Rebuilds the store from the saved rows.");
    expect(ready).toContain("src/db/sqlite.ts:32");
    expect(ready).not.toContain(">Build glossary</button>");
  });

  it("renders the Explain this syntax ask preset and disables it while asking", () => {
    const idle = render(makeTouring());
    expect(idle).toContain("Explain this syntax");
    const idleButton = idle.match(/<button[^>]*>Explain this syntax<\/button>/)?.[0] ?? "";
    expect(idleButton).not.toContain("disabled");

    const asking = render(makeTouring({ asking: { stopIndex: 0 } }));
    const askingButton = asking.match(/<button[^>]*>Explain this syntax<\/button>/)?.[0] ?? "";
    expect(askingButton).toContain("disabled");
  });
});


describe("StateView — companion and wide-tab surfaces", () => {
  it("renders the sidebar touring companion without the webview code stage", () => {
    const html = render(makeTouring({ currentStop: 1, visited: [0, 1] }), "sidebar");
    expect(html).toContain('class="lantern-touring view-sidebar"');
    expect(html).not.toContain("Show more context");
    expect(html).not.toContain("Open in file");
    expect(html).not.toContain("code-pane");
    expect(html).toContain("lines 3–4 · Read-only · Lantern never edits your files");
    expect(html).toContain('class="stop-index">02</span>');
    expect(html).toContain("Stop 2 of 3");
    expect(html).toContain(">Stop</button>");
    expect(html).toContain(">Glossary</button>");
    expect(html).toContain(">Ask</button>");
    expect(html).toContain('aria-label="Guide actions"');
  });

  it("renders the wide-tab webview code stage with stop strip and read-only footer", () => {
    const html = render(makeTouring(), "panel");
    expect(html).toContain('class="code-pane code-stage"');
    expect(html).toContain("Read-only");
    expect(html).toContain("Lantern never edits your files");
    expect(html).toContain('class="stop-pill">01 / 03</span>');
    expect(html).toContain("lines 20–21 · Read-only · Lantern never edits your files");
    expect(html).toContain('class="code-line highlighted"');
  });

  it("renders the reference bar in the sidebar when a reference is open", () => {
    const html = renderToStaticMarkup(
      <StateView
        state={makeTouring()}
        viewMode="sidebar"
        reference={{ path: "src/store.ts", span: "L3-L4" }}
        onBackToStop={() => {}}
        {...handlers}
      />,
    );
    expect(html).toContain("Reference");
    expect(html).toContain("src/store.ts:L3-L4");
    expect(html).toContain(">Back to stop</button>");
  });

  it("hides the Glossary tab on a review mini-tour and shows the review stop position", () => {
    const tour = makeTour();
    tour.stops[2] = { ...tour.stops[2]!, jumpNote: 'Review from "How an expense is saved"' };
    const html = render(makeTouring({ review: true, currentStop: 2, tour }), "sidebar");
    expect(html).toContain("Review due");
    expect(html).toContain("Stop 3 of 3");
    expect(html).not.toContain('data-tab="glossary"');
    expect(html).not.toContain("Build glossary");
    expect(html).toContain("Review from");
  });

  it("keeps the Ask composer as a pinned area inside the Ask tab", () => {
    const html = render(makeTouring(), "sidebar");
    expect(html).toContain('class="tab-panel tab-panel-ask"');
    expect(html).toContain('class="ask-thread-scroll"');
    expect(html).toContain('class="ask-composer"');
    expect(html).toContain("Explain this syntax");
    expect(html).toContain("Enter to send · Shift+Enter for a new line");
  });
});
