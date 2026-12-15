import { createHighlighterCore } from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import githubLight from "shiki/themes/github-light.mjs";
import githubDark from "shiki/themes/github-dark.mjs";
import langTypescript from "shiki/langs/typescript.mjs";
import langTsx from "shiki/langs/tsx.mjs";
import langJavascript from "shiki/langs/javascript.mjs";
import langJsx from "shiki/langs/jsx.mjs";
import langJson from "shiki/langs/json.mjs";
import langSwift from "shiki/langs/swift.mjs";
import langBash from "shiki/langs/bash.mjs";
import langPython from "shiki/langs/python.mjs";
import langMarkdown from "shiki/langs/markdown.mjs";
import langGo from "shiki/langs/go.mjs";
import langJava from "shiki/langs/java.mjs";
import langKotlin from "shiki/langs/kotlin.mjs";
import langPhp from "shiki/langs/php.mjs";
import langCss from "shiki/langs/css.mjs";
import langHtml from "shiki/langs/html.mjs";
import langSql from "shiki/langs/sql.mjs";
import langYaml from "shiki/langs/yaml.mjs";
import langRuby from "shiki/langs/ruby.mjs";
import langRust from "shiki/langs/rust.mjs";
import langC from "shiki/langs/c.mjs";
import langCpp from "shiki/langs/cpp.mjs";
import langCsharp from "shiki/langs/csharp.mjs";

export type ThemeKind = "light" | "dark";

const SHIKI_THEMES = {
  light: githubLight,
  dark: githubDark,
};

const LANGUAGE_MODULES = [
  langTypescript,
  langTsx,
  langJavascript,
  langJsx,
  langJson,
  langSwift,
  langBash,
  langPython,
  langMarkdown,
  langGo,
  langJava,
  langKotlin,
  langPhp,
  langCss,
  langHtml,
  langSql,
  langYaml,
  langRuby,
  langRust,
  langC,
  langCpp,
  langCsharp,
];

const EXTENSION_LANG: Record<string, string> = {
  ts: "typescript",
  mts: "typescript",
  cts: "typescript",
  tsx: "tsx",
  js: "javascript",
  mjs: "javascript",
  cjs: "javascript",
  jsx: "jsx",
  json: "json",
  swift: "swift",
  sh: "bash",
  bash: "bash",
  zsh: "bash",
  py: "python",
  md: "markdown",
  go: "go",
  java: "java",
  kt: "kotlin",
  kts: "kotlin",
  php: "php",
  css: "css",
  html: "html",
  htm: "html",
  sql: "sql",
  yml: "yaml",
  yaml: "yaml",
  rb: "ruby",
  rs: "rust",
  c: "c",
  h: "c",
  cpp: "cpp",
  cc: "cpp",
  hpp: "cpp",
  cs: "csharp",
};

export function languageForPath(filePath: string): string | null {
  const ext = filePath.split(".").pop()?.toLowerCase() ?? "";
  return EXTENSION_LANG[ext] ?? null;
}

let highlighterPromise: ReturnType<typeof createHighlighterCore> | null = null;

function getHighlighter(): ReturnType<typeof createHighlighterCore> {
  if (!highlighterPromise) {
    highlighterPromise = createHighlighterCore({
      themes: [SHIKI_THEMES.light, SHIKI_THEMES.dark],
      langs: LANGUAGE_MODULES,
      engine: createJavaScriptRegexEngine(),
    });
  }
  return highlighterPromise;
}

export interface TokenSpan {
  content: string;
  color?: string;
  fontStyle?: number;
}

export type TokenLine = TokenSpan[];

export async function highlightLines(lines: string[], filePath: string, kind: ThemeKind): Promise<TokenLine[]> {
  const fallback: TokenLine[] = lines.map((line) => [{ content: line }]);
  const lang = languageForPath(filePath);
  if (!lang || lines.length === 0) return fallback;
  try {
    const highlighter = await getHighlighter();
    const result = highlighter.codeToTokens(lines.join("\n"), { lang, theme: SHIKI_THEMES[kind] });
    return result.tokens.map((line) =>
      line.map((token) => ({
        content: token.content,
        ...(token.color ? { color: token.color } : {}),
        ...(token.fontStyle ? { fontStyle: token.fontStyle } : {}),
      })),
    );
  } catch {
    return fallback;
  }
}

export function detectVsCodeThemeKind(): ThemeKind {
  if (typeof document === "undefined") return "dark";
  return document.body.classList.contains("vscode-light") ? "light" : "dark";
}
