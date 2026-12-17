import fs from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { StateView, type StateHandlers } from "../../webview/src/components/StateSurfaces";
import { errorState } from "../../src/panel/states";
import type {
  AskMessage,
  ChoosingState,
  GlossaryBlock,
  NeighborRef,
  PathState,
  QuestionBlock,
  TeachBackBlock,
  TouringState,
  UiState,
} from "../../src/shared/messages";
import type { Stop, Tour } from "../../src/shared/schema";

interface GalleryEntry {
  id: string;
  group: string;
  title: string;
  description: string;
  state: UiState;
}

const noopHandlers: StateHandlers = {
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

const sampleStops: Stop[] = [
  {
    order: 0,
    nodeId: "src/app/capture.tsx#CaptureScreen",
    path: "src/app/capture.tsx",
    span: "L42-L60",
    name: "CaptureScreen",
    kind: "function",
    title: "Capture screen",
    why: "The route where an expense starts. CaptureScreen reads the draft from route params, renders the camera/voice input and hands a parsed SmartDraft to the confirm screen.",
    relationFromPrevious: null,
    question: {
      prompt: "Where do we go next?",
      options: [
        "SmartCaptureBar in smart-capture-bar.tsx",
        "ConfirmScreen in confirm.tsx",
        "HomeScreen in (tabs)/index.tsx",
      ],
      correctIndex: 0,
      explanation: "CaptureScreen renders SmartCaptureBar, which resolves speech or text into a SmartDraft.",
    },
  },
  {
    order: 1,
    nodeId: "src/components/organisms/smart-capture-bar.tsx#SmartCaptureBar",
    path: "src/components/organisms/smart-capture-bar.tsx",
    span: "L63-L88",
    name: "SmartCaptureBar",
    kind: "function",
    title: "Smart capture bar",
    why: "The capture overlay collects voice or typed text, classifies it into a SmartDraft and navigates to /confirm; it does not save the expense itself.",
    relationFromPrevious: "conceptual",
    jumpNote: "The overlay hands the parsed SmartDraft to the route.",
  },
  {
    order: 2,
    nodeId: "src/app/confirm.tsx#ConfirmScreen",
    path: "src/app/confirm.tsx",
    span: "L28-L45",
    name: "ConfirmScreen",
    kind: "function",
    title: "Confirm screen",
    why: "ConfirmScreen parses the serialized draft route param, lets the student adjust amount and category, then builds the Expense payload for the store.",
    relationFromPrevious: "conceptual",
    jumpNote: "After capture, the confirm route reads the draft from params.",
  },
  {
    order: 3,
    nodeId: "src/store/tracklySlice.ts#addExpense",
    path: "src/store/tracklySlice.ts",
    span: "L78-L84",
    name: "addExpense",
    kind: "function",
    title: "Add expense reducer",
    why: "The slice reducer receives the persisted expense payload and prepends it to state.expenses, so the saved expense becomes visible in the UI.",
    relationFromPrevious: "conceptual",
    jumpNote: "ConfirmScreen dispatches the thunk that ends in this reducer.",
  },
];

const sampleTour: Tour = {
  schemaVersion: 1,
  id: "gallery-tour",
  repoKey: "0123456789abcdef",
  graphStamp: "7c6e1052fff45890",
  title: "Capture and save an expense",
  goal: "Follow how a new expense moves from the capture screen through confirmation into the saved store.",
  goalSource: "proposal",
  createdAt: "2026-12-17T09:00:00.000Z",
  stops: sampleStops,
};

const captureSnippet: Record<number, string> = {
  40: "export default function CaptureScreen() {",
  41: "  const router = useRouter();",
  42: "  const params = useLocalSearchParams<{ draft?: string }>();",
  43: "  const [draft, setDraft] = useState<SmartDraft | null>(null);",
  44: "  const { capture } = useExpenseCapture();",
  45: "",
  46: "  const handleCaptured = async (text: string) => {",
  47: "    const next = await capture(text);",
  48: "    setDraft(next);",
  49: "    router.push({ pathname: \"/confirm\", params: { draft: JSON.stringify(next) } });",
  50: "  };",
  51: "",
  52: "  return (",
  53: "    <Screen>",
  54: "      <SmartCaptureBar onCaptured={handleCaptured} />",
  55: "      {draft ? <DraftPreview draft={draft} /> : null}",
  56: "    </Screen>",
  57: "  );",
  58: "}",
};

function makeSampleLines(): string[] {
  return Array.from({ length: 96 }, (_, index) => {
    const lineNumber = index + 1;
    return captureSnippet[lineNumber] ?? `// src/app/capture.tsx · sample line ${lineNumber}`;
  });
}

const sampleLines = makeSampleLines();

const sampleIncoming: NeighborRef[] = [
  {
    nodeId: "src/app/_layout.tsx#RootLayout",
    name: "RootLayout",
    path: "src/app/_layout.tsx",
    span: "L1-L24",
    relation: "references",
    stopIndex: null,
  },
];

const sampleOutgoing: NeighborRef[] = [
  {
    nodeId: "src/components/organisms/smart-capture-bar.tsx#SmartCaptureBar",
    name: "SmartCaptureBar",
    path: "src/components/organisms/smart-capture-bar.tsx",
    span: "L63-L88",
    relation: "calls",
    stopIndex: 1,
  },
  {
    nodeId: "src/app/confirm.tsx#ConfirmScreen",
    name: "ConfirmScreen",
    path: "src/app/confirm.tsx",
    span: "L28-L45",
    relation: "references",
    stopIndex: 2,
  },
];

const pendingQuestion: QuestionBlock = {
  stopIndex: 0,
  prompt: "Where do we go next?",
  options: [
    "SmartCaptureBar in smart-capture-bar.tsx",
    "ConfirmScreen in confirm.tsx",
    "HomeScreen in (tabs)/index.tsx",
  ],
  correctIndex: 0,
  explanation: "CaptureScreen renders SmartCaptureBar, which resolves speech or text into a SmartDraft.",
  answered: false,
};

const answeredCorrect: QuestionBlock = {
  ...pendingQuestion,
  answered: true,
  chosenIndex: 0,
  correct: true,
};

const answeredWrong: QuestionBlock = {
  ...pendingQuestion,
  answered: true,
  chosenIndex: 1,
  correct: false,
};

const sampleMessages: AskMessage[] = [
  {
    id: "m1",
    role: "you",
    stopIndex: 0,
    stopTitle: "Capture screen",
    text: "Why does the draft get serialized into route params instead of using global state?",
  },
  {
    id: "m2",
    role: "guide",
    stopIndex: 0,
    stopTitle: "Capture screen",
    text: "The capture screen hands the draft to another route, so it uses Expo Router params as the hand-off. `src/app/capture.tsx:49` serializes it, and **ConfirmScreen** parses it again at `src/app/confirm.tsx:33` before seeding the form. That keeps the flow deep-linkable and avoids a half-saved expense in the store.",
  },
];

const ensureQuestion = (question: QuestionBlock): QuestionBlock => question;

const glossaryTerms: GlossaryBlock = {
  loading: false,
  terms: [
    {
      term: "SmartDraft",
      definition:
        "The classified expense shape passed between screens: amount, merchant, category, original text, optional wallet hint and cadence. Both /capture and /confirm parse it from the draft param.",
      path: "src/app/capture.tsx",
      line: 55,
    },
    {
      term: "Serialized draft route param",
      definition:
        "Expo Router carries the SmartDraft as a JSON string in params.draft because route params are strings. ConfirmScreen parses it back with JSON.parse(params.draft) before seeding its form.",
      path: "src/app/confirm.tsx",
      line: 33,
    },
    {
      term: "SmartCaptureBar",
      definition:
        "The voice/text capture overlay hosted by CaptureScreen. It collects speech or typed text and resolves it into a SmartDraft, then navigates to /confirm; it does not save the expense itself.",
      path: "src/components/organisms/smart-capture-bar.tsx",
      line: 63,
    },
    {
      term: "Slice reducer",
      definition:
        "addExpense in the Trackly slice, invoked via dispatch: it prepends action.payload to state.expenses and re-sorts descending, which is how the saved expense becomes visible.",
      path: "src/store/tracklySlice.ts",
      line: 80,
    },
  ],
};

const feedbackBlock: TeachBackBlock = {
  response: "A new expense is captured, confirmed, turned into a payload and added to the store through a thunk.",
  feedback:
    "**Almost there**\n\nYou traced the main path and named the key hand-off between capture and confirm.\n\n- Correct: the screen hands a `SmartDraft` through route params at `src/app/confirm.tsx:33`.\n- Correct: the payload is prepended to `state.expenses` by the reducer at `src/store/tracklySlice.ts:80`.\n\n**One gap:** explain why persistence happens in the thunk before the reducer runs at `src/store/tracklyThunks.ts:97`.\n\n**Follow-up:** what would happen if `insertExpense` failed after the reducer had already updated the slice?",
  submittedAt: "2026-12-17T09:40:00.000Z",
  evaluating: false,
};

function makeTouring(overrides: Partial<TouringState> = {}): TouringState {
  return {
    kind: "touring",
    tour: sampleTour,
    currentStop: 0,
    visited: [0],
    code: { path: "src/app/capture.tsx", lines: sampleLines },
    neighbors: { incoming: sampleIncoming, outgoing: sampleOutgoing },
    question: null,
    messages: [],
    asking: null,
    finished: false,
    stale: false,
    guideModel: "opencode-go/deepseek-v4.1-flash",
    guideBackend: "opencode",
    learningPath: null,
    teachBack: null,
    glossary: null,
    ...overrides,
  };
}

const choosingBase: ChoosingState = {
  kind: "choosing",
  flows: [
    {
      id: "flow-capture",
      title: "Capture and save an expense",
      goal: "Follow how a new expense moves from the capture screen through confirmation into the saved store.",
      startNodeId: "src/app/capture.tsx#CaptureScreen",
      startPath: "src/app/capture.tsx",
    },
    {
      id: "flow-dashboard",
      title: "Read the home period dashboard",
      goal: "See how the home screen aggregates expenses and wallets for the current period.",
      startNodeId: "src/app/(tabs)/index.tsx#HomeScreen",
      startPath: "src/app/(tabs)/index.tsx",
    },
    {
      id: "flow-history",
      title: "Review history and past expenses",
      goal: "Walk how the history tab filters, groups and renders saved expenses.",
      startNodeId: "src/app/(tabs)/history.tsx#HistoryScreen",
      startPath: "src/app/(tabs)/history.tsx",
    },
  ],
  recentTours: [
    { id: "gallery-tour", title: "Capture and save an expense", currentStop: 2, stopCount: 7 },
    { id: "gallery-tour-2", title: "Read the home period dashboard", currentStop: 0, stopCount: 5 },
  ],
  paths: [
    {
      id: "path-main",
      title: "Main flows of this repository",
      goal: "Walk 4 real flows in dependency order, then explain the system back in your own words.",
      completedSteps: 1,
      stepCount: 4,
    },
  ],
  activeFile: { path: "src/db/sqlite.ts", available: true },
  reviewDue: 2,
  entryPoints: [
    {
      nodeId: "website-next/app/llms.txt/route.ts#GET",
      name: "GET",
      path: "website-next/app/llms.txt/route.ts",
      span: "L19-L53",
      reason: "HTTP route",
    },
    {
      nodeId: "src/app/(tabs)/index.tsx#HomeScreen",
      name: "HomeScreen",
      path: "src/app/(tabs)/index.tsx",
      span: "L25-L236",
      reason: "UI route",
    },
    {
      nodeId: "src/app/(tabs)/history.tsx#HistoryScreen",
      name: "HistoryScreen",
      path: "src/app/(tabs)/history.tsx",
      span: "L20-L243",
      reason: "UI route",
    },
    {
      nodeId: "src/app/settings/month.tsx#MonthScreen",
      name: "MonthScreen",
      path: "src/app/settings/month.tsx",
      span: "L29-L244",
      reason: "UI route",
    },
  ],
  guideModel: "opencode-go/deepseek-v4.1-flash",
  guideBackend: "opencode",
};

const pathMixed: PathState = {
  kind: "path",
  pathId: "path-main",
  title: "Main flows of this repository",
  goal: "Walk 4 real flows in dependency order, then explain the system back in your own words.",
  completed: false,
  activeStepIndex: 1,
  steps: [
    {
      index: 0,
      title: "Boot the app from the saved database",
      goal: "Open SQLite, migrate the schema and hydrate the typed store on startup.",
      status: "completed",
      hasTour: true,
    },
    {
      index: 1,
      title: "Capture and save an expense",
      goal: "Follow how a new expense moves from the capture screen into the saved store.",
      status: "active",
      hasTour: true,
    },
    {
      index: 2,
      title: "Read the home period dashboard",
      goal: "See how the home screen aggregates expenses and wallets for the current period.",
      status: "upcoming",
      hasTour: false,
    },
    {
      index: 3,
      title: "Publish the month to the home-screen widget",
      goal: "Walk how the monthly summary is written and refreshed by the Android widget.",
      status: "upcoming",
      hasTour: false,
    },
  ],
};

const pathComplete: PathState = {
  ...pathMixed,
  completed: true,
  activeStepIndex: 4,
  steps: pathMixed.steps.map((step) => ({ ...step, status: "completed", hasTour: true })),
};

const reviewTour: Tour = {
  ...sampleTour,
  id: "review-gallery",
  title: "Review due",
  goal: "Recall 2 concepts you missed in earlier tours.",
  goalSource: "review",
  stops: sampleStops.slice(0, 2).map((stop, index) => ({
    ...stop,
    order: index,
    relationFromPrevious: index === 0 ? null : "conceptual",
    ...(index === 0 ? {} : { jumpNote: 'Review from "Capture and save an expense"' }),
  })),
};

const entries: GalleryEntry[] = [
  { id: "checking", group: "Startup & loading", title: "Checking", description: "Resolving the repo root, Trail status and graph.", state: { kind: "checking" } },
  { id: "indexing", group: "Startup & loading", title: "Indexing", description: "Trail is building the code map.", state: { kind: "indexing" } },
  { id: "proposing", group: "Startup & loading", title: "Proposing", description: "Agent is proposing flows; three skeleton cards.", state: { kind: "proposing" } },
  { id: "generating", group: "Startup & loading", title: "Generating", description: "Agent is building the route for the chosen flow.", state: { kind: "generating", flowTitle: "Capture and save an expense" } },

  { id: "choosing-full", group: "Choosing", title: "Choosing — full", description: "Active file tour row, Review due, flow cards, entry points, learning paths, goal form and resume.", state: choosingBase },
  {
    id: "choosing-fallback",
    group: "Choosing",
    title: "Choosing — entry-point fallback",
    description: "Shown when proposals fail but deterministic entry-point chapters exist: no flow cards, chapters still let the student start.",
    state: { ...choosingBase, flows: [], recentTours: [], paths: [], activeFile: null, reviewDue: 0 },
  },
  {
    id: "choosing-minimal",
    group: "Choosing",
    title: "Choosing — minimal",
    description: "Flows only: no entry points, paths, review, resume or active-file row.",
    state: { ...choosingBase, recentTours: [], paths: [], activeFile: null, reviewDue: 0, entryPoints: [] },
  },

  { id: "path-mixed", group: "Learning path", title: "Path overview — mixed", description: "Completed / Next up / Upcoming steps with Review, Continue and no action.", state: pathMixed },
  { id: "path-complete", group: "Learning path", title: "Path overview — complete", description: "All steps completed; Learning path complete status.", state: pathComplete },

  { id: "touring-default", group: "Tour — guide states", title: "Touring — default stop", description: "Guide pane with why, origin, neighbors, glossary empty, ask composer and footer.", state: makeTouring() },
  {
    id: "touring-review",
    group: "Tour — guide states",
    title: "Touring — Review due mini-tour",
    description: "Ephemeral review tour: no glossary build, review titles and Review from jump note.",
    state: makeTouring({ tour: reviewTour, review: true, question: ensureQuestion(pendingQuestion), glossary: null }),
  },
  { id: "touring-stale", group: "Tour — guide states", title: "Touring — stale banner", description: "Non-blocking warning with Regenerate tour and Ignore.", state: makeTouring({ stale: true }) },

  { id: "touring-question-pending", group: "Tour — questions & ask", title: "Question — pending", description: "Prediction question with options and Skip question.", state: makeTouring({ question: pendingQuestion }) },
  { id: "touring-question-correct", group: "Tour — questions & ask", title: "Question — correct", description: "Correct feedback, explanation and Continue.", state: makeTouring({ question: answeredCorrect }) },
  { id: "touring-question-wrong", group: "Tour — questions & ask", title: "Question — not quite", description: "Wrong answer feedback marks the correct option and shows Continue.", state: makeTouring({ question: answeredWrong }) },
  {
    id: "touring-ask-conversation",
    group: "Tour — questions & ask",
    title: "Ask — conversation",
    description: "Student question and sanitized Markdown answer with clickable path:line references; Explain this syntax preset at the composer.",
    state: makeTouring({ messages: sampleMessages }),
  },
  {
    id: "touring-ask-thinking",
    group: "Tour — questions & ask",
    title: "Ask — waiting",
    description: "Guide is thinking; composer disabled with Stop.",
    state: makeTouring({ asking: { stopIndex: 0 }, messages: sampleMessages.slice(0, 1) }),
  },
  {
    id: "touring-ask-error",
    group: "Tour — questions & ask",
    title: "Ask — error",
    description: "Inline error with Retry; the tour and question stay usable.",
    state: makeTouring({
      messages: [
        sampleMessages[0]!,
        {
          id: "m3",
          role: "error",
          stopIndex: 0,
          stopTitle: "Capture screen",
          text: "The guide is not responding.",
          detail: "timeout after 120000ms",
          question: sampleMessages[0]!.text,
        },
      ],
    }),
  },

  {
    id: "touring-glossary-loading",
    group: "Tour — glossary",
    title: "Glossary — loading",
    description: "Building the glossary…",
    state: makeTouring({ glossary: { loading: true } }),
  },
  { id: "touring-glossary-ready", group: "Tour — glossary", title: "Glossary — ready", description: "Definition list with term, definition and clickable path:line references.", state: makeTouring({ glossary: glossaryTerms }) },
  {
    id: "touring-glossary-error",
    group: "Tour — glossary",
    title: "Glossary — error",
    description: "Inline alert with Retry; the tour keeps working.",
    state: makeTouring({ glossary: { loading: false, error: "The guide is not responding.", errorDetail: "timeout" } }),
  },

  {
    id: "finish-standard",
    group: "Finish & teach-back",
    title: "Tour complete — teach-back form",
    description: "Standard finish with Start over, Choose another flow, Open last file and Explain it back.",
    state: makeTouring({ finished: true, currentStop: 3, visited: [0, 1, 2, 3], teachBack: null }),
  },
  {
    id: "finish-teachback-evaluating",
    group: "Finish & teach-back",
    title: "Teach-back — evaluating",
    description: "Submitted explanation with waiting indicator.",
    state: makeTouring({
      finished: true,
      currentStop: 3,
      visited: [0, 1, 2, 3],
      teachBack: {
        response: "A new expense is captured, confirmed, turned into a payload and added to the store through a thunk.",
        evaluating: true,
      },
    }),
  },
  {
    id: "finish-teachback-feedback",
    group: "Finish & teach-back",
    title: "Teach-back — feedback",
    description: "Verdict, correct points, one gap and a follow-up question rendered as sanitized Markdown with path:line links; Try again.",
    state: makeTouring({ finished: true, currentStop: 3, visited: [0, 1, 2, 3], teachBack: feedbackBlock }),
  },
  {
    id: "finish-teachback-error",
    group: "Finish & teach-back",
    title: "Teach-back — error",
    description: "Error inline with response preserved and Retry.",
    state: makeTouring({
      finished: true,
      currentStop: 3,
      visited: [0, 1, 2, 3],
      teachBack: {
        response: "A new expense is captured, confirmed, turned into a payload and added to the store through a thunk.",
        evaluating: false,
        error: "The guide is not responding.",
        errorDetail: "timeout",
      },
    }),
  },
  {
    id: "finish-learning-path",
    group: "Finish & teach-back",
    title: "Tour complete — learning path step",
    description: "Path line and Continue path button plus the standard actions and teach-back.",
    state: makeTouring({
      finished: true,
      currentStop: 3,
      visited: [0, 1, 2, 3],
      learningPath: { pathId: "path-main", title: "Main flows of this repository", stepIndex: 1, stepCount: 4 },
      teachBack: null,
    }),
  },
  {
    id: "finish-review",
    group: "Finish & teach-back",
    title: "Tour complete — Review due",
    description: "Review finish hides Start over and Explain it back; Choose another flow is primary.",
    state: makeTouring({ tour: reviewTour, review: true, finished: true, currentStop: 1, visited: [0, 1], teachBack: null }),
  },

  { id: "error-trail-missing", group: "Errors", title: "Error — Trail missing", description: "Trail binary not found; Open settings and Change backend actions.", state: errorState("trail-missing") },
  { id: "error-graph-missing", group: "Errors", title: "Error — graph missing", description: "No code map; Build with Trail action.", state: errorState("graph-missing") },
  { id: "error-agent-missing", group: "Errors", title: "Error — OpenCode missing", description: "Backend binary missing with Open settings and Change backend.", state: errorState("agent-missing", undefined, { backend: "opencode" }) },
  { id: "error-agent-timeout", group: "Errors", title: "Error — agent timeout", description: "Guide did not respond; Retry and Change model.", state: errorState("agent-timeout") },
  { id: "error-tour-invalid", group: "Errors", title: "Error — invalid tour", description: "Stops do not exist in the code; Retry and Choose another flow.", state: errorState("tour-invalid") },
  {
    id: "error-file-not-tourable",
    group: "Errors",
    title: "Error — file not tour-able",
    description: "A file with fewer than 3 symbols in the code map.",
    state: errorState("file-not-tourable", "Only 2 symbols in src/model.ts; a tour needs at least 3."),
  },
  { id: "error-no-workspace", group: "Errors", title: "Error — no workspace", description: "No project folder open.", state: errorState("no-workspace") },
];

const THEME_CSS = `
[data-theme="dark"] {
  color-scheme: dark;
  --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --vscode-editor-font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
  --vscode-editor-font-size: 13px;
  --vscode-editor-background: #1e1e1e;
  --vscode-foreground: #cccccc;
  --vscode-descriptionForeground: #9d9d9d;
  --vscode-sideBar-background: #252526;
  --vscode-panel-border: #3c3c3c;
  --vscode-editorWidget-border: #454545;
  --vscode-textLink-foreground: #3794ff;
  --vscode-button-background: #0e639c;
  --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #1177bb;
  --vscode-button-secondaryBackground: #3a3d41;
  --vscode-button-secondaryForeground: #cccccc;
  --vscode-button-secondaryHoverBackground: #45494e;
  --vscode-input-background: #3c3c3c;
  --vscode-input-foreground: #cccccc;
  --vscode-input-border: #3c3c3c;
  --vscode-input-placeholderForeground: #a6a6a6;
  --vscode-focusBorder: #007fd4;
  --vscode-editor-selectionBackground: #264f78;
  --vscode-progressBar-background: #0e70c0;
  --vscode-editorWarning-foreground: #cca700;
  --vscode-inputValidation-warningBackground: #352a05;
  --vscode-editorLineNumber-foreground: #858585;
  --vscode-editorError-foreground: #f48771;
  --vscode-testing-iconPassed: #73c991;
  --vscode-toolbar-hoverBackground: rgba(90, 93, 94, 0.31);
}
[data-theme="light"] {
  color-scheme: light;
  --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --vscode-editor-font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
  --vscode-editor-font-size: 13px;
  --vscode-editor-background: #ffffff;
  --vscode-foreground: #333333;
  --vscode-descriptionForeground: #717171;
  --vscode-sideBar-background: #f3f3f3;
  --vscode-panel-border: #e5e5e5;
  --vscode-editorWidget-border: #d4d4d4;
  --vscode-textLink-foreground: #006ab1;
  --vscode-button-background: #007acc;
  --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #0062a3;
  --vscode-button-secondaryBackground: #e0e0e0;
  --vscode-button-secondaryForeground: #333333;
  --vscode-button-secondaryHoverBackground: #d6d6d6;
  --vscode-input-background: #ffffff;
  --vscode-input-foreground: #333333;
  --vscode-input-border: #cecece;
  --vscode-input-placeholderForeground: #999999;
  --vscode-focusBorder: #0090f1;
  --vscode-editor-selectionBackground: #add6ff;
  --vscode-progressBar-background: #007acc;
  --vscode-editorWarning-foreground: #bf8803;
  --vscode-inputValidation-warningBackground: #fffbe6;
  --vscode-editorLineNumber-foreground: #237893;
  --vscode-editorError-foreground: #e51400;
  --vscode-testing-iconPassed: #388a34;
  --vscode-toolbar-hoverBackground: rgba(0, 0, 0, 0.06);
}
[data-theme="high-contrast"] {
  color-scheme: dark;
  --vscode-font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  --vscode-editor-font-family: "SF Mono", Menlo, Monaco, Consolas, monospace;
  --vscode-editor-font-size: 13px;
  --vscode-editor-background: #000000;
  --vscode-foreground: #ffffff;
  --vscode-descriptionForeground: #d6d6d6;
  --vscode-sideBar-background: #000000;
  --vscode-panel-border: #6fc3df;
  --vscode-editorWidget-border: #6fc3df;
  --vscode-textLink-foreground: #3794ff;
  --vscode-button-background: #0e639c;
  --vscode-button-foreground: #ffffff;
  --vscode-button-hoverBackground: #1177bb;
  --vscode-button-secondaryBackground: #000000;
  --vscode-button-secondaryForeground: #ffffff;
  --vscode-button-secondaryHoverBackground: #1a1a1a;
  --vscode-input-background: #000000;
  --vscode-input-foreground: #ffffff;
  --vscode-input-border: #6fc3df;
  --vscode-input-placeholderForeground: #d6d6d6;
  --vscode-focusBorder: #f38518;
  --vscode-editor-selectionBackground: #264f78;
  --vscode-progressBar-background: #007acc;
  --vscode-editorWarning-foreground: #ffd700;
  --vscode-inputValidation-warningBackground: #4d3800;
  --vscode-editorLineNumber-foreground: #ffffff;
  --vscode-editorError-foreground: #f48771;
  --vscode-testing-iconPassed: #73c991;
  --vscode-toolbar-hoverBackground: rgba(255, 255, 255, 0.1);
}
`;

const GALLERY_CSS = `
* { box-sizing: border-box; }
html, body { margin: 0; height: 100%; }
body { background: #12151a; color: #e7e9ee; font: 13px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
button { font: inherit; cursor: pointer; }
#gallery { display: flex; height: 100vh; overflow: hidden; }
#sidebar { flex: none; width: 292px; display: flex; flex-direction: column; border-right: 1px solid #2a303a; background: #181c23; }
#sidebar header { padding: 16px 16px 12px; border-bottom: 1px solid #2a303a; }
#sidebar h1 { margin: 0 0 4px; font-size: 15px; letter-spacing: -0.01em; }
#sidebar p { margin: 0; color: #98a2b3; font-size: 12px; }
#state-list { flex: 1; overflow: auto; padding: 10px 10px 20px; }
.group-title { margin: 12px 8px 4px; font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #7d8799; }
.state-button { display: block; width: 100%; padding: 6px 8px; margin: 1px 0; text-align: left; border: 1px solid transparent; border-radius: 5px; background: transparent; color: #c9d1dc; }
.state-button:hover { background: #202631; }
.state-button.active { background: #233247; border-color: #35557d; color: #ffffff; }
#main { flex: 1; min-width: 0; display: flex; flex-direction: column; overflow: hidden; }
#topbar { flex: none; display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 20px; border-bottom: 1px solid #2a303a; background: #171b22; }
#entry-info { min-width: 220px; flex: 1; }
#entry-group { font-size: 10px; text-transform: uppercase; letter-spacing: 0.08em; color: #7d8799; }
#entry-title { margin: 0; font-size: 15px; }
#entry-description { margin: 2px 0 0; color: #a7b1c0; font-size: 12px; }
#controls { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
.control-group { display: flex; align-items: center; gap: 4px; }
.control-label { color: #7d8799; font-size: 11px; margin-right: 4px; }
.control-group button { border: 1px solid #303847; background: #1b2129; color: #c9d1dc; border-radius: 5px; padding: 4px 8px; }
.control-group button.active { background: #2b4768; border-color: #4b79ad; color: #fff; }
#stage { flex: 1; min-height: 0; overflow: auto; padding: 20px; background: #0d1014; display: flex; justify-content: center; align-items: flex-start; }
#preview-frame { border: 1px solid #2a303a; border-radius: 8px; background: #1e1e1e; box-shadow: 0 12px 40px rgba(0,0,0,0.35); height: 760px; max-height: calc(100vh - 150px); transition: width 150ms ease; }
body[data-width="sidebar"] #preview-frame { width: 390px; }
body[data-width="wide"] #preview-frame { width: 1120px; max-width: 100%; }
#note { flex: none; padding: 8px 20px; border-top: 1px solid #2a303a; background: #151a20; color: #8b95a5; font-size: 11px; }
@media (max-width: 900px) {
  #gallery { flex-direction: column; height: auto; min-height: 100vh; overflow: visible; }
  #sidebar { width: 100%; height: 220px; border-right: 0; border-bottom: 1px solid #2a303a; }
  #stage { padding: 12px; }
}
`;

function inlineJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");
}

export function buildGalleryHtml(webviewCss: string, clientScript: string): string {
  const markup: Record<string, string> = {};
  const meta: Array<{ id: string; group: string; title: string; description: string }> = [];
  for (const entry of entries) {
    markup[entry.id] = renderToStaticMarkup(<StateView state={entry.state} {...noopHandlers} />);
    meta.push({ id: entry.id, group: entry.group, title: entry.title, description: entry.description });
  }
  const data = { entries: meta, markup, themeCss: THEME_CSS, webviewCss };
  const firstGroupLabels = meta.map((entry) => entry.group);
  const groupInfo = [...new Set(firstGroupLabels)];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Lantern — State Gallery</title>
<style>${GALLERY_CSS}</style>
</head>
<body data-width="sidebar">
<div id="gallery">
  <aside id="sidebar">
    <header>
      <h1>Lantern — State Gallery</h1>
      <p>${entries.length} reference states rendered from the current webview components. Companion to <code>design/brief.md</code>.</p>
    </header>
    <nav id="state-list" aria-label="States"></nav>
  </aside>
  <main id="main">
    <div id="topbar">
      <div id="entry-info">
        <div id="entry-group"></div>
        <h2 id="entry-title"></h2>
        <p id="entry-description"></p>
      </div>
      <div id="controls">
        <div class="control-group" role="group" aria-label="Preview width">
          <span class="control-label">Width</span>
          <button type="button" data-width="sidebar">Sidebar 390</button>
          <button type="button" data-width="wide">Wide tab 1120</button>
        </div>
        <div class="control-group" role="group" aria-label="Theme">
          <span class="control-label">Theme</span>
          <button type="button" data-theme="light">Light</button>
          <button type="button" data-theme="dark">Dark</button>
          <button type="button" data-theme="high-contrast">High Contrast</button>
        </div>
      </div>
    </div>
    <div id="stage"><iframe id="preview-frame" title="State preview"></iframe></div>
    <div id="note">Static reference: controls inside a preview are inactive. Code is shown without Shiki tokens (highlighting runs in the extension). Use the Width toggle to check the stacked narrow layout and the Theme toggle for Light / Dark / High Contrast.</div>
  </main>
</div>
<script>window.__GALLERY__ = ${inlineJson({ ...data, groupInfo })};</script>
<script>${clientScript.replace(/<\/script/gi, "<\\/script")}</script>
</body>
</html>
`;
}

export function readGalleryInputs(baseDir: string): { webviewCss: string; clientScript: string } {
  const webviewCss = fs.readFileSync(path.join(baseDir, "webview/src/styles.css"), "utf8");
  const clientScript = fs.readFileSync(path.join(baseDir, "design/gallery/client.js"), "utf8");
  return { webviewCss, clientScript };
}
