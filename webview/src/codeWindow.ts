export interface SpanRange {
  start: number;
  end: number;
}

export function parseSpan(span: string): SpanRange | null {
  const match = /^L(\d+)-L?(\d+)$/.exec(span);
  if (!match) return null;
  const start = Number(match[1]);
  const end = Number(match[2]);
  if (!Number.isInteger(start) || !Number.isInteger(end)) return null;
  return { start, end };
}

export interface CodeWindow {
  windowStart: number;
  windowEnd: number;
  aboveCount: number;
  belowCount: number;
  highlightStart: number;
  highlightEnd: number;
}

const CONTEXT_LINES = 8;

export function computeCodeWindow(totalLines: number, span: string, expanded: boolean): CodeWindow {
  const total = Math.max(1, totalLines);
  const parsed = parseSpan(span) ?? { start: 1, end: 1 };
  const highlightStart = Math.min(Math.max(1, parsed.start), total);
  const highlightEnd = Math.min(Math.max(highlightStart, parsed.end), total);
  if (expanded) {
    return {
      windowStart: 1,
      windowEnd: total,
      aboveCount: 0,
      belowCount: 0,
      highlightStart,
      highlightEnd,
    };
  }
  const windowStart = Math.max(1, highlightStart - CONTEXT_LINES);
  const windowEnd = Math.min(total, highlightEnd + CONTEXT_LINES);
  return {
    windowStart,
    windowEnd,
    aboveCount: windowStart - 1,
    belowCount: total - windowEnd,
    highlightStart,
    highlightEnd,
  };
}
