import MarkdownIt from "markdown-it";

const md = new MarkdownIt({ html: false, linkify: false, breaks: true, typographer: false });

const CODE_REF = /([A-Za-z0-9_./@-]+\.[A-Za-z0-9]+):(\d+)(?:-L?(\d+))?/g;

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function linkifyCodeRefsInText(segment: string): string {
  return segment.replace(CODE_REF, (match, pathValue: string, line: string, endLine: string | undefined) => {
    const end = endLine ?? line;
    return `<a href="#" class="lantern-code-ref" data-path="${escapeAttribute(pathValue)}" data-line="${escapeAttribute(line)}" data-end-line="${escapeAttribute(end)}">${match}</a>`;
  });
}

/** Render sanitized markdown (raw HTML disabled) and turn path:line references into clickable links. */
export function renderAnswerMarkdown(markdown: string): string {
  const rendered = md.render(markdown ?? "");
  return rendered
    .split(/(<[^>]+>)/g)
    .map((part) => (part.startsWith("<") ? part : linkifyCodeRefsInText(part)))
    .join("");
}
