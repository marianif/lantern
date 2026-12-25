import { Fragment, memo, useMemo, type CSSProperties, type ReactNode } from 'react';
import { marked, type Token, type Tokens } from 'marked';
import { parseInlineAgentText } from '../model/agent';
import { openExternalUrl, safeExternalUrl } from '../api/external';
import { CopyButton } from './CopyButton';

interface RenderContext {
  repoFiles: string[];
  onOpenFile: (path: string) => void;
}

function renderPlainText(text: string, ctx: RenderContext, keyPrefix: string): ReactNode[] {
  const tokens = parseInlineAgentText(text, ctx.repoFiles);
  return tokens.map((token, index) => {
    const key = keyPrefix + '-' + index;
    if (token.type === 'code') {
      return (
        <code className="agent-inline-code" key={key}>
          {token.text}
        </code>
      );
    }
    if (token.type === 'citation') {
      if (token.resolved && token.path) {
        return (
          <button
            type="button"
            className="agent-cite verified"
            key={key}
            onClick={() => ctx.onOpenFile(token.path!)}
            title={`Verified in current repository files · open ${token.path} in Files`}
          >
            {token.text}
          </button>
        );
      }
      return (
        <span className="agent-cite unresolved" key={key} title="Path not found in the current repository file list">
          {token.text}
        </span>
      );
    }
    return <Fragment key={key}>{token.text}</Fragment>;
  });
}

function renderCodespan(token: Tokens.Codespan, ctx: RenderContext, key: string): ReactNode {
  const raw = token.raw;
  if (raw.startsWith('`') && raw.endsWith('`') && !raw.startsWith('``')) {
    const parsed = parseInlineAgentText(raw, ctx.repoFiles);
    if (parsed.some((part) => part.type === 'citation')) {
      return (
        <span className="agent-md-codespan" key={key}>
          {renderPlainText(raw, ctx, key)}
        </span>
      );
    }
  }
  return (
    <code className="agent-inline-code" key={key}>
      {token.text}
    </code>
  );
}

function renderInline(tokens: Token[] | undefined, ctx: RenderContext, keyPrefix: string, fallback = ''): ReactNode {
  if (!tokens || tokens.length === 0) {
    if (!fallback) return null;
    return <>{renderPlainText(fallback, ctx, keyPrefix)}</>;
  }
  return tokens.map((token, index) => {
    const key = keyPrefix + '-' + index;
    switch (token.type) {
      case 'text': {
        if (token.tokens && token.tokens.length > 0) {
          return <Fragment key={key}>{renderInline(token.tokens, ctx, key)}</Fragment>;
        }
        const text = (token as Tokens.Text).text ?? token.raw;
        return <Fragment key={key}>{renderPlainText(text, ctx, key)}</Fragment>;
      }
      case 'strong':
        return (
          <strong className="agent-md-strong" key={key}>
            {renderInline(token.tokens, ctx, key)}
          </strong>
        );
      case 'em':
        return (
          <em className="agent-md-em" key={key}>
            {renderInline(token.tokens, ctx, key)}
          </em>
        );
      case 'del':
        return (
          <del className="agent-md-del" key={key}>
            {renderInline(token.tokens, ctx, key)}
          </del>
        );
      case 'codespan':
        return renderCodespan(token as Tokens.Codespan, ctx, key);
      case 'br':
        return <br key={key} />;
      case 'escape':
        return <Fragment key={key}>{renderPlainText((token as Tokens.Escape).text, ctx, key)}</Fragment>;
      case 'link': {
        const link = token as Tokens.Link;
        const href = safeExternalUrl(link.href);
        const label = link.tokens && link.tokens.length > 0 ? renderInline(link.tokens, ctx, key) : parseInlineAgentText(link.text || link.href, ctx.repoFiles).map((part, i) => (
          <Fragment key={key + '-t' + i}>{part.text}</Fragment>
        ));
        if (!href) return <span className="agent-md-link-text" key={key}>{label}</span>;
        return (
          <a
            className="agent-md-link"
            href={href}
            key={key}
            title={href}
            onClick={(event) => {
              event.preventDefault();
              void openExternalUrl(href);
            }}
          >
            {label}
          </a>
        );
      }
      case 'image': {
        const image = token as Tokens.Image;
        return (
          <span className="agent-md-image" key={key} title={image.href}>
            {image.text || image.href}
          </span>
        );
      }
      case 'html':
      case 'tag': {
        const html = token as Tokens.HTML | Tokens.Tag;
        return <Fragment key={key}>{html.text}</Fragment>;
      }
      case 'checkbox': {
        const checkbox = token as Tokens.Checkbox;
        return <input className="agent-md-checkbox" key={key} type="checkbox" checked={checkbox.checked} disabled readOnly />;
      }
      default: {
        if ('tokens' in token && Array.isArray(token.tokens) && token.tokens.length > 0) {
          return <Fragment key={key}>{renderInline(token.tokens, ctx, key)}</Fragment>;
        }
        if ('text' in token && typeof token.text === 'string') {
          return <Fragment key={key}>{renderPlainText(token.text, ctx, key)}</Fragment>;
        }
        return <Fragment key={key}>{token.raw}</Fragment>;
      }
    }
  });
}

function renderBlocks(tokens: Token[], ctx: RenderContext, keyPrefix: string): ReactNode[] {
  const out: ReactNode[] = [];
  tokens.forEach((token, index) => {
    const key = keyPrefix + '-' + index;
    const rendered = renderBlock(token, ctx, key);
    if (rendered !== null) out.push(rendered);
  });
  return out;
}

function renderListItem(item: Tokens.ListItem, ctx: RenderContext, key: string): ReactNode {
  const children: ReactNode[] = [];
  const blocks = item.tokens ?? [];
  blocks.forEach((child, index) => {
    const childKey = key + '-' + index;
    if (child.type === 'checkbox') return;
    if (child.type === 'text' && child.tokens && child.tokens.length > 0) {
      children.push(<Fragment key={childKey}>{renderInline(child.tokens, ctx, childKey)}</Fragment>);
      return;
    }
    const rendered = renderBlock(child, ctx, childKey);
    if (rendered !== null) children.push(rendered);
  });
  return (
    <li key={key} className={item.task ? 'agent-md-li task' : 'agent-md-li'}>
      {item.task ? (
        <span className="agent-md-task">
          <input
            className="agent-md-checkbox"
            type="checkbox"
            checked={Boolean(item.checked)}
            disabled
            readOnly
            aria-label={item.checked ? 'Done' : 'Not done'}
          />
          <div className="agent-md-task-body">{children}</div>
        </span>
      ) : (
        children
      )}
    </li>
  );
}

function renderBlock(token: Token, ctx: RenderContext, key: string): ReactNode {
  switch (token.type) {
    case 'space':
    case 'def':
    case 'checkbox':
      return null;
    case 'heading': {
      const heading = token as Tokens.Heading;
      const depth = Math.min(6, Math.max(1, heading.depth));
      const Tag = ('h' + depth) as 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6';
      return (
        <Tag className={'agent-md-heading agent-md-h' + depth} key={key}>
          {renderInline(heading.tokens, ctx, key, heading.text)}
        </Tag>
      );
    }
    case 'paragraph': {
      const paragraph = token as Tokens.Paragraph;
      return (
        <p className="agent-md-p" key={key}>
          {renderInline(paragraph.tokens, ctx, key, paragraph.text)}
        </p>
      );
    }
    case 'text': {
      const textToken = token as Tokens.Text;
      if (textToken.tokens && textToken.tokens.length > 0) {
        return (
          <p className="agent-md-p" key={key}>
            {renderInline(textToken.tokens, ctx, key)}
          </p>
        );
      }
      return (
        <p className="agent-md-p" key={key}>
          {renderPlainText(textToken.text, ctx, key)}
        </p>
      );
    }
    case 'list': {
      const list = token as Tokens.List;
      const ordered = list.ordered;
      const hasTask = list.items.some((item) => item.task);
      const className = 'agent-md-list' + (hasTask ? ' task-list' : '');
      const items = list.items.map((item, index) => renderListItem(item, ctx, key + '-' + index));
      if (ordered) {
        const start = typeof list.start === 'number' && list.start !== 1 ? list.start : undefined;
        return (
          <ol className={className} key={key} start={start}>
            {items}
          </ol>
        );
      }
      return (
        <ul className={className} key={key}>
          {items}
        </ul>
      );
    }
    case 'blockquote': {
      const quote = token as Tokens.Blockquote;
      return (
        <blockquote className="agent-md-quote" key={key}>
          {renderBlocks(quote.tokens ?? [], ctx, key)}
        </blockquote>
      );
    }
    case 'code': {
      const code = token as Tokens.Code;
      const lang = (code.lang ?? '').trim().split(/\s+/)[0];
      return (
        <div className="agent-code-block agent-md-code" key={key}>
          <div className="agent-md-code-head">
            <span className="agent-md-code-lang">{lang || 'code'}</span>
            <CopyButton text={code.text} label="Copy code" showLabel className="agent-md-code-copy" />
          </div>
          <pre className="agent-md-code-pre">
            <code>{code.text}</code>
          </pre>
        </div>
      );
    }
    case 'table': {
      const table = token as Tokens.Table;
      const align = table.align ?? [];
      const cellStyle = (index: number): CSSProperties | undefined => {
        const value = align[index];
        return value ? { textAlign: value } : undefined;
      };
      return (
        <div className="agent-md-table-wrap" key={key}>
          <table className="agent-md-table">
            <thead>
              <tr>
                {table.header.map((cell, index) => (
                  <th key={index} style={cellStyle(index)}>
                    {renderInline(cell.tokens, ctx, key + '-h' + index, cell.text)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td key={cellIndex} style={cellStyle(cellIndex)}>
                      {renderInline(cell.tokens, ctx, key + '-r' + rowIndex + 'c' + cellIndex, cell.text)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    case 'hr':
      return <hr className="agent-md-hr" key={key} />;
    case 'html': {
      const html = token as Tokens.HTML;
      return (
        <p className="agent-md-p agent-md-raw" key={key}>
          {html.text}
        </p>
      );
    }
    default: {
      if ('tokens' in token && Array.isArray(token.tokens) && token.tokens.length > 0) {
        return (
          <div className="agent-md-block" key={key}>
            {renderBlocks(token.tokens, ctx, key)}
          </div>
        );
      }
      if (typeof token.raw === 'string' && token.raw.trim()) {
        return (
          <p className="agent-md-p" key={key}>
            {renderPlainText(token.raw, ctx, key)}
          </p>
        );
      }
      return null;
    }
  }
}

export const AgentMarkdown = memo(function AgentMarkdown({
  text,
  repoFiles,
  onOpenFile,
}: {
  text: string;
  repoFiles: string[];
  onOpenFile: (path: string) => void;
}) {
  const tokens = useMemo(() => marked.lexer(text, { gfm: true, breaks: true }), [text]);
  const ctx: RenderContext = { repoFiles, onOpenFile };
  return <div className="agent-message-body agent-md">{renderBlocks(tokens, ctx, 'md')}</div>;
});
