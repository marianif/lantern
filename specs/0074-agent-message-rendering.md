# 0074 — Agent message rendering: markdown, quiet turn indicator, copy messages

- **Status:** verified
- **Milestone:** Agent panel readability and clipboard
- **Date:** 2026-12-25
- **Covers:** `docs/04-agent.md`, `docs/07-ui.md`, `docs/05-build.md`
- **Preceded by:** spec 0058 (session persistence), spec 0062 (providers), spec 0068 (surface skills).

## Context

Assistant replies in the Agent panel were split only on fenced code and inline code/citations: headings, bold, lists, blockquotes and tables appeared as raw markdown, the turn-in-progress state was a full-width bordered banner with a spinner and “turn in progress”, and messages could not be copied.

## Scope

### Markdown rendering

- Added `marked` (**lexer only**, GFM, `breaks: true`) and `AgentMarkdown.tsx`, which maps tokens to React elements (no `dangerouslySetInnerHTML`; raw HTML tokens render as text).
- Blocks: headings (h1–h6 scaled subtly), paragraphs, ordered/unordered lists (nested), read-only task lists with disabled checkboxes (no leaked `[x]` markers), blockquotes, horizontal rules, pipe tables with alignment and horizontal scroll, fenced/indented code with language label and a **Copy code** action.
- Inline: bold, italic, strikethrough, inline code, http/https links rendered as anchors whose click opens the system browser through `@tauri-apps/plugin-opener` (`api/external.ts`: `safeExternalUrl` allows only http/https; non-Tauri fallback `window.open(..., 'noopener,noreferrer')`), other protocols stay plain text. Images render as alt text.
- Preserved Lantern behavior: `parseInlineAgentText` still runs on text runs and backticked paths, so verified file citations stay clickable buttons and unresolved path-like tokens stay flagged. User messages remain plain text; tool/permission/notice rows are unchanged.
- Streaming partial markdown (unclosed fence, partial emphasis/link) degrades without errors; the message body is memoized on `text`.

### Quiet turn indicator

- Removed the `.agent-turn-state` banner (border, surface background, spinner, bold text, “turn in progress”).
- Added a borderless `.agent-turn-indicator` row at the end of the transcript: three animated dots (`.agent-typing-dots`, staggered) + `<provider> is working…` in muted text, `role="status" aria-live="polite"`; auto-scroll already depends on `conv.running`; animations disabled under `html[data-reduce-motion]` and `prefers-reduced-motion`.

### Copy messages

- `CopyButton.tsx`: ghost icon button with `aria-label` / title “Copy message” (or “Copy code”), switches to a check icon and “Copied” for 1.6 s, “Copy failed” on failure, visually-hidden status live region; keyboard accessible.
- Every assistant message (right side of the `.agent-msg-who` row) and user message (quiet action row inside the bubble) has a copy button; each code block has its own.
- Assistant copy writes the raw markdown source (`item.text`); user copy writes the typed message; code copy writes the code body only.
- `api/clipboard.ts` `copyText`: native `@tauri-apps/plugin-clipboard-manager` `writeText` in Tauri, Web Clipboard API, then hidden textarea + `execCommand('copy')` fallback; throws when all fail.
- Platform wiring: npm `@tauri-apps/plugin-clipboard-manager` + `@tauri-apps/plugin-opener`, Rust `tauri-plugin-clipboard-manager` + `tauri-plugin-opener` registered in `lib.rs`, capabilities `clipboard-manager:allow-write-text` and `opener:allow-open-url`; new `copy` entry in `Icon.tsx` (Reicon `Copy3`).
- Styles: `.agent-copy-btn`, `.agent-md-*` typography in the 11 px/1.58 chat scale, neutral hairline table, neutral 2 px blockquote rule, code header with language + copy, user action row.

## Out of scope

- Syntax highlighting inside chat code blocks; image rendering/loading; HTML interpretation; tables with sticky headers.
- Editing/forking messages, per-message timestamps, selection-only copy toolbar.
- Markdown rendering for user prompts or notices.

## Verification

- `npx tsc --noEmit` clean; Vitest **197/197** across 25 files: new `agentMarkdown.test.ts` (6 render tests via `renderToStaticMarkup`: headings/emphasis/lists/blockquote, task list + table + hr, citations/inline code, code fence + copy action, streaming partial markdown, safe links + raw HTML as text), `api/clipboard.test.ts` (3 fallback tests), `api/external.test.ts` (2 URL safety/open tests).
- Playwright `agent-markdown-smoke.cjs` against the Vite dev app (port 5217, fake OpenCode ACP binary via `LANTERN_OPENCODE_BIN`, real repo open, clipboard permissions): **20/20 checks passed**, zero page errors, zero console/HTTP errors. Checks: old banner absent, quiet indicator with 3 dots visible mid-turn, rendered h2/bold/unordered+ordered lists/blockquote/table/code header+copy button/disabled task checkboxes/verified citation/inline code/link, no raw `**` or `[x]`, assistant copy returns raw markdown, code copy returns code only, user copy returns typed text. Screenshots reviewed: `agent-loader.png`, `agent-markdown.png`, `agent-copied.png`.
- Release app rebuilt with the new Rust plugins/capabilities (`npm run build`, `npm run tauri:release`, 18.73 MiB) and installed as the single `/Applications/Lantern.app`.

## Findings

- `marked` as a lexer plus a custom React mapper keeps the existing verified-citation buttons and avoids an HTML injection surface, while giving robust GFM grammar for lists/tables and partial streaming input.
- Task list items contain both a `checkbox` token and a text token; skipping the checkbox token is required so the raw `[x]` marker does not leak next to the rendered checkbox.
- The sidebar/transcript loaded fine with an inline indicator; the banner was visual weight without information, and removing it also removed the awkward mini spinner ring.
