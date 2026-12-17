import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { TourCodeView } from "../../../src/shared/messages";
import { computeCodeWindow } from "../codeWindow";
import { detectVsCodeThemeKind, highlightLines, type ThemeKind, type TokenLine } from "../highlight";
import { Icon } from "./Icon";

export interface CodePaneProps {
  code: TourCodeView | null;
  stop: { name: string; path: string; span: string };
  stopIndex?: number;
  totalStops?: number;
  isReview?: boolean;
  onOpenInFile: (path: string, span: string) => void;
}

function parseSpanLines(span: string): { start: number; end: number } | null {
  const match = /^L(\d+)-L?(\d+)$/.exec(span);
  if (!match) return null;
  return { start: Number(match[1]), end: Number(match[2]) };
}

export function CodePane({
  code,
  stop,
  stopIndex = 1,
  totalStops = 1,
  onOpenInFile,
}: CodePaneProps) {
  const [expanded, setExpanded] = useState(false);
  const [themeKind, setThemeKind] = useState<ThemeKind>(() => detectVsCodeThemeKind());
  const [tokens, setTokens] = useState<TokenLine[] | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const spanStartRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setExpanded(false);
  }, [stop.path, stop.span, stop.name]);

  useEffect(() => {
    const observer = new MutationObserver(() => setThemeKind(detectVsCodeThemeKind()));
    observer.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);

  const windowInfo = useMemo(
    () => computeCodeWindow(code?.lines.length ?? 0, stop.span, expanded),
    [code, stop.span, expanded],
  );
  const visibleLines = useMemo(
    () => (code ? code.lines.slice(windowInfo.windowStart - 1, windowInfo.windowEnd) : []),
    [code, windowInfo.windowStart, windowInfo.windowEnd],
  );

  useEffect(() => {
    let cancelled = false;
    if (!code) {
      setTokens(null);
      return;
    }
    setTokens(null);
    highlightLines(visibleLines, code.path, themeKind)
      .then((result) => {
        if (!cancelled) setTokens(result);
      })
      .catch(() => {
        if (!cancelled) setTokens(null);
      });
    return () => {
      cancelled = true;
    };
  }, [code, visibleLines, themeKind]);

  useEffect(() => {
    const pane = bodyRef.current;
    const spanLine = spanStartRef.current;
    if (!pane || !spanLine) return;
    const top = spanLine.offsetTop - pane.clientHeight / 2 + spanLine.clientHeight / 2;
    pane.scrollTop = Math.max(0, top);
  }, [stop.path, stop.span, expanded]);

  const displayedEnd = code ? Math.min(code.lines.length, windowInfo.highlightEnd) : windowInfo.highlightEnd;
  const spanLines = parseSpanLines(stop.span);
  const rangeLabel = spanLines ? `lines ${spanLines.start}–${spanLines.end}` : stop.span;
  const crumbs = stop.path.split("/").filter(Boolean);
  const indexLabel = `${String(stopIndex).padStart(2, "0")} / ${String(totalStops).padStart(2, "0")}`;

  return (
    <section className="code-pane code-stage" aria-label="Code stage">
      <div className="code-breadcrumb-row">
        <div className="crumbs" aria-label={stop.path}>
          {crumbs.map((part, index) => (
            <span key={`${part}-${index}`} className="crumb">
              {index > 0 ? <span className="crumb-sep" aria-hidden="true">›</span> : null}
              {part}
            </span>
          ))}
        </div>
        <span className="readonly-pill">
          <Icon name="lock" size={12} /> Read-only
        </span>
      </div>
      <div className="code-header">
        <span className="code-path">{stop.path}</span>
        <div className="code-actions">
          <button type="button" className="ghost-button sm" onClick={() => setExpanded((value) => !value)}>
            {expanded ? "Show less context" : "Show more context"}
          </button>
          <button type="button" className="action-button secondary sm" onClick={() => onOpenInFile(stop.path, stop.span)}>
            Open in file
          </button>
        </div>
      </div>
      <div className="stop-strip">
        <span className="stop-pill">{indexLabel}</span>
        <span className="stop-label">{stop.name}</span>
        <span className="stop-lines">{rangeLabel}</span>
      </div>
      <div className="code-body" ref={bodyRef}>
        {code ? (
          <pre
            className="code-pre"
            aria-label={`Code of ${stop.name}, ${stop.path}, lines ${windowInfo.highlightStart}–${displayedEnd}`}
          >
            {windowInfo.aboveCount > 0 ? (
              <div className="code-line code-ellipsis" aria-hidden="true">
                <span className="code-line-number" />
                <span className="code-line-text">
                  ⋯ {windowInfo.aboveCount} {windowInfo.aboveCount === 1 ? "line" : "lines"}
                </span>
              </div>
            ) : null}
            {visibleLines.map((line, index) => {
              const lineNumber = windowInfo.windowStart + index;
              const highlighted = lineNumber >= windowInfo.highlightStart && lineNumber <= windowInfo.highlightEnd;
              const tokenLine = tokens?.[index];
              return (
                <div
                  key={lineNumber}
                  ref={highlighted && lineNumber === windowInfo.highlightStart ? spanStartRef : undefined}
                  className={`code-line${highlighted ? " highlighted" : ""}`}
                  data-line={lineNumber}
                >
                  <span className="code-line-number" aria-hidden="true">
                    {lineNumber}
                  </span>
                  <span className="code-line-text">
                    {tokenLine
                      ? tokenLine.map((token, tokenIndex) => {
                          const style: CSSProperties = {};
                          if (token.color) style.color = token.color;
                          if (token.fontStyle && token.fontStyle & 1) style.fontStyle = "italic";
                          if (token.fontStyle && token.fontStyle & 2) style.fontWeight = 600;
                          return (
                            <span key={tokenIndex} style={Object.keys(style).length ? style : undefined}>
                              {token.content}
                            </span>
                          );
                        })
                      : line}
                  </span>
                </div>
              );
            })}
            {windowInfo.belowCount > 0 ? (
              <div className="code-line code-ellipsis" aria-hidden="true">
                <span className="code-line-number" />
                <span className="code-line-text">
                  ⋯ {windowInfo.belowCount} {windowInfo.belowCount === 1 ? "line" : "lines"}
                </span>
              </div>
            ) : null}
          </pre>
        ) : (
          <p className="code-unavailable">Code unavailable.</p>
        )}
      </div>
      <div className="editor-foot">
        <span className="status-dot" aria-hidden="true" />
        <span>Lantern never edits your files</span>
      </div>
    </section>
  );
}
