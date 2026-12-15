import { describe, expect, it } from "vitest";
import { highlightLines, languageForPath } from "../webview/src/highlight";

describe("highlightLines (Shiki core)", () => {
  it("maps extensions to bundled languages and falls back for unknown files", () => {
    expect(languageForPath("src/app.tsx")).toBe("tsx");
    expect(languageForPath("src/store.ts")).toBe("typescript");
    expect(languageForPath("scripts/run.sh")).toBe("bash");
    expect(languageForPath("README.unknown")).toBeNull();
    expect(languageForPath("Makefile")).toBeNull();
  });

  it("highlights TypeScript lines into colored tokens for light and dark themes", async () => {
    const dark = await highlightLines(["const x: number = 1;", "export function f(): void {}"], "src/file.ts", "dark");
    expect(dark).toHaveLength(2);
    expect(dark[0]?.map((token) => token.content).join("")).toBe("const x: number = 1;");
    expect(dark[0]?.some((token) => Boolean(token.color))).toBe(true);

    const light = await highlightLines(["const x: number = 1;"], "src/file.ts", "light");
    expect(light).toHaveLength(1);
    expect(light[0]?.map((token) => token.content).join("")).toBe("const x: number = 1;");
    expect(light[0]?.some((token) => Boolean(token.color))).toBe(true);
    const darkColors = dark[0]?.map((token) => token.color).join(",");
    const lightColors = light[0]?.map((token) => token.color).join(",");
    expect(darkColors).not.toBe(lightColors);
  }, 20000);

  it("returns plain fallback tokens for unknown extensions and empty input", async () => {
    const unknown = await highlightLines(["plain text"], "data.unknown", "dark");
    expect(unknown).toEqual([[{ content: "plain text" }]]);
    const empty = await highlightLines([], "src/file.ts", "dark");
    expect(empty).toEqual([]);
  });
});
