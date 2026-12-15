import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type {
  AskMessage,
  AskingState,
  ErrorAction,
  NeighborRef,
  QuestionBlock,
  TouringState,
} from "../../../src/shared/messages";
import { ArchitectureMap, RELATION_LABEL } from "./ArchitectureMap";
import { CodePane } from "./CodePane";
import { GuideModelButton } from "./GuideModelButton";
import { renderAnswerMarkdown } from "../markdown";

export interface TouringHandlers {
  onAction: (action: ErrorAction) => void;
  onSelectStop: (stopIndex: number) => void;
  onBack: () => void;
  onNext: () => void;
  onAnswerQuestion: (optionIndex: number) => void;
  onAnswerNode: (nodeId: string) => void;
  onSkipQuestion: () => void;
  onContinueQuestion: () => void;
  onStartOver: () => void;
  onAsk: (question: string) => void;
  onStopAsk: () => void;
  onOpenInFile: (path: string, span: string) => void;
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
    <section className="guide-section">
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
  onAnswerNode,
  onSkip,
  onContinue,
}: {
  question: QuestionBlock;
  onAnswer: (optionIndex: number) => void;
  onAnswerNode: (nodeId: string) => void;
  onSkip: () => void;
  onContinue: () => void;
}) {
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const continueRef = useRef<HTMLButtonElement | null>(null);
  const map = question.map;
  const optionCount = map ? map.candidates.length : question.options.length;

  useEffect(() => {
    if (question.answered) continueRef.current?.focus();
    else optionRefs.current[0]?.focus();
  }, [question.stopIndex, question.answered]);

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (question.answered) return;
    const count = optionCount;
    if (count === 0) return;
    const active = optionRefs.current.findIndex((element) => element === document.activeElement);
    if (event.key === "ArrowDown" || event.key === "ArrowRight") {
      event.preventDefault();
      optionRefs.current[(active + 1) % count]?.focus();
    } else if (event.key === "ArrowUp" || event.key === "ArrowLeft") {
      event.preventDefault();
      optionRefs.current[(active - 1 + count) % count]?.focus();
    }
  };

  return (
    <section className="guide-section question-block" aria-label="Question">
      <h2 className="question-prompt">{question.prompt}</h2>
      {map ? (
        <div className="next-stop-map" role="radiogroup" aria-label={question.prompt} onKeyDown={handleKeyDown}>
          <p className="next-stop-map-hint">
            Pick the next stop on the map from <strong>{map.fromLabel}</strong>
          </p>
          <div className="question-options next-stop-candidates">
            {map.candidates.map((candidate, index) => {
              const isCorrect = question.answered && candidate.nodeId === map.correctNodeId;
              const isChosen =
                question.answered &&
                (question.chosenNodeId !== undefined
                  ? candidate.nodeId === question.chosenNodeId
                  : question.correct === true && candidate.nodeId === map.correctNodeId);
              const classNames = ["question-option", "map-candidate"];
              if (isCorrect) classNames.push("correct");
              if (isChosen && !isCorrect) classNames.push("incorrect");
              return (
                <button
                  key={candidate.nodeId}
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={isChosen}
                  className={classNames.join(" ")}
                  disabled={question.answered}
                  onClick={() => onAnswerNode(candidate.nodeId)}
                >
                  <span className="question-option-marker" aria-hidden="true">
                    {isCorrect ? "✓" : isChosen ? "✕" : ""}
                  </span>
                  <span className="map-candidate-name">{candidate.name}</span>
                  <span className="map-candidate-meta">
                    {candidate.path}:{candidate.span}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="question-options" role="radiogroup" aria-label={question.prompt} onKeyDown={handleKeyDown}>
          {question.options.map((option, index) => {
            const isCorrect = question.answered && index === question.correctIndex;
            const isChosen = question.answered && question.chosenIndex === index;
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
                className={classNames.join(" ")}
                disabled={question.answered}
                onClick={() => onAnswer(index)}
              >
                <span className="question-option-marker" aria-hidden="true">
                  {isCorrect ? "✓" : isChosen ? "✕" : ""}
                </span>
                <span>{option}</span>
              </button>
            );
          })}
        </div>
      )}
      {question.answered ? (
        <div className="question-feedback" role="status">
          <p className={question.correct ? "feedback feedback-correct" : "feedback feedback-incorrect"}>
            <span aria-hidden="true">{question.correct ? "✓" : "✕"}</span> {question.correct ? "Correct" : "Not quite"}
          </p>
          <p className="question-explanation">{question.explanation}</p>
          <div className="question-actions">
            <button
              ref={continueRef}
              type="button"
              className="action-button primary"
              onClick={() => onContinue()}
            >
              Continue
            </button>
          </div>
        </div>
      ) : (
        <button type="button" className="ghost-button" onClick={() => onSkip()}>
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
      <h2 className="guide-heading">Ask the guide…</h2>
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
      <label className="sr-only" htmlFor="lantern-ask-input">
        Ask the guide…
      </label>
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
      {asking ? (
        <button type="button" className="action-button secondary" onClick={() => onStopAsk()}>
          Stop
        </button>
      ) : (
        <button type="submit" className="action-button primary" disabled={!question.trim()}>
          Send
        </button>
      )}
    </form>
  );
}

function TourComplete({
  tourTitle,
  stopCount,
  onStartOver,
  onChooseAnotherFlow,
  onOpenLastFile,
}: {
  tourTitle: string;
  stopCount: number;
  onStartOver: () => void;
  onChooseAnotherFlow: () => void;
  onOpenLastFile: () => void;
}) {
  return (
    <section className="tour-complete" role="status" aria-live="polite">
      <h2 className="tour-complete-heading">Tour complete</h2>
      <p className="tour-complete-title">{tourTitle}</p>
      <p className="tour-complete-count">{stopCount} stops</p>
      <div className="tour-complete-actions">
        <button type="button" className="action-button primary" onClick={() => onStartOver()}>
          Start over
        </button>
        <button type="button" className="action-button secondary" onClick={() => onChooseAnotherFlow()}>
          Choose another flow
        </button>
        <button type="button" className="action-button secondary" onClick={() => onOpenLastFile()}>
          Open last file
        </button>
      </div>
    </section>
  );
}

export function TouringSurface({ state, handlers }: { state: TouringState; handlers: TouringHandlers }) {
  const { tour, currentStop, visited, code, neighbors, mapGraph, question, messages, asking, finished, stale, guideModel, guideBackend } =
    state;
  const [mapExpanded, setMapExpanded] = useState(false);
  const total = tour.stops.length;
  const index = Math.min(Math.max(0, currentStop), total - 1);
  const stop = tour.stops[index];
  const previousStop = index > 0 ? tour.stops[index - 1] : null;
  const lastStop = tour.stops[total - 1];
  const currentMessages = messages.filter((message) => message.stopIndex === index);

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

  const announcement = finished
    ? `Tour complete: ${tour.title}`
    : `Stop ${index + 1} of ${total}: ${stop.title}${question && question.answered ? (question.correct ? " Correct" : " Not quite") : ""}${asking ? " The guide is thinking…" : ""}`;

  return (
    <main className="lantern-touring">
      <header className="tour-header">
        <div className="tour-heading">
          <h1 className="tour-title">{tour.title}</h1>
          <span className="tour-progress">
            Stop {index + 1} of {total}
          </span>
        </div>
        <div className="tour-header-actions">
          <GuideModelButton
            backend={guideBackend}
            model={guideModel}
            onClick={() => handlers.onAction({ id: "select-model", label: "Change model" })}
          />
          <button
            type="button"
            className="ghost-button"
            onClick={() => handlers.onAction({ id: "select-backend", label: "Change backend" })}
          >
            Change backend
          </button>
          <button
            type="button"
            className="ghost-button"
            onClick={() => handlers.onAction({ id: "choose-another-flow", label: "Choose another flow" })}
          >
            Choose another flow
          </button>
        </div>
      </header>
      {stale ? (
        <div className="stale-banner" role="status">
          <span>The code changed after this tour was generated.</span>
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
      ) : null}
      <ArchitectureMap
        map={mapGraph}
        tour={tour}
        currentStop={currentStop}
        visited={visited}
        expanded={mapExpanded && !finished}
        onToggleExpand={() => setMapExpanded((value) => !value)}
        onSelectStop={handlers.onSelectStop}
        onOpenInFile={handlers.onOpenInFile}
      />
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      {finished ? (
        <TourComplete
          tourTitle={tour.title}
          stopCount={total}
          onStartOver={() => handlers.onStartOver()}
          onChooseAnotherFlow={() =>
            handlers.onAction({ id: "choose-another-flow", label: "Choose another flow" })
          }
          onOpenLastFile={() => handlers.onOpenInFile(lastStop.path, lastStop.span)}
        />
      ) : (
        <>
          {mapExpanded ? null : (
          <div className="tour-main">
            <CodePane code={code} stop={stop} onOpenInFile={handlers.onOpenInFile} />
            <aside className="guide-pane" aria-label="Guide">
              <div className="guide-scroll">
                <section className="guide-section">
                  <h2 className="guide-heading">Why we are here</h2>
                  <p className="guide-stop-title">{stop.title}</p>
                  <p className="guide-why">{stop.why}</p>
                </section>
                <section className="guide-section">
                  <h2 className="guide-heading">Where we came from</h2>
                  {index === 0 || !previousStop ? (
                    <p className="muted">Start of the route</p>
                  ) : (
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
                  )}
                  {stop.relationFromPrevious === "conceptual" && stop.jumpNote ? (
                    <p className="jump-note">{stop.jumpNote}</p>
                  ) : null}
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
                {question ? (
                  <QuestionBlockView
                    question={question}
                    onAnswer={handlers.onAnswerQuestion}
                    onAnswerNode={handlers.onAnswerNode}
                    onSkip={handlers.onSkipQuestion}
                    onContinue={handlers.onContinueQuestion}
                  />
                ) : null}
                <AskConversation
                  messages={currentMessages}
                  asking={asking}
                  onAsk={handlers.onAsk}
                  onOpenInFile={handlers.onOpenInFile}
                />
              </div>
              <AskComposer asking={asking} onAsk={handlers.onAsk} onStopAsk={handlers.onStopAsk} />
            </aside>
          </div>
          )}
          <footer className="tour-footer">
            <button
              type="button"
              className="action-button secondary"
              disabled={index === 0}
              onClick={() => handlers.onBack()}
            >
              Back
            </button>
            <button type="button" className="action-button primary" onClick={() => handlers.onNext()}>
              {index === total - 1 ? "Finish tour" : "Next"}
            </button>
          </footer>
        </>
      )}
    </main>
  );
}
