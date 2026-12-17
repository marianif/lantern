import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type {
  AskMessage,
  AskingState,
  ErrorAction,
  GlossaryBlock,
  LearningPathContext,
  NeighborRef,
  QuestionBlock,
  TeachBackBlock,
  TouringState,
  ViewMode,
} from "../../../src/shared/messages";
import { CodePane } from "./CodePane";
import { GuideModelButton } from "./GuideModelButton";
import { Icon } from "./Icon";
import { renderAnswerMarkdown } from "../markdown";

export interface TouringHandlers {
  onAction: (action: ErrorAction) => void;
  onSelectStop: (stopIndex: number) => void;
  onBack: () => void;
  onNext: () => void;
  onAnswerQuestion: (optionIndex: number) => void;
  onSkipQuestion: () => void;
  onContinueQuestion: () => void;
  onStartOver: () => void;
  onTeachBack: (response: string) => void;
  onBuildGlossary: () => void;
  onOpenPath: (pathId: string) => void;
  onAsk: (question: string) => void;
  onStopAsk: () => void;
  onOpenInFile: (path: string, span: string) => void;
}

export interface ReferenceView {
  path: string;
  span: string;
}

export interface TouringSurfaceProps {
  state: TouringState;
  handlers: TouringHandlers;
  viewMode?: ViewMode;
  reference?: ReferenceView | null;
  onBackToStop?: () => void;
}

const EXPLAIN_SYNTAX_QUESTION = "Explain the syntax used in this stop, separately from the architecture.";

const RELATION_LABEL: Record<string, string> = {
  calls: "calls",
  called_by: "is called by",
  references: "references",
  referenced_by: "is referenced by",
  conceptual: "conceptual jump",
};

const OPTION_KEYS = ["A", "B", "C", "D", "E", "F"];

function parseStopSpan(span: string): { start: number; end: number } | null {
  const match = /^L(\d+)-L?(\d+)$/.exec(span);
  if (!match) return null;
  return { start: Number(match[1]), end: Number(match[2]) };
}

function stopAssurance(span: string): string {
  const parsed = parseStopSpan(span);
  const range = parsed ? `lines ${parsed.start}–${parsed.end}` : span;
  return `${range} · Read-only · Lantern never edits your files`;
}

function NeighborList({
  heading,
  items,
  onSelectStop,
  onOpenInFile,
}: {
  heading: string;
  items: NeighborRef[];
  onSelectStop: (stopIndex: number) => void;
  onOpenInFile: (path: string, span: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? items : items.slice(0, 6);
  const hidden = items.length - visible.length;
  return (
    <section className="guide-section neighbor-section">
      <h2 className="guide-heading">
        {heading}
        {items.length > 0 ? ` (${items.length})` : ""}
      </h2>
      {items.length === 0 ? (
        <p className="muted">None</p>
      ) : (
        <ul className="neighbor-list">
          {visible.map((item, index) => (
            <li key={`${item.nodeId}-${item.relation}-${index}`}>
              <button
                type="button"
                className="link-button neighbor-link"
                onClick={() => {
                  if (item.stopIndex !== null) onSelectStop(item.stopIndex);
                  else onOpenInFile(item.path, item.span);
                }}
              >
                <span className="neighbor-name">{item.name}</span>
                <span className="neighbor-meta">
                  {item.path}:{item.span}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hidden > 0 ? (
        <button type="button" className="ghost-button" onClick={() => setExpanded(true)}>
          and {hidden} more
        </button>
      ) : null}
    </section>
  );
}

function QuestionBlockView({
  question,
  onAnswer,
  onSkip,
}: {
  question: QuestionBlock;
  onAnswer: (optionIndex: number) => void;
  onSkip: () => void;
}) {
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (question.answered) return;
    setActiveIndex(0);
    optionRefs.current[0]?.focus();
  }, [question.stopIndex, question.answered]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (question.answered) return;
    const count = question.options.length;
    if (count === 0) return;
    let next: number | null = null;
    if (event.key === "ArrowDown" || event.key === "ArrowRight") next = (activeIndex + 1) % count;
    else if (event.key === "ArrowUp" || event.key === "ArrowLeft") next = (activeIndex - 1 + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next === null) return;
    event.preventDefault();
    setActiveIndex(next);
    optionRefs.current[next]?.focus();
  };

  return (
    <section className="guide-section question-block" aria-label="Question">
      <h2 className="question-prompt focus-target" tabIndex={-1}>
        {question.prompt}
      </h2>
      <div className="question-options" role="radiogroup" aria-label={question.prompt} onKeyDown={handleKeyDown}>
        {question.options.map((option, index) => {
          const isCorrect = question.answered && index === question.correctIndex;
          const isChosen = question.answered && index === question.chosenIndex;
          const classNames = ["question-option"];
          if (isCorrect) classNames.push("correct");
          if (isChosen && !isCorrect) classNames.push("incorrect");
          return (
            <button
              key={index}
              ref={(element) => {
                optionRefs.current[index] = element;
              }}
              type="button"
              role="radio"
              aria-checked={isChosen}
              aria-disabled={question.answered ? "true" : undefined}
              tabIndex={question.answered ? -1 : activeIndex === index ? 0 : -1}
              className={classNames.join(" ")}
              disabled={question.answered}
              onFocus={() => {
                if (!question.answered) setActiveIndex(index);
              }}
              onClick={() => onAnswer(index)}
            >
              <span className="question-key" aria-hidden="true">
                {isCorrect ? "✓" : isChosen && !isCorrect ? "✕" : OPTION_KEYS[index] ?? String(index + 1)}
              </span>
              <span className="question-option-text">{option}</span>
              {isCorrect ? (
                <>
                  <span className="question-mark" aria-hidden="true">
                    ✓
                  </span>
                  <span className="sr-only">Correct answer</span>
                </>
              ) : isChosen ? (
                <>
                  <span className="question-mark" aria-hidden="true">
                    ✕
                  </span>
                  <span className="sr-only">Your answer</span>
                </>
              ) : null}
            </button>
          );
        })}
      </div>
      {question.answered ? (
        <div
          className={`question-feedback${question.skipped ? " is-skipped" : question.correct ? " is-correct" : " is-incorrect"}`}
          role="status"
        >
          {question.skipped ? null : (
            <p className={`feedback ${question.correct ? "feedback-correct" : "feedback-incorrect"}`}>
              <span aria-hidden="true">{question.correct ? "✓" : "✕"}</span>{" "}
              {question.correct ? "Correct" : "Not quite"}
            </p>
          )}
          <p className="question-explanation">{question.explanation}</p>
        </div>
      ) : (
        <button type="button" className="ghost-button skip-button" onClick={() => onSkip()}>
          Skip question
        </button>
      )}
    </section>
  );
}

function AskConversation({
  messages,
  asking,
  onAsk,
  onOpenInFile,
}: {
  messages: AskMessage[];
  asking: AskingState | null;
  onAsk: (question: string) => void;
  onOpenInFile: (path: string, span: string) => void;
}) {
  const handleMarkdownClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const link = target.closest("a.lantern-code-ref") as HTMLAnchorElement | null;
    if (!link) return;
    event.preventDefault();
    const pathValue = link.getAttribute("data-path");
    const line = Number(link.getAttribute("data-line"));
    const endLine = Number(link.getAttribute("data-end-line"));
    if (pathValue && Number.isInteger(line) && line > 0) {
      const end = Number.isInteger(endLine) && endLine >= line ? endLine : line;
      onOpenInFile(pathValue, `L${line}-L${end}`);
    }
  };

  return (
    <section className="guide-section ask-conversation-section" aria-label="Conversation">
      <div className="ask-conversation">
        {messages.map((message) => (
          <article key={message.id} className={`ask-message ${message.role}`}>
            {message.role !== "error" ? (
              <p className="ask-role">
                {message.role === "you" ? "You" : "Guide"}
                <span className="message-anchor"> · {message.stopTitle}</span>
              </p>
            ) : null}
            {message.role === "guide" ? (
              <div
                className="ask-markdown"
                onClick={handleMarkdownClick}
                dangerouslySetInnerHTML={{ __html: renderAnswerMarkdown(message.text) }}
              />
            ) : (
              <p className="ask-text">{message.text}</p>
            )}
            {message.role === "error" ? (
              <div className="ask-error" role="alert">
                {message.detail ? <p className="error-detail">{message.detail}</p> : null}
                {message.question ? (
                  <button
                    type="button"
                    className="action-button secondary"
                    onClick={() => onAsk(message.question as string)}
                  >
                    Retry
                  </button>
                ) : null}
              </div>
            ) : null}
          </article>
        ))}
        {asking ? (
          <p className="asking-indicator" role="status">
            <span className="thinking-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>{" "}
            The guide is thinking…
          </p>
        ) : null}
      </div>
    </section>
  );
}

function AskComposer({
  asking,
  onAsk,
  onStopAsk,
}: {
  asking: AskingState | null;
  onAsk: (question: string) => void;
  onStopAsk: () => void;
}) {
  const [question, setQuestion] = useState("");
  const submit = () => {
    const text = question.trim();
    if (!text || asking) return;
    onAsk(text);
    setQuestion("");
  };
  return (
    <form
      className="ask-composer"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <div className="composer-shell">
        <label className="composer-label" htmlFor="lantern-ask-input">
          Ask the guide…
        </label>
        <div className="composer-main">
          <textarea
            id="lantern-ask-input"
            className="ask-input"
            placeholder="Ask something about this stop…"
            value={question}
            rows={2}
            disabled={asking !== null}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit();
              }
            }}
          />
        </div>
        <div className="composer-foot-row">
          <button
            type="button"
            className="ghost-button ask-preset"
            disabled={asking !== null}
            onClick={() => {
              if (asking) return;
              onAsk(EXPLAIN_SYNTAX_QUESTION);
            }}
          >
            Explain this syntax
          </button>
          <p className="composer-foot">Enter to send · Shift+Enter for a new line</p>
          {asking ? (
            <button type="button" className="action-button secondary" onClick={() => onStopAsk()}>
              Stop
            </button>
          ) : (
            <button type="submit" className="action-button primary" disabled={!question.trim()}>
              Send
            </button>
          )}
        </div>
      </div>
    </form>
  );
}

function TeachBackSection({
  block,
  onSubmit,
  onOpenInFile,
}: {
  block: TeachBackBlock | null;
  onSubmit: (response: string) => void;
  onOpenInFile: (path: string, span: string) => void;
}) {
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(false);
  const showForm = !block || (!block.evaluating && !block.feedback && !block.error) || (block.feedback !== undefined && editing);
  const handleMarkdownClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const link = target.closest("a.lantern-code-ref") as HTMLAnchorElement | null;
    if (!link) return;
    event.preventDefault();
    const pathValue = link.getAttribute("data-path");
    const line = Number(link.getAttribute("data-line"));
    const endLine = Number(link.getAttribute("data-end-line"));
    if (pathValue && Number.isInteger(line) && line > 0) {
      const end = Number.isInteger(endLine) && endLine >= line ? endLine : line;
      onOpenInFile(pathValue, `L${line}-L${end}`);
    }
  };
  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    onSubmit(text);
    setDraft("");
    setEditing(false);
  };
  return (
    <section className="teach-back" aria-label="Explain it back">
      <h2 className="teach-back-heading">Explain it back</h2>
      <p className="teach-back-note">In 2–3 sentences: what does this flow do, in what order, and why does each step matter?</p>
      {block && !showForm && block.evaluating ? (
        <div className="teach-back-block" role="status">
          <p className="teach-back-response-label">Your explanation</p>
          <p className="teach-back-response">{block.response}</p>
          <p className="asking-indicator">The guide is reading your explanation…</p>
        </div>
      ) : null}
      {block && !showForm && block.error ? (
        <div className="teach-back-block">
          <p className="teach-back-response-label">Your explanation</p>
          <p className="teach-back-response">{block.response}</p>
          <div className="ask-error" role="alert">
            {block.errorDetail ? <p className="error-detail">{block.errorDetail}</p> : null}
            <p className="ask-text">{block.error}</p>
            <button type="button" className="action-button secondary" onClick={() => onSubmit(block.response)}>
              Retry
            </button>
          </div>
        </div>
      ) : null}
      {block && !showForm && block.feedback && !block.evaluating && !block.error ? (
        <div className="teach-back-block">
          <p className="teach-back-response-label">Your explanation</p>
          <p className="teach-back-response">{block.response}</p>
          <div
            className="ask-markdown teach-back-feedback"
            onClick={handleMarkdownClick}
            dangerouslySetInnerHTML={{ __html: renderAnswerMarkdown(block.feedback) }}
          />
          <button
            type="button"
            className="ghost-button"
            onClick={() => {
              setDraft(block.response);
              setEditing(true);
            }}
          >
            Try again
          </button>
        </div>
      ) : null}
      {showForm ? (
        <form
          className="teach-back-form"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <label className="sr-only" htmlFor="lantern-teach-back">
            Explain the flow in your own words
          </label>
          <textarea
            id="lantern-teach-back"
            className="teach-back-input"
            rows={3}
            placeholder="Write how this flow works in your own words…"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
          <div className="teach-back-actions">
            <button type="submit" className="action-button primary" disabled={!draft.trim()}>
              Submit explanation
            </button>
            {block?.feedback ? (
              <button type="button" className="ghost-button" onClick={() => setEditing(false)}>
                Cancel
              </button>
            ) : null}
          </div>
        </form>
      ) : null}
    </section>
  );
}

function GlossarySection({
  glossary,
  onBuildGlossary,
  onOpenInFile,
}: {
  glossary: GlossaryBlock | null;
  onBuildGlossary: () => void;
  onOpenInFile: (path: string, span: string) => void;
}) {
  const terms = glossary?.terms ?? [];
  return (
    <section className="guide-section glossary-section" aria-label="Glossary">
      <h2 className="guide-heading">Glossary</h2>
      {glossary?.loading ? <p className="muted">Building the glossary…</p> : null}
      {!glossary?.loading && glossary?.error ? (
        <div className="ask-error" role="alert">
          {glossary.errorDetail ? <p className="error-detail">{glossary.errorDetail}</p> : null}
          <p className="ask-text">{glossary.error}</p>
          <button type="button" className="action-button secondary" onClick={onBuildGlossary}>
            Retry
          </button>
        </div>
      ) : null}
      {!glossary?.loading && !glossary?.error && terms.length > 0 ? (
        <dl className="glossary-list">
          {terms.map((entry, index) => (
            <div key={`${entry.term}-${index}`} className="glossary-term">
              <dt className="glossary-term-name">{entry.term}</dt>
              <dd className="glossary-definition">
                <span>{entry.definition} </span>
                <button
                  type="button"
                  className="link-button glossary-ref"
                  onClick={() => onOpenInFile(entry.path, `L${entry.line}-L${entry.line}`)}
                >
                  {entry.path}:{entry.line}
                </button>
              </dd>
            </div>
          ))}
        </dl>
      ) : null}
      {!glossary?.loading && !glossary?.error && terms.length === 0 ? (
        <button type="button" className="action-button primary sm" onClick={onBuildGlossary}>
          Build glossary
        </button>
      ) : null}
    </section>
  );
}

function TourComplete({
  tourTitle,
  stopCount,
  learningPath,
  teachBack,
  review,
  onStartOver,
  onChooseAnotherFlow,
  onOpenLastFile,
  onContinuePath,
  onSubmitTeachBack,
  onOpenInFile,
}: {
  tourTitle: string;
  stopCount: number;
  learningPath: LearningPathContext | null;
  teachBack: TeachBackBlock | null;
  review: boolean;
  onStartOver: () => void;
  onChooseAnotherFlow: () => void;
  onOpenLastFile: () => void;
  onContinuePath: (pathId: string) => void;
  onSubmitTeachBack: (response: string) => void;
  onOpenInFile: (path: string, span: string) => void;
}) {
  return (
    <section className="tour-complete" aria-label="Tour complete">
      <h2 className="tour-complete-heading">Tour complete</h2>
      <p className="tour-complete-title">{tourTitle}</p>
      <p className="tour-complete-count">
        {stopCount} {stopCount === 1 ? "stop" : "stops"}
      </p>
      {learningPath ? (
        <p className="tour-complete-path">
          {`Learning path · Step ${learningPath.stepIndex + 1} of ${learningPath.stepCount}: ${learningPath.title}`}
        </p>
      ) : null}
      <div className="tour-complete-actions">
        {review ? null : (
          <button type="button" className="action-button secondary" onClick={() => onStartOver()}>
            Start over
          </button>
        )}
        {learningPath ? (
          <button
            type="button"
            className="action-button secondary"
            onClick={() => onContinuePath(learningPath.pathId)}
          >
            Continue path
          </button>
        ) : null}
        <button
          type="button"
          className={review ? "action-button primary" : "action-button secondary"}
          onClick={() => onChooseAnotherFlow()}
        >
          Choose another flow
        </button>
        <button type="button" className="action-button secondary" onClick={() => onOpenLastFile()}>
          Open last file
        </button>
      </div>
      {review ? null : (
        <TeachBackSection block={teachBack} onSubmit={onSubmitTeachBack} onOpenInFile={onOpenInFile} />
      )}
    </section>
  );
}

export function TouringSurface({
  state,
  handlers,
  viewMode = "panel",
  reference = null,
  onBackToStop,
}: TouringSurfaceProps) {
  const {
    tour,
    currentStop,
    code,
    neighbors,
    question,
    messages,
    asking,
    finished,
    stale,
    guideModel,
    guideBackend,
    learningPath,
    teachBack,
    review,
    glossary,
  } = state;
  const total = tour.stops.length;
  const index = Math.min(Math.max(0, currentStop), total - 1);
  const stop = tour.stops[index];
  const previousStop = index > 0 ? tour.stops[index - 1] : null;
  const lastStop = tour.stops[total - 1];
  const currentMessages = messages.filter((message) => message.stopIndex === index);
  const isReview = review === true;
  const isSidebar = viewMode === "sidebar";
  const [activeTab, setActiveTab] = useState<"stop" | "glossary" | "ask">("stop");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const continueRef = useRef<HTMLButtonElement | null>(null);
  const backToStopRef = useRef<HTMLButtonElement | null>(null);
  const lastAnsweredFocus = useRef<string | null>(null);

  useEffect(() => {
    setActiveTab("stop");
    setMenuOpen(false);
  }, [tour.id, currentStop, finished, review]);

  useEffect(() => {
    if (question) setActiveTab("stop");
  }, [question?.stopIndex, question?.answered]);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return;
      if (finished) return;
      if (event.altKey && event.key === "ArrowLeft") {
        event.preventDefault();
        handlers.onBack();
      } else if (event.altKey && event.key === "ArrowRight") {
        event.preventDefault();
        handlers.onNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [finished, handlers]);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: globalThis.MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  useEffect(() => {
    if (reference && backToStopRef.current) backToStopRef.current.focus();
  }, [reference]);

  useEffect(() => {
    if (finished) return;
    if (question?.answered) {
      const key = `${tour.id}:${currentStop}`;
      if (lastAnsweredFocus.current !== key) {
        lastAnsweredFocus.current = key;
        continueRef.current?.focus();
      }
    } else {
      lastAnsweredFocus.current = null;
    }
  }, [question?.answered, question?.stopIndex, currentStop, tour.id, finished]);

  if (finished) {
    return (
      <main className={`lantern-touring view-${viewMode} is-finished`}>
        <TourComplete
          tourTitle={tour.title}
          stopCount={total}
          learningPath={learningPath}
          teachBack={teachBack}
          review={isReview}
          onStartOver={() => handlers.onStartOver()}
          onChooseAnotherFlow={() => handlers.onAction({ id: "choose-another-flow", label: "Choose another flow" })}
          onOpenLastFile={() => handlers.onOpenInFile(lastStop.path, lastStop.span)}
          onContinuePath={handlers.onOpenPath}
          onSubmitTeachBack={handlers.onTeachBack}
          onOpenInFile={handlers.onOpenInFile}
        />
      </main>
    );
  }

  const stopNumber = String(index + 1).padStart(2, "0");
  const totalNumber = String(total).padStart(2, "0");
  const tabs: Array<{ key: "stop" | "glossary" | "ask"; label: string }> = isReview
    ? [
        { key: "stop", label: "Stop" },
        { key: "ask", label: "Ask" },
      ]
    : [
        { key: "stop", label: "Stop" },
        { key: "glossary", label: "Glossary" },
        { key: "ask", label: "Ask" },
      ];
  const showContinue = Boolean(question?.answered);
  const forwardDisabled = Boolean(question && !question.answered);

  const handleTabKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = tabs.map((tab) => tab.key);
    const current = keys.indexOf(activeTab);
    if (current < 0) return;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (current + 1) % keys.length;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (current - 1 + keys.length) % keys.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = keys.length - 1;
    if (next === null) return;
    event.preventDefault();
    const nextKey = keys[next];
    setActiveTab(nextKey);
    const tabElement = event.currentTarget.querySelector<HTMLButtonElement>(`[data-tab="${nextKey}"]`);
    tabElement?.focus();
  };

  const staleBanner = stale ? (
    <div className="stale-banner" role="status">
      <span className="stale-icon" aria-hidden="true">
        <Icon name="alert" size={14} />
      </span>
      <span className="stale-text">The code changed after this tour was generated.</span>
      <div className="stale-actions">
        <button
          type="button"
          className="action-button secondary"
          onClick={() => handlers.onAction({ id: "regenerate-tour", label: "Regenerate tour" })}
        >
          Regenerate tour
        </button>
        <button
          type="button"
          className="ghost-button"
          onClick={() => handlers.onAction({ id: "ignore", label: "Ignore" })}
        >
          Ignore
        </button>
      </div>
    </div>
  ) : null;

  const referenceBar =
    isSidebar && reference ? (
      <div className="reference-bar" role="status">
        <span className="reference-text">
          <strong>Reference</strong> · {reference.path}:{reference.span}
        </span>
        <button
          ref={backToStopRef}
          type="button"
          className="ghost-button sm"
          onClick={() => onBackToStop?.()}
        >
          Back to stop
        </button>
      </div>
    ) : null;

  const announcement = `Stop ${index + 1} of ${total}: ${stop.title}${question?.answered ? (question.correct ? " Correct" : " Not quite") : ""}${asking ? " The guide is thinking…" : ""}`;

  const companion = (
    <aside className="guide-pane companion" aria-label="Guide">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      {isSidebar ? staleBanner : null}
      {referenceBar}
      <header className="companion-header stop-plate">
        <div className="stop-top">
          <span className="eyebrow">{isReview ? "Review due" : `Stop ${index + 1} of ${total}`}</span>
          {isReview ? <span className="stop-position">Stop {index + 1} of {total}</span> : null}
          <div className="guide-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="icon-button menu-trigger"
              aria-haspopup="menu"
              aria-expanded={menuOpen ? "true" : "false"}
              aria-label="Guide actions"
              onClick={() => setMenuOpen((value) => !value)}
            >
              <Icon name="menu" size={16} />
            </button>
            <div className="guide-menu" role="menu" hidden={!menuOpen}>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  handlers.onAction({ id: "select-backend", label: "Change backend" });
                }}
              >
                Change backend
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  handlers.onAction({ id: "select-model", label: "Change model" });
                }}
              >
                Change model
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  handlers.onAction({ id: "choose-another-flow", label: "Choose another flow" });
                }}
              >
                Choose another flow
              </button>
            </div>
          </div>
        </div>
        <div className="stop-body">
          <div className="stop-ordinal" aria-hidden="true">
            <span className="stop-index">{stopNumber}</span>
            <span className="stop-total">/ {totalNumber}</span>
          </div>
          <div className="stop-identity">
            <h1 className="companion-title">{stop.title}</h1>
            {isReview ? null : <p className="stop-flow">{tour.title}</p>}
            <div className="stop-meta">
              <GuideModelButton
                backend={guideBackend}
                model={guideModel}
                onClick={() => handlers.onAction({ id: "select-model", label: "Change model" })}
              />
            </div>
          </div>
        </div>
        <div className="stop-rail" role="progressbar" aria-label={`Stop ${index + 1} of ${total}`} aria-valuemin={1} aria-valuemax={total} aria-valuenow={index + 1}>
          {Array.from({ length: total }, (_, tick) => (
            <i key={tick} className={tick < index ? "is-done" : tick === index ? "is-next" : ""} />
          ))}
        </div>
        <p className="stop-assurance">{stopAssurance(stop.span)}</p>
      </header>

      <div className="guide-tabs" role="tablist" aria-label="Guide sections" onKeyDown={handleTabKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            id={`guide-tab-${tab.key}`}
            data-tab={tab.key}
            aria-selected={activeTab === tab.key ? "true" : "false"}
            aria-controls={`guide-panel-${tab.key}`}
            tabIndex={activeTab === tab.key ? 0 : -1}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="companion-body">
        <div
          className="tab-panel tab-panel-stop"
          id="guide-panel-stop"
          role="tabpanel"
          aria-labelledby="guide-tab-stop"
          hidden={activeTab !== "stop"}
        >
          {question ? (
            <QuestionBlockView
              question={question}
              onAnswer={handlers.onAnswerQuestion}
              onSkip={handlers.onSkipQuestion}
            />
          ) : (
            <>
              <section className="guide-section why-section">
                <h2 className="guide-heading">Why we are here</h2>
                <p className="guide-stop-title">{stop.title}</p>
                <p className="guide-why">{stop.why}</p>
              </section>
              <section className="guide-section origin-section">
                <h2 className="guide-heading">Where we came from</h2>
                {index === 0 || !previousStop ? (
                  <p className="muted">Start of the route</p>
                ) : (
                  <>
                    <p className="relation-row">
                      <span className="relation-badge">
                        {RELATION_LABEL[stop.relationFromPrevious ?? ""] ?? stop.relationFromPrevious}
                      </span>
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => handlers.onSelectStop(index - 1)}
                      >
                        {previousStop.title}
                      </button>
                    </p>
                    {stop.relationFromPrevious === "conceptual" && stop.jumpNote ? (
                      <p className="jump-note">{stop.jumpNote}</p>
                    ) : null}
                  </>
                )}
              </section>
              <NeighborList
                key={`incoming-${index}`}
                heading="Who calls it"
                items={neighbors.incoming}
                onSelectStop={handlers.onSelectStop}
                onOpenInFile={handlers.onOpenInFile}
              />
              <NeighborList
                key={`outgoing-${index}`}
                heading="What it calls"
                items={neighbors.outgoing}
                onSelectStop={handlers.onSelectStop}
                onOpenInFile={handlers.onOpenInFile}
              />
            </>
          )}
        </div>

        {!isReview ? (
          <div
            className="tab-panel tab-panel-glossary"
            id="guide-panel-glossary"
            role="tabpanel"
            aria-labelledby="guide-tab-glossary"
            hidden={activeTab !== "glossary"}
          >
            <GlossarySection
              glossary={glossary ?? null}
              onBuildGlossary={handlers.onBuildGlossary}
              onOpenInFile={handlers.onOpenInFile}
            />
          </div>
        ) : null}

        <div
          className="tab-panel tab-panel-ask"
          id="guide-panel-ask"
          role="tabpanel"
          aria-labelledby="guide-tab-ask"
          hidden={activeTab !== "ask"}
        >
          <div className="ask-thread-scroll">
            <AskConversation
              messages={currentMessages}
              asking={asking}
              onAsk={handlers.onAsk}
              onOpenInFile={handlers.onOpenInFile}
            />
          </div>
          <AskComposer asking={asking} onAsk={handlers.onAsk} onStopAsk={handlers.onStopAsk} />
        </div>
      </div>

      <footer className="companion-footer">
        <button
          type="button"
          className="action-button secondary"
          disabled={index === 0}
          aria-keyshortcuts="Alt+ArrowLeft"
          onClick={() => handlers.onBack()}
        >
          Back
        </button>
        <button
          ref={continueRef}
          type="button"
          className="action-button primary"
          disabled={forwardDisabled}
          aria-keyshortcuts="Alt+ArrowRight"
          aria-describedby={forwardDisabled ? "next-hint" : undefined}
          onClick={() => (showContinue ? handlers.onContinueQuestion() : handlers.onNext())}
        >
          {showContinue ? "Continue" : index === total - 1 ? "Finish tour" : "Next"}
        </button>
        {forwardDisabled ? (
          <span id="next-hint" className="sr-only">
            Answer or skip the question to continue.
          </span>
        ) : null}
      </footer>
    </aside>
  );

  if (isSidebar) {
    return <main className="lantern-touring view-sidebar">{companion}</main>;
  }

  return (
    <main className="lantern-touring view-panel">
      {staleBanner}
      <div className="tour-main">
        <CodePane
          code={code}
          stop={stop}
          stopIndex={index + 1}
          totalStops={total}
          isReview={isReview}
          onOpenInFile={handlers.onOpenInFile}
        />
        {companion}
      </div>
    </main>
  );
}
