import { describe, expect, it } from "vitest";
import { computeCodeWindow, parseSpan } from "../webview/src/codeWindow";
import { renderAnswerMarkdown } from "../webview/src/markdown";

describe("parseSpan (webview)", () => {
  it("parses Trail spans", () => {
    expect(parseSpan("L19-L91")).toEqual({ start: 19, end: 91 });
    expect(parseSpan("L13-L13")).toEqual({ start: 13, end: 13 });
    expect(parseSpan("L13-13")).toEqual({ start: 13, end: 13 });
    expect(parseSpan("nope")).toBeNull();
  });
});

describe("computeCodeWindow", () => {
  it("shows 8 lines of context around the span by default", () => {
    expect(computeCodeWindow(100, "L40-L45", false)).toEqual({
      windowStart: 32,
      windowEnd: 53,
      aboveCount: 31,
      belowCount: 47,
      highlightStart: 40,
      highlightEnd: 45,
    });
    expect(computeCodeWindow(40, "L20-L21", false)).toEqual({
      windowStart: 12,
      windowEnd: 29,
      aboveCount: 11,
      belowCount: 11,
      highlightStart: 20,
      highlightEnd: 21,
    });
  });

  it("clamps at the file boundaries and clamps the span", () => {
    expect(computeCodeWindow(10, "L3-L4", false)).toEqual({
      windowStart: 1,
      windowEnd: 10,
      aboveCount: 0,
      belowCount: 0,
      highlightStart: 3,
      highlightEnd: 4,
    });
    expect(computeCodeWindow(10, "L9-L20", false)).toEqual({
      windowStart: 1,
      windowEnd: 10,
      aboveCount: 0,
      belowCount: 0,
      highlightStart: 9,
      highlightEnd: 10,
    });
    expect(computeCodeWindow(5, "L99-L100", false).highlightStart).toBe(5);
  });

  it("expands to the whole file with no omitted rows", () => {
    expect(computeCodeWindow(100, "L40-L45", true)).toEqual({
      windowStart: 1,
      windowEnd: 100,
      aboveCount: 0,
      belowCount: 0,
      highlightStart: 40,
      highlightEnd: 45,
    });
  });
});

describe("renderAnswerMarkdown", () => {
  it("renders markdown and linkifies path:line references", () => {
    const html = renderAnswerMarkdown("**Bold** and `code`. See src/store.ts:3-5 and src/ui.ts:10.");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain("<code>code</code>");
    expect(html).toContain('class="lantern-code-ref" data-path="src/store.ts" data-line="3" data-end-line="5"');
    expect(html).toContain(">src/store.ts:3-5</a>");
    expect(html).toContain('data-path="src/ui.ts" data-line="10" data-end-line="10"');
  });

  it("escapes raw HTML and does not render script tags or javascript links", () => {
    const html = renderAnswerMarkdown("<script>alert(1)</script> <img src=x onerror=alert(1)> [x](javascript:alert(1))");
    expect(html).not.toContain("<script>");
    expect(html).not.toContain("<img");
    expect(html).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
    expect(html).not.toContain('href="javascript:');
  });

  it("renders lists and line breaks", () => {
    const html = renderAnswerMarkdown("- one\n- two\n\nline one\nline two");
    expect(html).toContain("<ul>");
    expect(html).toContain("<li>one</li>");
    expect(html).toContain("<br>");
  });
});
