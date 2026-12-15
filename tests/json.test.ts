import { describe, expect, it } from "vitest";
import { extractJson } from "../src/agent/json";

describe("extractJson", () => {
  it("parses plain and fenced JSON objects", () => {
    expect(extractJson('{"ok":true}')).toEqual({ ok: true });
    expect(extractJson('```json\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(extractJson('```\n{"ok":true}\n```')).toEqual({ ok: true });
  });

  it("finds the first balanced object with prose around it and nested braces/strings", () => {
    const value = { a: { b: [1, 2, { c: "x}y" }] }, d: '"}"' };
    const text = "Here is the result:\n" + JSON.stringify(value) + "\nDone.";
    expect(extractJson(text)).toEqual(value);
  });

  it("returns null for empty text, arrays, unbalanced or invalid JSON", () => {
    expect(extractJson("")).toBeNull();
    expect(extractJson("no object here")).toBeNull();
    expect(extractJson("[1,2,3]")).toBeNull();
    expect(extractJson('{"ok":true')).toBeNull();
    expect(extractJson("{not json}")).toBeNull();
  });
});