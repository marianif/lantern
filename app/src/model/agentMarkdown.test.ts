import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AgentMarkdown } from '../components/AgentMarkdown';

const FILES = ['apps/api/routes.py', 'apps/api/store.py'];

function render(text: string): string {
  return renderToStaticMarkup(createElement(AgentMarkdown, { text, repoFiles: FILES, onOpenFile: () => undefined }));
}

describe('AgentMarkdown rendering', () => {
  it('renders headings, emphasis, lists and blockquotes', () => {
    const html = render('## Plan\n\n- **Bold** and *italic* and ~~old~~\n  - nested item\n1. first\n2. second\n\n> quoted **text**');
    expect(html).toContain('<h2 class="agent-md-heading agent-md-h2">Plan</h2>');
    expect(html).toContain('<strong class="agent-md-strong">Bold</strong>');
    expect(html).toContain('<em class="agent-md-em">italic</em>');
    expect(html).toContain('<del class="agent-md-del">old</del>');
    expect(html).toContain('<ul class="agent-md-list">');
    expect(html).toContain('<ol class="agent-md-list">');
    expect(html).toContain('<blockquote class="agent-md-quote">');
    expect(html).toContain('nested item');
  });

  it('renders task lists, tables and horizontal rules', () => {
    const html = render('- [x] done\n- [ ] todo\n\n| Name | Value |\n| --- | ---: |\n| a | **1** |\n\n---');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
    expect(html).toContain('aria-label="Done"');
    expect(html).toContain('aria-label="Not done"');
    expect(html).not.toContain('[x]');
    expect(html).not.toContain('[ ]');
    expect(html).toContain('<table class="agent-md-table">');
    expect(html).toContain('text-align:right');
    expect(html).toContain('<hr class="agent-md-hr"/>');
  });

  it('keeps inline code and verified citations clickable', () => {
    const html = render('Call `create_project` in `routes.py:135`; writes happen in store.py:527 and `ghost/file.py:10`.');
    expect(html).toContain('<code class="agent-inline-code">create_project</code>');
    expect(html).toContain('class="agent-cite verified"');
    expect(html).toContain('>routes.py:135</button>');
    expect(html).toContain('store.py:527');
    expect(html).toContain('class="agent-cite unresolved"');
  });

  it('renders fenced code with language label and a copy action', () => {
    const html = render('Before\n```ts\nconst x = 1;\n```\nAfter');
    expect(html).toContain('class="agent-code-block agent-md-code"');
    expect(html).toContain('<span class="agent-md-code-lang">ts</span>');
    expect(html).toContain('Copy code');
    expect(html).toContain('const x = 1;');
  });

  it('degrades gracefully while streaming', () => {
    const html = render('Streaming answer with an unclosed fence\n```python\nprint("working")');
    expect(html).toContain('class="agent-code-block agent-md-code"');
    expect(html).toContain('print(&quot;working&quot;)');
    const partial = render('Text with **unfinished bold and a [link](https://example.com');
    expect(partial).toContain('**unfinished bold');
  });

  it('only links safe external protocols and never renders raw HTML', () => {
    const html = render('See [docs](https://example.com/page) and [local](javascript:alert(1)).\n\n<b>raw</b>');
    expect(html).toContain('href="https://example.com/page"');
    expect(html).not.toContain('javascript:');
    expect(html).toContain('&lt;b&gt;raw&lt;/b&gt;');
    expect(html).not.toContain('<b>raw</b>');
  });
});
